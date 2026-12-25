use crate::check::{self, CheckResult};
use crate::evidence::{Batch, Cache};
use crate::journal::Journal;
use crate::recovery::{normal_path, selected, stop_enabled_apps_with_report, Targets};
use crate::runtime::Host;
use nullora_core::{Effect, LogCode, Notice, State};
use nullora_policy::{file_name, App, Bubble, NetMode, Policy, PrivateAddr, Proto, VpnPeer};
use nullora_wfp::{Engine, FilterSpec, Session, VpnTransport, WfpError, PRIVATE_ALL};
use nullora_win::net::Iface;
use nullora_win::procs::{self, Proc, ProcessInfo};
use nullora_win::service::PROTECTION_FLAG as FLAG_FILE;
use serde::Serialize;
use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::net::{IpAddr, SocketAddr};
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::time::{Duration, Instant};

const MAX_LEARNED: usize = 200;
// Same freshness window as the UI's connection-evidence verdict.
const REOPEN_PROBE_MAX_AGE: Duration = Duration::from_secs(90);
const EXISTS_TTL: Duration = Duration::from_secs(20);

type ExistsCache = HashMap<PathBuf, (Instant, bool)>;

fn cached_file_exists(cache: &mut ExistsCache, p: &Path) -> bool {
    if let Some((at, found)) = cache.get(p) {
        if at.elapsed() < EXISTS_TTL {
            return *found;
        }
    }
    let found = p.is_absolute() && p.is_file();
    if cache.len() > 512 {
        cache.clear();
    }
    cache.insert(p.to_path_buf(), (Instant::now(), found));
    found
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum RuleSet {
    Off,
    Normal,
    Lockdown,
    Portal,
}

#[derive(Debug, Clone, Serialize)]
pub struct BubbleProc {
    pub pid: u32,
    pub name: String,
    pub path: Option<String>,
    pub frozen: bool,
    pub bubble: String,
    #[serde(skip)]
    pub start: Option<u64>,
}

pub struct OsHost {
    pub dry: bool,
    engine: Option<Engine>,
    pub policy: Policy,
    pending: Option<Policy>,
    pub committed: bool,
    data_dir: PathBuf,
    pub paths: Vec<PathBuf>,
    applied_paths: Vec<PathBuf>,
    pub learned: BTreeMap<String, BTreeSet<PathBuf>>,
    pub tun: Option<Iface>,
    observed_servers: BTreeSet<(String, IpAddr, u16)>,
    waiting_for_server: BTreeSet<String>,
    ids: Vec<u64>,
    applied_plan: Vec<FilterSpec>,
    pub rules_verified: Option<bool>,
    pub rules: RuleSet,
    pub freezing: bool,
    pub frozen: BTreeMap<u32, u64>,
    pub bubble: Vec<BubbleProc>,
    pub(crate) evidence: Cache,
    evidence_paths: BTreeSet<String>,
    pub(crate) evidence_rules_at: Option<Instant>,
    outage_closed: BTreeMap<String, (App, String)>,
    pub(crate) last_outage_close: Option<Instant>,
    pub last_check: Option<CheckResult>,
    pub last_failure: Option<(u64, String)>,
    exists: ExistsCache,
    journal: Rc<RefCell<Journal>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct OutageApp<'a> {
    path: &'a str,
    name: &'a str,
    can_reopen: bool,
    revision: &'a str,
}

pub fn expand_env(s: &str) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some(a) = rest.find('%') {
        let Some(b) = rest[a + 1..].find('%') else {
            break;
        };
        out.push_str(&rest[..a]);
        let var = &rest[a + 1..a + 1 + b];
        match std::env::var(var) {
            Ok(v) => out.push_str(&v),
            Err(_) => out.push_str(&rest[a..a + b + 2]),
        }
        rest = &rest[a + b + 2..];
    }
    out.push_str(rest);
    out
}

fn file_name_lower(path: &str) -> Option<String> {
    Path::new(path)
        .file_name()
        .map(|n| n.to_string_lossy().to_lowercase())
}

const INTERPRETERS: [&str; 19] = [
    "python.exe",
    "pythonw.exe",
    "py.exe",
    "node.exe",
    "bun.exe",
    "deno.exe",
    "uv.exe",
    "uvx.exe",
    "bash.exe",
    "sh.exe",
    "git.exe",
    "pwsh.exe",
    "powershell.exe",
    "cmd.exe",
    "conhost.exe",
    "ruby.exe",
    "perl.exe",
    "java.exe",
    "wsl.exe",
];

pub(crate) fn save_policy(path: &Path, policy: &Policy) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("json.tmp");
    let mut file = std::fs::File::create(&tmp)?;
    std::io::Write::write_all(&mut file, policy.to_json().as_bytes())?;
    file.sync_all()?;
    drop(file);
    std::fs::rename(&tmp, path)
}

fn in_windows_folder(p: &Path) -> bool {
    let windir = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
    let root = format!("{}\\", windir.trim_end_matches('\\').to_lowercase());
    p.to_string_lossy().to_lowercase().starts_with(&root)
}

fn shared_by_path(p: &Path) -> bool {
    in_windows_folder(p)
        || p.file_name()
            .is_some_and(|n| INTERPRETERS.contains(&n.to_string_lossy().to_lowercase().as_str()))
}

fn shared_browser(p: &Path) -> bool {
    file_name_lower(&p.to_string_lossy()).is_some_and(|name| {
        matches!(
            name.as_str(),
            "msedgewebview2.exe"
                | "webviewhost.exe"
                | "msedge.exe"
                | "chrome.exe"
                | "firefox.exe"
                | "brave.exe"
                | "opera.exe"
                | "vivaldi.exe"
                | "browser.exe"
        )
    })
}

fn prune_reserved_paths(
    policy: &Policy,
    learned: &mut BTreeMap<String, BTreeSet<PathBuf>>,
) -> usize {
    let mut removed = 0;
    for paths in learned.values_mut() {
        let before = paths.len();
        paths.retain(|path| !policy.bubble_path_reserved(&path.to_string_lossy()));
        removed += before - paths.len();
    }
    removed
}

impl OsHost {
    pub fn new(
        dry: bool,
        policy: Policy,
        data_dir: PathBuf,
        journal: Rc<RefCell<Journal>>,
    ) -> Result<Self, String> {
        let (engine, ids) = if dry {
            (None, Vec::new())
        } else {
            let e = Engine::open(Session::Persistent).map_err(|e| e.to_string())?;
            e.ensure_provider().map_err(|e| e.to_string())?;
            let ids = e.active_filter_ids().map_err(|e| e.to_string())?;
            (Some(e), ids)
        };
        let mut learned = std::fs::read_to_string(data_dir.join("learned.json"))
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        let removed = prune_reserved_paths(&policy, &mut learned);
        let mut host = Self {
            dry,
            engine,
            policy,
            pending: None,
            committed: false,
            data_dir,
            paths: Vec::new(),
            applied_paths: Vec::new(),
            learned,
            tun: None,
            observed_servers: BTreeSet::new(),
            waiting_for_server: BTreeSet::new(),
            applied_plan: Vec::new(),
            rules_verified: None,
            ids,
            rules: RuleSet::Off,
            freezing: false,
            frozen: BTreeMap::new(),
            bubble: Vec::new(),
            evidence: Cache::default(),
            evidence_paths: BTreeSet::new(),
            evidence_rules_at: None,
            outage_closed: BTreeMap::new(),
            last_outage_close: None,
            last_check: None,
            last_failure: None,
            exists: HashMap::new(),
            journal,
        };
        if removed > 0 {
            host.note(
                "warn",
                "learned.excluded",
                format!(
                    "removed {removed} VPN, Windows or Nullora files from saved bubble helpers"
                ),
            );
            host.save_learned().ok();
        }
        host.recompute_paths();
        Ok(host)
    }

    fn note(&self, level: &'static str, code: &str, text: impl Into<String>) {
        self.journal.borrow_mut().add(level, code, text);
    }

    fn dry_tag(&self) -> &'static str {
        if self.dry {
            " (dry-run: nothing applied)"
        } else {
            ""
        }
    }

    pub fn rules_present(&self) -> bool {
        !self.ids.is_empty()
    }

    pub fn filter_count(&self) -> usize {
        if self.dry {
            self.applied_plan.len()
        } else {
            self.ids.len()
        }
    }

    pub fn covered_apps(&self) -> BTreeMap<&str, Vec<&str>> {
        if self.applied_paths.is_empty() {
            return BTreeMap::new();
        }
        let paths: BTreeSet<_> = self
            .applied_paths
            .iter()
            .map(|path| path.to_string_lossy().replace('/', "\\").to_lowercase())
            .collect();
        let names: BTreeSet<_> = self
            .applied_paths
            .iter()
            .filter_map(|path| path.file_name())
            .map(|name| name.to_string_lossy().to_lowercase())
            .collect();
        self.policy
            .bubbles
            .iter()
            .filter(|bubble| bubble.enabled)
            .map(|bubble| {
                let covered = bubble
                    .apps
                    .iter()
                    .filter_map(|app| {
                        let path = expand_env(&app.path).replace('/', "\\").to_lowercase();
                        if self.policy.bubble_path_reserved(&path) {
                            return None;
                        }
                        let included = if path.contains('\\') {
                            paths.contains(&path)
                        } else {
                            names.contains(&path)
                        };
                        included.then_some(app.path.as_str())
                    })
                    .collect();
                (bubble.id.as_str(), covered)
            })
            .collect()
    }

    pub fn covered_processes(&self) -> Vec<u32> {
        if self.applied_paths.is_empty() {
            return Vec::new();
        }
        let paths: BTreeSet<_> = self
            .applied_paths
            .iter()
            .map(|path| path.to_string_lossy().replace('/', "\\").to_lowercase())
            .collect();
        self.bubble
            .iter()
            .filter_map(|process| {
                let path = process.path.as_ref()?.replace('/', "\\").to_lowercase();
                paths.contains(&path).then_some(process.pid)
            })
            .collect()
    }

    pub fn set_pending(&mut self, policy: Policy) {
        self.pending = Some(policy);
    }

    fn private_nets(&self) -> Vec<nullora_wfp::Net> {
        match self.policy.private_addr {
            PrivateAddr::All => PRIVATE_ALL.to_vec(),
            PrivateAddr::Gateway | PrivateAddr::None => Vec::new(),
        }
    }

    pub(crate) fn set_observed_servers(
        &mut self,
        connections: impl IntoIterator<Item = (String, SocketAddr)>,
    ) -> bool {
        let expected: BTreeSet<_> = self
            .policy
            .bubbles
            .iter()
            .filter(|bubble| bubble.enabled)
            .filter_map(|bubble| bubble.vpn_server.as_ref())
            .map(server_key)
            .collect();
        let observed = connections
            .into_iter()
            .map(|(path, peer)| (normal_path(&path), peer.ip().to_canonical(), peer.port()))
            .filter(|connection| expected.contains(connection))
            .collect();
        if self.observed_servers == observed {
            return false;
        }
        self.observed_servers = observed;
        true
    }

    fn bubble_paths(&self, bubble: &Bubble) -> BTreeSet<String> {
        bubble
            .apps
            .iter()
            .map(|app| normal_path(&expand_env(&app.path)))
            .chain(
                self.learned
                    .get(&bubble.id)
                    .into_iter()
                    .flatten()
                    .map(|path| normal_path(&path.to_string_lossy())),
            )
            .collect()
    }

    pub(crate) fn bubble_servers(&self) -> BTreeMap<&str, bool> {
        if self.policy.mode != NetMode::Bubble {
            return BTreeMap::new();
        }
        self.policy
            .bubbles
            .iter()
            .filter(|bubble| bubble.enabled)
            .filter_map(|bubble| {
                let peer = bubble.vpn_server.as_ref()?;
                let paths = self.bubble_paths(bubble);
                let blocked = self
                    .waiting_for_server
                    .iter()
                    .any(|path| paths.contains(path) || paths.contains(file_name(path)));
                Some((
                    bubble.id.as_str(),
                    self.rules == RuleSet::Normal
                        && self.tun.is_some()
                        && self.observed_servers.contains(&server_key(peer))
                        && !blocked,
                ))
            })
            .collect()
    }

    fn bubble_plan(&self, set: RuleSet, luid: u64) -> (Vec<FilterSpec>, BTreeSet<String>) {
        let bindings: Vec<_> = self
            .policy
            .bubbles
            .iter()
            .filter(|bubble| bubble.enabled)
            .filter_map(|bubble| {
                let key = server_key(bubble.vpn_server.as_ref()?);
                let ready = set == RuleSet::Normal && self.observed_servers.contains(&key);
                Some((self.bubble_paths(bubble), key, ready))
            })
            .collect();
        let mut automatic = Vec::new();
        let mut bound = Vec::new();
        let mut blocked = Vec::new();
        let mut waiting = BTreeSet::new();
        for path in &self.paths {
            let key = normal_path(&path.to_string_lossy());
            let name = file_name(&key);
            let mut matching = bindings
                .iter()
                .filter(|(paths, _, _)| paths.contains(key.as_str()) || paths.contains(name));
            match matching.next() {
                None => automatic.push(path.clone()),
                Some((_, peer, true))
                    if luid != 0 && matching.all(|(_, other, _)| peer == other) =>
                {
                    bound.push(path.clone());
                }
                Some(_) => {
                    waiting.insert(key);
                    blocked.push(path.clone());
                }
            }
        }
        let private = if luid == 0 {
            Vec::new()
        } else {
            self.private_nets()
        };
        let mut rules = match set {
            RuleSet::Off => return (Vec::new(), BTreeSet::new()),
            RuleSet::Normal => nullora_wfp::bubble(&automatic, luid, &private),
            RuleSet::Lockdown => nullora_wfp::lockdown(&automatic),
            RuleSet::Portal => nullora_wfp::portal(&automatic, luid, &private),
        };
        rules.extend(nullora_wfp::tunnel_only(&bound, luid));
        rules.extend(nullora_wfp::tunnel_only(&blocked, 0));
        (rules, waiting)
    }

    pub fn plan(&self, set: RuleSet) -> Vec<FilterSpec> {
        self.plan_with_bindings(set).0
    }

    fn plan_with_bindings(&self, set: RuleSet) -> (Vec<FilterSpec>, BTreeSet<String>) {
        let luid = self.tun.as_ref().map_or(0, |t| t.luid);
        if self.policy.mode == NetMode::Whole && set != RuleSet::Off {
            let peers = self
                .policy
                .whole_pc
                .iter()
                .flat_map(|settings| &settings.peers)
                .map(|peer| VpnTransport {
                    app: PathBuf::from(&peer.program_path),
                    address: peer.address.to_canonical(),
                    port: peer.port,
                    protocol: if peer.proto == Proto::Tcp { 6 } else { 17 },
                })
                .collect::<Vec<_>>();
            return (
                nullora_wfp::whole_pc(luid, &peers, set == RuleSet::Lockdown),
                BTreeSet::new(),
            );
        }
        self.bubble_plan(set, luid)
    }

    pub(crate) fn add_process_evidence(
        &self,
        status: &mut serde_json::Value,
        now: Instant,
        policy_known: bool,
        normal: bool,
    ) {
        let known = policy_known && self.policy.mode == NetMode::Bubble && self.pending.is_none();
        let checked = self
            .evidence_rules_at
            .is_some_and(|at| now.saturating_duration_since(at) <= Duration::from_secs(90));
        let coherent = known
            && normal
            && !self.dry
            && self.rules_verified == Some(true)
            && self.rules == RuleSet::Normal
            && self.rules_present()
            && self.wfp_ready()
            && self.tun.is_some()
            && checked;
        self.evidence
            .add_to_status(status, now, known, coherent, |bubble, path| {
                self.inspector_path_rule(bubble, path)
            });
    }

    // Called only for a complete recent sample with a coherent filter verification.
    // These are exact path conditions shared by the OS, not per-PID traffic observations.
    fn inspector_path_rule(&self, bubble: &str, path: &str) -> &'static str {
        let path = normal_path(path);
        if !self
            .policy
            .bubbles
            .iter()
            .any(|b| b.id == bubble && b.enabled)
            || self.waiting_for_server.contains(&path)
        {
            "unknown"
        } else if self.evidence_paths.contains(&path) {
            "verifiedPath"
        } else {
            "notInPlan"
        }
    }

    pub fn set_rules(&mut self, set: RuleSet) -> Result<(), String> {
        // A failed replace must not lend its old verification to a new status.
        self.evidence_rules_at = None;
        let (mut plan, mut waiting) = self.plan_with_bindings(set);
        let mut result = self
            .engine
            .as_ref()
            .map(|engine| engine.replace_owned_filters(&plan));
        if let Some(Err(WfpError::MissingAppPath(path))) = &result {
            if self.policy.mode == NetMode::Bubble && matches!(path.try_exists(), Ok(false)) {
                // A program update can remove a learned file while its path is still cached.
                self.exists.clear();
                self.recompute_paths();
                (plan, waiting) = self.plan_with_bindings(set);
                result = self
                    .engine
                    .as_ref()
                    .map(|engine| engine.replace_owned_filters(&plan));
            }
        }
        if let Some(result) = result {
            self.ids = result.map_err(|e| e.to_string())?;
        }
        self.evidence_paths =
            if self.policy.mode == NetMode::Bubble && set == RuleSet::Normal && !self.dry {
                planned_evidence_paths(&plan)
            } else {
                BTreeSet::new()
            };
        self.applied_plan = plan;
        self.rules = set;
        self.rules_verified = self.filters_changed().map(|changed| !changed);
        self.evidence_rules_at = (self.rules_verified == Some(true)).then(Instant::now);
        self.waiting_for_server = waiting;
        if set != RuleSet::Off && self.policy.mode == NetMode::Bubble {
            self.applied_paths.clone_from(&self.paths);
        } else {
            self.applied_paths.clear();
        }
        self.last_failure = None;
        if set == RuleSet::Normal && !self.dry {
            self.set_intended(true).ok();
        }
        self.note(
            "info",
            "rules",
            format!(
                "rules {set:?}: {} filters for {} programs{}",
                self.applied_plan.len(),
                self.paths.len(),
                self.dry_tag()
            ),
        );
        Ok(())
    }

    fn commit_pending_rules(&mut self) -> Result<(), String> {
        let Some(next) = self.pending.take() else {
            return Ok(());
        };
        let check_changed = next.check_targets != self.policy.check_targets
            || next.mode != self.policy.mode
            || (next.mode == NetMode::Whole && next.whole_pc != self.policy.whole_pc);
        let mut removed_apps = BTreeSet::new();
        let refresh_bubble =
            next.bubbles != self.policy.bubbles || next.whole_pc != self.policy.whole_pc;
        for old in &self.policy.bubbles {
            let new = next.bubbles.iter().find(|bubble| bubble.id == old.id);
            if new.is_none_or(|bubble| {
                old.apps.iter().any(|app| {
                    !bubble
                        .apps
                        .iter()
                        .any(|remaining| remaining.path.eq_ignore_ascii_case(&app.path))
                })
            }) {
                removed_apps.insert(old.id.clone());
            }
        }
        let sample_at = Instant::now();
        let sampled_from = procs::current_file_time();
        let processes = refresh_bubble
            .then(procs::processes)
            .transpose()
            .map_err(|error| {
                self.evidence.failed();
                error.to_string()
            })?;
        let previous = std::mem::replace(&mut self.policy, next);
        let staged = processes.map(|processes| {
            let mut learned = self.learned.clone();
            learned.retain(|id, _| !removed_apps.contains(id));
            let bubble = self.detect_bubble(&processes, sampled_from, &mut learned, |pid| {
                procs::process_info(pid).ok().flatten()
            });
            (std::mem::replace(&mut self.learned, learned), bubble)
        });
        let saved = if staged.is_some() {
            self.save_learned().map_err(|error| error.to_string())
        } else {
            Ok(())
        };
        let set = self.rules;
        let mut rules_updated = false;
        let applied = saved.and_then(|_| {
            self.recompute_paths();
            if set != RuleSet::Off {
                self.set_rules(set)?;
                rules_updated = true;
            }
            save_policy(&self.data_dir.join("policy.json"), &self.policy)
                .map_err(|error| error.to_string())
        });
        if let Err(error) = applied {
            // The staged observation belonged to the failed policy. Keep only the
            // previous epoch and mark its last sample retained until the next poll.
            self.evidence.failed();
            self.policy = previous;
            if let Some((learned, _)) = staged {
                self.learned = learned;
                self.save_learned().ok();
            }
            self.recompute_paths();
            if rules_updated {
                if let Err(rollback) = self.set_rules(set) {
                    self.rules_verified = None;
                    return Err(format!(
                        "could not save policy: {error}; could not restore rules: {rollback}"
                    ));
                }
            }
            return Err(error);
        }
        self.evidence.revise();
        if let Some((_, (bubble, batch))) = staged {
            self.evidence.accept(sample_at, batch);
            self.bubble = bubble;
            self.thaw_frozen(true);
        }
        if check_changed {
            self.last_check = None;
        }
        self.committed = true;
        Ok(())
    }

    pub fn wfp_ready(&self) -> bool {
        self.engine.is_some()
    }

    pub fn filters_changed(&self) -> Option<bool> {
        match &self.engine {
            Some(e) if self.rules != RuleSet::Off && !self.ids.is_empty() => {
                match e.active_filters_match(&self.ids, &self.applied_plan) {
                    Ok(matches) => Some(!matches),
                    Err(err) => {
                        self.note("warn", "canary", format!("cannot list filters: {err}"));
                        None
                    }
                }
            }
            _ => None,
        }
    }

    fn file_exists(&mut self, p: &Path) -> bool {
        cached_file_exists(&mut self.exists, p)
    }

    pub fn protection_intended(&self) -> bool {
        self.policy.boot_rules && self.data_dir.join(FLAG_FILE).is_file()
    }

    pub fn set_intended(&self, on: bool) -> std::io::Result<()> {
        let flag = self.data_dir.join(FLAG_FILE);
        let result = if on {
            std::fs::create_dir_all(&self.data_dir).and_then(|_| std::fs::write(&flag, b"1"))
        } else {
            match std::fs::remove_file(&flag) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
                _ => Ok(()),
            }
        };
        if let Err(e) = &result {
            self.note(
                "warn",
                "flag",
                format!("cannot update {}: {e}", flag.display()),
            );
        }
        result
    }

    fn keep_path(&self, p: &Path) -> bool {
        if self.policy.bubble_path_reserved(&p.to_string_lossy()) {
            return false;
        }
        if shared_browser(p) {
            return self.policy.enabled_apps().any(|(_, app)| {
                let configured = PathBuf::from(expand_env(&app.path));
                if configured.is_absolute() {
                    configured.as_os_str().eq_ignore_ascii_case(p.as_os_str())
                } else {
                    configured
                        .file_name()
                        .zip(p.file_name())
                        .is_some_and(|(a, b)| a.eq_ignore_ascii_case(b))
                }
            });
        }
        self.policy.interp_by_path || !shared_by_path(p)
    }

    pub fn recompute_paths(&mut self) -> bool {
        let enabled: BTreeSet<&str> = self
            .policy
            .bubbles
            .iter()
            .filter(|b| b.enabled)
            .map(|b| b.id.as_str())
            .collect();
        let candidates: BTreeSet<PathBuf> = self
            .learned
            .iter()
            .filter(|(id, _)| enabled.contains(id.as_str()))
            .flat_map(|(_, set)| set.iter().cloned())
            .collect();
        let explicit = self
            .policy
            .enabled_apps()
            .map(|(_, app)| PathBuf::from(expand_env(&app.path)))
            .filter(|path| {
                path.is_absolute()
                    && !self.policy.bubble_path_reserved(&path.to_string_lossy())
                    && (self.policy.interp_by_path || !in_windows_folder(path))
            })
            .collect::<BTreeSet<_>>();
        let mut paths = explicit
            .into_iter()
            .filter(|path| self.file_exists(path))
            .collect::<Vec<_>>();
        let discovered = candidates
            .into_iter()
            .filter(|path| self.keep_path(path))
            .collect::<Vec<_>>();
        for path in discovered {
            if !paths
                .iter()
                .any(|known| known.as_os_str().eq_ignore_ascii_case(path.as_os_str()))
                && self.file_exists(&path)
            {
                paths.push(path);
            }
        }
        if paths.len() > MAX_LEARNED {
            self.note(
                "alarm",
                "paths",
                format!(
                    "{} programs exceed the limit of {MAX_LEARNED}; the rest are not filtered",
                    paths.len()
                ),
            );
            paths.truncate(MAX_LEARNED);
        }
        let changed = paths != self.paths;
        self.paths = paths;
        changed
    }

    fn detect_bubble(
        &mut self,
        procs: &[Proc],
        sampled_from: u64,
        learned: &mut BTreeMap<String, BTreeSet<PathBuf>>,
        inspect: impl Fn(u32) -> Option<ProcessInfo>,
    ) -> (Vec<BubbleProc>, Batch) {
        let mut batch = Batch::default();
        learned.retain(|id, _| self.policy.bubbles.iter().any(|b| &b.id == id));
        prune_reserved_paths(&self.policy, learned);
        let mut seen = BTreeSet::new();
        let mut bubble = Vec::new();
        for b in self.policy.bubbles.iter().filter(|b| b.enabled) {
            let wanted = Targets::from_apps(b.apps.iter());
            let partial = std::cell::Cell::new(false);
            let members = selected(procs, &wanted, &self.policy, sampled_from, |pid| {
                let info = inspect(pid);
                if info
                    .as_ref()
                    .is_none_or(|i| i.start == 0 || i.start > sampled_from)
                {
                    partial.set(true);
                }
                Ok(info)
            })
            .unwrap_or_default();
            batch.partial |= partial.get();
            let set = learned.entry(b.id.clone()).or_default();
            for member in members {
                let p = member.process;
                let info = member.info;
                let path = PathBuf::from(&info.path);
                // Capture per-bubble membership BEFORE the legacy unique-PID list.
                batch.observe(&b.id, p, &info, member.configured, || {
                    if shared_browser(&path) {
                        "browser"
                    } else if shared_by_path(&path) {
                        "interpreterOrSystem"
                    } else {
                        "none"
                    }
                });
                if self.keep_path(&path) {
                    set.insert(path);
                }
                if !seen.insert(p.pid) {
                    continue;
                }
                let start = Some(info.start);
                bubble.push(BubbleProc {
                    pid: p.pid,
                    name: p.name.clone(),
                    path: Some(info.path),
                    frozen: start == self.frozen.get(&p.pid).copied(),
                    bubble: b.id.clone(),
                    start,
                });
            }
            if set.len() > MAX_LEARNED {
                set.retain(|p| cached_file_exists(&mut self.exists, p));
            }
            while set.len() > MAX_LEARNED {
                set.pop_last();
            }
        }
        (bubble, batch)
    }

    pub(crate) fn update_bubble(
        &mut self,
        procs: &[Proc],
        sampled_from: u64,
        sample_at: Option<Instant>,
    ) -> bool {
        let mut learned = self.learned.clone();
        let (bubble, batch) = self.detect_bubble(procs, sampled_from, &mut learned, |pid| {
            procs::process_info(pid).ok().flatten()
        });
        self.bubble = bubble;
        if let Some(at) = sample_at {
            self.evidence.accept(at, batch);
        } else {
            self.evidence.failed();
        }
        self.frozen
            .retain(|pid, _| procs.iter().any(|p| p.pid == *pid));
        if learned != self.learned {
            self.learned = learned;
            self.save_learned().ok();
        }
        let changed = self.recompute_paths();
        if self.freezing {
            self.freeze_all();
        }
        changed
    }

    fn save_learned(&self) -> std::io::Result<()> {
        let file = self.data_dir.join("learned.json");
        let tmp = file.with_extension("json.tmp");
        let saved = std::fs::create_dir_all(&self.data_dir)
            .and_then(|_| {
                let bytes =
                    serde_json::to_vec_pretty(&self.learned).map_err(std::io::Error::other)?;
                std::fs::write(&tmp, bytes)
            })
            .and_then(|_| std::fs::rename(&tmp, &file));
        if let Err(e) = saved {
            self.note(
                "warn",
                "learned",
                format!("cannot save {}: {e}", file.display()),
            );
            return Err(e);
        }
        Ok(())
    }

    fn freeze_all(&mut self) {
        let mut done = 0;
        let mut attempted = 0;
        for process in &mut self.bubble {
            if self
                .policy
                .bubble_path_reserved(process.path.as_deref().unwrap_or(&process.name))
            {
                continue;
            }
            let Some(start) = process.start else { continue };
            if self.frozen.get(&process.pid) == Some(&start) {
                continue;
            }
            attempted += 1;
            if self.dry || procs::suspend(process.pid, start).unwrap_or(false) {
                self.frozen.insert(process.pid, start);
                process.frozen = true;
                done += 1;
            }
        }
        if attempted == 0 {
            return;
        }
        self.note(
            "warn",
            "bubble.freeze",
            format!("froze {done} of {attempted} programs{}", self.dry_tag()),
        );
    }

    pub fn thaw_all(&mut self) {
        self.freezing = false;
        self.thaw_frozen(false);
    }

    fn thaw_frozen(&mut self, keep_selected: bool) {
        if self.frozen.is_empty() {
            return;
        }
        let mut done = 0;
        let mut failed = 0;
        let bubble = &self.bubble;
        self.frozen.retain(|pid, start| {
            if keep_selected
                && bubble
                    .iter()
                    .any(|p| p.pid == *pid && p.start == Some(*start))
            {
                return true;
            }
            let resumed = if self.dry {
                Ok(true)
            } else {
                procs::resume(*pid, *start)
            };
            if let Ok(resumed) = resumed {
                done += usize::from(resumed);
                false
            } else {
                failed += 1;
                true
            }
        });
        for process in &mut self.bubble {
            process.frozen =
                process.start.is_some() && process.start == self.frozen.get(&process.pid).copied();
        }
        if !keep_selected || done > 0 {
            self.note(
                "info",
                "bubble.thaw",
                format!("thawed {done} programs{}", self.dry_tag()),
            );
        }
        if failed > 0 {
            self.note(
                "warn",
                "bubble.thaw-failed",
                format!("could not resume {failed} programs"),
            );
        }
    }

    fn configured_app_at(&self, path: &str) -> Option<&App> {
        let name = file_name(path);
        self.policy.enabled_apps().map(|(_, app)| app).find(|app| {
            let configured = normal_path(&expand_env(&app.path));
            configured == path || configured == name
        })
    }

    pub(crate) fn outage_apps(&self) -> Vec<OutageApp<'_>> {
        if self.outage_closed.is_empty() {
            return Vec::new();
        }
        let verified = self.rules_verified == Some(true)
            && self.tun.is_some()
            && !self.policy.check_targets.is_empty()
            && self.last_check.as_ref().is_some_and(|check| {
                check.ok
                    && check.via_tunnel
                    && check
                        .at
                        .is_some_and(|at| at.elapsed() <= REOPEN_PROBE_MAX_AGE)
            });
        let paths: BTreeSet<_> = if self.policy.mode == NetMode::Whole {
            BTreeSet::new()
        } else {
            self.applied_paths
                .iter()
                .map(|path| normal_path(&path.to_string_lossy()))
                .collect()
        };
        let pinned = self.bubble_servers();
        let blocked_pins: BTreeSet<_> = self
            .policy
            .bubbles
            .iter()
            .filter(|b| {
                self.policy.mode == NetMode::Bubble
                    && b.enabled
                    && b.vpn_server.is_some()
                    && pinned.get(b.id.as_str()) != Some(&true)
            })
            .flat_map(|b| self.bubble_paths(b))
            .collect();
        self.outage_closed
            .iter()
            .map(|(key, (app, revision))| {
                let can_reopen = verified
                    && self.rules == RuleSet::Normal
                    && self.configured_app_at(key).is_some()
                    && !blocked_pins.contains(key)
                    && !blocked_pins.contains(file_name(key))
                    && !self.waiting_for_server.contains(file_name(key))
                    && !self.waiting_for_server.contains(key)
                    && (self.policy.mode == NetMode::Whole || paths.contains(key));
                OutageApp {
                    path: &app.path,
                    name: &app.name,
                    can_reopen,
                    revision,
                }
            })
            .collect()
    }

    pub(crate) fn acknowledge_reviewed_outage_app(
        &mut self,
        entry: &crate::api::ReviewedOutageApp,
    ) -> bool {
        let key = normal_path(&entry.path);
        match self.outage_closed.entry(key) {
            std::collections::btree_map::Entry::Occupied(e)
                if e.get().0.path == entry.path && e.get().1 == entry.revision =>
            {
                e.remove();
                true
            }
            _ => false,
        }
    }

    pub fn close_bubble_processes(&mut self) {
        if self.dry {
            return;
        }
        match stop_enabled_apps_with_report(&self.policy) {
            Ok(report) => {
                for path in report.apps {
                    let key = normal_path(&path);
                    let Some(name) = self.configured_app_at(&key).map(|app| app.name.clone())
                    else {
                        continue;
                    };
                    // Revision is a local freshness marker, never a credential.
                    static NEXT: std::sync::atomic::AtomicU64 =
                        std::sync::atomic::AtomicU64::new(0);
                    let seq = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                    let time = std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .unwrap_or_default()
                        .as_nanos();
                    let revision = format!("{:x}-{time:x}-{seq:x}", std::process::id());
                    self.outage_closed
                        .insert(key, (App { name, path }, revision));
                    if self.outage_closed.len() > MAX_LEARNED {
                        self.outage_closed.pop_first();
                    }
                }
                let closed = report.closed;
                let failed = report.failed;
                if closed > 0 {
                    self.last_outage_close = Some(Instant::now());
                    self.note("warn", "bubble.kill", format!("closed {closed} programs"));
                }
                if failed > 0 {
                    self.note(
                        "warn",
                        "bubble.kill-failed",
                        format!("could not close {failed} programs"),
                    );
                }
            }
            Err(e) => self.note(
                "warn",
                "bubble.kill-failed",
                format!("could not inspect programs: {e}"),
            ),
        }
    }

    pub fn recent_check(&mut self) -> bool {
        if self.policy.check_targets.is_empty() {
            return self.quick_check();
        }
        let fresh = self
            .last_check
            .as_ref()
            .and_then(|c| c.at)
            .is_some_and(|at| at.elapsed() < Duration::from_secs(4));
        if fresh {
            return self.last_check.as_ref().is_some_and(|c| c.ok);
        }
        self.quick_check()
    }

    pub fn quick_check(&mut self) -> bool {
        if self.policy.check_targets.is_empty() {
            self.last_check = None;
            return self.tun.is_some();
        }
        let r = check::run(
            &self.policy.check_targets,
            self.tun.as_ref(),
            check::MIN_TIMEOUT,
        );
        let ok = r.ok;
        self.last_check = Some(r);
        ok
    }
}

fn planned_evidence_paths(plan: &[FilterSpec]) -> BTreeSet<String> {
    plan.iter()
        .flat_map(|f| &f.conds)
        .filter_map(|c| match c {
            nullora_wfp::Cond::App(p) => Some(p),
            _ => None,
        })
        .collect::<BTreeSet<_>>()
        .into_iter()
        .map(|p| normal_path(&p.to_string_lossy()))
        .collect()
}

fn server_key(peer: &VpnPeer) -> (String, IpAddr, u16) {
    (
        normal_path(&peer.program_path),
        peer.address.to_canonical(),
        peer.port,
    )
}

impl Host for OsHost {
    fn exec(&mut self, effect: Effect) -> Result<(), String> {
        match effect {
            Effect::ApplyRules | Effect::LiftLockdown => self.set_rules(RuleSet::Normal),
            Effect::ReapplyRules => self.set_rules(self.rules),
            Effect::RemoveRules => self.set_rules(RuleSet::Off),
            Effect::ApplyLockdown => self.set_rules(RuleSet::Lockdown),
            Effect::OpenPortal => self.set_rules(RuleSet::Portal),
            Effect::CommitPendingRules => self.commit_pending_rules(),
            Effect::DiscardPendingRules => {
                self.pending = None;
                Ok(())
            }
            Effect::FreezeBubble | Effect::SoftCloseBubble => {
                self.freezing = true;
                self.freeze_all();
                Ok(())
            }
            Effect::ThawBubble => {
                self.thaw_all();
                Ok(())
            }
            Effect::KillBubble | Effect::CloseProtected => {
                self.close_bubble_processes();
                Ok(())
            }
            other => Err(format!("unexpected effect {other:?}")),
        }
    }

    fn vpn_ok(&mut self) -> bool {
        self.quick_check()
    }

    fn notify(&mut self, notice: Notice) {
        let text = match notice {
            Notice::Down { bubble: true } => {
                "VPN disconnected. Nullora restricts network access for apps in bubbles."
            }
            Notice::Down { bubble: false } => {
                "VPN dropped: the internet is blocked until it is back."
            }
            Notice::Breach => "Protection rules were changed from outside — restoring them.",
            Notice::PauseEndedWithoutVpn if self.policy.mode == NetMode::Whole => {
                "Pause ended. Connections outside the VPN are blocked across this PC."
            }
            Notice::PauseEndedWithoutVpn => {
                "Pause ended. Protected apps stay blocked until the VPN is back."
            }
            Notice::ResumeNeedsChoice => {
                "VPN is not up: turn protection on anyway or keep the pause?"
            }
            Notice::Released => "Protection rules removed.",
        };
        let code = serde_json::to_value(notice)
            .ok()
            .and_then(|v| match v {
                serde_json::Value::String(s) => Some(s),
                serde_json::Value::Object(m) => m.keys().next().cloned(),
                _ => None,
            })
            .unwrap_or_else(|| "notice".into());
        self.note("notice", &format!("notice.{code}"), text);
    }

    fn log(&mut self, code: LogCode) {
        self.note("info", "machine", format!("{code:?}"));
    }

    fn state_changed(&mut self, from: State, to: State) {
        let level = match to {
            State::Breach | State::Lockdown => "alarm",
            State::Down | State::Off | State::Setup | State::Stale | State::NoCtrl => "warn",
            _ => "info",
        };
        self.note(level, "state", format!("{from:?} → {to:?}"));
    }

    fn failed(&mut self, effect: Effect, error: &str) {
        self.last_failure = Some((crate::journal::unix_ms(), error.to_string()));
        self.note("alarm", "effect.failed", format!("{effect:?}: {error}"));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use nullora_policy::{App, Bubble};

    #[test]
    fn dry_run_does_not_confirm_filter_integrity() {
        assert_eq!(dry_host().filters_changed(), None);
    }

    fn dry_host() -> OsHost {
        use std::sync::atomic::{AtomicUsize, Ordering};
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let id = NEXT.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!("nullora-host-{}-{id}", std::process::id()));
        OsHost::new(
            true,
            Policy::default(),
            dir,
            Rc::new(RefCell::new(Journal::default())),
        )
        .unwrap()
    }

    #[test]
    fn interpreters_and_windows_folder_are_shared() {
        assert!(shared_by_path(Path::new(
            r"C:\Program Files\Git\usr\bin\bash.exe"
        )));
        assert!(shared_by_path(Path::new(r"C:\Python\python.exe")));
        assert!(shared_by_path(Path::new(r"C:\Windows\System32\whoami.exe")));
        assert!(!shared_by_path(Path::new(
            r"C:\Program Files\WindowsApps\Claude_1\app\claude.exe"
        )));
    }

    #[test]
    fn a_missing_vpn_only_leaves_app_scoped_filters() {
        use nullora_wfp::{Action, Cond, Layer};
        let mut h = dry_host();
        h.policy.private_addr = PrivateAddr::All;
        let app = PathBuf::from(r"C:\Apps\protected.exe");
        h.paths = vec![app.clone()];
        for set in [RuleSet::Normal, RuleSet::Lockdown, RuleSet::Portal] {
            let plan = h.plan(set);
            assert!(plan.iter().all(|rule| {
                Layer::BUBBLE.contains(&rule.layer)
                    && rule
                        .conds
                        .iter()
                        .filter_map(|cond| match cond {
                            Cond::App(path) => Some(path),
                            _ => None,
                        })
                        .eq([&app])
                    && !rule
                        .conds
                        .iter()
                        .any(|c| matches!(c, Cond::LocalInterface(_) | Cond::RemoteNet(_)))
            }));
            for layer in Layer::BUBBLE {
                assert!(plan.iter().any(|rule| {
                    rule.layer == layer
                        && rule.action == Action::Block
                        && rule.conds == [Cond::App(app.clone())]
                }));
            }
        }
    }

    #[test]
    fn a_pinned_bubble_only_allows_the_tunnel_while_its_server_is_observed() {
        use nullora_wfp::{Action, Cond};
        let mut host = dry_host();
        let mut pinned = host.policy.bubbles[0].clone();
        let vpn_path = r"C:\VPN\client.exe".to_owned();
        let address: IpAddr = "203.0.113.8".parse().unwrap();
        pinned.id = "pinned".into();
        pinned.vpn_server = Some(VpnPeer {
            program_path: vpn_path.clone(),
            address,
            port: 443,
            proto: Proto::Tcp,
        });
        let primary = PathBuf::from(r"C:\Apps\Claude.exe");
        let helper = PathBuf::from(r"C:\Apps\helper.exe");
        let unbound = PathBuf::from(r"C:\Apps\Other.exe");
        host.policy.bubbles = vec![pinned.clone()];
        host.learned
            .insert(pinned.id.clone(), [helper.clone()].into());
        host.paths = vec![primary.clone(), helper.clone(), unbound.clone()];
        host.tun = Some(Iface {
            luid: 7,
            index: 15,
            alias: "test-vpn".into(),
            description: "Test VPN".into(),
            up: true,
            if_type: 53,
        });
        let permits_tunnel = |host: &OsHost, app: &PathBuf| {
            host.plan(RuleSet::Normal).iter().any(|rule| {
                rule.action == Action::Permit
                    && rule.conds.contains(&Cond::LocalInterface(7))
                    && rule.conds.contains(&Cond::App(app.clone()))
            })
        };
        assert!(!permits_tunnel(&host, &primary));
        assert!(!permits_tunnel(&host, &helper));
        assert!(permits_tunnel(&host, &unbound));
        assert!(!host.set_observed_servers([(vpn_path.clone(), SocketAddr::new(address, 80))]));
        assert!(host.set_observed_servers([(vpn_path, SocketAddr::new(address, 443))]));
        host.set_rules(RuleSet::Normal).unwrap();
        assert_eq!(host.bubble_servers().get("pinned"), Some(&true));
        assert!(permits_tunnel(&host, &primary));
        assert!(permits_tunnel(&host, &helper));
        assert!(!host.plan(RuleSet::Normal).iter().any(|rule| {
            rule.action == Action::Permit
                && rule.conds.contains(&Cond::Loopback)
                && rule.conds.contains(&Cond::App(primary.clone()))
        }));

        pinned.id = "different-server".into();
        pinned.vpn_server.as_mut().unwrap().port = 8443;
        host.policy.bubbles.push(pinned);
        host.set_rules(RuleSet::Normal).unwrap();
        assert!(!permits_tunnel(&host, &primary));
        assert_eq!(host.bubble_servers().get("pinned"), Some(&false));
        assert!(host.set_observed_servers([]));
        assert!(!permits_tunnel(&host, &helper));
        assert!(permits_tunnel(&host, &unbound));
    }

    #[test]
    fn a_shared_browser_is_only_filtered_if_selected() {
        let mut h = dry_host();
        h.policy.interp_by_path = true;
        let browser = Path::new(r"C:\Apps\Chrome\chrome.exe");
        let webview = Path::new(r"C:\Shared\msedgewebview2.exe");
        assert!(!h.keep_path(browser));
        assert!(!h.keep_path(webview));
        h.policy.bubbles[0].apps.push(App {
            name: "Chrome".into(),
            path: "chrome.exe".into(),
        });
        assert!(h.keep_path(browser));
        assert!(!h.keep_path(webview));
    }

    #[test]
    fn env_expansion_keeps_unknown_vars() {
        std::env::set_var("NULLORA_TEST_X", "C:\\x");
        assert_eq!(expand_env("%NULLORA_TEST_X%\\a.exe"), "C:\\x\\a.exe");
        assert_eq!(expand_env("%NO_SUCH_VAR_1%\\a"), "%NO_SUCH_VAR_1%\\a");
        assert_eq!(expand_env("plain"), "plain");
    }

    #[test]
    fn bubble_is_built_from_the_protected_name_and_skips_windows_paths() {
        let mut h = dry_host();
        h.policy.bubbles = vec![
            Bubble {
                id: "tools".into(),
                name: "Tools".into(),
                enabled: true,
                preset: None,
                vpn_server: None,
                apps: vec![App {
                    name: "me".into(),
                    path: "cargo.exe".into(),
                }],
            },
            Bubble {
                id: "off".into(),
                name: "Off".into(),
                enabled: false,
                preset: None,
                vpn_server: None,
                apps: vec![App {
                    name: "other".into(),
                    path: "other.exe".into(),
                }],
            },
        ];
        let procs = vec![
            Proc {
                pid: 10,
                ppid: 1,
                name: "cargo.exe".into(),
            },
            Proc {
                pid: 11,
                ppid: 10,
                name: "cmd.exe".into(),
            },
            Proc {
                pid: 12,
                ppid: 2,
                name: "other.exe".into(),
            },
        ];
        let mut learned = BTreeMap::new();
        h.bubble = h
            .detect_bubble(&procs, 100, &mut learned, |pid| {
                let (path, start) = match pid {
                    10 => (r"C:\Tools\cargo.exe", 10),
                    11 => (r"C:\Windows\System32\cmd.exe", 11),
                    12 => (r"C:\Tools\other.exe", 12),
                    _ => return None,
                };
                Some(ProcessInfo {
                    path: path.into(),
                    start,
                })
            })
            .0;
        let pids: Vec<u32> = h.bubble.iter().map(|p| p.pid).collect();
        assert_eq!(pids, [10, 11]);
        assert!(h.bubble.iter().all(|p| p.bubble == "tools"));
        assert!(h.paths.iter().all(|p| !shared_by_path(p)));
    }

    #[test]
    fn evidence_tracks_all_eligible_memberships_without_changing_actions_or_extra_inspects() {
        use serde_json::json;
        use std::cell::Cell;
        let mut h = dry_host();
        let mk = |id: &str, exe: &str, enabled| Bubble {
            id: id.into(),
            name: id.into(),
            enabled,
            preset: None,
            vpn_server: None,
            apps: vec![App {
                name: exe.into(),
                path: exe.into(),
            }],
        };
        h.policy.bubbles = vec![
            mk("a", "parent.exe", true),
            mk("b", "msedgewebview2.exe", true),
            mk("off", "missing.exe", false),
        ];
        let fixtures = [
            (21, 1, "parent.exe"),
            (22, 21, "msedgewebview2.exe"),
            (23, 22, "helper.exe"),
            (24, 22, "inaccessible.exe"),
            (25, 2, "missing.exe"),
        ];
        let procs: Vec<_> = fixtures
            .iter()
            .map(|(pid, ppid, name)| Proc {
                pid: *pid,
                ppid: *ppid,
                name: (*name).into(),
            })
            .collect();
        let reads = Cell::new(0);
        let mut learned = BTreeMap::new();
        let (legacy, batch) = h.detect_bubble(&procs, 100, &mut learned, |pid| {
            reads.set(reads.get() + 1);
            let name = fixtures.iter().find(|f| f.0 == pid)?.2;
            (pid != 24).then(|| ProcessInfo {
                path: format!(r"C:\Tests\{name}"),
                start: u64::from(pid),
            })
        });
        // A inspects 21,22,23,24; B inspects 22,23,24. No extra reads for metadata.
        assert_eq!(reads.get(), 7);
        assert_eq!(
            legacy
                .iter()
                .map(|p| (p.pid, p.bubble.as_str()))
                .collect::<Vec<_>>(),
            [(21, "a"), (22, "a"), (23, "a")]
        );
        h.bubble = legacy;
        let now = Instant::now();
        h.evidence.accept(now, batch);
        let mut status = json!({});
        h.add_process_evidence(&mut status, now, true, true);
        let ev = &status["processEvidence"];
        assert_eq!(ev["partial"], true);
        let rows = ev["rows"].as_array().unwrap();
        assert_eq!(rows.len(), 5);
        let target: Vec<_> = rows.iter().filter(|r| r["pid"] == 22).collect();
        assert_eq!(target[0]["role"], "descendant");
        assert_eq!(target[0]["bubbleId"], "a");
        assert_eq!(target[1]["role"], "configured");
        assert_eq!(target[1]["bubbleId"], "b");
        assert!(target
            .iter()
            .all(|r| r["sharedKind"] == "browser" && r["start"] == "22"));
        assert!(rows
            .iter()
            .all(|r| r["rule"] == "unknown" && r["bubbleId"] != "off"));
        h.policy.mode = NetMode::Whole;
        let mut s = json!({});
        h.add_process_evidence(&mut s, now, true, true);
        assert_eq!(s["processEvidence"]["outcome"], "unavailable");
        assert_eq!(s["processEvidence"]["rows"], json!([]));
    }

    #[test]
    fn evidence_paths_come_from_actual_plan_conditions_not_learned_names_or_pids() {
        let mut h = dry_host();
        let id = h.policy.bubbles[0].id.clone();
        let path = PathBuf::from(r"C:\One\helper.exe");
        h.paths = vec![path.clone()];
        let plan = h.plan(RuleSet::Normal);
        h.evidence_paths = planned_evidence_paths(&plan);
        let exact = r"C:\one\HELPER.exe";
        assert_eq!(h.inspector_path_rule(&id, exact), "verifiedPath");
        assert_eq!(
            h.inspector_path_rule(&id, r"C:\Two\helper.exe"),
            "notInPlan"
        );
        assert_eq!(h.inspector_path_rule(&id, "helper.exe"), "notInPlan");
        h.waiting_for_server.insert(normal_path(exact));
        assert_eq!(h.inspector_path_rule(&id, exact), "unknown");
        h.waiting_for_server.clear();
        h.policy.bubbles[0].enabled = false;
        assert_eq!(h.inspector_path_rule(&id, exact), "unknown");
        assert_eq!(h.inspector_path_rule("other", exact), "unknown");
    }

    #[test]
    fn boot_restores_only_supported_bubble_paths_from_an_old_cache() {
        use nullora_wfp::{Cond, Layer};

        let host = dry_host();
        let dir = host.data_dir.clone();
        std::fs::create_dir_all(&dir).unwrap();
        let protected = dir.join("protected.exe");
        let helper = dir.join("helper.exe");
        let happ = dir.join("Happ.exe");
        let happd = dir.join("happd.exe");
        let xray = dir.join("XRAY.exe");
        let own = dir.join("nullora-svc.exe");
        let custom = dir.join("custom-tunnel.exe");
        for path in [&protected, &helper, &happ, &happd, &xray, &own, &custom] {
            std::fs::write(path, b"fixture").unwrap();
        }
        let mut policy = host.policy.clone();
        let bubble = &mut policy.bubbles[0];
        bubble.apps = [&protected, &happ]
            .into_iter()
            .map(|path| App {
                name: path.file_stem().unwrap().to_string_lossy().into_owned(),
                path: path.to_string_lossy().into_owned(),
            })
            .collect();
        bubble.vpn_server = Some(VpnPeer {
            program_path: custom.to_string_lossy().into_owned(),
            address: "203.0.113.8".parse().unwrap(),
            port: 443,
            proto: Proto::Tcp,
        });
        let id = bubble.id.clone();
        let previous = BTreeMap::from([(
            id.clone(),
            BTreeSet::from([
                helper.clone(),
                happ.clone(),
                happd.clone(),
                xray.clone(),
                own.clone(),
                custom.clone(),
            ]),
        )]);
        std::fs::write(
            dir.join("learned.json"),
            serde_json::to_vec(&previous).unwrap(),
        )
        .unwrap();

        let mut restored = OsHost::new(
            true,
            policy,
            dir.clone(),
            Rc::new(RefCell::new(Journal::default())),
        )
        .unwrap();
        assert_eq!(restored.learned[&id], BTreeSet::from([helper.clone()]));
        assert_eq!(
            restored.paths.iter().cloned().collect::<BTreeSet<_>>(),
            BTreeSet::from([protected.clone(), helper.clone()])
        );
        for set in [RuleSet::Normal, RuleSet::Lockdown] {
            restored.set_rules(set).unwrap();
            let plan = restored.plan(set);
            assert!(!plan.is_empty());
            assert!(plan.iter().all(|rule| {
                Layer::BUBBLE.contains(&rule.layer)
                    && rule.conds.iter().any(|cond| {
                        matches!(cond, Cond::App(path)
                        if path == &protected || path == &helper)
                    })
                    && !rule.conds.iter().any(|cond| {
                        matches!(cond, Cond::App(path)
                        if path != &protected && path != &helper)
                    })
                    && !rule
                        .conds
                        .iter()
                        .any(|cond| matches!(cond, Cond::LocalInterface(_)))
            }));
        }
        assert_eq!(
            restored.covered_apps()[id.as_str()],
            [protected.to_string_lossy().as_ref()]
        );
        let saved: BTreeMap<String, BTreeSet<PathBuf>> =
            serde_json::from_slice(&std::fs::read(dir.join("learned.json")).unwrap()).unwrap();
        assert_eq!(saved[&id], BTreeSet::from([helper]));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn discovers_real_helpers_without_following_reused_pids_or_vpn_subtrees() {
        let mut host = dry_host();
        host.policy.bubbles[0].apps = vec![App {
            name: "Protected".into(),
            path: "protected.exe".into(),
        }];
        host.policy.bubbles[0].vpn_server = Some(VpnPeer {
            program_path: r"C:\VPN\custom.exe".into(),
            address: "203.0.113.8".parse().unwrap(),
            port: 443,
            proto: Proto::Tcp,
        });
        let samples = [
            (100001, 0, "protected.exe", r"C:\Apps\protected.exe", 20),
            (100002, 100001, "helper.exe", r"C:\Apps\helper.exe", 21),
            (100003, 100002, "worker.exe", r"C:\Apps\worker.exe", 23),
            (100004, 100001, "old.exe", r"C:\Other\old.exe", 10),
            (
                100005,
                100004,
                "unrelated.exe",
                r"C:\Other\unrelated.exe",
                24,
            ),
            (100006, 100001, "Happ.exe", r"C:\VPN\Happ.exe", 21),
            (100007, 100006, "agent.exe", r"C:\VPN\agent.exe", 22),
            (
                100008,
                100001,
                "nullora-svc.exe",
                r"C:\Nullora\nullora-svc.exe",
                21,
            ),
            (100009, 100001, "custom.exe", r"C:\VPN\custom.exe", 21),
            (100010, 100009, "transport.exe", r"C:\VPN\transport.exe", 24),
            (100011, 100001, "new.exe", r"C:\Other\new.exe", 80),
        ];
        let processes: Vec<_> = samples
            .iter()
            .map(|&(pid, ppid, name, _, _)| Proc {
                pid,
                ppid,
                name: name.into(),
            })
            .collect();
        let mut learned = BTreeMap::new();
        host.bubble = host
            .detect_bubble(&processes, 50, &mut learned, |pid| {
                samples
                    .iter()
                    .find(|row| row.0 == pid)
                    .map(|row| ProcessInfo {
                        path: row.3.into(),
                        start: row.4,
                    })
            })
            .0;
        let expected = [100001, 100002, 100003];
        assert_eq!(
            host.bubble.iter().map(|p| p.pid).collect::<Vec<_>>(),
            expected
        );
        assert_eq!(learned["claude"].len(), expected.len());
        host.freeze_all();
        assert_eq!(host.frozen.keys().copied().collect::<Vec<_>>(), expected);
        host.thaw_all();
    }

    #[test]
    fn a_disabled_bubble_leaves_the_filters() {
        let mut h = dry_host();
        let exe = std::env::current_exe().unwrap();
        h.learned.entry("claude".into()).or_default().insert(exe);
        h.recompute_paths();
        assert_eq!(h.paths.len(), 1);
        h.policy.bubbles[0].enabled = false;
        assert!(h.recompute_paths());
        assert!(h.paths.is_empty());
    }

    #[test]
    fn dry_run_never_touches_wfp_or_processes() {
        let mut h = dry_host();
        h.paths = vec![std::env::current_exe().unwrap()];
        h.bubble = vec![BubbleProc {
            pid: std::process::id(),
            name: "me".into(),
            path: None,
            frozen: false,
            bubble: "claude".into(),
            start: procs::start_time(std::process::id()),
        }];
        h.exec(Effect::ApplyRules).unwrap();
        assert_eq!(h.rules, RuleSet::Normal);
        assert_eq!(h.filter_count(), h.plan(RuleSet::Normal).len());
        h.exec(Effect::FreezeBubble).unwrap();
        assert!(h.frozen.contains_key(&std::process::id()));
        h.exec(Effect::ThawBubble).unwrap();
        assert!(h.frozen.is_empty() && !h.freezing);
        h.exec(Effect::RemoveRules).unwrap();
        assert_eq!(h.filter_count(), 0);
        assert!(h.engine.is_none());
    }

    #[test]
    fn coverage_uses_the_installed_paths_and_resolves_configured_names() {
        use nullora_policy::App;

        let mut h = dry_host();
        let configured = [
            r"%SystemRoot%\example.exe",
            "EXAMPLE.EXE",
            r"C:\other\example.exe",
        ];
        h.policy.bubbles[0].apps = configured
            .iter()
            .map(|path| App {
                name: "Example".into(),
                path: (*path).into(),
            })
            .collect();
        h.paths = vec![PathBuf::from(expand_env(configured[0]))];
        assert!(h.covered_apps().is_empty());
        h.set_rules(RuleSet::Normal).unwrap();
        assert_eq!(h.covered_apps().get("claude").unwrap(), &configured[..2]);
        h.set_rules(RuleSet::Off).unwrap();
        assert!(h.covered_apps().is_empty());
    }

    #[test]
    fn learned_paths_over_the_cap_lose_missing_files_first() {
        let dir = std::env::temp_dir().join(format!("nullora-learned-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let mut h = dry_host();
        let set = h.learned.entry("claude".into()).or_default();
        for i in 0..100 {
            set.insert(dir.join(format!("a-gone-{i:03}.exe")));
        }
        let mut alive = Vec::new();
        for i in 0..150 {
            let file = dir.join(format!("z-alive-{i:03}.exe"));
            std::fs::write(&file, b"x").unwrap();
            set.insert(file.clone());
            alive.push(file);
        }
        h.update_bubble(&[], procs::current_file_time(), Some(Instant::now()));
        let kept = &h.learned["claude"];
        assert_eq!(kept.len(), 150);
        assert!(alive.iter().all(|p| kept.contains(p)));
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn removing_an_app_replaces_its_rules_and_saved_paths() {
        let dir = std::env::temp_dir().join(format!("nullora-removed-app-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let removed = dir.join("nullora-removed-root.exe");
        let helper = dir.join("nullora-removed-helper.exe");
        let kept = dir.join("nullora-retained-root.exe");
        for path in [&removed, &helper, &kept] {
            std::fs::write(path, b"x").unwrap();
        }

        let mut host = dry_host();
        host.data_dir = dir.clone();
        let id = host.policy.bubbles[0].id.clone();
        host.policy.bubbles[0].apps = [&removed, &kept]
            .into_iter()
            .map(|path| App {
                name: path.file_stem().unwrap().to_string_lossy().into_owned(),
                path: path.to_string_lossy().into_owned(),
            })
            .collect();
        host.learned.insert(id.clone(), [helper.clone()].into());
        host.recompute_paths();
        host.set_rules(RuleSet::Normal).unwrap();
        assert!(host.applied_paths.contains(&helper));

        let mut next = host.policy.clone();
        next.bubbles[0].apps.remove(0);
        host.set_pending(next);
        host.commit_pending_rules().unwrap();
        assert_eq!(host.applied_paths.as_slice(), std::slice::from_ref(&kept));
        let saved: BTreeMap<String, BTreeSet<PathBuf>> =
            serde_json::from_slice(&std::fs::read(dir.join("learned.json")).unwrap()).unwrap();
        assert!(!saved[&id].contains(&helper));

        for path in [
            removed,
            helper,
            kept,
            dir.join("learned.json"),
            dir.join("policy.json"),
        ] {
            std::fs::remove_file(path).unwrap();
        }
        std::fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn a_closed_app_can_only_reopen_while_its_path_is_covered() {
        let mut host = dry_host();
        let path = r"C:\Apps\Claude.exe";
        host.outage_closed.insert(
            normal_path(path),
            (
                App {
                    name: "Claude".into(),
                    path: path.into(),
                },
                "r1".into(),
            ),
        );
        host.applied_paths = vec![path.into()];
        assert!(!host.outage_apps()[0].can_reopen);

        host.rules = RuleSet::Normal;
        assert!(!host.outage_apps()[0].can_reopen);
        host.tun = Some(Iface {
            luid: 1,
            index: 2,
            alias: "synthetic".into(),
            description: String::new(),
            up: true,
            if_type: 53,
        });
        host.rules_verified = Some(true);
        assert!(!host.outage_apps()[0].can_reopen);
        host.last_check = Some(CheckResult {
            ok: true,
            ms: 1,
            target: "synthetic".into(),
            via_tunnel: true,
            error: None,
            reason: None,
            at: Some(Instant::now()),
        });
        assert!(host.outage_apps()[0].can_reopen);
        // Default selector is a basename. A pending pin for either the selected
        // path or a second instance with that basename must block recovery.
        let peer = VpnPeer {
            program_path: r"C:\Fixture\vpn.exe".into(),
            address: "192.0.2.2".parse().unwrap(),
            port: 443,
            proto: Proto::Tcp,
        };
        host.policy.bubbles[0].vpn_server = Some(peer.clone());
        assert!(!host.outage_apps()[0].can_reopen);
        host.observed_servers.insert(server_key(&peer));
        assert!(host.outage_apps()[0].can_reopen);
        host.waiting_for_server
            .insert(normal_path(r"C:\Other\Claude.exe"));
        assert!(!host.outage_apps()[0].can_reopen);
        host.waiting_for_server.clear();
        host.policy.bubbles[0].vpn_server = None;
        host.rules_verified = Some(false);
        assert!(!host.outage_apps()[0].can_reopen);
        host.rules_verified = Some(true);
        host.last_check.as_mut().unwrap().at = Some(Instant::now() - Duration::from_secs(91));
        assert!(!host.outage_apps()[0].can_reopen);
        host.last_check.as_mut().unwrap().at = Some(Instant::now());
        host.policy.bubbles[0].enabled = false;
        assert!(!host.outage_apps()[0].can_reopen);

        let mut reviewed = crate::api::ReviewedOutageApp {
            path: path.into(),
            revision: "old".into(),
            scope: "1".into(),
        };
        assert!(!host.acknowledge_reviewed_outage_app(&reviewed));
        assert_eq!(host.outage_apps().len(), 1);
        reviewed.revision = "r1".into();
        assert!(host.acknowledge_reviewed_outage_app(&reviewed));
        assert!(host.outage_apps().is_empty());
    }

    #[test]
    fn pending_policy_is_committed_or_discarded() {
        let mut h = dry_host();
        let p = Policy {
            pause_default_min: 30,
            ..Policy::default()
        };
        h.set_pending(p.clone());
        h.exec(Effect::DiscardPendingRules).unwrap();
        h.exec(Effect::CommitPendingRules).unwrap();
        assert_ne!(h.policy.pause_default_min, 30);
        h.set_pending(p);
        h.exec(Effect::CommitPendingRules).unwrap();
        assert_eq!(h.policy.pause_default_min, 30);
        assert!(h.committed);
    }

    #[test]
    fn failed_policy_persistence_keeps_the_old_configuration() {
        let mut host = dry_host();
        let previous = host.policy.clone();
        host.evidence.accept(Instant::now(), Batch::default());
        let protected = host.data_dir.join("policy.json");
        std::fs::create_dir_all(&protected).unwrap();
        host.set_pending(Policy {
            pause_default_min: 30,
            ..previous.clone()
        });
        assert!(host.exec(Effect::CommitPendingRules).is_err());
        assert!(host.policy == previous);
        let mut status = serde_json::json!({});
        host.add_process_evidence(&mut status, Instant::now(), true, true);
        assert_eq!(status["processEvidence"]["outcome"], "retained");
        assert_eq!(status["processEvidence"]["policyRevision"], 1);
        assert_eq!(status["processEvidence"]["generation"], 1);
        assert!(!host.committed);
        std::fs::remove_dir_all(&host.data_dir).unwrap();
    }
}
