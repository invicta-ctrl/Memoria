use serde::Serialize;
use serde_json::{json, Map, Value};
use std::env;
use std::ffi::OsString;
use std::future::Future;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Component, Path, PathBuf, Prefix};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, SyncSender};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock, PoisonError};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// How long Cortex has to answer, its own start included, before it is stopped.
const ANSWER_WITHIN: Duration = Duration::from_secs(15);
/// The longest answer read, in bytes: a snapshot of the whole graph is far under it.
const LONGEST_ANSWER: u64 = 8 * 1024 * 1024;
/// The most read for one request, the notifications before its answer included, in bytes.
const MOST_READ: u64 = 2 * LONGEST_ANSWER;
/// How long quitting waits for a decision already sent to be answered: Cortex may be writing it.
const DECISION_WAIT: Duration = Duration::from_secs(2);
/// How long the command that stops a process tree may take.
const STOP_WITHIN: Duration = Duration::from_secs(3);
/// The longest request sent: room for a path through some two thousand records.
const LONGEST_REQUEST: usize = 64 * 1024;

struct CortexProcess {
    child: Child,
    /// A request goes in here and its answer comes back from `answers`. A thread of their own holds the two pipes, so
    /// that the wait for an answer can end.
    ask: SyncSender<Value>,
    answers: Receiver<Result<Value, String>>,
    cli_path: PathBuf,
    running: Running,
}

/// Runs before the child's handle is closed, so a number still written down is never another program's.
impl Drop for CortexProcess {
    fn drop(&mut self) {
        slot(&self.running).pid = None;
    }
}

/// The running process's number, kept apart from the bridge: a call holds that one's lock for as long as Cortex takes,
/// and quitting does not wait for it.
#[derive(Default)]
struct Slot {
    pid: Option<u32>,
    quitting: bool,
    /// A request that changes something is out, and its answer has not come.
    deciding: bool,
}
type Running = Arc<Mutex<Slot>>;

fn slot(running: &Running) -> MutexGuard<'_, Slot> {
    running.lock().unwrap_or_else(PoisonError::into_inner)
}

/// One answer: a line of no more than `most` bytes.
fn read_answer(from: &mut impl BufRead, most: u64) -> Result<String, String> {
    let mut line = Vec::new();
    Read::take(&mut *from, most + 1)
        .read_until(b'\n', &mut line)
        .map_err(|e| format!("Failed reading from Cortex IPC stdio: {e}"))?;
    if line.is_empty() {
        return Err("Cortex IPC process closed stdout unexpectedly".to_string());
    }
    if line.len() as u64 > most {
        return Err("Cortex IPC answer was too long".to_string());
    }
    String::from_utf8(line).map_err(|_| "Cortex IPC answer was not text".to_string())
}

/// The next line that answers something. Cortex's notifications (contract 1.2.1) carry a method and no id, and are
/// passed over; the wait for the answer is not started again by them.
fn read_reply(from: &mut impl BufRead) -> Result<Value, String> {
    let mut left = MOST_READ;
    loop {
        let line = read_answer(from, LONGEST_ANSWER)?;
        left = left
            .checked_sub(line.len() as u64)
            .ok_or("Cortex sent too much before its answer.")?;
        let reply: Value = serde_json::from_str(line.trim())
            .map_err(|e| format!("Invalid JSON-RPC response from Cortex IPC: {e}"))?;
        if reply.get("method").is_none() || reply.get("id").is_some() {
            return Ok(reply);
        }
    }
}

/// Writes each request and reads its answer, until the process is let go.
fn converse(
    mut stdin: ChildStdin,
    stdout: ChildStdout,
) -> (SyncSender<Value>, Receiver<Result<Value, String>>) {
    let (ask, requests) = mpsc::sync_channel::<Value>(1);
    let (reply, answers) = mpsc::sync_channel(1);
    thread::spawn(move || {
        let mut stdout = BufReader::new(stdout);
        for request in requests {
            let answer = writeln!(stdin, "{request}")
                .and_then(|_| stdin.flush())
                .map_err(|e| format!("Failed writing to Cortex IPC stdio: {e}"))
                .and_then(|_| read_reply(&mut stdout));
            if reply.send(answer).is_err() {
                break;
            }
        }
    });
    (ask, answers)
}

#[derive(Default)]
pub struct CortexBridgeState {
    configured_path: Option<PathBuf>,
    process: Option<CortexProcess>,
    running: Running,
}

pub struct CortexState(pub Mutex<CortexBridgeState>, Running);

impl Default for CortexState {
    fn default() -> Self {
        let bridge = CortexBridgeState::default();
        let running = bridge.running.clone();
        Self(Mutex::new(bridge), running)
    }
}

impl CortexState {
    /// For an install that did not start: the app stays, so Cortex may be asked again.
    pub fn not_leaving(&self) {
        slot(&self.1).quitting = false;
    }

    /// For quitting: stops Cortex with all it started, a stuck call or not, and lets nothing start after it. A
    /// decision already sent is given a moment to be answered first; a read is not.
    pub fn stop_for_exit(&self) {
        slot(&self.1).quitting = true;
        let since = Instant::now();
        while slot(&self.1).deciding && since.elapsed() < DECISION_WAIT {
            thread::sleep(Duration::from_millis(20));
        }
        if let Some(pid) = slot(&self.1).pid.take() {
            end_tree(pid);
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CortexStatus {
    pub available: bool,
    pub running: bool,
    /// The file's name alone: the page has no use for where it is.
    pub cli_name: Option<String>,
    pub reason: Option<String>,
}

fn name_of(path: &Path) -> String {
    path.file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// The only file names a Cortex CLI goes by (the contract runs `node .../cli.js ipc` or `cortex ipc`).
const CLI_NAMES: [&str; 3] = ["cortex.exe", "cortex.cmd", "cli.js"];

/// A path is used only when it is a file of the right name on a drive of this PC. Network shares and device
/// paths are refused before anything touches them; a mapped drive or a link to one is refused once resolved.
fn check_cli_path(path: &Path) -> Result<PathBuf, String> {
    let text = path
        .to_str()
        .ok_or("That path could not be read.")?
        .as_bytes();
    if !(text.len() > 3
        && text[0].is_ascii_alphabetic()
        && text[1] == b':'
        && matches!(text[2], b'\\' | b'/'))
    {
        return Err(
            "Choose a file on a drive of this PC, not a network or device path.".to_string(),
        );
    }
    let named = |p: &Path| {
        p.file_name()
            .and_then(|n| n.to_str())
            .is_some_and(|n| CLI_NAMES.iter().any(|w| n.eq_ignore_ascii_case(w)))
    };
    let real = path
        .canonicalize()
        .map_err(|_| "That file is not there.".to_string())?;
    let local = matches!(real.components().next(), Some(Component::Prefix(p)) if matches!(p.kind(), Prefix::VerbatimDisk(_) | Prefix::Disk(_)));
    if !local {
        return Err(
            "Choose a file on a drive of this PC, not a network or device path.".to_string(),
        );
    }
    if !named(path) || !named(&real) || !real.is_file() {
        return Err(
            "That is not the Cortex CLI. It is cortex.exe, cortex.cmd or cli.js.".to_string(),
        );
    }
    // What was checked is what is run: the resolved file, written the way cmd and node both take.
    let plain = real
        .to_str()
        .and_then(|text| text.strip_prefix(r"\\?\"))
        .map(PathBuf::from);
    Ok(plain.unwrap_or(real))
}

/// The file the person chose, then ASTRAL_CORTEX_CLI, then PATH. The page names none of them.
fn resolve_cli_path(configured: &Option<PathBuf>) -> Option<PathBuf> {
    let from_env = env::var("ASTRAL_CORTEX_CLI")
        .ok()
        .map(|p| PathBuf::from(p.trim()));
    let on_path = env::var_os("PATH")
        .into_iter()
        .flat_map(|dirs| env::split_paths(&dirs).collect::<Vec<_>>())
        .flat_map(|dir| [dir.join("cortex.cmd"), dir.join("cortex.exe")]);
    configured
        .clone()
        .into_iter()
        .chain(from_env)
        .chain(on_path)
        .find_map(|p| check_cli_path(&p).ok())
}

/// Node by its full path: the usual install folders, then the folders PATH writes in full. Never the working folder,
/// or one given relative to it, where anything could have been put.
fn find_node(
    installed: &[PathBuf],
    path: Option<OsString>,
    working: Option<&Path>,
) -> Option<PathBuf> {
    let listed = path
        .iter()
        .flat_map(env::split_paths)
        .collect::<Vec<PathBuf>>();
    installed
        .iter()
        .cloned()
        .chain(listed)
        .filter(|dir| dir.is_absolute() && Some(dir.as_path()) != working)
        .map(|dir| dir.join("node.exe"))
        .find(|node| node.is_file())
}

/// Found once, when it is first needed.
fn node() -> Option<&'static Path> {
    static NODE: OnceLock<Option<PathBuf>> = OnceLock::new();
    NODE.get_or_init(|| {
        let installed = [
            ("ProgramFiles", "nodejs"),
            ("ProgramFiles(x86)", "nodejs"),
            ("LOCALAPPDATA", r"Programs\nodejs"),
        ]
        .into_iter()
        .filter_map(|(var, folder)| Some(PathBuf::from(env::var_os(var)?).join(folder)))
        .collect::<Vec<_>>();
        find_node(
            &installed,
            env::var_os("PATH"),
            env::current_dir().ok().as_deref(),
        )
    })
    .as_deref()
}

fn spawn_cortex(cli_path: &Path, running: &Running) -> Result<CortexProcess, String> {
    let is_script = cli_path
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("js"));
    let mut cmd = if is_script {
        let node =
            node().ok_or("CORTEX_NOT_FOUND: Node.js is not installed where it is looked for.")?;
        let mut c = Command::new(node);
        c.arg(cli_path);
        c
    } else {
        Command::new(cli_path)
    };
    // Started in the CLI's own folder, and a .cmd is told not to look for programs where it stands.
    if let Some(folder) = cli_path.parent() {
        cmd.current_dir(folder);
    }
    cmd.env("NoDefaultCurrentDirectoryInExePath", "1");
    // The one argument is fixed; nothing the page sends reaches a command line.
    cmd.arg("ipc")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());

    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    // Held over the start, so that quitting cannot miss a process that is just starting.
    let mut started = slot(running);
    if started.quitting {
        return Err("Memoria is closing.".to_string());
    }
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to spawn Cortex IPC process: {e}"))?;
    started.pid = Some(child.id());
    drop(started);

    let stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Failed to attach Cortex IPC stdin".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Failed to attach Cortex IPC stdout".to_string())?;

    let (ask, answers) = converse(stdin, stdout);

    Ok(CortexProcess {
        child,
        ask,
        answers,
        cli_path: cli_path.to_path_buf(),
        running: running.clone(),
    })
}

/// Runs a command and gives it up when it is not done in time, so that nothing waits on it for good.
fn run_within(mut command: Command, limit: Duration) {
    let Ok(mut child) = command.spawn() else {
        return;
    };
    let since = Instant::now();
    while matches!(child.try_wait(), Ok(None)) {
        if since.elapsed() >= limit {
            let _ = child.kill();
            break;
        }
        thread::sleep(Duration::from_millis(10));
    }
}

/// Stops the process and all it started: cortex.cmd runs Node under a shell, and stopping the shell alone would leave
/// a stuck Node running.
fn end_tree(pid: u32) {
    #[cfg(windows)]
    if let Some(root) = env::var_os("SystemRoot") {
        // By its full path, so that no other taskkill is found first.
        let mut kill = Command::new(PathBuf::from(root).join(r"System32\taskkill.exe"));
        kill.args(["/T", "/F", "/PID", &pid.to_string()])
            .creation_flags(CREATE_NO_WINDOW)
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        run_within(kill, STOP_WITHIN);
    }
    #[cfg(not(windows))]
    let _ = pid;
}

fn kill_tree(child: &mut Child) {
    end_tree(child.id());
    let _ = child.kill();
    let _ = child.wait();
}

fn stop_process(state: &mut CortexBridgeState) {
    if let Some(mut proc) = state.process.take() {
        kill_tree(&mut proc.child);
    }
}

/// The state, also after a panic while it was held: the pipes are then in an unknown state, so the process is stopped
/// and the next request starts another.
fn lock(state: &CortexState) -> MutexGuard<'_, CortexBridgeState> {
    state.0.lock().unwrap_or_else(|poisoned| {
        let mut guard = poisoned.into_inner();
        stop_process(&mut guard);
        state.0.clear_poison();
        guard
    })
}

/// Anything that waits, on Cortex, on its lock or on the person, has a thread of its own and none of the app's workers.
async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    crate::ask::off_worker(work)
        .await
        .unwrap_or_else(|| Err("Cortex could not be asked.".to_string()))
}

#[tauri::command]
pub async fn cortex_status(app: AppHandle) -> Result<CortexStatus, String> {
    blocking(move || status(&app.state::<CortexState>())).await
}

fn status(state: &CortexState) -> Result<CortexStatus, String> {
    let mut guard = lock(state);
    if let Some(proc) = guard.process.as_mut() {
        if let Ok(Some(_)) = proc.child.try_wait() {
            guard.process = None;
        }
    }
    let running = guard.process.is_some();
    let resolved = guard
        .process
        .as_ref()
        .map(|p| p.cli_path.clone())
        .or_else(|| resolve_cli_path(&guard.configured_path));

    Ok(match resolved {
        Some(path) => CortexStatus {
            available: true,
            running,
            cli_name: Some(name_of(&path)),
            reason: None,
        },
        None => CortexStatus {
            available: false,
            running: false,
            cli_name: None,
            reason: Some(
                "Cortex CLI not found. Set ASTRAL_CORTEX_CLI or install cortex on PATH."
                    .to_string(),
            ),
        },
    })
}

/// The person picks the file in Windows' own dialog. The page can only ask for the dialog.
#[tauri::command]
pub async fn cortex_choose_cli(app: AppHandle) -> Result<CortexStatus, String> {
    blocking(move || choose_cli(&app, &app.state::<CortexState>())).await
}

fn choose_cli(app: &AppHandle, state: &CortexState) -> Result<CortexStatus, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("Choose the Cortex CLI (cortex.exe, cortex.cmd or cli.js)")
        .add_filter("Cortex CLI", &["exe", "cmd", "js"])
        .blocking_pick_file();
    let chosen = match picked {
        Some(file) => Some(check_cli_path(
            &file.into_path().map_err(|e| e.to_string())?,
        )?),
        None => None,
    };
    let mut guard = lock(state);
    if chosen.is_some() {
        stop_process(&mut guard);
        guard.configured_path = chosen;
    }
    let resolved = resolve_cli_path(&guard.configured_path);
    Ok(CortexStatus {
        available: resolved.is_some(),
        running: guard.process.is_some(),
        cli_name: resolved.map(|p| name_of(&p)),
        reason: None,
    })
}

/// What the page may ask Cortex by itself (CORTEX_CONTRACT.md, section 4): each only reads the graph or moves the view.
const READS: [&str; 6] = [
    "focus_node",
    "highlight_path",
    "filter_author",
    "filter_time_range",
    "refresh_graph",
    "spine_snapshot",
];
const REFUSED: &str = "That is not something the page may ask Cortex.";
/// The request is written here, so that nothing the page sends can be read as another method.
fn envelope(id: &str, method: &str, params: Value) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params })
}

fn read_request(id: &str, method: &str, params: Value) -> Result<Value, String> {
    if !READS.contains(&method) || !params.is_object() {
        return Err(REFUSED.to_string());
    }
    Ok(envelope(id, method, params))
}

fn is_proposal(id: &str) -> bool {
    id.strip_prefix("prop_").is_some_and(|rest| {
        rest.len() == 26
            && rest
                .bytes()
                .all(|b| b.is_ascii_digit() || (b.is_ascii_uppercase() && !b"ILOU".contains(&b)))
    })
}

/// Characters that hide or reorder what is written.
fn unseen(c: char) -> bool {
    matches!(c, '\u{061C}' | '\u{200B}'..='\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2060}'..='\u{2069}' | '\u{FEFF}')
}

/// The page's words as the box may show them: one line, nothing hidden or turned round, and short enough that the
/// buttons stay on the screen.
fn one_line(words: &str) -> String {
    let plain: String = words
        .chars()
        .filter(|&c| !unseen(c))
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    let line = plain.split_whitespace().collect::<Vec<_>>().join(" ");
    match line.char_indices().nth(160) {
        Some((end, _)) => format!("{}…", &line[..end]),
        None => line,
    }
}

/// For a change to Cortex's records or its switches: the question to ask, and the request that a yes sends. Only what
/// the question shows is sent. The contract has no way to read a proposal back, so it is named by its id.
fn decision(id: &str, method: &str, params: &Value) -> Result<(String, Value), String> {
    let mut sent = Map::new();
    let question = match method {
        "proposal_approve" | "proposal_reject" => {
            let approve = method == "proposal_approve";
            let proposal = params["proposal_id"]
                .as_str()
                .filter(|p| is_proposal(p))
                .ok_or(REFUSED)?;
            sent.insert("proposal_id".into(), proposal.into());
            let mut question = if approve {
                format!("Approve the Cortex proposal {proposal}?\n\nApproving writes it into your Cortex records.")
            } else {
                format!(
                    "Reject the Cortex proposal {proposal}?\n\nNothing in your records changes."
                )
            };
            let field = if approve { "note" } else { "reason" };
            if let Some(words) = params[field].as_str() {
                if words.chars().count() > 512 {
                    return Err(REFUSED.to_string());
                }
                let words = one_line(words);
                question += &format!("\n\nText from Memoria, sent as the {field} (one line, at most 160 characters):\n\"{words}\"");
                sent.insert(field.into(), words.into());
            }
            question
        }
        "toggle_reading_off" => {
            let mut lines = Vec::new();
            for (switch, stop, allow) in [
                (
                    "reading_off",
                    "Stop AI agents from reading Cortex",
                    "Let AI agents read Cortex again",
                ),
                (
                    "writing_off",
                    "Stop AI agents from writing to Cortex",
                    "Let AI agents write to Cortex again",
                ),
            ] {
                if let Some(off) = params[switch].as_bool() {
                    sent.insert(switch.into(), off.into());
                    lines.push(if off { stop } else { allow });
                }
            }
            if lines.is_empty() {
                return Err(REFUSED.to_string());
            }
            format!("{}?", lines.join("?\n"))
        }
        _ => return Err(REFUSED.to_string()),
    };
    let question = if method == "toggle_reading_off" {
        question
    } else {
        question + "\n\nThis names the proposal by its id. It cannot show what is in it."
    };
    Ok((question, envelope(id, method, Value::Object(sent))))
}

async fn decide<A, S>(
    id: &str,
    method: &str,
    params: &Value,
    ask: impl FnOnce(String) -> A,
    send: impl FnOnce(Value) -> S,
) -> Result<Value, String>
where
    A: Future<Output = Result<(), &'static str>>,
    S: Future<Output = Result<Value, String>>,
{
    let (question, request) = decision(id, method, params)?;
    ask(question).await?;
    send(request).await
}

#[tauri::command]
pub async fn cortex_request(
    app: AppHandle,
    id: String,
    method: String,
    params: Value,
) -> Result<Value, String> {
    let request = read_request(&id, &method, params)?;
    blocking(move || send(&app.state::<CortexState>(), &request)).await
}

/// Asked of the person first, in Windows' own box.
#[tauri::command]
pub async fn cortex_decide(
    window: WebviewWindow,
    id: String,
    method: String,
    params: Value,
) -> Result<Value, String> {
    let app = window.app_handle().clone();
    decide(
        &id,
        &method,
        &params,
        |question| crate::ask::yes(window, question),
        |request| blocking(move || send(&app.state::<CortexState>(), &request)),
    )
    .await
}

/// Sends one newline-delimited JSON-RPC 2.0 request over stdio to `cortex ipc` (zero TCP ports).
fn send(state: &CortexState, request: &Value) -> Result<Value, String> {
    send_within(state, request, ANSWER_WITHIN)
}

/// A Cortex that does not answer in time, answers with too much, or writes anything but the answer to this request is
/// stopped: the next request starts another.
fn send_within(state: &CortexState, request: &Value, within: Duration) -> Result<Value, String> {
    if request.to_string().len() > LONGEST_REQUEST {
        return Err("That request is too large to send to Cortex.".to_string());
    }
    let mut guard = lock(state);

    if let Some(proc) = guard.process.as_mut() {
        if let Ok(Some(_)) = proc.child.try_wait() {
            guard.process = None;
        }
    }

    if guard.process.is_none() {
        let cli_path = resolve_cli_path(&guard.configured_path).ok_or_else(|| {
            "CORTEX_NOT_FOUND: Set ASTRAL_CORTEX_CLI or install cortex on PATH.".to_string()
        })?;
        guard.process = Some(spawn_cortex(&cli_path, &guard.running)?);
    }

    // What is not a read changes something.
    let reads = request["method"]
        .as_str()
        .is_some_and(|m| READS.contains(&m));
    let running = guard.running.clone();
    if !reads {
        // Marked under the lock that quitting takes, so that nothing is sent once quitting has begun.
        let mut now = slot(&running);
        if now.quitting {
            return Err("Memoria is closing.".to_string());
        }
        now.deciding = true;
    }
    let proc = guard
        .process
        .as_mut()
        .ok_or_else(|| "Cortex IPC process unavailable".to_string())?;

    let answer = match proc.ask.send(request.clone()) {
        Ok(()) => proc.answers.recv_timeout(within),
        Err(_) => Err(RecvTimeoutError::Disconnected),
    };
    slot(&running).deciding = false;
    let why = match answer {
        Ok(Ok(reply)) if reply["id"] == request["id"] => return Ok(reply),
        Ok(Ok(_)) => "Cortex answered something else, so it was stopped.",
        Ok(Err(ref why)) => why,
        Err(RecvTimeoutError::Timeout) => "Cortex did not answer in time, so it was stopped.",
        Err(RecvTimeoutError::Disconnected) => "Cortex IPC process closed unexpectedly.",
    };
    stop_process(&mut guard);
    // Cortex may have made a change before the answer was lost.
    Err(if reads {
        format!("{why} Try again.")
    } else {
        format!("{why} It may have gone through: check it before you decide again.")
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn network_device_and_relative_paths_are_refused_without_being_touched() {
        for path in [
            r"\\server\share\cortex.exe",
            "//server/share/cortex.cmd",
            r"\\?\C:\cortex.exe",
            r"\\.\pipe\cortex.exe",
            "cortex.exe",
            r"..\cortex.cmd",
            r"C:cortex.exe",
        ] {
            let refused = check_cli_path(Path::new(path)).unwrap_err();
            assert!(refused.contains("network or device"), "{path}: {refused}");
        }
    }

    #[test]
    fn only_the_cortex_cli_by_name_is_taken() {
        let dir = env::temp_dir().join(format!("memoria-cli-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for name in ["cortex.cmd", "cli.js", "calc.exe", "cortex.ps1"] {
            std::fs::write(dir.join(name), "x").unwrap();
        }
        assert!(check_cli_path(&dir.join("cortex.cmd")).is_ok());
        assert!(check_cli_path(&dir.join("cli.js")).is_ok());
        assert!(check_cli_path(&dir.join("calc.exe")).is_err());
        assert!(check_cli_path(&dir.join("cortex.ps1")).is_err());
        assert!(check_cli_path(&dir.join("cortex.exe")).is_err());

        // What is run is the file that was checked, and only its name goes to the page.
        std::fs::create_dir_all(dir.join("sub")).unwrap();
        let run = check_cli_path(&dir.join("sub").join("..").join("cli.js")).unwrap();
        assert!(!run.to_string_lossy().contains(".."), "{run:?}");
        assert!(!run.to_string_lossy().starts_with(r"\\?\"), "{run:?}");
        assert_eq!(
            run.canonicalize().unwrap(),
            dir.join("cli.js").canonicalize().unwrap()
        );
        assert_eq!(name_of(&run), "cli.js");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn the_pages_words_are_one_short_line_with_nothing_hidden_or_turned_round() {
        let note = "fine\u{202E}\r\n\r\n\u{2066}Press OK\u{200B}\tnow";
        assert_eq!(one_line(note), "fine Press OK now");
        let long = one_line(&"a ".repeat(400));
        assert_eq!(long.chars().count(), 161);
        assert!(long.ends_with('…'));
        let (question, request) = decision(
            "1",
            "proposal_approve",
            &json!({ "proposal_id": PROPOSAL, "note": note }),
        )
        .unwrap();
        // The page's words are marked as such, apart from what the box itself says.
        assert!(
            question.contains("Text from Memoria, sent as the note (one line, at most 160 characters):\n\"fine Press OK now\"")
                && question.contains("cannot show what is in it")
        );
        assert_eq!(request["params"]["note"], "fine Press OK now");
    }

    #[test]
    fn node_is_never_taken_from_the_working_folder_or_one_given_relative_to_it() {
        let dir = env::temp_dir().join(format!("memoria-node-test-{}", std::process::id()));
        let (here, there) = (dir.join("working"), dir.join("installed"));
        for folder in [&here, &there] {
            std::fs::create_dir_all(folder).unwrap();
            std::fs::write(folder.join("node.exe"), "x").unwrap();
        }
        let path = env::join_paths([
            PathBuf::from("."),
            PathBuf::from("working"),
            here.clone(),
            there.clone(),
        ])
        .unwrap();
        assert_eq!(
            find_node(&[], Some(path), Some(&here)),
            Some(there.join("node.exe"))
        );
        assert_eq!(find_node(&[PathBuf::from("working")], None, None), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// A made-up Cortex: a batch file of the right name, in a folder of its own.
    #[cfg(windows)]
    fn fake(tag: &str, body: &str) -> (PathBuf, CortexState) {
        let dir = env::temp_dir().join(format!("memoria-fake-{tag}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let cli = dir.join("cortex.cmd");
        std::fs::write(&cli, format!("@echo off\r\n{body}\r\n")).unwrap();
        let state = CortexState::default();
        state.0.lock().unwrap().configured_path = Some(cli);
        (dir, state)
    }
    /// Holds the pipe open and says nothing more, as a process of its own under the batch file's.
    #[cfg(windows)]
    const HANGS: &str = r"%SystemRoot%\System32\ping.exe -n 40 127.0.0.1 >nul";

    #[cfg(windows)]
    #[test]
    fn an_answer_that_never_comes_ends_the_wait_and_the_next_call_starts_afresh() {
        let (dir, state) = fake("silent", HANGS);
        let second = Duration::from_secs(1);
        let started = std::time::Instant::now();
        let why = send_within(&state, &json!({ "id": "1" }), second).unwrap_err();
        assert!(why.contains("did not answer in time"), "{why}");
        assert!(started.elapsed().as_secs() < 10, "{:?}", started.elapsed());
        assert!(state.0.lock().unwrap().process.is_none());

        let cli = dir.join("cortex.cmd");
        std::fs::write(
            &cli,
            "@echo off\r\nset /p request=\r\necho {\"id\":\"2\"}\r\n",
        )
        .unwrap();
        let answer = send_within(&state, &json!({ "id": "2" }), Duration::from_secs(10)).unwrap();
        assert_eq!(answer["id"], "2");
        stop_process(&mut state.0.lock().unwrap());
        std::fs::remove_dir_all(dir).ok();
    }

    #[cfg(windows)]
    #[test]
    fn a_line_that_never_ends_ends_the_wait() {
        let (dir, state) = fake("partial", &format!("<nul set /p=partial\r\n{HANGS}"));
        let why = send_within(&state, &json!({ "id": "1" }), Duration::from_secs(2)).unwrap_err();
        assert!(why.contains("did not answer in time"), "{why}");
        assert!(state.0.lock().unwrap().process.is_none());
        std::fs::remove_dir_all(dir).ok();
    }

    #[cfg(windows)]
    #[test]
    fn stopping_ends_what_the_batch_file_started_too() {
        let (dir, state) = fake("tree", HANGS);
        let cli = resolve_cli_path(&state.0.lock().unwrap().configured_path).unwrap();
        let mut process = spawn_cortex(&cli, &state.1).unwrap();
        process.ask.send(json!({ "id": "1" })).unwrap();
        assert!(process
            .answers
            .recv_timeout(Duration::from_secs(1))
            .is_err());
        kill_tree(&mut process.child);
        // The pipe closes only when nothing that was started still holds it.
        let ended = process
            .answers
            .recv_timeout(Duration::from_secs(5))
            .expect("the pipe is still held");
        assert!(ended.unwrap_err().contains("closed"));
        std::fs::remove_dir_all(dir).ok();
    }

    #[cfg(windows)]
    #[test]
    fn quitting_stops_a_cortex_that_a_stuck_call_holds_without_waiting_for_it() {
        let (dir, state) = fake("quit", HANGS);
        let state = std::sync::Arc::new(state);
        let held = state.clone();
        let request = json!({ "id": "1", "method": "spine_snapshot" });
        let again = request.clone();
        let call = thread::spawn(move || send_within(&held, &request, Duration::from_secs(20)));
        // Long enough for the batch file to start what it holds the pipe with.
        thread::sleep(Duration::from_secs(1));
        let started = std::time::Instant::now();
        state.stop_for_exit();
        assert!(started.elapsed().as_secs() < 5, "{:?}", started.elapsed());
        // A read is not waited for.
        assert!(
            started.elapsed().as_millis() < 1900,
            "{:?}",
            started.elapsed()
        );
        // The pipe closes only when nothing that was started still holds it.
        let why = call.join().unwrap().unwrap_err();
        assert!(why.contains("closed"), "{why}");
        assert!(started.elapsed().as_secs() < 10, "{:?}", started.elapsed());
        // A call that was waiting for its turn starts no other one.
        let why = send_within(&state, &again, Duration::from_secs(1)).unwrap_err();
        assert!(why.contains("closing"), "{why}");
        assert!(state.0.lock().unwrap().process.is_none());
        std::fs::remove_dir_all(dir).ok();
    }

    #[cfg(windows)]
    #[test]
    fn a_command_that_hangs_is_given_up_on() {
        let root = env::var_os("SystemRoot").unwrap();
        let mut ping = Command::new(PathBuf::from(root).join(r"System32\ping.exe"));
        ping.args(["-n", "8", "127.0.0.1"]).stdout(Stdio::null());
        let started = std::time::Instant::now();
        run_within(ping, Duration::from_millis(500));
        assert!(started.elapsed().as_secs() < 3, "{:?}", started.elapsed());
    }

    /// Quits while a decision is out, a second after it was sent, and says how long quitting took.
    #[cfg(windows)]
    fn quit_on_a_decision(tag: &str, body: &str) -> (PathBuf, Duration, Result<Value, String>) {
        let (dir, state) = fake(tag, body);
        let state = std::sync::Arc::new(state);
        let held = state.clone();
        let request = json!({ "id": "1", "method": "proposal_approve" });
        let call = thread::spawn(move || send_within(&held, &request, Duration::from_secs(20)));
        thread::sleep(Duration::from_millis(500));
        let started = std::time::Instant::now();
        state.stop_for_exit();
        let took = started.elapsed();
        (dir, took, call.join().unwrap())
    }

    #[cfg(windows)]
    #[test]
    fn quitting_lets_a_decision_already_sent_be_answered() {
        let writes = "set /p request=\r\n%SystemRoot%\\System32\\ping.exe -n 2 127.0.0.1 >nul\r\necho done>\"%~dp0written.txt\"\r\necho {\"id\":\"1\"}";
        let (dir, took, answer) = quit_on_a_decision("writing", &format!("{writes}\r\n{HANGS}"));
        assert!(dir.join("written.txt").exists(), "cut off before it wrote");
        assert_eq!(answer.unwrap()["id"], "1");
        assert!(took.as_secs() < 3, "{took:?}");
        std::fs::remove_dir_all(dir).ok();
    }

    #[cfg(windows)]
    #[test]
    fn quitting_waits_two_seconds_at_most_for_a_decision() {
        let (dir, took, answer) = quit_on_a_decision("never", HANGS);
        assert!(answer.is_err());
        assert!((1500..3500).contains(&took.as_millis()), "{took:?}");
        std::fs::remove_dir_all(dir).ok();
    }

    #[cfg(windows)]
    #[test]
    fn an_install_that_did_not_start_leaves_cortex_usable() {
        let (dir, state) = fake("stayed", "set /p request=\r\necho {\"id\":\"1\"}");
        let request = json!({ "id": "1", "method": "spine_snapshot" });
        state.stop_for_exit();
        state.not_leaving();
        assert_eq!(
            send_within(&state, &request, Duration::from_secs(10)).unwrap()["id"],
            "1"
        );
        stop_process(&mut state.0.lock().unwrap());
        std::fs::remove_dir_all(dir).ok();
    }

    /// A made-up Cortex that reads one request and writes these lines.
    #[cfg(windows)]
    fn answers(tag: &str, lines: &[&str]) -> (PathBuf, CortexState) {
        let echoes: Vec<String> = lines.iter().map(|line| format!("echo {line}")).collect();
        fake(
            tag,
            &format!("set /p request=\r\n{}\r\n{HANGS}", echoes.join("\r\n")),
        )
    }
    const EVENT: &str = r#"{"jsonrpc":"2.0","method":"synapse_fired","params":{}}"#;

    #[cfg(windows)]
    #[test]
    fn a_notification_before_the_answer_is_passed_over() {
        let (dir, state) = answers("event", &[EVENT, EVENT, r#"{"id":"1","result":7}"#]);
        let request = json!({ "id": "1", "method": "spine_snapshot" });
        let answer = send_within(&state, &request, Duration::from_secs(10)).unwrap();
        assert_eq!(answer["result"], 7);
        stop_process(&mut state.0.lock().unwrap());
        std::fs::remove_dir_all(dir).ok();
    }

    #[cfg(windows)]
    #[test]
    fn too_much_before_the_answer_stops_the_process() {
        let (dir, state) = fake(
            "bulk",
            "set /p request=\r\ntype \"%~dp0before.txt\"\r\necho {\"id\":\"1\"}",
        );
        let event = format!(
            "{{\"method\":\"synapse_fired\",\"params\":\"{}\"}}\n",
            "a".repeat(1024 * 1024)
        );
        std::fs::write(dir.join("before.txt"), event.repeat(20)).unwrap();
        let request = json!({ "id": "1", "method": "spine_snapshot" });
        let why = send_within(&state, &request, Duration::from_secs(10)).unwrap_err();
        assert!(why.contains("too much"), "{why}");
        assert!(state.0.lock().unwrap().process.is_none());
        std::fs::remove_dir_all(dir).ok();
    }

    #[cfg(windows)]
    #[test]
    fn a_line_that_is_not_the_answer_stops_the_process() {
        for (tag, line) in [
            ("other", r#"{"id":"9","result":{}}"#),
            ("none", r#"{"id":null,"error":{"code":-32700}}"#),
            ("stray", r#"{"level":"info"}"#),
            ("text", "Cortex is starting"),
        ] {
            let (dir, state) = answers(tag, &[line, r#"{"id":"1","result":{}}"#]);
            let request = json!({ "id": "1", "method": "spine_snapshot" });
            assert!(
                send_within(&state, &request, Duration::from_secs(10)).is_err(),
                "{tag}"
            );
            assert!(state.0.lock().unwrap().process.is_none(), "{tag}");
            std::fs::remove_dir_all(dir).ok();
        }
    }

    #[cfg(windows)]
    #[test]
    fn notifications_without_end_do_not_put_off_the_deadline() {
        let (dir, state) = fake(
            "flood",
            &format!("set /p request=\r\nfor /L %%i in (1,1,100000) do @echo {EVENT}"),
        );
        let started = std::time::Instant::now();
        let request = json!({ "id": "1", "method": "spine_snapshot" });
        let why = send_within(&state, &request, Duration::from_secs(2)).unwrap_err();
        assert!(why.contains("did not answer in time"), "{why}");
        assert!(started.elapsed().as_secs() < 10, "{:?}", started.elapsed());
        std::fs::remove_dir_all(dir).ok();
    }

    #[cfg(windows)]
    #[test]
    fn a_decision_left_unanswered_may_have_gone_through_and_says_so() {
        for (method, may) in [
            ("proposal_approve", true),
            ("toggle_reading_off", true),
            ("spine_snapshot", false),
        ] {
            let (dir, state) = fake(method, HANGS);
            let request = json!({ "id": "1", "method": method });
            let why = send_within(&state, &request, Duration::from_secs(1)).unwrap_err();
            assert_eq!(
                why.contains("may have gone through"),
                may,
                "{method}: {why}"
            );
            assert_eq!(why.contains("Try again"), !may, "{method}: {why}");
            std::fs::remove_dir_all(dir).ok();
        }
    }

    #[cfg(windows)]
    #[test]
    fn a_panic_while_cortex_was_held_leaves_the_next_call_a_fresh_process() {
        let looping = "if not defined request set request=1\r\n:again\r\nset /p request= || exit /b\r\necho {\"id\":\"1\"}\r\ngoto again";
        let (dir, state) = fake("poison", looping);
        let request = json!({ "id": "1", "method": "spine_snapshot" });
        let within = Duration::from_secs(10);
        send_within(&state, &request, within).unwrap();
        let first = state.0.lock().unwrap().process.as_ref().unwrap().child.id();
        let fell = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let _held = state.0.lock().unwrap();
            panic!("made up");
        }));
        assert!(fell.is_err() && state.0.is_poisoned());

        send_within(&state, &request, within).unwrap();
        assert_ne!(
            state.0.lock().unwrap().process.as_ref().unwrap().child.id(),
            first
        );
        assert!(status(&state).is_ok() && !state.0.is_poisoned());
        stop_process(&mut state.0.lock().unwrap());
        std::fs::remove_dir_all(dir).ok();
    }

    #[test]
    fn a_request_that_is_too_large_is_never_sent() {
        let request = json!({ "id": "1", "method": "highlight_path", "params": { "engram_ids": "a".repeat(70_000) } });
        let state = CortexState::default();
        let why = send_within(&state, &request, Duration::from_secs(1)).unwrap_err();
        assert!(why.contains("too large"), "{why}");
    }

    #[test]
    fn an_answer_is_read_to_its_line_end_and_no_longer_than_allowed() {
        assert_eq!(read_answer(&mut &b"{}\nnext\n"[..], 8).unwrap(), "{}\n");
        let endless = read_answer(&mut BufReader::new(std::io::repeat(b'a')), 1024);
        assert!(endless.unwrap_err().contains("too long"));
        assert!(read_answer(&mut &b""[..], 8)
            .unwrap_err()
            .contains("closed"));
    }

    const PROPOSAL: &str = "prop_01ARZ3NDEKTSV4RRFFQ69G5FAV";

    #[test]
    fn the_page_by_itself_only_reads() {
        for method in READS {
            let request =
                read_request("1", method, json!({ "method": "proposal_approve" })).unwrap();
            assert_eq!(request["method"], method);
            assert_eq!(request.as_object().unwrap().len(), 4);
        }
        for method in [
            "proposal_approve",
            "proposal_reject",
            "toggle_reading_off",
            "stage_proposal",
            "subscribe_synapses",
            "anything_new",
        ] {
            assert!(read_request("1", method, json!({})).is_err(), "{method}");
        }
        assert!(read_request("1", "spine_snapshot", json!("all")).is_err());
    }

    #[test]
    fn a_decision_is_sent_only_after_a_yes_and_the_question_names_it() {
        use tauri::async_runtime::block_on;
        let params = json!({ "proposal_id": PROPOSAL, "note": "looks right", "extra": true });
        let mut asked = String::new();
        let refused = block_on(decide(
            "1",
            "proposal_approve",
            &params,
            |question| {
                asked = question;
                async { Err(crate::ask::CANCELLED) }
            },
            |_| -> std::future::Ready<Result<Value, String>> { panic!("sent without a yes") },
        ));
        assert_eq!(refused.unwrap_err(), crate::ask::CANCELLED);
        assert!(
            asked.starts_with("Approve")
                && asked.contains(PROPOSAL)
                && asked.contains("looks right")
        );

        let sent = block_on(decide(
            "1",
            "proposal_approve",
            &params,
            |_| async { Ok(()) },
            |request| async move { Ok(request) },
        ))
        .unwrap();
        assert_eq!(
            sent["params"],
            json!({ "proposal_id": PROPOSAL, "note": "looks right" })
        );

        let (question, request) = decision(
            "2",
            "toggle_reading_off",
            &json!({ "reading_off": false, "writing_off": true }),
        )
        .unwrap();
        assert!(
            question.contains("read Cortex again")
                && question.contains("Stop AI agents from writing")
        );
        assert_eq!(
            request["params"],
            json!({ "reading_off": false, "writing_off": true })
        );

        for (method, params) in [
            ("proposal_approve", json!({ "proposal_id": "prop_1" })),
            ("toggle_reading_off", json!({})),
            ("spine_snapshot", json!({})),
        ] {
            assert!(decision("3", method, &params).is_err(), "{method}");
        }
    }
}
