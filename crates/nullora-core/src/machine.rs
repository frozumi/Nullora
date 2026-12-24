use crate::speed::{speed, Speed};
use nullora_policy::{BubbleAction, NetMode, Policy};
use serde::Serialize;
use std::time::Duration;
use thiserror::Error;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum State {
    Ok,
    Down,
    Off,
    Paused,
    Portal,
    Checking,
    Setup,
    Stale,
    Breach,
    Lockdown,
    #[serde(rename = "NOCTRL")]
    NoCtrl,
}

impl State {
    pub fn is_transient(self) -> bool {
        matches!(
            self,
            Self::Paused | Self::Portal | Self::Checking | Self::Breach | Self::NoCtrl
        )
    }

    pub fn face(self) -> Face {
        match self {
            Self::Ok => Face::Ok,
            Self::Checking => Face::Checking,
            Self::Down => Face::Down,
            Self::Paused | Self::Portal => Face::Paused,
            Self::Setup | Self::Stale | Self::NoCtrl => Face::Warn,
            Self::Lockdown => Face::Lockdown,
            Self::Breach => Face::Breach,
            Self::Off => Face::Off,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Face {
    Ok,
    Checking,
    Down,
    Paused,
    Warn,
    Lockdown,
    Breach,
    Off,
}

impl Face {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Ok => "ok",
            Self::Checking => "checking",
            Self::Down => "down",
            Self::Paused => "paused",
            Self::Warn => "warn",
            Self::Lockdown => "lockdown",
            Self::Breach => "breach",
            Self::Off => "off",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SetupReason {
    RulesUnconfirmed,
    NoAdmin,
    NoHapp,
    NoTun,
    OtherVpn,
    Bridge,
    Released,
    Wizard,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Timer {
    Pause,
    Portal,
    RulesChange,
    AutoQuarantine,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Busy {
    Rules,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Notice {
    Down { bubble: bool },
    Breach,
    PauseEndedWithoutVpn,
    ResumeNeedsChoice,
    Released,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum LogCode {
    RulesApplied,
    RulesReverted,
    RulesSavedForLater,
    BreachRestored,
    AutoQuarantine,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", tag = "do")]
pub enum Effect {
    StateChanged { from: State, to: State },
    ApplyRules,
    RemoveRules,
    ReapplyRules,
    ApplyLockdown,
    LiftLockdown,
    OpenPortal,
    CommitPendingRules,
    DiscardPendingRules,
    FreezeBubble,
    ThawBubble,
    SoftCloseBubble,
    KillBubble,
    CloseProtected,
    StartTimer { timer: Timer, after: Duration },
    CancelTimer { timer: Timer },
    ScheduleCheck { after: Duration },
    RunCanary { after: Duration },
    Notify { notice: Notice },
    Log { code: LogCode },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Error, Serialize)]
pub enum Rejected {
    #[error("another command is in progress: {0:?}")]
    Busy(Busy),
    #[error("not possible in state {0:?}")]
    NotNow(State),
    #[error("network policy could not be changed")]
    RulesFailed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Input {
    CheckResult { ok: bool },
    RouteLost,
    HappExited,
    HappTurnedOff,
    Pause { minutes: Option<u32> },
    PauseTimer { vpn_ok: bool },
    Resume { vpn_ok: bool },
    ProtectNow,
    Portal,
    PortalEnd { vpn_ok: bool },
    RulesChange,
    ConfirmWholePc,
    RulesTimer,
    Canary { leaked: bool },
    BindingChanged,
    BindingConfirmed { vpn_ok: bool },
    ControllerLost,
    ControllerBack,
    SetupProblem(SetupReason),
    SetupResolved { vpn_ok: bool },
    Lockdown,
    Unlock { vpn_ok: bool },
    Release,
    AutoQuarantineTimer,
    Boot { vpn_ok: bool, rules_present: bool },
}

impl Input {
    fn priority(self) -> Option<u8> {
        match self {
            Self::Release => Some(6),
            Self::Lockdown => Some(5),
            Self::Pause { .. } | Self::Portal => Some(3),
            Self::RulesChange | Self::ConfirmWholePc => Some(2),
            _ => None,
        }
    }
}

impl Busy {
    fn priority(self) -> u8 {
        match self {
            Self::Rules => 2,
        }
    }
}

#[derive(Debug, Clone)]
struct Cfg {
    mode: NetMode,
    bubble_action: BubbleAction,
    close_on_down: bool,
    ok_successes: u32,
    rules_timer: Duration,
    portal: Duration,
    auto_quarantine: Option<Duration>,
    speed: Speed,
}

impl Cfg {
    fn from(p: &Policy) -> Self {
        Self {
            mode: p.mode,
            bubble_action: p.bubble_action,
            close_on_down: p.close_on_down,
            ok_successes: p.ok_successes,
            rules_timer: Duration::from_secs(u64::from(p.rules_timer_s)),
            portal: Duration::from_secs(u64::from(p.portal_min) * 60),
            auto_quarantine: (p.auto_quarantine_s > 0)
                .then(|| Duration::from_secs(u64::from(p.auto_quarantine_s))),
            speed: speed(
                p.speed,
                p.private_check_endpoints(),
                Duration::from_secs(u64::from(p.public_interval_s)),
            ),
        }
    }
}

#[derive(Debug, Clone)]
pub struct Machine {
    state: State,
    prev: State,
    fails: u32,
    ok_streak: u32,
    busy: Option<Busy>,
    setup_reason: Option<SetupReason>,
    cfg: Cfg,
}

const BREACH_RECHECK: Duration = Duration::from_secs(3);
const RULES_FIRST_CHECK: Duration = Duration::from_millis(400);

impl Machine {
    pub fn new(policy: &Policy) -> Self {
        Self {
            state: State::Setup,
            prev: State::Setup,
            fails: 0,
            ok_streak: 0,
            busy: None,
            setup_reason: Some(SetupReason::RulesUnconfirmed),
            cfg: Cfg::from(policy),
        }
    }

    pub fn state(&self) -> State {
        self.state
    }
    pub fn previous(&self) -> State {
        self.prev
    }
    pub fn fails(&self) -> u32 {
        self.fails
    }
    pub fn busy(&self) -> Option<Busy> {
        self.busy
    }
    pub fn setup_reason(&self) -> Option<SetupReason> {
        self.setup_reason
    }
    pub fn speed(&self) -> Speed {
        self.cfg.speed
    }

    pub fn reconfigure(&mut self, policy: &Policy) {
        self.cfg = Cfg::from(policy);
    }

    pub fn step(&mut self, input: Input) -> Result<Vec<Effect>, Rejected> {
        let mut fx = Vec::new();
        if let Some(p) = input.priority() {
            if let Some(b) = self.busy {
                if b.priority() >= p {
                    return Err(Rejected::Busy(b));
                }
                self.preempt(&mut fx);
            }
        }
        self.handle(input, &mut fx)?;
        Ok(fx)
    }

    fn discard_rules_check(&mut self, fx: &mut Vec<Effect>) -> bool {
        if self.busy.take() == Some(Busy::Rules) {
            fx.push(Effect::CancelTimer {
                timer: Timer::RulesChange,
            });
            fx.push(Effect::DiscardPendingRules);
            fx.push(Effect::Log {
                code: LogCode::RulesReverted,
            });
            return true;
        }
        false
    }

    fn preempt(&mut self, fx: &mut Vec<Effect>) {
        if self.discard_rules_check(fx) {
            let back = self.prev;
            self.go(back, fx);
        }
    }

    fn handle(&mut self, input: Input, fx: &mut Vec<Effect>) -> Result<(), Rejected> {
        use State as S;
        let st = self.state;
        match input {
            Input::CheckResult { ok } => self.on_check(ok, fx),
            Input::RouteLost | Input::HappExited => {
                self.ok_streak = 0;
                match st {
                    S::Ok | S::Checking => {
                        self.fails = self.fails.max(self.speed().threshold);
                        let next = if st == S::Checking && self.prev == S::Off {
                            S::Off
                        } else {
                            S::Down
                        };
                        self.go(next, fx);
                    }
                    S::Breach | S::NoCtrl if self.prev == S::Ok => self.prev = S::Down,
                    _ => {}
                }
                fx.push(Effect::ScheduleCheck {
                    after: self.speed().after_fail,
                });
            }
            Input::HappTurnedOff => match st {
                S::Ok | S::Down => self.go(S::Off, fx),
                _ => return Err(Rejected::NotNow(st)),
            },
            Input::Pause { minutes } => match st {
                S::Ok | S::Down | S::Off => {
                    fx.push(Effect::RemoveRules);
                    if let Some(m) = minutes {
                        fx.push(Effect::StartTimer {
                            timer: Timer::Pause,
                            after: Duration::from_secs(u64::from(m) * 60),
                        });
                    }
                    self.go(S::Paused, fx);
                }
                _ => return Err(Rejected::NotNow(st)),
            },
            Input::PauseTimer { vpn_ok } | Input::Resume { vpn_ok } => {
                if st != S::Paused {
                    return Err(Rejected::NotNow(st));
                }
                let by_timer = matches!(input, Input::PauseTimer { .. });
                if vpn_ok {
                    fx.push(Effect::CancelTimer {
                        timer: Timer::Pause,
                    });
                    fx.push(Effect::ApplyRules);
                    self.ok_streak = self.cfg.ok_successes;
                    self.fails = 0;
                    let back = if self.prev == S::Off { S::Off } else { S::Ok };
                    self.go(back, fx);
                } else if by_timer {
                    fx.push(Effect::ApplyRules);
                    self.go(S::Down, fx);
                    fx.push(Effect::Notify {
                        notice: Notice::PauseEndedWithoutVpn,
                    });
                } else {
                    fx.push(Effect::Notify {
                        notice: Notice::ResumeNeedsChoice,
                    });
                }
            }
            Input::ProtectNow => match st {
                S::Paused | S::Portal => {
                    fx.push(Effect::CancelTimer {
                        timer: if st == S::Paused {
                            Timer::Pause
                        } else {
                            Timer::Portal
                        },
                    });
                    fx.push(Effect::ApplyRules);
                    self.go(S::Down, fx);
                }
                _ => return Err(Rejected::NotNow(st)),
            },
            Input::Portal => match st {
                S::Ok | S::Down | S::Off => {
                    fx.push(Effect::OpenPortal);
                    fx.push(Effect::StartTimer {
                        timer: Timer::Portal,
                        after: self.cfg.portal,
                    });
                    self.go(S::Portal, fx);
                }
                _ => return Err(Rejected::NotNow(st)),
            },
            Input::PortalEnd { vpn_ok } => {
                if st != S::Portal {
                    return Err(Rejected::NotNow(st));
                }
                fx.push(Effect::CancelTimer {
                    timer: Timer::Portal,
                });
                fx.push(Effect::ApplyRules);
                self.settle(vpn_ok, fx);
            }
            Input::RulesChange => match st {
                S::Ok | S::Down | S::Off => {
                    self.busy = Some(Busy::Rules);
                    fx.push(Effect::StartTimer {
                        timer: Timer::RulesChange,
                        after: self.cfg.rules_timer,
                    });
                    fx.push(Effect::ScheduleCheck {
                        after: RULES_FIRST_CHECK,
                    });
                    self.go(S::Checking, fx);
                }
                _ => {
                    fx.push(Effect::CommitPendingRules);
                    fx.push(Effect::Log {
                        code: LogCode::RulesSavedForLater,
                    });
                }
            },
            Input::ConfirmWholePc => {
                fx.push(Effect::CommitPendingRules);
                fx.push(Effect::ScheduleCheck {
                    after: Duration::ZERO,
                });
            }
            Input::RulesTimer => {
                if st == S::Checking {
                    self.busy = None;
                    fx.push(Effect::DiscardPendingRules);
                    fx.push(Effect::Log {
                        code: LogCode::RulesReverted,
                    });
                    let back = self.prev;
                    self.go(back, fx);
                }
            }
            Input::Canary { leaked } => match (leaked, st) {
                (_, S::Paused | S::Portal) => {}
                (true, S::Lockdown) => {
                    fx.push(Effect::ReapplyRules);
                    fx.push(Effect::RunCanary {
                        after: BREACH_RECHECK,
                    });
                }
                (true, S::Breach) => fx.push(Effect::RunCanary {
                    after: BREACH_RECHECK,
                }),
                (true, _) => self.go(S::Breach, fx),
                (false, S::Breach) => {
                    fx.push(Effect::Log {
                        code: LogCode::BreachRestored,
                    });
                    let back = self.prev;
                    self.go(back, fx);
                }
                (false, _) => {}
            },
            Input::BindingChanged => self.go(S::Stale, fx),
            Input::BindingConfirmed { vpn_ok } => {
                if st != S::Stale {
                    return Err(Rejected::NotNow(st));
                }
                fx.push(Effect::ApplyRules);
                self.settle(vpn_ok, fx);
            }
            Input::ControllerLost => self.go(S::NoCtrl, fx),
            Input::ControllerBack => {
                if st == S::NoCtrl {
                    let back = self.prev;
                    self.go(back, fx);
                    fx.push(Effect::ScheduleCheck {
                        after: Duration::ZERO,
                    });
                }
            }
            Input::SetupProblem(reason) => {
                self.setup_reason = Some(reason);
                self.go(S::Setup, fx);
            }
            Input::SetupResolved { vpn_ok } => {
                if st != S::Setup {
                    return Err(Rejected::NotNow(st));
                }
                self.setup_reason = None;
                fx.push(Effect::ApplyRules);
                self.settle(vpn_ok, fx);
            }
            Input::Lockdown => {
                if st == S::Lockdown {
                    return Err(Rejected::NotNow(st));
                }
                self.go(S::Lockdown, fx);
            }
            Input::AutoQuarantineTimer => {
                if st == S::Down {
                    fx.push(Effect::Log {
                        code: LogCode::AutoQuarantine,
                    });
                    self.go(S::Lockdown, fx);
                }
            }
            Input::Unlock { vpn_ok } => {
                if st != S::Lockdown {
                    return Err(Rejected::NotNow(st));
                }
                fx.push(Effect::LiftLockdown);
                self.settle(vpn_ok, fx);
            }
            Input::Release => {
                for timer in [
                    Timer::Pause,
                    Timer::Portal,
                    Timer::RulesChange,
                    Timer::AutoQuarantine,
                ] {
                    fx.push(Effect::CancelTimer { timer });
                }
                fx.push(Effect::RemoveRules);
                fx.push(Effect::ThawBubble);
                fx.push(Effect::Notify {
                    notice: Notice::Released,
                });
                self.setup_reason = Some(SetupReason::Released);
                self.go(S::Setup, fx);
            }
            Input::Boot {
                vpn_ok,
                rules_present,
            } => {
                if rules_present {
                    self.setup_reason = None;
                    self.settle(vpn_ok, fx);
                } else {
                    self.setup_reason = Some(SetupReason::RulesUnconfirmed);
                    self.go(S::Setup, fx);
                }
            }
        }
        Ok(())
    }

    fn on_check(&mut self, ok: bool, fx: &mut Vec<Effect>) {
        use State as S;
        if ok {
            self.fails = 0;
            self.ok_streak = self.ok_streak.saturating_add(1);
        } else {
            self.ok_streak = 0;
            self.fails = self.fails.saturating_add(1);
        }
        match self.state {
            S::Ok if !ok && self.fails >= self.speed().threshold => self.go(S::Down, fx),
            S::Checking if !ok && self.prev == S::Ok && self.fails >= self.speed().threshold => {
                self.go(S::Down, fx);
            }
            S::Breach | S::NoCtrl
                if !ok && self.prev == S::Ok && self.fails >= self.speed().threshold =>
            {
                self.prev = S::Down;
            }
            S::Down | S::Off if ok && self.ok_streak >= self.cfg.ok_successes => self.go(S::Ok, fx),
            S::Portal if ok => {
                fx.push(Effect::CancelTimer {
                    timer: Timer::Portal,
                });
                fx.push(Effect::ApplyRules);
                self.settle(true, fx);
            }
            S::Checking if ok => {
                self.busy = None;
                fx.push(Effect::CancelTimer {
                    timer: Timer::RulesChange,
                });
                fx.push(Effect::CommitPendingRules);
                fx.push(Effect::Log {
                    code: LogCode::RulesApplied,
                });
                fx.push(Effect::RunCanary {
                    after: Duration::from_millis(1500),
                });
                let back = self.prev;
                self.go(back, fx);
            }
            _ => {}
        }
        let s = self.speed();
        let fast =
            self.fails > 0 || matches!(self.state, S::Down | S::Off | S::Checking | S::Portal);
        fx.push(Effect::ScheduleCheck {
            after: if fast { s.after_fail } else { s.interval },
        });
    }

    fn settle(&mut self, vpn_ok: bool, fx: &mut Vec<Effect>) {
        self.fails = 0;
        self.ok_streak = if vpn_ok { self.cfg.ok_successes } else { 0 };
        self.go(if vpn_ok { State::Ok } else { State::Down }, fx);
        fx.push(Effect::ScheduleCheck {
            after: self.speed().interval,
        });
    }

    fn go(&mut self, next: State, fx: &mut Vec<Effect>) {
        let cur = self.state;
        if cur == next {
            return;
        }
        // A route, controller, setup or readback event can interrupt verification.
        // Never let its candidate or deadline outlive the checking state.
        if cur == State::Checking {
            self.discard_rules_check(fx);
        }
        if !cur.is_transient() {
            self.prev = cur;
        }
        self.state = next;
        fx.push(Effect::StateChanged {
            from: cur,
            to: next,
        });
        self.enter(next, fx);
    }

    fn enter(&mut self, next: State, fx: &mut Vec<Effect>) {
        match next {
            State::Ok => {
                self.fails = 0;
                fx.push(Effect::ThawBubble);
                fx.push(Effect::CancelTimer {
                    timer: Timer::AutoQuarantine,
                });
            }
            State::Down | State::Off => {
                self.ok_streak = 0;
                let bubble = self.cfg.mode == NetMode::Bubble;
                if bubble {
                    fx.push(match self.cfg.bubble_action {
                        BubbleAction::Freeze => Effect::FreezeBubble,
                        BubbleAction::Soft => Effect::SoftCloseBubble,
                        BubbleAction::Kill => Effect::KillBubble,
                    });
                } else if self.cfg.close_on_down {
                    fx.push(Effect::CloseProtected);
                }
                if next == State::Down {
                    fx.push(Effect::Notify {
                        notice: Notice::Down { bubble },
                    });
                    if let (true, Some(after)) = (bubble, self.cfg.auto_quarantine) {
                        fx.push(Effect::StartTimer {
                            timer: Timer::AutoQuarantine,
                            after,
                        });
                    }
                }
            }
            State::Lockdown => {
                fx.push(Effect::ApplyLockdown);
                fx.push(Effect::FreezeBubble);
            }
            State::Breach => {
                fx.push(Effect::Notify {
                    notice: Notice::Breach,
                });
                fx.push(Effect::ReapplyRules);
                fx.push(Effect::RunCanary {
                    after: BREACH_RECHECK,
                });
            }
            State::Paused | State::Portal => fx.push(Effect::ThawBubble),
            State::Checking | State::Setup | State::Stale | State::NoCtrl => {}
        }
    }
}

#[cfg(test)]
#[allow(clippy::field_reassign_with_default)]
mod tests {
    use super::*;
    use nullora_policy::{Policy, SpeedPreset};

    fn booted() -> Machine {
        let mut m = Machine::new(&Policy::default());
        m.step(Input::Boot {
            vpn_ok: true,
            rules_present: true,
        })
        .unwrap();
        assert_eq!(m.state(), State::Ok);
        m
    }
    fn has(fx: &[Effect], e: Effect) -> bool {
        fx.contains(&e)
    }
    fn changes_rules(fx: &[Effect]) -> bool {
        fx.iter().any(|e| {
            matches!(
                e,
                Effect::ApplyRules | Effect::RemoveRules | Effect::ReapplyRules
            )
        })
    }

    #[test]
    fn starts_in_setup_until_rules_are_confirmed() {
        let mut m = Machine::new(&Policy::default());
        assert_eq!(m.state(), State::Setup);
        m.step(Input::Boot {
            vpn_ok: true,
            rules_present: false,
        })
        .unwrap();
        assert_eq!(
            (m.state(), m.setup_reason()),
            (State::Setup, Some(SetupReason::RulesUnconfirmed))
        );
    }

    #[test]
    fn scenario_2_drop_by_event_then_two_successes() {
        let mut m = booted();
        let fx = m.step(Input::RouteLost).unwrap();
        assert_eq!(m.state(), State::Down);
        assert!(has(&fx, Effect::FreezeBubble));
        assert!(has(
            &fx,
            Effect::Notify {
                notice: Notice::Down { bubble: true }
            }
        ));
        assert!(
            !changes_rules(&fx),
            "a drop never touches the rules: they are permanent"
        );
        let fx1 = m.step(Input::CheckResult { ok: true }).unwrap();
        assert_eq!(m.state(), State::Down, "one success is not enough");
        let fx2 = m.step(Input::CheckResult { ok: true }).unwrap();
        assert_eq!(m.state(), State::Ok);
        assert!(has(&fx2, Effect::ThawBubble));
        assert!(!changes_rules(&fx1) && !changes_rules(&fx2));
    }

    #[test]
    fn silent_drop_needs_threshold_failures() {
        let mut m = booted();
        m.step(Input::CheckResult { ok: false }).unwrap();
        assert_eq!(m.state(), State::Ok);
        m.step(Input::CheckResult { ok: false }).unwrap();
        assert_eq!(m.state(), State::Down);
    }

    #[test]
    fn after_a_failure_checks_come_faster() {
        let mut m = booted();
        let fx = m.step(Input::CheckResult { ok: false }).unwrap();
        assert!(has(
            &fx,
            Effect::ScheduleCheck {
                after: m.speed().after_fail
            }
        ));
        let fx = m.step(Input::CheckResult { ok: true }).unwrap();
        assert!(has(
            &fx,
            Effect::ScheduleCheck {
                after: m.speed().interval
            }
        ));
    }

    #[test]
    fn scenario_3_happ_turned_off_keeps_blocking() {
        let mut m = booted();
        let fx = m.step(Input::HappTurnedOff).unwrap();
        assert_eq!(m.state(), State::Off);
        assert!(!changes_rules(&fx));
    }

    #[test]
    fn scenario_4_pause_removes_rules_with_service_timer() {
        let mut m = booted();
        let fx = m.step(Input::Pause { minutes: Some(15) }).unwrap();
        assert_eq!(m.state(), State::Paused);
        assert!(has(&fx, Effect::RemoveRules));
        assert!(has(
            &fx,
            Effect::StartTimer {
                timer: Timer::Pause,
                after: Duration::from_secs(900)
            }
        ));
        let fx = m.step(Input::Resume { vpn_ok: true }).unwrap();
        assert_eq!(m.state(), State::Ok);
        assert!(has(&fx, Effect::ApplyRules));
    }

    #[test]
    fn pause_until_reboot_has_no_timer() {
        let mut m = booted();
        let fx = m.step(Input::Pause { minutes: None }).unwrap();
        assert!(!fx.iter().any(|e| matches!(e, Effect::StartTimer { .. })));
    }

    #[test]
    fn scenario_5_pause_timer_without_vpn_restores_rules_anyway() {
        let mut m = booted();
        m.step(Input::Pause { minutes: Some(5) }).unwrap();
        let fx = m.step(Input::PauseTimer { vpn_ok: false }).unwrap();
        assert_eq!(m.state(), State::Down);
        assert!(has(&fx, Effect::ApplyRules));
        assert!(has(
            &fx,
            Effect::Notify {
                notice: Notice::PauseEndedWithoutVpn
            }
        ));
    }

    #[test]
    fn resume_without_vpn_asks_the_user() {
        let mut m = booted();
        m.step(Input::Pause { minutes: Some(5) }).unwrap();
        let fx = m.step(Input::Resume { vpn_ok: false }).unwrap();
        assert_eq!(m.state(), State::Paused);
        assert!(has(
            &fx,
            Effect::Notify {
                notice: Notice::ResumeNeedsChoice
            }
        ));
        let fx = m.step(Input::ProtectNow).unwrap();
        assert_eq!(m.state(), State::Down);
        assert!(has(&fx, Effect::ApplyRules));
    }

    #[test]
    fn scenario_16_rules_change_reverts_when_timer_ends() {
        let mut m = booted();
        let fx = m.step(Input::RulesChange).unwrap();
        assert_eq!(m.state(), State::Checking);
        assert!(has(
            &fx,
            Effect::StartTimer {
                timer: Timer::RulesChange,
                after: Duration::from_secs(12)
            }
        ));
        let fx = m.step(Input::RulesTimer).unwrap();
        assert_eq!(m.state(), State::Ok);
        assert!(has(&fx, Effect::DiscardPendingRules));
        assert!(has(
            &fx,
            Effect::Log {
                code: LogCode::RulesReverted
            }
        ));
    }

    #[test]
    fn scenario_1_rules_change_commits_after_vpn_check() {
        let mut m = booted();
        m.step(Input::RulesChange).unwrap();
        let fx = m.step(Input::CheckResult { ok: true }).unwrap();
        assert_eq!(m.state(), State::Ok);
        assert!(has(&fx, Effect::CommitPendingRules));
        assert!(
            fx.iter().any(|e| matches!(e, Effect::RunCanary { .. })),
            "canary after every rules change"
        );
        assert_eq!(m.busy(), None);
    }

    #[test]
    fn scenario_22_second_command_is_rejected() {
        let mut m = booted();
        m.step(Input::RulesChange).unwrap();
        assert_eq!(m.step(Input::RulesChange), Err(Rejected::Busy(Busy::Rules)));
    }

    #[test]
    fn route_loss_during_policy_check_discards_the_candidate_and_stays_down() {
        for event in [Input::RouteLost, Input::HappExited] {
            let mut m = booted();
            m.step(Input::RulesChange).unwrap();
            let fx = m.step(event).unwrap();
            assert_eq!((m.state(), m.busy()), (State::Down, None));
            assert!(has(&fx, Effect::DiscardPendingRules));
            assert!(!has(&fx, Effect::ThawBubble));
            m.step(Input::RulesTimer).unwrap();
            assert_eq!(m.state(), State::Down);
            assert!(!has(
                &m.step(Input::CheckResult { ok: true }).unwrap(),
                Effect::CommitPendingRules
            ));
        }
    }

    #[test]
    fn an_interrupted_rules_check_never_leaves_a_busy_or_pending_candidate() {
        for event in [
            Input::Canary { leaked: true },
            Input::BindingChanged,
            Input::ControllerLost,
            Input::SetupProblem(SetupReason::RulesUnconfirmed),
        ] {
            let mut m = booted();
            m.step(Input::RulesChange).unwrap();
            let fx = m.step(event).unwrap();
            assert_eq!(m.busy(), None, "{event:?}");
            assert!(has(&fx, Effect::DiscardPendingRules), "{event:?}");
            assert!(has(
                &fx,
                Effect::CancelTimer {
                    timer: Timer::RulesChange
                }
            ));
            assert!(!has(&fx, Effect::ThawBubble), "{event:?}");
        }
    }

    #[test]
    fn route_loss_during_breach_cannot_recover_to_old_ok_on_filter_readback() {
        let mut m = booted();
        m.step(Input::Canary { leaked: true }).unwrap();
        m.step(Input::RouteLost).unwrap();
        assert_eq!(m.state(), State::Breach);
        m.step(Input::Canary { leaked: false }).unwrap();
        assert_eq!(m.state(), State::Down);
    }

    #[test]
    fn failed_checks_during_policy_review_do_not_resurrect_stale_ok_at_timeout() {
        let mut m = booted();
        m.step(Input::RulesChange).unwrap();
        for _ in 0..m.speed().threshold {
            m.step(Input::CheckResult { ok: false }).unwrap();
        }
        m.step(Input::RulesTimer).unwrap();
        assert_eq!((m.state(), m.busy()), (State::Down, None));
    }

    #[test]
    fn higher_priority_command_preempts_a_rules_change() {
        let mut m = booted();
        m.step(Input::RulesChange).unwrap();
        let fx = m.step(Input::Pause { minutes: Some(5) }).unwrap();
        assert_eq!(m.state(), State::Paused);
        assert!(has(&fx, Effect::DiscardPendingRules));
        assert_eq!(m.busy(), None);
    }

    #[test]
    fn rules_change_while_paused_is_saved_for_later() {
        let mut m = booted();
        m.step(Input::Pause { minutes: Some(5) }).unwrap();
        let fx = m.step(Input::RulesChange).unwrap();
        assert_eq!(m.state(), State::Paused);
        assert!(has(&fx, Effect::CommitPendingRules));
    }

    #[test]
    fn scenario_24_portal_closes_when_vpn_answers() {
        let mut m = booted();
        let fx = m.step(Input::Portal).unwrap();
        assert_eq!(m.state(), State::Portal);
        assert!(has(&fx, Effect::OpenPortal));
        assert!(has(
            &fx,
            Effect::StartTimer {
                timer: Timer::Portal,
                after: Duration::from_secs(120)
            }
        ));
        let fx = m.step(Input::CheckResult { ok: true }).unwrap();
        assert_eq!(m.state(), State::Ok);
        assert!(has(&fx, Effect::ApplyRules));
    }

    #[test]
    fn portal_timer_without_vpn_goes_down() {
        let mut m = booted();
        m.step(Input::Portal).unwrap();
        m.step(Input::PortalEnd { vpn_ok: false }).unwrap();
        assert_eq!(m.state(), State::Down);
    }

    #[test]
    fn scenario_38_canary_breach_and_recovery() {
        let mut m = booted();
        m.step(Input::Canary { leaked: false }).unwrap();
        assert_eq!(m.state(), State::Ok);
        let fx = m.step(Input::Canary { leaked: true }).unwrap();
        assert_eq!(m.state(), State::Breach);
        assert!(has(&fx, Effect::ReapplyRules));
        assert!(has(
            &fx,
            Effect::Notify {
                notice: Notice::Breach
            }
        ));
        let fx = m.step(Input::Canary { leaked: false }).unwrap();
        assert_eq!(m.state(), State::Ok);
        assert!(has(
            &fx,
            Effect::Log {
                code: LogCode::BreachRestored
            }
        ));
    }

    #[test]
    fn canary_is_ignored_while_rules_are_off() {
        let mut m = booted();
        m.step(Input::Pause { minutes: Some(5) }).unwrap();
        m.step(Input::Canary { leaked: true }).unwrap();
        assert_eq!(m.state(), State::Paused);
    }

    #[test]
    fn scenario_39_quarantine_and_lift() {
        let mut m = booted();
        let fx = m.step(Input::Lockdown).unwrap();
        assert_eq!(m.state(), State::Lockdown);
        assert!(has(&fx, Effect::ApplyLockdown));
        let fx = m.step(Input::Unlock { vpn_ok: true }).unwrap();
        assert_eq!(m.state(), State::Ok);
        assert!(has(&fx, Effect::LiftLockdown));
    }

    #[test]
    fn quarantine_repair_preserves_the_mode_and_release_does_not_restore_rules() {
        let mut m = booted();
        m.step(Input::Lockdown).unwrap();
        let repair = m.step(Input::Canary { leaked: true }).unwrap();
        assert_eq!(m.state(), State::Lockdown);
        assert!(has(&repair, Effect::ReapplyRules));
        assert!(!has(&repair, Effect::LiftLockdown));
        let release = m.step(Input::Release).unwrap();
        assert_eq!(m.setup_reason(), Some(SetupReason::Released));
        assert!(has(&release, Effect::RemoveRules));
        assert!(!has(&release, Effect::LiftLockdown));
    }

    #[test]
    fn confirmed_whole_pc_can_apply_while_the_tunnel_is_down() {
        let mut m = booted();
        m.step(Input::RouteLost).unwrap();
        let effects = m.step(Input::ConfirmWholePc).unwrap();
        assert!(has(&effects, Effect::CommitPendingRules));
        assert_eq!(m.state(), State::Down);
        assert!(m.busy().is_none());
    }

    #[test]
    fn scenario_48_block_everything_from_down() {
        let mut m = booted();
        m.step(Input::RouteLost).unwrap();
        m.step(Input::Lockdown).unwrap();
        assert_eq!(m.state(), State::Lockdown);
    }

    #[test]
    fn auto_quarantine_after_timer() {
        let mut p = Policy::default();
        p.auto_quarantine_s = 30;
        let mut m = Machine::new(&p);
        m.step(Input::Boot {
            vpn_ok: true,
            rules_present: true,
        })
        .unwrap();
        let fx = m.step(Input::RouteLost).unwrap();
        assert!(has(
            &fx,
            Effect::StartTimer {
                timer: Timer::AutoQuarantine,
                after: Duration::from_secs(30)
            }
        ));
        m.step(Input::AutoQuarantineTimer).unwrap();
        assert_eq!(m.state(), State::Lockdown);
    }

    #[test]
    fn whole_pc_leaves_apps_open_unless_closing_is_requested() {
        assert!(!Policy::default().close_on_down);
        for close_on_down in [false, true] {
            let p = Policy {
                mode: NetMode::Whole,
                close_on_down,
                ..Policy::default()
            };
            let mut m = Machine::new(&p);
            m.step(Input::Boot {
                vpn_ok: true,
                rules_present: true,
            })
            .unwrap();
            let fx = m.step(Input::RouteLost).unwrap();
            assert_eq!(has(&fx, Effect::CloseProtected), close_on_down);
            assert!(!has(&fx, Effect::FreezeBubble));
            assert!(has(
                &fx,
                Effect::Notify {
                    notice: Notice::Down { bubble: false }
                }
            ));
        }
    }

    #[test]
    fn scenario_20_controller_lost_and_back() {
        let mut m = booted();
        let fx = m.step(Input::ControllerLost).unwrap();
        assert_eq!(m.state(), State::NoCtrl);
        assert!(
            !changes_rules(&fx),
            "rules stay while the controller is down"
        );
        m.step(Input::ControllerBack).unwrap();
        assert_eq!(m.state(), State::Ok);
    }

    #[test]
    fn scenario_27_happ_binding_changed() {
        let mut m = booted();
        m.step(Input::BindingChanged).unwrap();
        assert_eq!(m.state(), State::Stale);
        m.step(Input::BindingConfirmed { vpn_ok: true }).unwrap();
        assert_eq!(m.state(), State::Ok);
    }

    #[test]
    fn scenario_14_release_removes_rules_and_needs_setup() {
        let mut m = booted();
        m.step(Input::RulesChange).unwrap();
        let fx = m.step(Input::Release).unwrap();
        assert_eq!(
            (m.state(), m.setup_reason()),
            (State::Setup, Some(SetupReason::Released))
        );
        assert!(has(&fx, Effect::RemoveRules) && has(&fx, Effect::DiscardPendingRules));
        m.step(Input::SetupResolved { vpn_ok: true }).unwrap();
        assert_eq!(m.state(), State::Ok);
    }

    #[test]
    fn breach_is_not_left_while_the_canary_still_leaks() {
        let mut m = booted();
        m.step(Input::Canary { leaked: true }).unwrap();
        let fx = m.step(Input::Canary { leaked: true }).unwrap();
        assert_eq!(m.state(), State::Breach);
        assert!(has(
            &fx,
            Effect::RunCanary {
                after: BREACH_RECHECK
            }
        ));
    }

    #[test]
    fn instant_preset_reconfigure() {
        let mut m = booted();
        let mut p = Policy::default();
        p.speed = SpeedPreset::Instant;
        m.reconfigure(&p);
        assert_eq!(m.speed().interval, Duration::from_secs(30));
        p.check_targets = vec!["https://vpn.example.test/status".into()];
        m.reconfigure(&p);
        assert_eq!(m.speed().interval, Duration::from_secs(1));
    }

    #[test]
    fn tray_faces_cover_all_states() {
        use State::*;
        let faces: Vec<&str> = [
            Ok, Down, Off, Paused, Portal, Checking, Setup, Stale, Breach, Lockdown, NoCtrl,
        ]
        .iter()
        .map(|s| s.face().as_str())
        .collect();
        assert_eq!(
            faces,
            [
                "ok", "down", "off", "paused", "paused", "checking", "warn", "warn", "breach",
                "lockdown", "warn"
            ]
        );
    }

    #[test]
    fn state_serialises_with_spec_names() {
        assert_eq!(serde_json::to_string(&State::NoCtrl).unwrap(), "\"NOCTRL\"");
        assert_eq!(serde_json::to_string(&State::Ok).unwrap(), "\"OK\"");
        assert_eq!(
            serde_json::to_string(&State::Lockdown).unwrap(),
            "\"LOCKDOWN\""
        );
    }
}
