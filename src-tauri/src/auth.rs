//! Where the session token rests. No command gives it to the page.

use keyring::Entry;

pub trait Vault: Send + Sync {
    fn get(&self) -> Option<String>;
    fn set(&self, token: &str) -> Result<(), String>;
    fn clear(&self) -> Result<(), String>;
}

/// Windows Credential Manager. The service carries the app's identifier, so a development build under another
/// identifier never touches the real sign-in.
pub struct CredentialManager(pub String);

impl CredentialManager {
    fn entry(&self) -> Result<Entry, String> {
        Entry::new(&self.0, "session-token")
            .map_err(|e| format!("Credential Manager unavailable: {e}"))
    }
}

impl Vault for CredentialManager {
    fn get(&self) -> Option<String> {
        self.entry()
            .ok()?
            .get_password()
            .ok()
            .filter(|token| crate::net::is_token(token))
    }

    fn set(&self, token: &str) -> Result<(), String> {
        self.entry()?
            .set_password(token)
            .map_err(|e| format!("Failed to save the sign-in: {e}"))
    }

    fn clear(&self) -> Result<(), String> {
        match self.entry()?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(format!("Failed to clear the sign-in: {e}")),
        }
    }
}

#[cfg(test)]
pub mod tests {
    use super::Vault;
    use std::sync::Mutex;

    pub struct Memory(pub Mutex<Option<String>>);

    impl Vault for Memory {
        fn get(&self) -> Option<String> {
            self.0.lock().unwrap().clone()
        }
        fn set(&self, token: &str) -> Result<(), String> {
            *self.0.lock().unwrap() = Some(token.to_string());
            Ok(())
        }
        fn clear(&self) -> Result<(), String> {
            *self.0.lock().unwrap() = None;
            Ok(())
        }
    }
}
