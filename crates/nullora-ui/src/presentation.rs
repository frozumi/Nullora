//! A one-shot visibility gate, not an application readiness or network state.
//! Never foreground an autostart-hidden app or resurrect a manually hidden one.
use std::sync::atomic::{AtomicBool, Ordering};

pub struct FirstPresentation {
    waiting: AtomicBool,
    requested: AtomicBool,
}

impl FirstPresentation {
    pub fn new(start_hidden: bool) -> Self {
        Self {
            waiting: AtomicBool::new(!start_hidden),
            requested: AtomicBool::new(false),
        }
    }

    /// Only the first of HTML layout, native timeout or user demand wins.
    pub fn take(&self) -> bool {
        self.waiting.swap(false, Ordering::SeqCst)
    }

    /// The single-instance Win32 callback can reenter the main thread while
    /// WebView construction is still pumping native messages. Before HWND
    /// registration an explicit user Open must be remembered, not dropped.
    pub fn request_open(&self) {
        self.requested.store(true, Ordering::SeqCst);
    }

    pub fn take_open_request(&self) -> bool {
        self.requested.swap(false, Ordering::SeqCst)
    }

    /// Ordered with actual native hide on the UI thread.
    pub fn dismiss(&self) {
        self.take();
        self.take_open_request();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Barrier};

    #[test]
    fn autostart_does_not_become_visible_on_either_signal() {
        let gate = FirstPresentation::new(true);
        assert!(!gate.take());
        assert!(!gate.take());
    }

    #[test]
    fn explicit_hide_or_restore_suppresses_the_late_startup_signal() {
        let gate = FirstPresentation::new(false);
        assert!(gate.take());
        assert!(!gate.take());
    }

    #[test]
    fn user_open_before_hidden_webview_registration_is_not_lost_or_doubled() {
        let gate = FirstPresentation::new(true);
        gate.request_open();
        gate.request_open(); // Multiple opens coalesce before creation.
        assert!(!gate.take());
        assert!(gate.take_open_request());
        assert!(!gate.take_open_request());
        assert!(!gate.take());
    }

    #[test]
    fn os_dismissal_before_registration_revokes_older_open_and_cold_watchdog() {
        for start_hidden in [false, true] {
            let gate = FirstPresentation::new(start_hidden);
            gate.request_open();
            gate.dismiss();
            assert!(!gate.take());
            assert!(!gate.take_open_request());
            gate.request_open(); // A later explicit Open is still honored.
            assert!(gate.take_open_request());
        }
    }

    #[test]
    fn two_competing_signals_cannot_present_a_window_twice() {
        let gate = Arc::new(FirstPresentation::new(false));
        let start = Arc::new(Barrier::new(3));
        let handles: Vec<_> = (0..2)
            .map(|_| {
                let gate = Arc::clone(&gate);
                let start = Arc::clone(&start);
                std::thread::spawn(move || {
                    start.wait();
                    gate.take()
                })
            })
            .collect();
        start.wait();
        let presented = handles
            .into_iter()
            .map(|h| h.join().expect("worker"))
            .filter(|did| *did)
            .count();
        assert_eq!(presented, 1);
    }
}
