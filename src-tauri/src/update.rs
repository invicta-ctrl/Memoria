//! The updater, driven from here so that the token stays out of the page. The plugin checks every installer's
//! signature against the public key in tauri.conf.json before it runs it.

use std::sync::Mutex;

use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, State};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::net::{server, Api};

#[derive(Default)]
pub struct Pending(Mutex<Option<Update>>);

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
pub async fn update_check(app: AppHandle, api: State<'_, Api>, pending: State<'_, Pending>) -> Result<Option<Found>, String> {
    let Some(token) = api.vault.get() else { return Ok(None) };
    let home = server();
    let endpoint = home
        .join("/api/desktop/update/{{target}}/{{arch}}/{{current_version}}")
        .map_err(|e| e.to_string())?;
    // Joining writes the braces as %7B and %7D, which the plugin also fills in.
    let update = app
        .updater_builder()
        .endpoints(vec![endpoint])
        .and_then(|builder| builder.header("Authorization", format!("Bearer {token}")))
        .and_then(|builder| builder.build())
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    let Some(update) = update else { return Ok(None) };
    // The download carries the token too, so it may only come from the same server.
    if update.download_url.origin() != home.origin() {
        return Err("The update points somewhere else.".to_string());
    }
    let found = Found { version: update.version.clone(), body: update.body.clone() };
    *pending.0.lock().map_err(|_| "Updater state lock poisoned".to_string())? = Some(update);
    Ok(Some(found))
}

#[tauri::command]
pub async fn update_install(app: AppHandle, pending: State<'_, Pending>, on_event: Channel<Progress>) -> Result<(), String> {
    let update = pending.0.lock().map_err(|_| "Updater state lock poisoned".to_string())?.clone();
    let Some(update) = update else { return Err("There is no update to install.".to_string()) };
    let mut started = false;
    update
        .download_and_install(
            |chunk_length, total| {
                if !started {
                    started = true;
                    let _ = on_event.send(Progress::Started { content_length: total.unwrap_or(0) });
                }
                let _ = on_event.send(Progress::Progress { chunk_length });
            },
            || {
                let _ = on_event.send(Progress::Finished);
            },
        )
        .await
        .map_err(|e| e.to_string())?;
    app.restart()
}
