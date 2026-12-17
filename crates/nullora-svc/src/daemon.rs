use crate::api::{self, Request, MAX_PAUSE_MIN};
use crate::check::{self, CheckResult};
use crate::host::{OsHost, RuleSet};
use crate::journal::Journal;
use crate::recovery;
use crate::runtime::{Runtime, Wake};
use nullora_core::{Input, Rejected, SetupReason, State, Timer};
use nullora_policy::{file_name, weakenings, BubbleAction, NetMode, Policy};
use nullora_win::{net, procs};
use serde_json::{json, Value};
use std::cell::RefCell;
use std::collections::{BTreeSet, HashMap};
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::Mutex;
use std::time::{Duration, Instant};

const POLL: Duration = Duration::from_secs(1);
const REPLY_TIMEOUT: Duration = Duration::from_secs(20);
const MAX_PROBES: usize = 3;
const RULES_RETRY: Duration = Duration::from_secs(10);
const CANARY_RECHECK: Duration = Duration::from_millis(300);

static PROBES: AtomicUsize = AtomicUsize::new(0);

struct ProbeSlot;

impl ProbeSlot {
    fn take() -> Option<Self> {
        if PROBES.fetch_add(1, Ordering::SeqCst) < MAX_PROBES {
            return Some(Self);
        }
        PROBES.fetch_sub(1, Ordering::SeqCst);
        None
    }
}

impl Drop for ProbeSlot {
    fn drop(&mut self) {
        PROBES.fetch_sub(1, Ordering::SeqCst);
    }
}
const HAPP_NAMES: [&str; 3] = ["happ.exe", "xray.exe", "sing-box.exe"];
const VPN_PROGRAMS: &[&str] = &[
    "happ.exe",
    "incy.exe",
    "incy-desktop.exe",
    "v2raytun.exe",
    "xray.exe",
    "sing-box.exe",
    "v2ray.exe",
    "wireguard.exe",
    "openvpn.exe",
    "openvpnserv.exe",
    "hysteria.exe",
    "mihomo.exe",
];

pub struct Options {
    pub dry: bool,
    pub data_dir: PathBuf,
    pub pipe: String,
}

impl Options {
    pub fn service() -> Self {
        let base = std::env::var("ProgramData").unwrap_or_else(|_| r"C:\ProgramData".into());
        Self {
            dry: false,
            data_dir: PathBuf::from(base).join("Nullora"),
            pipe: api::PIPE.into(),
        }
    }

    pub fn dry_run() -> Self {
        let base = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".into());
        Self {
            dry: true,
            data_dir: PathBuf::from(base).join("Nullora").join("dry-run"),
            pipe: api::DRY_PIPE.into(),
        }
    }
}

enum Msg {
    Request(String, Sender<String>, Instant),
    CheckDone {
        result: CheckResult,
        luid: Option<u64>,
    },
}

struct Daemon {
    rt: Runtime<OsHost>,
    journal: Rc<RefCell<Journal>>,
    tx: Sender<Msg>,
    policy_path: PathBuf,
    policy_known: bool,
    simulated: bool,
    happ_running: bool,
    check_running: bool,
    canary: Option<(Instant, bool)>,
    next_canary: Instant,
    rules_stale: Option<Instant>,
}

fn load_policy(path: &Path, journal: &mut Journal) -> (Policy, bool) {
    let Ok(bytes) = std::fs::read(path) else {
        journal.add("info", "policy", "no policy file yet: defaults are used");
        return (Policy::default(), false);
    };
    match Policy::from_json(&bytes) {
        Ok(p) => (p, true),
        Err(e) => {
            journal.add(
                "alarm",
                "policy",
                format!("policy file rejected ({e}); defaults are used"),
            );
            (Policy::default(), false)
        }
    }
}

fn save_policy(path: &Path, policy: &Policy) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, policy.to_json())?;
    std::fs::rename(&tmp, path)
}

fn rejected(r: Rejected) -> String {
    match r {
        Rejected::Busy(b) => format!(
            "busy:{}",
            serde_json::to_value(b)
                .unwrap_or_default()
                .as_str()
                .unwrap_or("?")
        ),
        Rejected::NotNow(s) => format!(
            "notNow:{}",
            serde_json::to_value(s)
                .unwrap_or_default()
                .as_str()
                .unwrap_or("?")
        ),
    }
}

pub fn run(opts: Options, stop: Receiver<()>) -> Result<(), String> {
    let journal = Rc::new(RefCell::new(Journal::open(
        &opts.data_dir.join("log").join("service.log"),
    )));
    journal.borrow_mut().add(
        "info",
        "start",
        format!(
            "Nullora service {} started{}",
            env!("CARGO_PKG_VERSION"),
            if opts.dry {
                " in DRY-RUN mode: no rules, no freezing"
            } else {
                ""
            }
        ),
    );
    let policy_path = opts.data_dir.join("policy.json");
    let (policy, policy_known) = load_policy(&policy_path, &mut journal.borrow_mut());
    let (host, no_admin) = match OsHost::new(
        opts.dry,
        policy.clone(),
        opts.data_dir.clone(),
        Rc::clone(&journal),
    ) {
        Ok(h) => (h, false),
        Err(e) => {
            journal
                .borrow_mut()
                .add("alarm", "wfp", format!("cannot open WFP: {e}"));
            let h = OsHost::new(
                true,
                policy.clone(),
                opts.data_dir.clone(),
                Rc::clone(&journal),
            )
            .map_err(|e| e.to_string())?;
            (h, true)
        }
    };
    let (tx, rx) = channel();
    let mut d = Daemon {
        rt: Runtime::new(&policy, host),
        journal,
        tx: tx.clone(),
        policy_path,
        policy_known,
        simulated: opts.dry,
        happ_running: false,
        check_running: false,
        canary: None,
        next_canary: Instant::now() + Duration::from_secs(10),
        rules_stale: None,
    };
    let controller = if opts.dry {
        nullora_win::identity::current_sid().ok()
    } else {
        nullora_win::identity::controller()
    };
    if let Err(e) = start_pipe(&opts.pipe, tx, controller) {
        d.note("alarm", "pipe", &e);
        return Err(e);
    }
    d.boot(no_admin);

    let mut next_poll = Instant::now();
    loop {
        if stop.try_recv().is_ok() {
            break;
        }
        let now = Instant::now();
        if now >= next_poll {
            d.poll(now);
            next_poll = now + POLL;
        }
        for wake in d.rt.tick(now) {
            match wake {
                Wake::Check => d.start_check(),
                Wake::Canary => d.run_canary(now),
            }
        }
        if now >= d.next_canary {
            d.run_canary(now);
        }
        let wait =
            d.rt.sleep_for(now, next_poll.saturating_duration_since(now));
        match rx.recv_timeout(wait) {
            Ok(Msg::Request(line, reply, received)) => {
                let answer = d.handle(&line, &reply, received);
                if let Some(a) = answer {
                    reply.send(a).ok();
                }
            }
            Ok(Msg::CheckDone { result, luid }) => d.check_done(result, luid),
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
    d.rt.host_mut().thaw_all();
    d.journal
        .borrow_mut()
        .add("info", "stop", "service stopped; rules stay in place");
    Ok(())
}

fn start_pipe(name: &str, tx: Sender<Msg>, controller: Option<String>) -> Result<(), String> {
    let listener =
        nullora_win::pipe::bind(name, &nullora_win::pipe::control_acl(controller.as_deref()))
            .map_err(|e| format!("cannot create the control pipe {name}: {e}"))?;
    let tx = Mutex::new(tx);
    std::thread::Builder::new()
        .name("pipe".into())
        .spawn(move || {
            listener
                .run(move |line, peer| {
                    if !peer.is_some_and(|peer| peer.can_control(controller.as_deref())) {
                        return api::err(api::ACCESS_DENIED);
                    }
                    let (rtx, rrx) = channel();
                    let sent = tx
                        .lock()
                        .map(|t| {
                            t.send(Msg::Request(line.to_string(), rtx, Instant::now()))
                                .is_ok()
                        })
                        .unwrap_or(false);
                    if !sent {
                        return api::err("service is stopping");
                    }
                    rrx.recv_timeout(REPLY_TIMEOUT)
                        .unwrap_or_else(|_| api::err("service did not answer in time"))
                })
                .ok();
        })
        .map(|_| ())
        .map_err(|e| e.to_string())
}

fn should_restore_rules(had_rules: bool, intended: bool) -> bool {
    had_rules || intended
}

fn is_happ_tunnel(tunnel: Option<&net::Iface>) -> bool {
    tunnel.is_some_and(|adapter| {
        [adapter.alias.as_str(), adapter.description.as_str()]
            .iter()
            .any(|value| value.to_ascii_lowercase().contains("happ"))
    })
}

fn tcp_connections(
    processes: &[procs::Proc],
    wanted: impl Fn(&str) -> bool,
) -> std::io::Result<BTreeSet<(String, SocketAddr)>> {
    let apps: HashMap<_, _> = processes
        .iter()
        .filter(|app| wanted(&app.name))
        .filter_map(|app| procs::image_path(app.pid).map(|path| (app.pid, path)))
        .collect();
    if apps.is_empty() {
        return Ok(BTreeSet::new());
    }
    let mut peers = BTreeSet::new();
    for (pid, remote) in net::established_tcp_peers()? {
        let address = remote.ip().to_canonical();
        if remote.port() == 0
            || address.is_unspecified()
            || address.is_loopback()
            || address.is_multicast()
        {
            continue;
        }
        if let Some(path) = apps.get(&pid) {
            peers.insert((path.clone(), SocketAddr::new(address, remote.port())));
        }
    }
    Ok(peers)
}

fn vpn_connection_hints() -> std::io::Result<Value> {
    Ok(json!(tcp_connections(&procs::processes()?, |process| {
        VPN_PROGRAMS
            .iter()
            .any(|name| process.eq_ignore_ascii_case(name))
    })?
    .into_iter()
    .take(12)
    .map(|(path, peer)| json!({
        "programPath": path,
        "address": peer.ip(),
        "port": peer.port(),
        "proto": "tcp",
    }))
    .collect::<Vec<_>>()))
}

impl Daemon {
    fn note(&self, level: &'static str, code: &str, text: impl Into<String>) {
        self.journal.borrow_mut().add(level, code, text);
    }

    fn feed(&mut self, input: Input) -> Result<(), Rejected> {
        let r = self.rt.feed(Instant::now(), input);
        if std::mem::take(&mut self.rt.host_mut().committed) {
            self.policy_known = true;
            let policy = self.rt.host().policy.clone();
            self.rt.reconfigure(&policy);
            if let Err(e) = save_policy(&self.policy_path, &policy) {
                self.note("alarm", "policy", format!("cannot save policy: {e}"));
            }
        }
        r
    }

    fn boot(&mut self, no_admin: bool) {
        self.rt.host_mut().tun = net::tunnel();
        let had_rules = self.rt.host().rules_present();
        let intended = self.rt.host().protection_intended();
        let restore = self.policy_known && should_restore_rules(had_rules, intended);

        if restore {
            if let Err(e) = self.rt.host_mut().set_rules(RuleSet::Normal) {
                self.note("warn", "rules", format!("early rule restore: {e}"));
            }
        }

        let procs = procs::processes().unwrap_or_default();
        let changed = self.rt.host_mut().update_bubble(&procs);
        self.happ_running = procs
            .iter()
            .any(|p| HAPP_NAMES.contains(&p.name.to_lowercase().as_str()));
        if restore && (changed || self.rt.host().rules == RuleSet::Off) {
            if let Err(e) = self.rt.host_mut().set_rules(RuleSet::Normal) {
                self.note("alarm", "rules", format!("cannot refresh rules: {e}"));
                self.rules_stale = Some(Instant::now() + RULES_RETRY);
            }
        } else if !restore && (had_rules || intended) {
            self.note(
                "alarm",
                "policy",
                "existing protection retained because settings could not be read",
            );
        }
        let rules_present = self.policy_known && self.rt.host().rules_present();
        let vpn_ok = self.rt.host().tun.is_some();
        self.feed(Input::Boot {
            vpn_ok,
            rules_present,
        })
        .ok();
        if no_admin {
            self.feed(Input::SetupProblem(SetupReason::NoAdmin)).ok();
        } else if rules_present && vpn_ok {
            self.start_check();
        }
    }

    fn poll(&mut self, now: Instant) {
        let tun = net::tunnel();
        let old = self.rt.host().tun.clone();
        match (&old, &tun) {
            (Some(o), None) => {
                self.note(
                    "warn",
                    "tunnel",
                    format!("tunnel adapter {} is gone", o.alias),
                );
                self.rt.host_mut().tun = None;
                self.rt.host_mut().set_observed_servers([]);
                self.rt.host_mut().last_check = None;
                self.refresh_rules("tunnel disappeared");
                self.feed(Input::RouteLost).ok();
            }
            (o, Some(n)) if o.as_ref().map(|o| o.luid) != Some(n.luid) => {
                self.note(
                    "info",
                    "tunnel",
                    format!("tunnel adapter {} (LUID {})", n.alias, n.luid),
                );
                self.rt.host_mut().tun = tun.clone();
                self.rt.host_mut().set_observed_servers([]);
                self.rt.host_mut().last_check = None;
                self.refresh_rules("tunnel changed");
                if self.rt.state() == State::Down {
                    self.start_check();
                }
            }
            _ => {}
        }
        let Ok(list) = procs::processes() else {
            if self.rt.host_mut().set_observed_servers([]) {
                self.refresh_rules("selected VPN connection unavailable");
            }
            return;
        };
        let happ = list
            .iter()
            .any(|p| HAPP_NAMES.contains(&p.name.to_lowercase().as_str()));
        if self.happ_running && !happ && is_happ_tunnel(self.rt.host().tun.as_ref()) {
            self.note("warn", "happ", "Happ / Xray process ended");
            self.feed(Input::HappExited).ok();
        }
        self.happ_running = happ;
        let host = self.rt.host();
        let watched: BTreeSet<_> = host
            .policy
            .bubbles
            .iter()
            .filter(|bubble| {
                bubble.enabled && host.policy.mode == NetMode::Bubble && host.tun.is_some()
            })
            .filter_map(|bubble| bubble.vpn_server.as_ref())
            .map(|peer| file_name(&peer.program_path).to_ascii_lowercase())
            .collect();
        let observed = if watched.is_empty() {
            BTreeSet::new()
        } else {
            tcp_connections(&list, |name| watched.contains(&name.to_ascii_lowercase()))
                .unwrap_or_default()
        };
        let servers_changed = self.rt.host_mut().set_observed_servers(observed);
        if self.rt.host_mut().update_bubble(&list) {
            self.refresh_rules("new program in the bubble");
        } else if servers_changed {
            self.refresh_rules("selected VPN connection changed");
        } else if self.rules_stale.is_some_and(|at| now >= at) {
            self.refresh_rules("retry after a failed update");
        }
        let host = self.rt.host();
        if matches!(self.rt.state(), State::Down | State::Off)
            && host.policy.mode == NetMode::Bubble
            && host.policy.bubble_action == BubbleAction::Kill
            && host.rules != RuleSet::Off
            && !host.bubble.is_empty()
        {
            self.rt.host_mut().close_bubble_processes();
        }
    }

    fn refresh_rules(&mut self, why: &str) {
        let host = self.rt.host();
        let set = if host.rules != RuleSet::Off {
            host.rules
        } else if self.rules_stale.is_some() && self.policy_known && host.protection_intended() {
            RuleSet::Normal
        } else {
            self.rules_stale = None;
            return;
        };
        self.note("info", "rules", format!("updating rules: {why}"));
        match self.rt.host_mut().set_rules(set) {
            Ok(()) => {
                self.rules_stale = None;
                let host = self.rt.host();
                if self.rt.machine().setup_reason() == Some(SetupReason::RulesUnconfirmed)
                    && host.rules_present()
                    && host.protection_intended()
                {
                    let vpn_ok = host.tun.is_some();
                    self.feed(Input::Boot {
                        vpn_ok,
                        rules_present: true,
                    })
                    .ok();
                    if vpn_ok {
                        self.start_check();
                    }
                }
            }
            Err(e) => {
                self.note("alarm", "rules", format!("cannot update rules: {e}"));
                self.rules_stale = Some(Instant::now() + RULES_RETRY);
            }
        }
    }

    fn timeout(&self) -> Duration {
        self.rt.machine().speed().timeout
    }

    fn start_check(&mut self) {
        if self.rt.host().policy.check_targets.is_empty() {
            let ok = self.rt.host_mut().quick_check();
            self.feed(Input::CheckResult { ok }).ok();
            return;
        }
        if self.check_running {
            return;
        }
        self.check_running = true;
        let targets = self.rt.host().policy.check_targets.clone();
        let tun = self.rt.host().tun.as_ref();
        let index = tun.map(|adapter| adapter.index);
        let luid = tun.map(|adapter| adapter.luid);
        let timeout = self.timeout();
        let tx = self.tx.clone();
        std::thread::spawn(move || {
            let result = check::run(&targets, index, timeout);
            tx.send(Msg::CheckDone { result, luid }).ok()
        });
    }

    fn check_done(&mut self, r: CheckResult, luid: Option<u64>) {
        self.check_running = false;
        if self.rt.host().policy.check_targets.is_empty() {
            return;
        }
        if self.rt.host().tun.as_ref().map(|adapter| adapter.luid) != luid {
            self.start_check();
            return;
        }
        let ok = r.ok;
        if !ok {
            self.note(
                "warn",
                "check",
                format!("check failed: {}", r.error.clone().unwrap_or_default()),
            );
        }
        self.rt.host_mut().last_check = Some(r);
        self.feed(Input::CheckResult { ok }).ok();
    }

    fn run_canary(&mut self, now: Instant) {
        let minutes = u64::from(self.rt.host().policy.canary_min.max(1));
        self.next_canary = now + Duration::from_secs(minutes * 60);
        let mut changed = self.rt.host().filters_changed();
        if changed == Some(true) {
            std::thread::sleep(CANARY_RECHECK);
            changed = self.rt.host().filters_changed();
        }
        let Some(leaked) = changed else {
            self.canary = None;
            return;
        };
        if leaked {
            self.note(
                "alarm",
                "canary",
                "Active Nullora filters differ from the installed set",
            );
        }
        self.canary = Some((now, leaked));
        self.feed(Input::Canary { leaked }).ok();
    }

    fn handle(&mut self, line: &str, reply: &Sender<String>, received: Instant) -> Option<String> {
        let req: Request = match serde_json::from_str(line) {
            Ok(r) => r,
            Err(e) => return Some(api::err(format!("bad request: {e}"))),
        };
        let input = match req {
            Request::Status => return Some(api::ok(self.status())),
            Request::Log { since } => {
                return Some(api::ok(json!(self.journal.borrow().since(since))));
            }
            Request::ClearLog => {
                return Some(match self.journal.borrow_mut().clear() {
                    Ok(()) => api::ok(json!(true)),
                    Err(_) => api::err("could not clear the local history"),
                });
            }
            Request::PolicyDefault => {
                return Some(api::ok(
                    serde_json::to_value(Policy::default()).unwrap_or_default(),
                ));
            }
            Request::PolicyGet => {
                return Some(api::ok(
                    serde_json::to_value(&self.rt.host().policy).unwrap_or_default(),
                ));
            }
            Request::Check => {
                if self.rt.host().policy.check_targets.is_empty() {
                    return Some(api::err(check::CHECKS_DISABLED));
                }
                let Some(slot) = ProbeSlot::take() else {
                    return Some(api::err("busy:checks"));
                };
                let targets = self.rt.host().policy.check_targets.clone();
                let tun = self.rt.host().tun.as_ref().map(|t| t.index);
                let t = self.timeout();
                let reply = reply.clone();
                std::thread::spawn(move || {
                    let _slot = slot;
                    let r = check::run(&targets, tun, t);
                    reply
                        .send(api::ok(serde_json::to_value(r).unwrap_or_default()))
                        .ok();
                });
                self.note("info", "check.manual", "manual check requested");
                return None;
            }
            Request::Diagnose => return self.diagnose(reply.clone()),
            Request::VpnConnectionHints => {
                return Some(match vpn_connection_hints() {
                    Ok(peers) => api::ok(peers),
                    Err(_) => api::err("could not read local VPN connections"),
                });
            }
            Request::PolicySet {
                policy,
                confirm,
                confirm_close,
            } => return Some(self.policy_set(*policy, confirm, confirm_close)),
            Request::Pause { minutes } => {
                if minutes.is_some_and(|m| m == 0 || m > MAX_PAUSE_MIN) {
                    return Some(api::err(format!("minutes must be 1..={MAX_PAUSE_MIN}")));
                }
                Input::Pause { minutes }
            }
            Request::Resume => Input::Resume {
                vpn_ok: self.rt.host_mut().recent_check(),
            },
            Request::ProtectNow => Input::ProtectNow,
            Request::Lockdown => Input::Lockdown,
            Request::Unlock => Input::Unlock {
                vpn_ok: self.rt.host_mut().recent_check(),
            },
            Request::Release => {
                return Some(if self.release_protection() {
                    api::ok(self.status())
                } else {
                    api::err(recovery::RULES_FAILED)
                });
            }
            Request::EmergencyRelease { confirm } => {
                return Some(self.emergency_release(confirm, received));
            }
            Request::AckReopenedApps { paths } => {
                self.rt.host_mut().acknowledge_reopened_apps(&paths);
                return Some(api::ok(json!(true)));
            }
            Request::SetupDone => Input::SetupResolved {
                vpn_ok: self.rt.host_mut().recent_check(),
            },
            Request::Portal if self.rt.host().policy.mode == NetMode::Whole => {
                return Some(api::err(
                    "notNow:portal is unavailable with whole PC protection",
                ));
            }
            Request::Portal => Input::Portal,
            Request::PortalEnd => Input::PortalEnd {
                vpn_ok: self.rt.host_mut().recent_check(),
            },
        };
        self.note("info", "command", format!("{input:?}"));
        Some(match self.feed(input) {
            Ok(()) => api::ok(self.status()),
            Err(r) => api::err(rejected(r)),
        })
    }

    fn release_protection(&mut self) -> bool {
        let host = self.rt.host();
        if !self.simulated && (host.dry || host.set_intended(false).is_err()) {
            return false;
        }
        self.note("info", "command", "Release");
        self.feed(Input::Release).is_ok()
            && self.rt.machine().setup_reason() == Some(SetupReason::Released)
            && self.rt.host().rules == RuleSet::Off
            && !self.rt.host().rules_present()
    }

    fn emergency_release(&mut self, confirm: bool, received: Instant) -> String {
        if !confirm {
            return api::err("emergency:confirmation-required");
        }
        if received.elapsed() >= Duration::from_secs(8) {
            return api::err(recovery::EXPIRED);
        }
        let host = self.rt.host();
        let closed = if self.simulated {
            recovery::ClosedApps::default()
        } else {
            if host.dry {
                return api::err(recovery::NEEDS_ADMIN);
            }
            if self.policy_known {
                match recovery::close_bubble_apps(&host.policy) {
                    Ok(closed) => closed,
                    Err(error) => {
                        self.note(
                            "alarm",
                            "emergency.apps",
                            format!("could not close bubble apps: {error}"),
                        );
                        return api::err(recovery::APPS_RUNNING);
                    }
                }
            } else if host.rules_present() || host.protection_intended() {
                return api::err(recovery::POLICY_UNAVAILABLE);
            } else {
                recovery::ClosedApps::default()
            }
        };
        if !self.release_protection() {
            return api::err(recovery::RULES_FAILED);
        }
        self.note(
            "warn",
            "emergency.release",
            format!("emergency release; {} app processes closed", closed.count),
        );
        api::ok(
            json!({ "dryRun": self.simulated, "closed": closed.count, "closedApps": closed.names }),
        )
    }

    fn policy_set(&mut self, policy: Policy, confirm: bool, confirm_close: bool) -> String {
        if let Some(busy) = self.rt.machine().busy() {
            return api::err(rejected(Rejected::Busy(busy)));
        }
        if let Err(errors) = policy.validate() {
            let list: Vec<String> = errors.iter().map(ToString::to_string).collect();
            return api::err(format!("invalid policy: {}", list.join("; ")));
        }
        if policy.bubble_action == BubbleAction::Kill
            && self.rt.host().policy.bubble_action != BubbleAction::Kill
            && !confirm_close
        {
            return api::err(api::BUBBLE_CLOSE_CONFIRM);
        }
        if policy.mode == NetMode::Whole {
            if self.rt.state() == State::Portal {
                return api::err("notNow:close captive portal mode first");
            }
            if self.rt.host().policy.mode != NetMode::Whole && !confirm {
                return api::err("whole PC protection needs confirmation");
            }
            if !self.rt.host().dry
                && policy
                    .whole_pc
                    .iter()
                    .flat_map(|settings| &settings.peers)
                    .any(|peer| !Path::new(&peer.program_path).is_file())
            {
                return api::err("wholePc.peers: VPN executable not found");
            }
        }
        let weak = weakenings(&self.rt.host().policy, &policy);
        if !weak.is_empty() && !confirm {
            return api::err(format!("weakens protection, confirm needed: {weak:?}"));
        }
        let current = &self.rt.host().policy;
        if current.bubble_action != policy.bubble_action {
            let mut action_only = current.clone();
            action_only.bubble_action = policy.bubble_action;
            if action_only == policy {
                if let Err(e) = save_policy(&self.policy_path, &policy) {
                    self.note("alarm", "policy", format!("cannot save bubble action: {e}"));
                    return api::err("bubble:action-save-failed");
                }
                self.policy_known = true;
                self.rt.reconfigure(&policy);
                self.rt.host_mut().policy = policy;
                self.note("info", "policy", "bubble action saved");
                return api::ok(self.status());
            }
        }
        let starting_whole_pc =
            policy.mode == NetMode::Whole && self.rt.host().policy.mode != NetMode::Whole;
        self.rt.host_mut().set_pending(policy.clone());
        self.note("info", "policy", "new policy received");
        let input = if starting_whole_pc {
            Input::ConfirmWholePc
        } else {
            Input::RulesChange
        };
        match self.feed(input) {
            Ok(()) if self.rt.machine().busy().is_some() || self.rt.host().policy == policy => {
                api::ok(self.status())
            }
            Ok(()) => api::err("could not apply the new settings"),
            Err(r) => api::err(rejected(r)),
        }
    }

    fn diagnose(&mut self, reply: Sender<String>) -> Option<String> {
        let Some(slot) = ProbeSlot::take() else {
            return Some(api::err("busy:checks"));
        };
        let h = self.rt.host();
        let state = self.rt.state();
        let enabled = h.policy.bubbles.iter().filter(|b| b.enabled).count();
        let programs = h.policy.enabled_apps().count();
        let running = h.bubble.len();
        let scope = if h.policy.mode == NetMode::Whole {
            vec![
                json!({ "id": "scope", "ok": if h.dry { Value::Null } else { json!(h.rules != RuleSet::Off && h.filter_count() > 0) }, "value": "whole" }),
            ]
        } else {
            let covered = h.covered_apps();
            let unconfirmed: BTreeSet<_> = h
                .policy
                .enabled_apps()
                .filter_map(|(bubble, app)| {
                    let paths = covered.get(bubble.id.as_str());
                    (!paths.is_some_and(|paths| paths.contains(&app.path.as_str())))
                        .then_some(app.name.as_str())
                })
                .collect();
            let mut rows = vec![
                json!({ "id": "bubbles", "ok": if enabled == 0 { json!(false) } else if running == 0 { Value::Null } else { json!(true) },
                "value": { "bubbles": enabled, "programs": programs, "processes": running } }),
            ];
            if !h.dry && programs > 0 {
                rows.push(json!({ "id": "coverage", "ok": unconfirmed.is_empty(), "value": unconfirmed.iter().take(6).collect::<Vec<_>>(), "total": unconfirmed.len() }));
            }
            let bindings = h.bubble_servers();
            if !bindings.is_empty() {
                let waiting: Vec<_> = h
                    .policy
                    .bubbles
                    .iter()
                    .filter(|bubble| bindings.get(bubble.id.as_str()) == Some(&false))
                    .map(|bubble| &bubble.name)
                    .collect();
                rows.push(
                    json!({ "id": "vpnServers", "ok": waiting.is_empty(), "value": waiting }),
                );
            }
            rows
        };
        let mut local = vec![
            json!({ "id": "service", "ok": true, "value": env!("CARGO_PKG_VERSION"), "dryRun": h.dry }),
            json!({ "id": "rights", "ok": if h.dry { Value::Null } else { json!(h.wfp_ready()) } }),
            json!({ "id": "tunnel", "ok": h.tun.is_some(), "value": h.tun.as_ref().map(|t| t.alias.clone()) }),
            json!({ "id": "happ", "ok": if self.happ_running { json!(true) } else { Value::Null } }),
            json!({ "id": "rules", "ok": h.rules != RuleSet::Off && h.filter_count() > 0, "value": h.filter_count(), "set": h.rules }),
            json!({ "id": "integrity", "ok": h.filters_changed().map_or(Value::Null, |changed| json!(!changed)) }),
            json!({ "id": "state", "ok": state == State::Ok, "value": state }),
        ];
        local.extend(scope);
        let targets = h.policy.check_targets.clone();
        let tun = h.tun.as_ref().map(|t| t.index);
        let timeout = self.timeout();
        self.note("info", "diagnose", "full check requested");
        std::thread::spawn(move || {
            let _slot = slot;
            let r = check::run(&targets, tun, timeout);
            let checks_enabled = !targets.is_empty();
            local.insert(
                3,
                json!({ "id": "route", "ok": checks_enabled.then_some(r.via_tunnel), "reason": r.reason, "value": r.target }),
            );
            local.insert(
                4,
                json!({ "id": "internet", "ok": checks_enabled.then_some(r.ok), "value": checks_enabled.then_some(r.ms), "reason": r.reason, "error": checks_enabled.then_some(r.error).flatten() }),
            );
            reply.send(api::ok(json!({ "items": local }))).ok();
        });
        None
    }

    fn status(&self) -> Value {
        let now = Instant::now();
        let m = self.rt.machine();
        let h = self.rt.host();
        let secs = |d: Option<Duration>| d.map(|d| d.as_secs());
        let ago = |at: Option<Instant>| at.map(|a| now.saturating_duration_since(a).as_secs());
        let journal = self.journal.borrow();
        json!({
            "version": env!("CARGO_PKG_VERSION"),
            "dryRun": h.dry,
            "checksEnabled": !h.policy.check_targets.is_empty(),
            "state": m.state(),
            "prev": m.previous(),
            "face": m.state().face().as_str(),
            "setupReason": m.setup_reason(),
            "fails": m.fails(),
            "threshold": m.speed().threshold,
            "busy": m.busy(),
            "mode": h.policy.mode,
            "pauseLeftS": secs(self.rt.timer_left(Timer::Pause, now)),
            "portalLeftS": secs(self.rt.timer_left(Timer::Portal, now)),
            "rulesTimerLeftS": secs(self.rt.timer_left(Timer::RulesChange, now)),
            "nextCheckS": secs(self.rt.check_in(now)),
            "tunnel": h.tun.as_ref().map(|t| json!({
                "alias": t.alias, "description": t.description, "luid": t.luid, "index": t.index
            })),
            "happRunning": self.happ_running,
            "lastCheck": h.last_check.as_ref().filter(|_| !h.policy.check_targets.is_empty()).map(|c| {
                let mut v = serde_json::to_value(c).unwrap_or_default();
                v["agoS"] = json!(ago(c.at));
                v
            }),
            "rules": {
                "set": h.rules,
                "filters": h.filter_count(),
                "paths": h.paths,
                "coveredApps": h.covered_apps(),
                "learned": h.learned.iter().map(|(id, set)| (id.clone(), set.len())).collect::<std::collections::BTreeMap<_, _>>(),
            },
            "bubble": { "processes": h.bubble, "coveredProcesses": h.covered_processes(), "freezing": h.freezing, "frozen": h.frozen.len() },
            "outageApps": h.outage_apps(),
            "lastOutageClosureAgoS": ago(h.last_outage_close),
            "bubbleServers": h.bubble_servers(),
            "canary": self.canary.map(|(at, leaked)| json!({ "agoS": ago(Some(at)), "leaked": leaked })),
            "lastFailure": h.last_failure.as_ref().map(|(t, text)| json!({ "t": t, "text": text })),
            "lastLogId": journal.last_id(),
            "logClearedAt": journal.cleared_at(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn happ_exit_only_affects_its_own_tunnel() {
        let mut adapter = net::Iface {
            luid: 1,
            index: 2,
            alias: "WireGuard".into(),
            description: "WireGuard Tunnel".into(),
            up: true,
            if_type: 53,
        };
        assert!(!is_happ_tunnel(None));
        assert!(!is_happ_tunnel(Some(&adapter)));
        adapter.alias = "happ-xray".into();
        assert!(is_happ_tunnel(Some(&adapter)));
    }

    #[test]
    fn rules_are_restored_when_they_exist_or_were_wanted() {
        assert!(should_restore_rules(true, false));
        assert!(should_restore_rules(false, true));
        assert!(should_restore_rules(true, true));
        assert!(!should_restore_rules(false, false));
    }

    #[test]
    fn probe_slots_are_capped_and_freed() {
        let held: Vec<_> = (0..MAX_PROBES)
            .map(|_| ProbeSlot::take().unwrap())
            .collect();
        assert!(ProbeSlot::take().is_none());
        drop(held);
        assert!(ProbeSlot::take().is_some());
    }

    #[test]
    fn a_taken_pipe_name_stops_the_service_with_an_error() {
        let id = std::process::id();
        let name = format!("nullora-test-taken-{id}");
        let _owner = nullora_win::pipe::bind(&name, nullora_win::pipe::DEFAULT_SDDL).unwrap();
        let dir = std::env::temp_dir().join(format!("nullora-daemon-{id}"));
        let opts = Options {
            dry: true,
            data_dir: dir.clone(),
            pipe: name,
        };
        let (_keep, stop) = channel();
        let err = run(opts, stop).unwrap_err();
        assert!(err.contains("control pipe"));
        let log = std::fs::read_to_string(dir.join("log").join("service.log")).unwrap();
        assert!(log.contains("alarm") && log.contains("pipe"));
        std::fs::remove_dir_all(&dir).ok();
    }
}
