mod auth;
mod cortex;
mod net;
mod update;

use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, State, Wry};

struct TrayStatusState(Mutex<Option<MenuItem<Wry>>>);

#[tauri::command]
fn set_tray_status(label: String, state: State<'_, TrayStatusState>) -> Result<(), String> {
    let trimmed = label.trim();
    if trimmed.is_empty() || trimmed.len() > 80 {
        return Err("Invalid tray status label".to_string());
    }
    let guard = state.0.lock().map_err(|_| "Tray state lock poisoned".to_string())?;
    if let Some(item) = guard.as_ref() {
        item.set_text(trimmed)
            .map_err(|e| format!("Failed to update tray status: {e}"))?;
    }
    Ok(())
}

fn toggle_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let visible = window.is_visible().unwrap_or(true);
        if visible {
            let _ = window.hide();
        } else {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        // The page's requests to /api, and nothing else, go through Rust.
        .plugin(tauri::plugin::Builder::<Wry>::new("memoria-api").js_init_script(include_str!("bridge.js").to_string()).build())
        .manage(update::Pending::default())
        .manage(cortex::CortexState::default())
        .manage(TrayStatusState(Mutex::new(None)))
        .setup(|app| {
            let service = format!("{}.desktop", app.config().identifier);
            let vault = auth::CredentialManager(service);
            // The window is made here, so that a PC with no sign-in opens on the sign-in page, as the server does it on the web.
            let mut window = app.config().app.windows.first().cloned().ok_or("no window in tauri.conf.json")?;
            if auth::Vault::get(&vault).is_none() {
                window.url = tauri::WebviewUrl::App("signin.html".into());
            }
            app.manage(net::Api::new(net::server(), Box::new(vault)));
            tauri::WebviewWindowBuilder::from_config(app.handle(), &window)?.build()?;

            let status_item = MenuItem::with_id(app, "status", "PC: Checking...", false, None::<&str>)?;
            let toggle_item = MenuItem::with_id(app, "toggle", "Show / Hide Memoria", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Memoria", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&status_item, &toggle_item, &quit_item])?;

            if let Ok(mut guard) = app.state::<TrayStatusState>().0.lock() {
                *guard = Some(status_item);
            }

            let mut tray = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Memoria Desktop")
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "toggle" => toggle_main_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray = tray.icon(icon);
            }

            tray.build(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            net::api_request,
            update::update_check,
            update::update_install,
            cortex::cortex_status,
            cortex::cortex_choose_cli,
            cortex::cortex_request,
            set_tray_status,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Memoria desktop shell");
}
