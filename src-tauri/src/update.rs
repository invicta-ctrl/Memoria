//! The updater, driven from here so that the token stays out of the page. The plugin checks every installer's
//! signature against the public key in tauri.conf.json before it runs it.

use std::future::Future;
use std::sync::Mutex;

use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State, WebviewWindow};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::cortex::CortexState;
use crate::net::{server, Api};

/// The update the last check found, until it is installed, the sign-in ends or a later check finds none.
pub struct Pending<T = Update>(Mutex<Option<T>>);

impl<T> Default for Pending<T> {
    fn default() -> Self {
        Self(Mutex::new(None))
    }
}

impl<T: Clone> Pending<T> {
    pub fn keep(&self, found: Option<T>) {
        if let Ok(mut held) = self.0.lock() {
            *held = found;
        }
    }

    #[cfg(test)]
    pub fn shown_for_test(&self) -> Option<T> {
        self.0.lock().unwrap().clone()
    }

    /// The held update, only when it is the version the person was shown.
    fn shown(&self, version: &str, version_of: impl Fn(&T) -> &str) -> Result<T, String> {
        let held = self
            .0
            .lock()
            .map_err(|_| "Updater state lock poisoned".to_string())?;
        match held.as_ref() {
            Some(update) if version_of(update) == version => Ok(update.clone()),
            Some(_) => Err("That is no longer the newest version. Check again.".to_string()),
            None => Err("There is no update to install.".to_string()),
        }
    }
}

#[derive(Serialize)]
pub struct Found {
    version: String,
    body: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(tag = "event", content = "data", rename_all_fields = "camelCase")]
#[allow(clippy::enum_variant_names)] // the names the updater's events go by
pub enum Progress {
    Started { content_length: u64 },
    Progress { chunk_length: usize },
    Finished,
}

#[tauri::command]
pub async fn update_check(
    app: AppHandle,
    api: State<'_, Api>,
    pending: State<'_, Pending>,
) -> Result<Option<Found>, String> {
    let Some(token) = api.vault.get() else {
        pending.keep(None);
        return Ok(None);
    };
    let home = server();
    let endpoint = home
        .join("/api/desktop/update/{{target}}/{{arch}}/{{current_version}}")
        .map_err(|e| e.to_string())?;
    // Joining writes the braces as %7B and %7D, which the plugin also fills in.
    let leaving = app.clone();
    let update = app
        .updater_builder()
        // Installing ends the process from inside the plugin, with no RunEvent::Exit. This replaces the plugin's own
        // hook, so it does that one's work too.
        .on_before_exit(move || {
            leaving.state::<CortexState>().stop_for_exit();
            leaving.cleanup_before_exit();
        })
        .endpoints(vec![endpoint])
        .and_then(|builder| builder.header("Authorization", format!("Bearer {token}")))
        .and_then(|builder| builder.build())
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    let Some(update) = update else {
        pending.keep(None);
        return Ok(None);
    };
    // The download carries the token too, so it may only come from the same server.
    if update.download_url.origin() != home.origin() {
        pending.keep(None);
        return Err("The update points somewhere else.".to_string());
    }
    let found = Found {
        version: update.version.clone(),
        body: update.body.clone(),
    };
    pending.keep(Some(update));
    Ok(Some(found))
}

/// Nothing is downloaded until the person has said yes to this version, in a box the page cannot answer. The page's
/// banner only brings the question up.
async fn install_if_agreed<A, F>(
    version: &str,
    ask: impl FnOnce(String) -> A,
    download: impl FnOnce() -> F,
) -> Result<(), String>
where
    A: Future<Output = Result<(), &'static str>>,
    F: Future<Output = Result<(), String>>,
{
    let question =
        format!("Download and install Memoria {version}?\n\nThe app closes and opens again.");
    ask(question).await?;
    download().await
}

#[tauri::command]
pub async fn update_install(
    app: AppHandle,
    window: WebviewWindow,
    pending: State<'_, Pending>,
    version: String,
    on_event: Channel<Progress>,
) -> Result<(), String> {
    let update = pending.shown(&version, |update| update.version.as_str())?;
    let staying = app.clone();
    install_if_agreed(
        &version,
        |question| crate::ask::yes(window, question),
        move || async move {
            let mut started = false;
            update
                .download_and_install(
                    |chunk_length, total| {
                        if !started {
                            started = true;
                            let _ = on_event.send(Progress::Started {
                                content_length: total.unwrap_or(0),
                            });
                        }
                        let _ = on_event.send(Progress::Progress { chunk_length });
                    },
                    || {
                        let _ = on_event.send(Progress::Finished);
                    },
                )
                .await
                .map_err(|e| {
                    // The plugin runs the before-exit hook and then starts the installer: when that start fails, the
                    // app stays open.
                    staying.state::<CortexState>().not_leaving();
                    e.to_string()
                })
        },
    )
    .await?;
    app.restart()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nothing_downloads_without_a_yes_to_the_version_named() {
        let mut downloads = 0;
        let mut asked = String::new();
        let refused = tauri::async_runtime::block_on(install_if_agreed(
            "0.2.0",
            |question| {
                asked = question;
                async { Err(crate::ask::CANCELLED) }
            },
            || {
                downloads += 1;
                async { Ok(()) }
            },
        ));
        assert_eq!(refused.unwrap_err(), "CANCELLED");
        assert!(asked.contains("Memoria 0.2.0"));
        assert_eq!(downloads, 0);

        tauri::async_runtime::block_on(install_if_agreed(
            "0.2.0",
            |_| async { Ok(()) },
            || {
                downloads += 1;
                async { Ok(()) }
            },
        ))
        .unwrap();
        assert_eq!(downloads, 1);
    }

    #[test]
    fn only_the_version_that_was_shown_is_installed_and_a_cleared_one_never() {
        let pending = Pending::<String>::default();
        let version_of = String::as_str;
        pending.keep(Some("0.3.0".to_string()));
        assert_eq!(pending.shown("0.3.0", version_of).unwrap(), "0.3.0");
        assert!(pending
            .shown("0.2.0", version_of)
            .unwrap_err()
            .contains("newest"));
        pending.keep(None);
        assert!(pending.shown("0.3.0", version_of).is_err());
    }
}
