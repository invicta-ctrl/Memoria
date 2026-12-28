use serde::Serialize;
use serde_json::Value;
use std::env;
use std::io::{BufRead, BufReader, Write};
use std::path::{Component, Path, PathBuf, Prefix};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::Mutex;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

struct CortexProcess {
    child: Child,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
    cli_path: PathBuf,
}

#[derive(Default)]
pub struct CortexBridgeState {
    configured_path: Option<PathBuf>,
    process: Option<CortexProcess>,
}

pub struct CortexState(pub Mutex<CortexBridgeState>);

impl Default for CortexState {
    fn default() -> Self {
        Self(Mutex::new(CortexBridgeState::default()))
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CortexStatus {
    pub available: bool,
    pub running: bool,
    pub cli_path: Option<String>,
    pub reason: Option<String>,
}

/// The only file names a Cortex CLI goes by (the contract runs `node .../cli.js ipc` or `cortex ipc`).
const CLI_NAMES: [&str; 3] = ["cortex.exe", "cortex.cmd", "cli.js"];

/// A path is used only when it is a file of the right name on a drive of this PC. Network shares and device
/// paths are refused before anything touches them; a mapped drive or a link to one is refused once resolved.
fn check_cli_path(path: &Path) -> Result<PathBuf, String> {
    let text = path.to_str().ok_or("That path could not be read.")?.as_bytes();
    if !(text.len() > 3 && text[0].is_ascii_alphabetic() && text[1] == b':' && matches!(text[2], b'\\' | b'/')) {
        return Err("Choose a file on a drive of this PC, not a network or device path.".to_string());
    }
    let named = |p: &Path| p.file_name().and_then(|n| n.to_str()).is_some_and(|n| CLI_NAMES.iter().any(|w| n.eq_ignore_ascii_case(w)));
    let real = path.canonicalize().map_err(|_| "That file is not there.".to_string())?;
    let local = matches!(real.components().next(), Some(Component::Prefix(p)) if matches!(p.kind(), Prefix::VerbatimDisk(_) | Prefix::Disk(_)));
    if !local {
        return Err("Choose a file on a drive of this PC, not a network or device path.".to_string());
    }
    if !named(path) || !named(&real) || !real.is_file() {
        return Err("That is not the Cortex CLI. It is cortex.exe, cortex.cmd or cli.js.".to_string());
    }
    Ok(path.to_path_buf())
}

/// The file the person chose, then ASTRAL_CORTEX_CLI, then PATH. The page names none of them.
fn resolve_cli_path(configured: &Option<PathBuf>) -> Option<PathBuf> {
    let from_env = env::var("ASTRAL_CORTEX_CLI").ok().map(|p| PathBuf::from(p.trim()));
    let on_path = env::var_os("PATH")
        .into_iter()
        .flat_map(|dirs| env::split_paths(&dirs).collect::<Vec<_>>())
        .flat_map(|dir| [dir.join("cortex.cmd"), dir.join("cortex.exe")]);
    configured.clone().into_iter().chain(from_env).chain(on_path).find_map(|p| check_cli_path(&p).ok())
}

fn spawn_cortex(cli_path: &Path) -> Result<CortexProcess, String> {
    let is_script = cli_path.extension().is_some_and(|e| e.eq_ignore_ascii_case("js"));
    let mut cmd = if is_script {
        let mut c = Command::new("node");
        c.arg(cli_path);
        c
    } else {
        Command::new(cli_path)
    };
    // The one argument is fixed; nothing the page sends reaches a command line.
    cmd.arg("ipc").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());

    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to spawn Cortex IPC process: {e}"))?;

    let stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Failed to attach Cortex IPC stdin".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Failed to attach Cortex IPC stdout".to_string())?;

    Ok(CortexProcess {
        child,
        stdin,
        stdout: BufReader::new(stdout),
        cli_path: cli_path.to_path_buf(),
    })
}

fn stop_process(state: &mut CortexBridgeState) {
    if let Some(mut proc) = state.process.take() {
        let _ = proc.child.kill();
        let _ = proc.child.wait();
    }
}

#[tauri::command(async)]
pub fn cortex_status(state: State<'_, CortexState>) -> Result<CortexStatus, String> {
    let mut guard = state.0.lock().map_err(|_| "Cortex state lock poisoned".to_string())?;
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
            cli_path: Some(path.to_string_lossy().into_owned()),
            reason: None,
        },
        None => CortexStatus {
            available: false,
            running: false,
            cli_path: None,
            reason: Some("Cortex CLI not found. Set ASTRAL_CORTEX_CLI or install cortex on PATH.".to_string()),
        },
    })
}

/// The person picks the file in Windows' own dialog. The page can only ask for the dialog.
#[tauri::command(async)]
pub fn cortex_choose_cli(app: AppHandle, state: State<'_, CortexState>) -> Result<CortexStatus, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("Choose the Cortex CLI (cortex.exe, cortex.cmd or cli.js)")
        .add_filter("Cortex CLI", &["exe", "cmd", "js"])
        .blocking_pick_file();
    let chosen = match picked {
        Some(file) => Some(check_cli_path(&file.into_path().map_err(|e| e.to_string())?)?),
        None => None,
    };
    let mut guard = state.0.lock().map_err(|_| "Cortex state lock poisoned".to_string())?;
    if chosen.is_some() {
        stop_process(&mut guard);
        guard.configured_path = chosen;
    }
    let resolved = resolve_cli_path(&guard.configured_path);
    Ok(CortexStatus {
        available: resolved.is_some(),
        running: guard.process.is_some(),
        cli_path: resolved.map(|p| p.to_string_lossy().into_owned()),
        reason: None,
    })
}

/// Sends one newline-delimited JSON-RPC 2.0 request over stdio to `cortex ipc` (zero TCP ports).
#[tauri::command(async)]
pub fn cortex_request(request: Value, state: State<'_, CortexState>) -> Result<Value, String> {
    let mut guard = state.0.lock().map_err(|_| "Cortex state lock poisoned".to_string())?;

    if let Some(proc) = guard.process.as_mut() {
        if let Ok(Some(_)) = proc.child.try_wait() {
            guard.process = None;
        }
    }

    if guard.process.is_none() {
        let cli_path = resolve_cli_path(&guard.configured_path).ok_or_else(|| {
            "CORTEX_NOT_FOUND: Set ASTRAL_CORTEX_CLI or install cortex on PATH.".to_string()
        })?;
        guard.process = Some(spawn_cortex(&cli_path)?);
    }

    let proc = guard.process.as_mut().ok_or_else(|| "Cortex IPC process unavailable".to_string())?;
    let serialized = serde_json::to_string(&request).map_err(|e| format!("Invalid IPC request: {e}"))?;

    if let Err(err) = writeln!(proc.stdin, "{serialized}").and_then(|_| proc.stdin.flush()) {
        stop_process(&mut guard);
        return Err(format!("Failed writing to Cortex IPC stdio: {err}"));
    }

    let mut line = String::new();
    match proc.stdout.read_line(&mut line) {
        Ok(0) => {
            stop_process(&mut guard);
            Err("Cortex IPC process closed stdout unexpectedly".to_string())
        }
        Ok(_) => serde_json::from_str::<Value>(line.trim())
            .map_err(|e| format!("Invalid JSON-RPC response from Cortex IPC: {e}")),
        Err(err) => {
            stop_process(&mut guard);
            Err(format!("Failed reading from Cortex IPC stdio: {err}"))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn network_device_and_relative_paths_are_refused_without_being_touched() {
        for path in [r"\\server\share\cortex.exe", "//server/share/cortex.cmd", r"\\?\C:\cortex.exe", r"\\.\pipe\cortex.exe", "cortex.exe", r"..\cortex.cmd", r"C:cortex.exe"] {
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
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
