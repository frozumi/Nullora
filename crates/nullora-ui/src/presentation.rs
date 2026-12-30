//! A one-shot visibility gate, not an application readiness or network state.
//! Never foreground an autostart-hidden app or resurrect a manually hidden one.
use std::sync::atomic::{AtomicBool, Ordering};

pub struct FirstPresentation {
    waiting: AtomicBool,
}

impl FirstPresentation {
    pub fn new(start_hidden: bool) -> Self {
        Self {
            waiting: AtomicBool::new(!start_hidden),
        }
    }

    /// Only the first of HTML layout, native timeout or user demand wins.
    pub fn take(&self) -> bool {
        self.waiting.swap(false, Ordering::SeqCst)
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
