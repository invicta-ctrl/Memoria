use serde::Serialize;
use serde_json::Value;
use std::env;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::Mutex;
use tauri::State;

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

/// Resolves the Cortex CLI entrypoint without hardcoded personal user paths.
fn resolve_cli_path(configured: &Option<PathBuf>) -> Option<PathBuf> {
    if let Some(p) = configured {
        if p.is_file() {
            return Some(p.clone());
        }
    }
    if let Ok(from_env) = env::var("ASTRAL_CORTEX_CLI") {
        let candidate = PathBuf::from(from_env.trim());
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    if let Ok(path_var) = env::var("PATH") {
        let names: &[&str] = if cfg!(windows) {
            &["cortex.cmd", "cortex.exe", "cortex"]
        } else {
            &["cortex"]
        };
        for dir in env::split_paths(&path_var) {
            for name in names {
                let candidate = dir.join(name);
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
    }
    None
}

fn is_allowed_cli_extension(path: &Path) -> bool {
    match path.extension().and_then(|e| e.to_str()).map(|s| s.to_ascii_lowercase()) {
        Some(ext) => matches!(ext.as_str(), "js" | "mjs" | "cjs" | "exe" | "cmd"),
        None => !cfg!(windows),
    }
}

fn spawn_cortex(cli_path: &Path) -> Result<CortexProcess, String> {
    if !cli_path.is_file() || !is_allowed_cli_extension(cli_path) {
        return Err("Cortex CLI path is invalid or unsupported".to_string());
    }

    let ext = cli_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    let mut cmd = if matches!(ext.as_str(), "js" | "mjs" | "cjs") {
        let mut c = Command::new("node");
        c.arg(cli_path).arg("ipc");
        c
    } else {
        let mut c = Command::new(cli_path);
        c.arg("ipc");
        c
    };

    cmd.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());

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

#[tauri::command]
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

#[tauri::command]
pub fn cortex_set_cli_path(path: String, state: State<'_, CortexState>) -> Result<CortexStatus, String> {
    let trimmed = path.trim();
    let mut guard = state.0.lock().map_err(|_| "Cortex state lock poisoned".to_string())?;
    stop_process(&mut guard);

    if trimmed.is_empty() {
        guard.configured_path = None;
    } else {
        let candidate = PathBuf::from(trimmed);
        if !candidate.is_file() || !is_allowed_cli_extension(&candidate) {
            return Err("Configured Cortex CLI path does not point to a valid CLI file".to_string());
        }
        guard.configured_path = Some(candidate);
    }

    let resolved = resolve_cli_path(&guard.configured_path);
    Ok(CortexStatus {
        available: resolved.is_some(),
        running: false,
        cli_path: resolved.map(|p| p.to_string_lossy().into_owned()),
        reason: None,
    })
}

/// Sends one newline-delimited JSON-RPC 2.0 request over stdio to `cortex ipc` (zero TCP ports).
#[tauri::command]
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
