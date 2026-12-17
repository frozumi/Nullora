use crate::check::{self, CheckResult};
use crate::journal::Journal;
use crate::recovery::{normal_path, stop_enabled_apps_with_report};
use crate::runtime::Host;
use nullora_core::{Effect, LogCode, Notice, State};
use nullora_policy::{file_name, App, Bubble, NetMode, Policy, PrivateAddr, Proto, VpnPeer};
use nullora_wfp::{Engine, FilterSpec, Session, VpnTransport, WfpError, PRIVATE_ALL};
use nullora_win::net::Iface;
use nullora_win::procs::{self, Proc};
use nullora_win::service::PROTECTION_FLAG as FLAG_FILE;
use serde::Serialize;
use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::net::{IpAddr, SocketAddr};
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::time::{Duration, Instant};

const MAX_LEARNED: usize = 200;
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

fn filters_differ(expected: &[u64], active: Vec<u64>) -> bool {
    let active: BTreeSet<_> = active.into_iter().collect();
    expected.len() != active.len() || expected.iter().any(|id| !active.contains(id))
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
    planned: usize,
    pub rules: RuleSet,
    pub freezing: bool,
    pub frozen: BTreeMap<u32, u64>,
    pub bubble: Vec<BubbleProc>,
    outage_closed: BTreeMap<String, App>,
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
        let learned = std::fs::read_to_string(data_dir.join("learned.json"))
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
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
            planned: ids.len(),
            ids,
            rules: RuleSet::Off,
            freezing: false,
            frozen: BTreeMap::new(),
            bubble: Vec::new(),
            outage_closed: BTreeMap::new(),
            last_outage_close: None,
            last_check: None,
            last_failure: None,
            exists: HashMap::new(),
            journal,
        };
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
            self.planned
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

    pub fn set_rules(&mut self, set: RuleSet) -> Result<(), String> {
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
        self.planned = plan.len();
        self.rules = set;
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
                plan.len(),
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
        let scope_changed = next.mode != self.policy.mode
            || (next.mode == NetMode::Whole && next.whole_pc != self.policy.whole_pc);
        let mut removed_apps = BTreeSet::new();
        let mut refresh_bubble = false;
        for old in &self.policy.bubbles {
            let new = next.bubbles.iter().find(|bubble| bubble.id == old.id);
            if old.enabled && new.map_or(true, |bubble| !bubble.enabled) {
                refresh_bubble = true;
            }
            if new.map_or(true, |bubble| {
                old.apps.iter().any(|app| {
                    !bubble
                        .apps
                        .iter()
                        .any(|remaining| remaining.path.eq_ignore_ascii_case(&app.path))
                })
            }) {
                removed_apps.insert(old.id.clone());
                refresh_bubble = true;
            }
        }
        let processes = refresh_bubble
            .then(procs::processes)
            .transpose()
            .map_err(|error| error.to_string())?;
        let previous = std::mem::replace(&mut self.policy, next);
        let staged = processes.map(|processes| {
            let mut learned = self.learned.clone();
            learned.retain(|id, _| !removed_apps.contains(id));
            let bubble = self.detect_bubble(&processes, &mut learned);
            (std::mem::replace(&mut self.learned, learned), bubble)
        });
        let saved = if staged.is_some() {
            self.save_learned().map_err(|error| error.to_string())
        } else {
            Ok(())
        };
        let applied = saved.and_then(|_| {
            self.recompute_paths();
            if self.rules == RuleSet::Off {
                Ok(())
            } else {
                self.set_rules(self.rules)
            }
        });
        if let Err(error) = applied {
            self.policy = previous;
            if let Some((learned, _)) = staged {
                self.learned = learned;
                self.save_learned().ok();
            }
            self.recompute_paths();
            return Err(error);
        }
        if let Some((_, bubble)) = staged {
            self.bubble = bubble;
            self.thaw_frozen(true);
        }
        if scope_changed {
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
                match e.active_filter_ids() {
                    Ok(active) => Some(filters_differ(&self.ids, active)),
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
                path.is_absolute() && (self.policy.interp_by_path || !in_windows_folder(path))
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
        learned: &mut BTreeMap<String, BTreeSet<PathBuf>>,
    ) -> Vec<BubbleProc> {
        let me = std::process::id();
        learned.retain(|id, _| self.policy.bubbles.iter().any(|b| &b.id == id));
        let mut seen = BTreeSet::new();
        let mut bubble = Vec::new();
        for b in self.policy.bubbles.iter().filter(|b| b.enabled) {
            let wanted: Vec<(String, Option<String>)> = b
                .apps
                .iter()
                .filter_map(|a| {
                    let full = expand_env(&a.path);
                    let name = file_name_lower(&full)?;
                    if nullora_policy::is_system_exe(&name) {
                        return None;
                    }
                    let exact = full.contains(['\\', '/']).then(|| full.to_lowercase());
                    Some((name, exact))
                })
                .collect();
            let is_root = |p: &Proc| {
                let name = p.name.to_lowercase();
                wanted.iter().any(|(n, exact)| {
                    *n == name
                        && exact.as_ref().map_or(true, |full| {
                            procs::image_path(p.pid).is_some_and(|img| img.to_lowercase() == *full)
                        })
                })
            };
            let roots: Vec<&Proc> = procs
                .iter()
                .filter(|p| is_root(p) && !procs.iter().any(|q| q.pid == p.ppid && is_root(q)))
                .collect();
            let set = learned.entry(b.id.clone()).or_default();
            for p in procs::descendants(procs, &roots) {
                if p.pid == me || !seen.insert(p.pid) {
                    continue;
                }
                let info = procs::process_info(p.pid).ok().flatten();
                let start = info.as_ref().map(|process| process.start);
                let path = info.map(|process| process.path);
                if let Some(found) = &path {
                    let pb = PathBuf::from(found);
                    if self.keep_path(&pb) {
                        set.insert(pb);
                    }
                }
                bubble.push(BubbleProc {
                    pid: p.pid,
                    name: p.name.clone(),
                    path,
                    frozen: start.is_some() && start == self.frozen.get(&p.pid).copied(),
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
        bubble
    }

    pub fn update_bubble(&mut self, procs: &[Proc]) -> bool {
        let mut learned = self.learned.clone();
        self.bubble = self.detect_bubble(procs, &mut learned);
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
        let paths: BTreeSet<_> =
            if self.outage_closed.is_empty() || self.policy.mode == NetMode::Whole {
                BTreeSet::new()
            } else {
                self.applied_paths
                    .iter()
                    .map(|path| normal_path(&path.to_string_lossy()))
                    .collect()
            };
        self.outage_closed
            .iter()
            .map(|(key, app)| {
                let can_reopen = self.rules == RuleSet::Normal
                    && self.configured_app_at(key).is_some()
                    && !self.waiting_for_server.contains(key)
                    && (self.policy.mode == NetMode::Whole || paths.contains(key));
                OutageApp {
                    path: &app.path,
                    name: &app.name,
                    can_reopen,
                }
            })
            .collect()
    }

    pub(crate) fn acknowledge_reopened_apps(&mut self, paths: &[String]) {
        for path in paths {
            self.outage_closed.remove(&normal_path(path));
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
                    self.outage_closed.insert(key, App { name, path });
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
            self.tun.as_ref().map(|t| t.index),
            check::MIN_TIMEOUT,
        );
        let ok = r.ok;
        self.last_check = Some(r);
        ok
    }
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
    fn integrity_check_compares_the_active_filter_set() {
        assert!(!filters_differ(&[11, 22], vec![22, 11]));
        assert!(filters_differ(&[11, 22], vec![11]));
        assert!(filters_differ(&[11, 22], vec![11, 33]));
        assert!(filters_differ(&[11, 22], vec![11, 22, 33]));
        assert_eq!(dry_host().filters_changed(), None);
    }

    fn dry_host() -> OsHost {
        let dir = std::env::temp_dir().join(format!("nullora-host-{}", std::process::id()));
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
        h.update_bubble(&procs);
        let pids: Vec<u32> = h.bubble.iter().map(|p| p.pid).collect();
        assert_eq!(pids, [10, 11]);
        assert!(h.bubble.iter().all(|p| p.bubble == "tools"));
        assert!(h.paths.iter().all(|p| !shared_by_path(p)));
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
        assert_eq!(h.filter_count(), 12);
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
        h.update_bubble(&[]);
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

        for path in [removed, helper, kept, dir.join("learned.json")] {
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
            App {
                name: "Claude".into(),
                path: path.into(),
            },
        );
        host.applied_paths = vec![path.into()];
        assert!(!host.outage_apps()[0].can_reopen);

        host.rules = RuleSet::Normal;
        assert!(host.outage_apps()[0].can_reopen);
        host.policy.bubbles[0].enabled = false;
        assert!(!host.outage_apps()[0].can_reopen);

        host.acknowledge_reopened_apps(&[path.into()]);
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
}
