mod ask;
mod auth;
mod cortex;
mod hotkey;
mod net;
mod shell;
mod update;

use std::sync::Mutex;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, State, Wry};
use tauri_plugin_global_shortcut::ShortcutState;

struct TrayStatusState(Mutex<Option<MenuItem<Wry>>>);

#[tauri::command]
fn set_tray_status(label: String, state: State<'_, TrayStatusState>) -> Result<(), String> {
    let trimmed = label.trim();
    if trimmed.is_empty() || trimmed.len() > 80 {
        return Err("Invalid tray status label".to_string());
    }
    let guard = state
        .0
        .lock()
        .map_err(|_| "Tray state lock poisoned".to_string())?;
    if let Some(item) = guard.as_ref() {
        item.set_text(trimmed)
            .map_err(|e| format!("Failed to update tray status: {e}"))?;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        // Only quick capture is ever registered, so any press of a registered key is it.
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, event| {
                    if event.state == ShortcutState::Pressed {
                        shell::capture(app);
                    }
                })
                .build(),
        )
        // The page's requests to /api, and nothing else, go through Rust.
        .plugin(
            tauri::plugin::Builder::<Wry>::new("memoria-api")
                .js_init_script(include_str!("bridge.js").to_string())
                .build(),
        )
        .manage(<update::Pending>::default())
        .manage(cortex::CortexState::default())
        .manage(TrayStatusState(Mutex::new(None)))
        .setup(|app| {
            let service = format!("{}.desktop", app.config().identifier);
            let vault = auth::CredentialManager(service);
            // The window is made here, so that a PC with no sign-in opens on the sign-in page, as the server does it on the web.
            let mut window = app
                .config()
                .app
                .windows
                .first()
                .cloned()
                .ok_or("no window in tauri.conf.json")?;
            if auth::Vault::get(&vault).is_none() {
                window.url = tauri::WebviewUrl::App("signin.html".into());
            }
            app.manage(net::Api::new(net::server(), Box::new(vault)));
            tauri::WebviewWindowBuilder::from_config(app.handle(), &window)?.build()?;

            let status_item =
                MenuItem::with_id(app, "status", "PC: Checking...", false, None::<&str>)?;
            let toggle_item =
                MenuItem::with_id(app, "toggle", "Show / Hide Memoria", true, None::<&str>)?;
            let monitor_item = CheckMenuItem::with_id(
                app,
                "monitor",
                "Monitor mode (Esc leaves)",
                true,
                false,
                None::<&str>,
            )?;
            // The ids are "key:" and the choice's place in the list.
            let keys = hotkey::CHOICES
                .iter()
                .enumerate()
                .map(|(i, one)| {
                    CheckMenuItem::with_id(
                        app,
                        format!("key:{i}"),
                        if one.is_empty() { "Off" } else { one },
                        true,
                        false,
                        None::<&str>,
                    )
                })
                .collect::<Result<Vec<_>, _>>()?;
            let key_menu = Submenu::new(app, "Quick capture key", true)?;
            for item in &keys {
                key_menu.append(item)?;
            }
            let quit_item = MenuItem::with_id(app, "quit", "Quit Memoria", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[
                    &status_item,
                    &toggle_item,
                    &monitor_item,
                    &key_menu,
                    &quit_item,
                ],
            )?;
            app.manage(shell::MonitorItem(monitor_item));
            app.manage(hotkey::Menu {
                submenu: key_menu,
                items: keys,
            });
            hotkey::apply(app.handle(), hotkey::saved(app.handle()));

            if let Ok(mut guard) = app.state::<TrayStatusState>().0.lock() {
                *guard = Some(status_item);
            }

            let mut tray = TrayIconBuilder::new()
                .menu(&menu)
                // A left click shows or hides the window; the menu is the right click's.
                .show_menu_on_left_click(false)
                .tooltip("Memoria Desktop")
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "toggle" => shell::toggle(app),
                    "monitor" => shell::toggle_monitor(app),
                    "quit" => app.exit(0),
                    id => {
                        if let Some(one) = id
                            .strip_prefix("key:")
                            .and_then(|i| i.parse::<usize>().ok())
                            .and_then(|i| hotkey::CHOICES.get(i))
                        {
                            hotkey::pick(app, one);
                        }
                    }
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        shell::toggle(tray.app_handle());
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
            cortex::cortex_decide,
            set_tray_status,
            shell::set_monitor,
        ])
        .build(tauri::generate_context!())
        .expect("error while running Memoria desktop shell")
        .run(|app, event| {
            // A Cortex that has stopped answering would otherwise outlive the app.
            if let tauri::RunEvent::Exit = event {
                app.state::<cortex::CortexState>().stop_for_exit();
            }
        });
}
