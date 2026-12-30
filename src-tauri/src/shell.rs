//! The window: showing and hiding it, monitor mode, and telling the page what happened. The page hears these as
//! events of its own (src/desktop/shell.ts), so it needs no permission to listen to Tauri.

use tauri::menu::CheckMenuItem;
use tauri::{AppHandle, Manager, WebviewWindow, Wry};

/// The tray's "Monitor mode", kept so that its mark follows Esc too.
pub struct MonitorItem(pub CheckMenuItem<Wry>);

/// `name` is one of the three below and `detail` a bool, so nothing from outside reaches the script.
fn tell(window: &WebviewWindow, name: &'static str, detail: bool) {
    let _ = window.eval(format!(
        "window.dispatchEvent(new CustomEvent(\"{name}\", {{ detail: {detail} }}))"
    ));
}

pub fn show(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
    tell(&window, "memoria:shown", true);
}

/// A minimised window counts as hidden: it is brought back.
pub fn toggle(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    if window.is_visible().unwrap_or(true) && !window.is_minimized().unwrap_or(false) {
        // Said first: the page stops drawing, which a web view hidden to the tray may not do by itself.
        tell(&window, "memoria:shown", false);
        let _ = window.hide();
    } else {
        show(app);
    }
}

/// Full screen, without the window's frame or the app's own navigation.
pub fn monitor(app: &AppHandle, on: bool) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    if on {
        show(app);
    }
    let _ = window.set_fullscreen(on);
    if let Some(item) = app.try_state::<MonitorItem>() {
        let _ = item.0.set_checked(on);
    }
    tell(&window, "memoria:monitor", on);
}

pub fn toggle_monitor(app: &AppHandle) {
    let on = app
        .get_webview_window("main")
        .and_then(|window| window.is_fullscreen().ok())
        .unwrap_or(false);
    monitor(app, !on);
}

pub fn capture(app: &AppHandle) {
    show(app);
    if let Some(window) = app.get_webview_window("main") {
        tell(&window, "memoria:capture", true);
    }
}

#[tauri::command]
pub fn set_monitor(app: AppHandle, on: bool) {
    monitor(&app, on);
}
