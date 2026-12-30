//! The key that opens quick capture from any program. The person picks it from the tray; the page cannot set it.
//! When another program already holds the key, the app says so in the tray and goes on without it.

use std::fs;
use std::path::PathBuf;

use tauri::menu::{CheckMenuItem, Submenu};
use tauri::{AppHandle, Manager, Wry};
use tauri_plugin_global_shortcut::GlobalShortcutExt;

/// The first is the default: three modifiers, which Windows and common programs leave alone. "" is off.
pub const CHOICES: [&str; 4] = ["Ctrl+Alt+Shift+M", "Ctrl+Alt+Space", "Ctrl+Shift+Space", ""];

pub struct Menu {
    pub submenu: Submenu<Wry>,
    pub items: Vec<CheckMenuItem<Wry>>,
}

/// The saved choice, or the default when there is none or it is not one of the choices.
pub fn choice(saved: Option<&str>) -> &'static str {
    let saved = saved.map(str::trim);
    CHOICES
        .into_iter()
        .find(|one| Some(*one) == saved)
        .unwrap_or(CHOICES[0])
}

pub fn title(choice: &str, taken: bool) -> String {
    match (choice.is_empty(), taken) {
        (true, _) => "Quick capture key: off".to_string(),
        (false, true) => format!("Quick capture key: {choice} is in use elsewhere"),
        (false, false) => format!("Quick capture key: {choice}"),
    }
}

fn file(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().app_config_dir().ok()?.join("quick-capture.txt"))
}

pub fn saved(app: &AppHandle) -> &'static str {
    choice(
        file(app)
            .and_then(|path| fs::read_to_string(path).ok())
            .as_deref(),
    )
}

/// Takes the key for `choice`, gives up any earlier one, and shows how it went.
pub fn apply(app: &AppHandle, choice: &'static str) {
    let keys = app.global_shortcut();
    let _ = keys.unregister_all();
    let taken = !choice.is_empty() && keys.register(choice).is_err();
    if let Some(menu) = app.try_state::<Menu>() {
        let _ = menu.submenu.set_text(title(choice, taken));
        for (item, one) in menu.items.iter().zip(CHOICES) {
            let _ = item.set_checked(one == choice);
        }
    }
}

/// The person's pick in the tray. Kept for the next start; if it cannot be kept, it still holds until then.
pub fn pick(app: &AppHandle, choice: &'static str) {
    if let Some(path) = file(app) {
        if let Some(dir) = path.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let _ = fs::write(path, choice);
    }
    apply(app, choice);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_saved_key_is_one_of_the_choices_or_the_default() {
        assert_eq!(choice(None), "Ctrl+Alt+Shift+M");
        assert_eq!(choice(Some("Ctrl+Alt+Space\n")), "Ctrl+Alt+Space");
        assert_eq!(choice(Some("")), "");
        assert_eq!(choice(Some("Ctrl+C")), "Ctrl+Alt+Shift+M");
    }

    #[test]
    fn every_key_offered_can_be_read_and_a_taken_one_is_said() {
        for one in CHOICES.iter().filter(|one| !one.is_empty()) {
            assert!(
                one.parse::<tauri_plugin_global_shortcut::Shortcut>()
                    .is_ok(),
                "{one}"
            );
            assert!(title(one, true).ends_with("is in use elsewhere"));
        }
        assert_eq!(title("", false), "Quick capture key: off");
    }
}
