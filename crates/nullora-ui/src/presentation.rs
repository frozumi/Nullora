//! A one-shot visibility gate, not an application readiness or network state.
//! Never foreground an autostart-hidden app or resurrect a manually hidden one.
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

pub struct FirstPresentation {
    waiting: AtomicBool,
    requested: AtomicBool,
    ticket: AtomicU64,
    minimized: AtomicBool,
}

impl FirstPresentation {
    pub fn new(start_hidden: bool) -> Self {
        Self {
            waiting: AtomicBool::new(!start_hidden),
            requested: AtomicBool::new(false),
            ticket: AtomicU64::new(0),
            minimized: AtomicBool::new(false),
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

    /// The non-secret view generation is carried by the *original* renderer
    /// gesture, rather than sampled when asynchronous IPC eventually arrives.
    pub fn ticket(&self) -> String {
        self.ticket.load(Ordering::SeqCst).to_string()
    }

    pub fn accepts(&self, ticket: &str) -> bool {
        // A decimal string avoids precision loss across JSON/JavaScript. Only
        // the current exact canonical value is accepted, not legacy requests.
        ticket == self.ticket()
    }

    fn advance(&self) -> String {
        self.ticket
            .fetch_add(1, Ordering::SeqCst)
            .wrapping_add(1)
            .to_string()
    }

    /// Any later explicit user Open wins over earlier pending Quit/Hide,
    /// even if the current HWND was already visible when Open was requested.
    pub fn open(&self) -> String {
        self.minimized.store(false, Ordering::SeqCst);
        self.advance()
    }

    /// Ordered with actual native hide on the UI thread.
    pub fn dismiss(&self) -> String {
        self.take();
        self.take_open_request();
        self.minimized.store(false, Ordering::SeqCst);
        self.advance()
    }

    /// WM_SIZE/Focus observes OS/taskbar minimize and restore without
    /// treating ordinary nonzero resizing as a new presentation.
    pub fn observe_minimized(&self, minimized: bool) -> Option<String> {
        if self.minimized.swap(minimized, Ordering::SeqCst) != minimized {
            Some(self.advance())
        } else {
            None
        }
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
    fn late_quit_after_os_hide_and_reopen_is_rejected_even_when_visible_again() {
        let gate = FirstPresentation::new(false);
        assert!(gate.take()); // Ordinary cold first frame may use ticket "0".
        let old = gate.ticket();
        assert!(gate.accepts(&old));
        let hidden = gate.dismiss();
        let restored = gate.open();
        assert_ne!(old, hidden);
        assert_ne!(hidden, restored);
        assert!(!gate.accepts(&old));
        assert!(!gate.accepts(&hidden));
        assert!(gate.accepts(&restored));
        assert!(!gate.accepts(""));
        assert!(!gate.accepts("02"));
    }

    #[test]
    fn stale_intents_across_taskbar_minimize_restore_and_visible_open_are_invalidated() {
        let gate = FirstPresentation::new(false);
        let original = gate.ticket();
        assert_eq!(gate.observe_minimized(false), None);
        assert!(gate.observe_minimized(true).is_some());
        assert_eq!(gate.observe_minimized(true), None);
        let iconic = gate.ticket();
        let returned = gate.observe_minimized(false).expect("restored");
        assert!(!gate.accepts(&original));
        assert!(!gate.accepts(&iconic));
        assert!(gate.accepts(&returned));
        let reopened = gate.open();
        assert!(!gate.accepts(&returned));
        assert!(gate.accepts(&reopened));
    }

    #[test]
    fn native_queue_and_renderer_ingress_both_use_original_gesture_ticket() {
        use std::collections::VecDeque;
        let gate = FirstPresentation::new(true);
        assert!(!gate.take());
        let first = gate.open();
        let mut requests = VecDeque::from([first.clone()]); // old renderer created IPC
        let mut quit_count = 0;
        gate.dismiss(); // actual HWND hidden
        let second = gate.open(); // actual HWND visible again
                                  // A native-only visibility gate would authorize this old request.
        if gate.accepts(&requests.pop_front().unwrap()) {
            quit_count += 1;
        }
        assert_eq!(quit_count, 0);
        requests.push_back(second);
        if gate.accepts(&requests.pop_front().unwrap()) {
            quit_count += 1;
        }
        assert_eq!(quit_count, 1); // fresh user intent still works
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
