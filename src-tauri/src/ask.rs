//! A question that only the person at the PC can answer. Windows draws it, Rust writes it, and the page cannot answer
//! it. Where the box shows the page's own words, the note on a Cortex decision, it says they are Memoria's, and shows
//! them cleaned and bounded. Cancel is what Enter presses, and the buttons have no letter keys, so typing that was
//! meant for something else cannot answer OK.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::WebviewWindow;

/// One box at a time, and a moment between them: a page cannot pile them up or put one where the last was clicked.
static ASKING: AtomicBool = AtomicBool::new(false);
static CLOSED: Mutex<Option<Instant>> = Mutex::new(None);
const PAUSE: Duration = Duration::from_secs(2);

fn rested(closed: Option<Instant>, now: Instant) -> bool {
    closed.map_or(true, |then| now.duration_since(then) >= PAUSE)
}

/// The box holds its thread until it is answered, so it gets a thread of its own and none of the app's workers.
pub(crate) async fn off_worker<T: Send + 'static>(
    work: impl FnOnce() -> T + Send + 'static,
) -> Option<T> {
    tauri::async_runtime::spawn_blocking(work).await.ok()
}

/// The page tells a person's No from a failure by this word.
pub const CANCELLED: &str = "CANCELLED";
const OPEN: &str = "A question is already open. Answer it first.";
const TOO_SOON: &str = "Another question has just closed. Wait a moment, then try again.";
const FAILED: &str = "The question could not be shown. Try again.";

/// Shows the box only where none is up and the last has been closed for a moment. Says why where nothing was agreed.
fn in_turn(open: impl FnOnce() -> bool) -> Result<(), &'static str> {
    if ASKING.swap(true, Ordering::SeqCst) {
        return Err(OPEN);
    }
    // Given up however this ends, or one that fell over would leave every later question refused.
    struct Open;
    impl Drop for Open {
        fn drop(&mut self) {
            ASKING.store(false, Ordering::SeqCst);
        }
    }
    let _open = Open;
    let ready = CLOSED
        .lock()
        .is_ok_and(|closed| rested(*closed, Instant::now()));
    if !ready {
        Err(TOO_SOON)
    } else {
        let yes = open();
        if let Ok(mut closed) = CLOSED.lock() {
            *closed = Some(Instant::now());
        }
        if yes {
            Ok(())
        } else {
            Err(CANCELLED)
        }
    }
}

/// Ok only when the person pressed OK.
pub async fn yes(window: WebviewWindow, question: String) -> Result<(), &'static str> {
    answer(move || in_turn(|| native(&window, &question))).await
}

async fn answer(
    ask: impl FnOnce() -> Result<(), &'static str> + Send + 'static,
) -> Result<(), &'static str> {
    off_worker(ask).await.unwrap_or(Err(FAILED))
}

#[cfg(windows)]
fn native(window: &WebviewWindow, question: &str) -> bool {
    use std::ffi::c_void;

    #[link(name = "user32")]
    extern "system" {
        fn MessageBoxW(owner: *mut c_void, text: *const u16, caption: *const u16, kind: u32)
            -> i32;
    }
    const OK_CANCEL: u32 = 0x1;
    const WARNING: u32 = 0x30;
    const SECOND_IS_DEFAULT: u32 = 0x100;
    const OK: i32 = 1;

    let wide = |text: &str| text.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let owner = window
        .hwnd()
        .map_or(std::ptr::null_mut(), |handle| handle.0);
    let (text, caption) = (wide(question), wide("Memoria"));
    // SAFETY: both texts end in a zero and live until the call returns.
    unsafe {
        MessageBoxW(
            owner,
            text.as_ptr(),
            caption.as_ptr(),
            OK_CANCEL | WARNING | SECOND_IS_DEFAULT,
        ) == OK
    }
}

#[cfg(not(windows))]
fn native(_window: &WebviewWindow, _question: &str) -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn another_box_waits_a_moment() {
        let now = Instant::now();
        assert!(rested(None, now));
        assert!(!rested(Some(now), now + Duration::from_millis(1999)));
        assert!(rested(Some(now), now + PAUSE));
    }

    #[test]
    fn a_box_that_does_not_open_says_why() {
        let mut shown = 0;
        // A box whose thread falls over is a failure, not the person's No, and leaves no box marked as open.
        let fell = tauri::async_runtime::block_on(answer(|| in_turn(|| panic!("made up"))));
        assert_eq!(fell, Err(FAILED));
        assert!(!ASKING.load(Ordering::SeqCst));
        assert_eq!(
            in_turn(|| {
                shown += 1;
                false
            }),
            Err(CANCELLED)
        );
        // Within the pause, and while another is up.
        assert_eq!(
            in_turn(|| {
                shown += 1;
                true
            }),
            Err(TOO_SOON)
        );
        ASKING.store(true, Ordering::SeqCst);
        assert_eq!(in_turn(|| true), Err(OPEN));
        ASKING.store(false, Ordering::SeqCst);
        assert_eq!(shown, 1);
    }

    #[test]
    fn the_box_is_held_away_from_the_thread_that_asked() {
        let here = std::thread::current().id();
        let there = tauri::async_runtime::block_on(off_worker(|| std::thread::current().id()));
        assert_ne!(there, Some(here));
    }
}
