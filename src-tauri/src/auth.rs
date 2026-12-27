use keyring::Entry;

const SERVICE: &str = "org.astral.memoria.desktop";
const ACCOUNT: &str = "session-token";

fn entry() -> Result<Entry, String> {
    Entry::new(SERVICE, ACCOUNT).map_err(|e| format!("Credential Manager unavailable: {e}"))
}

#[tauri::command]
pub fn auth_get_token() -> Result<Option<String>, String> {
    let e = entry()?;
    match e.get_password() {
        Ok(token) if !token.trim().is_empty() => Ok(Some(token)),
        Ok(_) => Ok(None),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(err) => Err(format!("Failed to read session token: {err}")),
    }
}

#[tauri::command]
pub fn auth_set_token(token: String) -> Result<(), String> {
    let trimmed = token.trim();
    if trimmed.is_empty() {
        return Err("Session token must not be empty".to_string());
    }
    entry()?
        .set_password(trimmed)
        .map_err(|e| format!("Failed to save session token: {e}"))
}

#[tauri::command]
pub fn auth_clear_token() -> Result<(), String> {
    let e = entry()?;
    match e.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(err) => Err(format!("Failed to clear session token: {err}")),
    }
}
