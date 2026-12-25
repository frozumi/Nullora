use nullora_core::{Effect, Input, LogCode, Machine, Notice, Rejected, SetupReason, State, Timer};
use nullora_policy::Policy;
use std::collections::HashMap;
use std::time::{Duration, Instant};

pub trait Host {
    fn exec(&mut self, effect: Effect) -> Result<(), String>;
    fn vpn_ok(&mut self) -> bool;
    fn notify(&mut self, notice: Notice);
    fn log(&mut self, code: LogCode);
    fn state_changed(&mut self, from: State, to: State);
    fn failed(&mut self, effect: Effect, error: &str);
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Wake {
    Check,
    Canary,
}

pub struct Runtime<H: Host> {
    machine: Machine,
    host: H,
    timers: HashMap<Timer, Instant>,
    check_at: Option<Instant>,
    canary_at: Option<Instant>,
}

fn is_rules_effect(e: Effect) -> bool {
    matches!(
        e,
        Effect::ApplyRules
            | Effect::ReapplyRules
            | Effect::ApplyLockdown
            | Effect::LiftLockdown
            | Effect::RemoveRules
            | Effect::OpenPortal
            | Effect::CommitPendingRules
    )
}

impl<H: Host> Runtime<H> {
    pub fn new(policy: &Policy, host: H) -> Self {
        Self {
            machine: Machine::new(policy),
            host,
            timers: HashMap::new(),
            check_at: None,
            canary_at: None,
        }
    }

    pub fn state(&self) -> State {
        self.machine.state()
    }

    pub fn host(&self) -> &H {
        &self.host
    }

    pub fn host_mut(&mut self) -> &mut H {
        &mut self.host
    }

    pub fn machine(&self) -> &Machine {
        &self.machine
    }

    pub fn timer_left(&self, timer: Timer, now: Instant) -> Option<Duration> {
        self.timers
            .get(&timer)
            .map(|at| at.saturating_duration_since(now))
    }

    pub fn check_in(&self, now: Instant) -> Option<Duration> {
        self.check_at.map(|at| at.saturating_duration_since(now))
    }

    pub fn reconfigure(&mut self, policy: &Policy) {
        self.machine.reconfigure(policy);
    }

    pub fn feed(&mut self, now: Instant, input: Input) -> Result<(), Rejected> {
        let previous = self.machine.clone();
        let effects = self.machine.step(input)?;
        for &effect in effects.iter().filter(|&&e| is_rules_effect(e)) {
            if self.run(now, effect).is_err() {
                self.machine = previous;
                if !matches!(effect, Effect::RemoveRules | Effect::OpenPortal) {
                    self.timers.remove(&Timer::RulesChange);
                    if let Ok(fallback) = self
                        .machine
                        .step(Input::SetupProblem(SetupReason::RulesUnconfirmed))
                    {
                        for e in fallback {
                            self.run(now, e).ok();
                        }
                    }
                }
                return Err(Rejected::RulesFailed);
            }
        }
        for effect in effects.into_iter().filter(|&e| !is_rules_effect(e)) {
            self.run(now, effect).ok();
        }
        Ok(())
    }

    fn run(&mut self, now: Instant, e: Effect) -> Result<(), ()> {
        match e {
            Effect::StateChanged { from, to } => self.host.state_changed(from, to),
            Effect::StartTimer { timer, after } => {
                self.timers.insert(timer, now + after);
            }
            Effect::CancelTimer { timer } => {
                self.timers.remove(&timer);
            }
            Effect::ScheduleCheck { after } => self.check_at = Some(now + after),
            Effect::RunCanary { after } => self.canary_at = Some(now + after),
            Effect::Notify { notice } => self.host.notify(notice),
            Effect::Log { code } => self.host.log(code),
            os => {
                if let Err(err) = self.host.exec(os) {
                    self.host.failed(os, &err);
                    return Err(());
                }
            }
        }
        Ok(())
    }

    pub fn tick(&mut self, now: Instant) -> Vec<Wake> {
        let mut due: Vec<(Timer, Instant)> = self
            .timers
            .iter()
            .filter(|(_, &at)| at <= now)
            .map(|(&t, &at)| (t, at))
            .collect();
        due.sort_by_key(|&(_, at)| at);
        for (timer, _) in due {
            self.timers.remove(&timer);
            let input = match timer {
                Timer::Pause => Input::PauseTimer {
                    vpn_ok: self.host.vpn_ok(),
                },
                Timer::Portal => Input::PortalEnd {
                    vpn_ok: self.host.vpn_ok(),
                },
                Timer::RulesChange => Input::RulesTimer,
                Timer::AutoQuarantine => Input::AutoQuarantineTimer,
            };
            self.feed(now, input).ok();
        }
        let mut wake = Vec::new();
        if self.check_at.is_some_and(|at| at <= now) {
            self.check_at = None;
            wake.push(Wake::Check);
        }
        if self.canary_at.is_some_and(|at| at <= now) {
            self.canary_at = None;
            wake.push(Wake::Canary);
        }
        wake
    }

    pub fn next_wake(&self) -> Option<Instant> {
        self.timers
            .values()
            .copied()
            .chain(self.check_at)
            .chain(self.canary_at)
            .min()
    }

    pub fn sleep_for(&self, now: Instant, cap: Duration) -> Duration {
        self.next_wake()
            .map_or(cap, |at| at.saturating_duration_since(now).min(cap))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Default)]
    struct Fake {
        vpn: bool,
        fail_rules: bool,
        done: Vec<Effect>,
        notices: Vec<Notice>,
        states: Vec<State>,
        failures: usize,
    }

    impl Host for Fake {
        fn exec(&mut self, effect: Effect) -> Result<(), String> {
            if self.fail_rules && is_rules_effect(effect) {
                return Err("access denied".into());
            }
            self.done.push(effect);
            Ok(())
        }
        fn vpn_ok(&mut self) -> bool {
            self.vpn
        }
        fn notify(&mut self, notice: Notice) {
            self.notices.push(notice);
        }
        fn log(&mut self, _: LogCode) {}
        fn state_changed(&mut self, _: State, to: State) {
            self.states.push(to);
        }
        fn failed(&mut self, _: Effect, _: &str) {
            self.failures += 1;
        }
    }

    fn booted(host: Fake) -> (Runtime<Fake>, Instant) {
        let t0 = Instant::now();
        let mut rt = Runtime::new(&Policy::default(), host);
        rt.feed(
            t0,
            Input::Boot {
                vpn_ok: true,
                rules_present: true,
            },
        )
        .unwrap();
        (rt, t0)
    }

    #[test]
    fn boot_reaches_ok_and_schedules_a_check() {
        let (rt, t0) = booted(Fake::default());
        assert_eq!(rt.state(), State::Ok);
        assert!(rt.next_wake().is_some_and(|at| at > t0));
    }

    #[test]
    fn pause_closes_by_service_timer_even_without_ui() {
        let (mut rt, t0) = booted(Fake {
            vpn: true,
            ..Fake::default()
        });
        rt.feed(t0, Input::Pause { minutes: Some(5) }).unwrap();
        assert_eq!(rt.state(), State::Paused);
        assert!(rt.host().done.contains(&Effect::RemoveRules));
        rt.tick(t0 + Duration::from_secs(299));
        assert_eq!(rt.state(), State::Paused);
        rt.tick(t0 + Duration::from_secs(300));
        assert_ne!(rt.state(), State::Paused);
        assert!(rt.host().done.contains(&Effect::ApplyRules));
    }

    #[test]
    fn checks_come_due_and_results_feed_back() {
        let (mut rt, t0) = booted(Fake::default());
        let at = rt.next_wake().unwrap();
        assert!(rt.tick(at).contains(&Wake::Check));
        assert!(rt.tick(at).is_empty(), "a check fires once");
        for i in 1..=2 {
            rt.feed(
                at + Duration::from_secs(i),
                Input::CheckResult { ok: false },
            )
            .unwrap();
        }
        assert_eq!(rt.state(), State::Down);
        assert!(rt.next_wake().is_some_and(|w| w > t0));
    }

    #[test]
    fn failed_rules_are_reported_not_shown_as_ok() {
        let t0 = Instant::now();
        let mut rt = Runtime::new(
            &Policy::default(),
            Fake {
                fail_rules: true,
                ..Fake::default()
            },
        );
        rt.feed(
            t0,
            Input::Boot {
                vpn_ok: true,
                rules_present: false,
            },
        )
        .unwrap();
        assert_eq!(rt.state(), State::Setup);
        assert_eq!(
            rt.feed(t0, Input::SetupResolved { vpn_ok: true }),
            Err(Rejected::RulesFailed)
        );
        assert_eq!(rt.host().failures, 1);
        assert_eq!(rt.state(), State::Setup);
    }

    #[test]
    fn a_failed_pause_keeps_the_current_state_and_does_not_arm_a_timer() {
        let (mut rt, now) = booted(Fake {
            fail_rules: true,
            ..Fake::default()
        });
        assert_eq!(
            rt.feed(now, Input::Pause { minutes: Some(5) }),
            Err(Rejected::RulesFailed)
        );
        assert_eq!(rt.state(), State::Ok);
        assert_eq!(rt.timer_left(Timer::Pause, now), None);
        assert!(!rt.host().states.contains(&State::Paused));
    }

    #[test]
    fn repair_does_not_close_programs() {
        let (mut rt, now) = booted(Fake::default());
        rt.feed(now, Input::Canary { leaked: true }).unwrap();
        assert_eq!(rt.state(), State::Breach);
        assert!(rt.host().done.contains(&Effect::ReapplyRules));
        assert!(!rt.host().done.contains(&Effect::KillBubble));
    }

    #[test]
    fn sleep_is_capped_and_never_negative() {
        let (rt, t0) = booted(Fake::default());
        let cap = Duration::from_millis(250);
        assert!(rt.sleep_for(t0, cap) <= cap);
        assert_eq!(
            rt.sleep_for(t0 + Duration::from_secs(3600), cap),
            Duration::ZERO
        );
    }
}
