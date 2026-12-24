use serde::{Deserialize, Serialize};
use std::net::IpAddr;
use thiserror::Error;

pub const SCHEMA_VERSION: u32 = 1;
pub const MAX_IMPORT_BYTES: usize = 256 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum NetMode {
    Bubble,
    Whole,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Strictness {
    Strict,
    Normal,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SpeedPreset {
    Instant,
    Fast,
    Balance,
    Eco,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BubbleAction {
    Freeze,
    Soft,
    Kill,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Isolation {
    A,
    B,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PrivateAddr {
    None,
    Gateway,
    All,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Ipv6Mode {
    Disable,
    Block,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Proto {
    Tcp,
    Udp,
    Any,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct App {
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Bubble {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    #[serde(default)]
    pub preset: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vpn_server: Option<VpnPeer>,
    pub apps: Vec<App>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Exception {
    pub cidr: String,
    pub port: Option<u16>,
    pub proto: Proto,
    #[serde(default)]
    pub note: String,
    pub until_unix_ms: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct VpnPeer {
    pub program_path: String,
    pub address: IpAddr,
    pub port: u16,
    pub proto: Proto,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WholePc {
    pub peers: Vec<VpnPeer>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, default, rename_all = "camelCase")]
pub struct Policy {
    pub schema_version: u32,
    pub mode: NetMode,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub whole_pc: Option<WholePc>,
    pub strict: Strictness,
    pub speed: SpeedPreset,
    pub own_vds: bool,
    pub rules_timer_s: u32,
    pub ok_successes: u32,
    pub pause_default_min: u32,
    pub portal_min: u32,
    pub bubbles: Vec<Bubble>,
    pub protected_sites: Vec<String>,
    pub cmd_roots: Vec<String>,
    pub bubble_action: BubbleAction,
    pub isolation: Isolation,
    pub interp_by_path: bool,
    pub auto_quarantine_s: u32,
    pub lease_s: u32,
    pub ext_block: bool,
    pub soft_close_s: u32,
    pub close_on_down: bool,
    pub autostart: bool,
    pub boot_rules: bool,
    pub private_addr: PrivateAddr,
    pub ipv6: Ipv6Mode,
    pub direct: bool,
    pub direct_apps: Vec<App>,
    pub exceptions: Vec<Exception>,
    pub canary_min: u32,
    pub public_interval_s: u32,
    pub log_days: u32,
    pub happ_retry: bool,
    pub hold_ms: u32,
    pub check_targets: Vec<String>,
}

impl Default for Policy {
    fn default() -> Self {
        Self {
            schema_version: SCHEMA_VERSION,
            mode: NetMode::Bubble,
            whole_pc: None,
            strict: Strictness::Strict,
            speed: SpeedPreset::Fast,
            own_vds: true,
            rules_timer_s: 12,
            ok_successes: 2,
            pause_default_min: 15,
            portal_min: 2,
            bubbles: vec![Bubble {
                id: "claude".into(),
                name: "Claude".into(),
                enabled: true,
                preset: Some("claude".into()),
                vpn_server: None,
                apps: vec![App {
                    name: "Claude".into(),
                    path: "Claude.exe".into(),
                }],
            }],
            protected_sites: vec!["claude.ai".into()],
            cmd_roots: vec![r"node.exe *\@anthropic-ai\claude-code\*".into()],
            bubble_action: BubbleAction::Freeze,
            isolation: Isolation::A,
            interp_by_path: false,
            auto_quarantine_s: 0,
            lease_s: 3,
            ext_block: true,
            soft_close_s: 10,
            close_on_down: false,
            autostart: true,
            boot_rules: true,
            private_addr: PrivateAddr::All,
            ipv6: Ipv6Mode::Disable,
            direct: false,
            direct_apps: Vec::new(),
            exceptions: Vec::new(),
            canary_min: 2,
            public_interval_s: 30,
            log_days: 30,
            happ_retry: false,
            hold_ms: 2000,
            check_targets: PUBLIC_CHECK_TARGETS.map(String::from).to_vec(),
        }
    }
}

pub const PUBLIC_CHECK_TARGETS: [&str; 3] = [
    "https://www.cloudflare.com/cdn-cgi/trace",
    "https://checkip.amazonaws.com",
    "https://api.ipify.org",
];

impl Policy {
    pub fn private_check_endpoints(&self) -> bool {
        let host = |value: &str| {
            value
                .trim_start_matches("https://")
                .split(['/', '?', ':'])
                .next()
                .unwrap_or("")
                .trim_end_matches('.')
                .to_ascii_lowercase()
        };
        self.own_vds
            && !self.check_targets.is_empty()
            && !self.check_targets.iter().any(|url| {
                PUBLIC_CHECK_TARGETS
                    .iter()
                    .any(|public| host(url) == host(public))
            })
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum PolicyError {
    #[error("{field}: {value} is outside {min}..={max}")]
    OutOfRange {
        field: &'static str,
        value: u32,
        min: u32,
        max: u32,
    },
    #[error("{field}: {value} is not one of the allowed values")]
    NotAllowed { field: &'static str, value: u32 },
    #[error("{field}: at most {max} items")]
    TooMany { field: &'static str, max: usize },
    #[error("{0} is required")]
    Required(&'static str),
    #[error("{field}[{index}]: {reason}")]
    BadItem {
        field: &'static str,
        index: usize,
        reason: &'static str,
    },
    #[error("policy would use {bytes} bytes on disk; limit is {MAX_IMPORT_BYTES} bytes")]
    SerializedTooBig { bytes: usize },

    #[error("schemaVersion {0} is not supported")]
    BadVersion(u32),
}

#[derive(Debug, Error)]
pub enum LoadError {
    #[error("policy file is larger than {MAX_IMPORT_BYTES} bytes")]
    TooBig,
    #[error("invalid JSON or unknown field: {0}")]
    Json(#[from] serde_json::Error),
    #[error("policy is invalid: {0:?}")]
    Invalid(Vec<PolicyError>),
}

fn range(errs: &mut Vec<PolicyError>, field: &'static str, value: u32, min: u32, max: u32) {
    if !(min..=max).contains(&value) {
        errs.push(PolicyError::OutOfRange {
            field,
            value,
            min,
            max,
        });
    }
}

fn limit<T>(errs: &mut Vec<PolicyError>, field: &'static str, list: &[T], max: usize) {
    if list.len() > max {
        errs.push(PolicyError::TooMany { field, max });
    }
}

fn no_control(s: &str) -> bool {
    !s.chars().any(char::is_control)
}

fn bubble_problem(b: &Bubble) -> Option<&'static str> {
    let id_ok = (1..=40).contains(&b.id.len())
        && b.id
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-');
    if !id_ok {
        return Some("id must be 1..40 characters a-z, 0-9 or -");
    }
    let n = b.name.chars().count();
    if n == 0 || n > 60 || !no_control(&b.name) {
        return Some("name must be 1..60 printable characters");
    }
    if b.apps.len() > 50 {
        return Some("at most 50 programs");
    }
    if b.apps.iter().any(|a| app_problem(a).is_some()) {
        return Some("every program needs a name and an .exe path");
    }
    b.vpn_server.as_ref().and_then(|peer| {
        if peer.proto != Proto::Tcp {
            Some("bubble VPN server selection needs a TCP connection")
        } else {
            vpn_peer_problem(peer)
        }
    })
}

fn app_problem(a: &App) -> Option<&'static str> {
    let n = a.name.chars().count();
    if n == 0 || n > 80 || !no_control(&a.name) {
        return Some("name must be 1..80 printable characters");
    }
    app_path_problem(&a.path)
}

fn app_path_problem(path: &str) -> Option<&'static str> {
    let p = path.chars().count();
    if p == 0 || p > 260 || !no_control(path) {
        return Some("path must be 1..260 printable characters");
    }
    if !path.to_ascii_lowercase().ends_with(".exe") {
        return Some("path must point to an .exe");
    }
    if !path_shape_ok(path) {
        return Some("path must be a file name or a local drive path like C:\\Dir\\App.exe");
    }
    if is_system_exe(file_name(path)) {
        return Some("system processes cannot be selected");
    }
    None
}

fn vpn_peer_problem(peer: &VpnPeer) -> Option<&'static str> {
    if !local_drive_path(&peer.program_path) || app_path_problem(&peer.program_path).is_some() {
        return Some("choose the full local .exe path of your VPN client");
    }
    let address = peer.address.to_canonical();
    if address.is_unspecified()
        || address.is_multicast()
        || address.is_loopback()
        || matches!(address, IpAddr::V4(ip) if ip.is_broadcast())
    {
        return Some("enter a unicast IP address for the VPN server");
    }
    if peer.port == 0 || peer.proto == Proto::Any {
        return Some("choose TCP or UDP and a port from 1 to 65535");
    }
    None
}

const SYSTEM_EXES: [&str; 16] = [
    "winlogon.exe",
    "csrss.exe",
    "lsass.exe",
    "services.exe",
    "svchost.exe",
    "wininit.exe",
    "smss.exe",
    "explorer.exe",
    "dwm.exe",
    "system",
    "registry",
    "fontdrvhost.exe",
    "sihost.exe",
    "taskhostw.exe",
    "ctfmon.exe",
    "lsm.exe",
];

pub fn file_name(path: &str) -> &str {
    path.rsplit(['\\', '/']).next().unwrap_or(path)
}

pub fn is_system_exe(name: &str) -> bool {
    SYSTEM_EXES.iter().any(|s| s.eq_ignore_ascii_case(name))
}

const VPN_EXES: &[&str] = &[
    "happ.exe",
    "happd.exe",
    "incy.exe",
    "incy-desktop.exe",
    "v2raytun.exe",
    "xray.exe",
    "sing-box.exe",
    "v2rayn.exe",
    "v2ray.exe",
    "nekoray.exe",
    "nekobox.exe",
    "clash-verge.exe",
    "clash.exe",
    "hiddify.exe",
    "amneziavpn.exe",
    "wireguard.exe",
    "openvpn.exe",
    "openvpn-gui.exe",
    "openvpnserv.exe",
    "mullvad-vpn.exe",
    "protonvpn.exe",
    "nordvpn.exe",
    "expressvpn.exe",
    "windscribe.exe",
    "tailscale.exe",
    "tailscale-ipn.exe",
    "hysteria.exe",
    "mihomo.exe",
];

pub fn is_vpn_exe(name: &str) -> bool {
    VPN_EXES.iter().any(|exe| exe.eq_ignore_ascii_case(name))
}

pub fn is_bubble_reserved_exe(name: &str) -> bool {
    is_system_exe(name)
        || is_vpn_exe(name)
        || [
            "nullora.exe",
            "nullora-svc.exe",
            "nullorasetup.exe",
            "nlr.exe",
        ]
        .iter()
        .any(|exe| exe.eq_ignore_ascii_case(name))
}

fn path_shape_ok(path: &str) -> bool {
    if path.contains("..") {
        return false;
    }
    let bare = !path.contains(['\\', '/', ':']);
    let env = path.starts_with('%')
        && path[1..].find('%').is_some_and(|end| end > 0)
        && !path.contains("\\\\");
    bare || env || local_drive_path(path)
}

fn local_drive_path(path: &str) -> bool {
    let bytes = path.as_bytes();
    bytes.len() > 3
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && bytes[2] == b'\\'
        && !path[3..].contains([':', '*', '?', '"', '<', '>', '|'])
        && !path.contains("\\\\")
}

pub fn is_domain(s: &str) -> bool {
    if s.is_empty() || s.len() > 253 || !s.contains('.') {
        return false;
    }
    s.split('.').all(|label| {
        !label.is_empty()
            && label.len() <= 63
            && !label.starts_with('-')
            && !label.ends_with('-')
            && label
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-')
    })
}

pub fn parse_cidr(s: &str) -> Option<(IpAddr, u8)> {
    let (ip, len) = match s.split_once('/') {
        Some((ip, len)) => (ip, Some(len)),
        None => (s, None),
    };
    let ip: IpAddr = ip.parse().ok()?;
    let max = if ip.is_ipv4() { 32 } else { 128 };
    let len = match len {
        Some(l) => {
            if l.is_empty() || l.len() > 3 || !l.bytes().all(|b| b.is_ascii_digit()) {
                return None;
            }
            let v: u8 = l.parse().ok()?;
            if v > max {
                return None;
            }
            v
        }
        None => max,
    };
    Some((ip, len))
}

impl Policy {
    /// Connection processes must remain reachable while a bubble waits for its VPN.
    pub fn bubble_path_reserved(&self, path: &str) -> bool {
        let name = file_name(path);
        if is_bubble_reserved_exe(name) {
            return true;
        }
        let normalized = path.replace('/', "\\");
        self.whole_pc
            .iter()
            .flat_map(|whole| &whole.peers)
            .chain(
                self.bubbles
                    .iter()
                    .filter_map(|bubble| bubble.vpn_server.as_ref()),
            )
            .any(|peer| {
                if path == name {
                    file_name(&peer.program_path).eq_ignore_ascii_case(name)
                } else {
                    peer.program_path.eq_ignore_ascii_case(&normalized)
                }
            })
    }

    pub fn validate(&self) -> Result<(), Vec<PolicyError>> {
        let mut e = Vec::new();
        if self.schema_version != SCHEMA_VERSION {
            e.push(PolicyError::BadVersion(self.schema_version));
        }
        range(&mut e, "rulesTimerS", self.rules_timer_s, 6, 30);
        range(&mut e, "okSuccesses", self.ok_successes, 1, 5);
        if ![0, 5, 15, 30].contains(&self.pause_default_min) {
            e.push(PolicyError::NotAllowed {
                field: "pauseDefaultMin",
                value: self.pause_default_min,
            });
        }
        range(&mut e, "portalMin", self.portal_min, 1, 5);
        if self.auto_quarantine_s != 0 {
            range(&mut e, "autoQuarantineS", self.auto_quarantine_s, 5, 300);
        }
        range(&mut e, "leaseS", self.lease_s, 2, 10);
        range(&mut e, "softCloseS", self.soft_close_s, 5, 30);
        range(&mut e, "canaryMin", self.canary_min, 1, 30);
        range(&mut e, "publicIntervalS", self.public_interval_s, 30, 300);
        range(&mut e, "logDays", self.log_days, 7, 90);
        range(&mut e, "holdMs", self.hold_ms, 500, 3000);

        limit(&mut e, "bubbles", &self.bubbles, 32);
        limit(&mut e, "protectedSites", &self.protected_sites, 50);
        limit(&mut e, "cmdRoots", &self.cmd_roots, 20);
        limit(&mut e, "directApps", &self.direct_apps, 20);
        limit(&mut e, "exceptions", &self.exceptions, 50);
        limit(&mut e, "checkTargets", &self.check_targets, 5);

        let peers = self
            .whole_pc
            .as_ref()
            .map_or(&[][..], |settings| settings.peers.as_slice());
        if self.mode == NetMode::Whole && peers.is_empty() {
            e.push(PolicyError::Required("wholePc.peers"));
        }
        limit(&mut e, "wholePc.peers", peers, 16);
        for (index, peer) in peers.iter().enumerate() {
            if let Some(reason) = vpn_peer_problem(peer) {
                e.push(PolicyError::BadItem {
                    field: "wholePc.peers",
                    index,
                    reason,
                });
            }
        }

        for (index, b) in self.bubbles.iter().enumerate() {
            let reason = bubble_problem(b).or_else(|| {
                self.bubbles[..index]
                    .iter()
                    .any(|o| o.id == b.id)
                    .then_some("id is used twice")
            });
            if let Some(reason) = reason {
                e.push(PolicyError::BadItem {
                    field: "bubbles",
                    index,
                    reason,
                });
            }
        }
        for (index, a) in self.direct_apps.iter().enumerate() {
            if let Some(reason) = app_problem(a) {
                e.push(PolicyError::BadItem {
                    field: "directApps",
                    index,
                    reason,
                });
            }
        }
        for (index, s) in self.protected_sites.iter().enumerate() {
            if !is_domain(s) {
                e.push(PolicyError::BadItem {
                    field: "protectedSites",
                    index,
                    reason: "not a host name",
                });
            }
        }
        for (index, s) in self.cmd_roots.iter().enumerate() {
            if s.is_empty() || s.chars().count() > 260 || !no_control(s) {
                e.push(PolicyError::BadItem {
                    field: "cmdRoots",
                    index,
                    reason: "pattern must be 1..260 printable characters",
                });
            }
        }
        for (index, x) in self.exceptions.iter().enumerate() {
            if parse_cidr(&x.cidr).is_none() {
                e.push(PolicyError::BadItem {
                    field: "exceptions",
                    index,
                    reason: "cidr is not an IP or IP/prefix",
                });
            }
            if x.port == Some(0) {
                e.push(PolicyError::BadItem {
                    field: "exceptions",
                    index,
                    reason: "port must be 1..65535",
                });
            }
            if x.note.chars().count() > 120 || !no_control(&x.note) {
                e.push(PolicyError::BadItem {
                    field: "exceptions",
                    index,
                    reason: "note must be up to 120 printable characters",
                });
            }
        }
        for (index, s) in self.check_targets.iter().enumerate() {
            if !s.starts_with("https://") || s.len() > 260 || !no_control(s) {
                e.push(PolicyError::BadItem {
                    field: "checkTargets",
                    index,
                    reason: "must be an https:// URL up to 260 characters",
                });
            }
        }
        if e.is_empty() {
            Ok(())
        } else {
            Err(e)
        }
    }

    /// Validate a new policy before persisting it in the pretty-printed on-disk format.
    pub fn validate_for_save(&self) -> Result<(), Vec<PolicyError>> {
        self.validate()?;
        let bytes = self.to_json().len();
        if bytes > MAX_IMPORT_BYTES {
            return Err(vec![PolicyError::SerializedTooBig { bytes }]);
        }
        Ok(())
    }

    pub fn from_json(bytes: &[u8]) -> Result<Self, LoadError> {
        if bytes.len() > MAX_IMPORT_BYTES {
            return Err(LoadError::TooBig);
        }
        let mut p: Policy = serde_json::from_slice(bytes)?;
        if p.mode == NetMode::Whole && p.whole_pc.is_none() {
            // Older versions accepted this setting while still applying bubble rules.
            p.mode = NetMode::Bubble;
        }
        p.validate().map_err(LoadError::Invalid)?;
        Ok(p)
    }

    pub fn enabled_apps(&self) -> impl Iterator<Item = (&Bubble, &App)> {
        self.bubbles
            .iter()
            .filter(|b| b.enabled)
            .flat_map(|b| b.apps.iter().map(move |a| (b, a)))
    }

    pub fn to_json(&self) -> String {
        serde_json::to_string_pretty(self).expect("policy always serialises")
    }

    #[must_use]
    pub fn with_strictness(&self, s: Strictness) -> Self {
        let mut next = self.clone();
        next.strict = s;
        next.private_addr = PrivateAddr::All;
        next.ipv6 = if s == Strictness::Strict {
            Ipv6Mode::Disable
        } else {
            Ipv6Mode::Block
        };
        next.canary_min = if s == Strictness::Strict { 2 } else { 10 };
        next
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Weakening {
    DirectEnabled,
    ModeToBubble,
    StrictToNormal,
    BootRulesOff,
    PrivateAddrWidened,
    ExtensionBlockOff,
    InterpretersByPathOff,
    DirectAppsAdded(usize),
    ExceptionsAdded(usize),
    VpnPeersAdded(usize),
    BubbleServerChanged,
    BubblesOff(usize),
    ProgramsUnprotected(usize),
}

pub fn weakenings(old: &Policy, new: &Policy) -> Vec<Weakening> {
    let mut w = Vec::new();
    if new.direct && !old.direct {
        w.push(Weakening::DirectEnabled);
    }
    if new.mode == NetMode::Bubble && old.mode == NetMode::Whole {
        w.push(Weakening::ModeToBubble);
    }
    if old.mode == NetMode::Whole && new.mode == NetMode::Whole {
        let before = old
            .whole_pc
            .as_ref()
            .map_or(&[][..], |settings| settings.peers.as_slice());
        let after = new
            .whole_pc
            .as_ref()
            .map_or(&[][..], |settings| settings.peers.as_slice());
        let added = after.iter().filter(|peer| !before.contains(peer)).count();
        if added != 0 {
            w.push(Weakening::VpnPeersAdded(added));
        }
    }
    if new.mode == NetMode::Bubble
        && (old.bubbles.iter().any(|bubble| {
            bubble.enabled
                && bubble.vpn_server.is_some()
                && new.bubbles.iter().any(|next| {
                    next.id == bubble.id && next.enabled && next.vpn_server != bubble.vpn_server
                })
        }) || old.enabled_apps().any(|(before, app)| {
            before.vpn_server.is_some()
                && new
                    .enabled_apps()
                    .any(|(_, next)| next.path.eq_ignore_ascii_case(&app.path))
                && !new.enabled_apps().any(|(after, next)| {
                    next.path.eq_ignore_ascii_case(&app.path)
                        && after.vpn_server == before.vpn_server
                })
        }))
    {
        w.push(Weakening::BubbleServerChanged);
    }
    if new.strict == Strictness::Normal && old.strict == Strictness::Strict {
        w.push(Weakening::StrictToNormal);
    }
    if !new.boot_rules && old.boot_rules {
        w.push(Weakening::BootRulesOff);
    }
    if new.private_addr > old.private_addr {
        w.push(Weakening::PrivateAddrWidened);
    }
    if !new.ext_block && old.ext_block {
        w.push(Weakening::ExtensionBlockOff);
    }
    if !new.interp_by_path && old.interp_by_path {
        w.push(Weakening::InterpretersByPathOff);
    }
    let turned_off = old
        .bubbles
        .iter()
        .filter(|b| b.enabled)
        .filter(|b| !new.bubbles.iter().any(|n| n.id == b.id && n.enabled))
        .count();
    if turned_off > 0 {
        w.push(Weakening::BubblesOff(turned_off));
    }
    let unprotected = old
        .enabled_apps()
        .filter(|(_, app)| !old.bubble_path_reserved(&app.path))
        .filter(|(_, a)| {
            new.bubble_path_reserved(&a.path)
                || !new
                    .enabled_apps()
                    .any(|(_, n)| n.path.eq_ignore_ascii_case(&a.path))
        })
        .count();
    if unprotected > 0 {
        w.push(Weakening::ProgramsUnprotected(unprotected));
    }
    let added_apps = new
        .direct_apps
        .iter()
        .filter(|a| !old.direct_apps.contains(a))
        .count();
    if added_apps > 0 {
        w.push(Weakening::DirectAppsAdded(added_apps));
    }
    let added_ex = new
        .exceptions
        .iter()
        .filter(|x| !old.exceptions.contains(x))
        .count();
    if added_ex > 0 {
        w.push(Weakening::ExceptionsAdded(added_ex));
    }
    w
}

#[cfg(test)]
#[allow(clippy::field_reassign_with_default)]
mod tests {
    use super::*;

    #[test]
    fn defaults_are_valid_and_match_section_15() {
        let p = Policy::default();
        assert_eq!(p.validate(), Ok(()));
        assert_eq!(p.mode, NetMode::Bubble);
        assert_eq!(p.rules_timer_s, 12);
        assert_eq!(p.ok_successes, 2);
        assert_eq!(p.lease_s, 3);
        assert_eq!(p.canary_min, 2);
        assert_eq!(p.hold_ms, 2000);
        assert_eq!(
            Policy::from_json(br#"{"holdMs":1000}"#).unwrap().hold_ms,
            1000
        );
        assert!(p.boot_rules && !p.direct);
        assert_eq!(p.protected_sites, vec!["claude.ai".to_string()]);
    }

    #[test]
    fn json_round_trip_keeps_everything() {
        let p = Policy::default();
        let back = Policy::from_json(p.to_json().as_bytes()).expect("round trip");
        assert_eq!(back, p);
    }

    #[test]
    fn missing_fields_take_defaults() {
        let p = Policy::from_json(br#"{ "mode": "whole" }"#).expect("partial policy");
        assert_eq!(p.mode, NetMode::Bubble);
        assert_eq!(p.rules_timer_s, 12);
    }

    #[test]
    fn bubble_server_requires_tcp_and_changing_it_requires_confirmation() {
        let mut policy = Policy::default();
        assert!(policy.bubbles[0].vpn_server.is_none());
        policy.bubbles[0].vpn_server = Some(VpnPeer {
            program_path: r"C:\VPN\client.exe".into(),
            address: "203.0.113.8".parse().unwrap(),
            port: 443,
            proto: Proto::Tcp,
        });
        assert_eq!(
            Policy::from_json(policy.to_json().as_bytes()).unwrap(),
            policy
        );
        assert!(weakenings(&policy, &Policy::default()).contains(&Weakening::BubbleServerChanged));
        policy.bubbles[0].vpn_server.as_mut().unwrap().proto = Proto::Udp;
        assert!(policy.validate().is_err());
    }

    #[test]
    fn whole_pc_requires_an_explicit_vpn_connection() {
        let empty = Policy::from_json(br#"{"mode":"whole","wholePc":{"peers":[]}}"#);
        assert!(matches!(empty, Err(LoadError::Invalid(_))));
        let policy = Policy::from_json(
            br#"{"mode":"whole","wholePc":{"peers":[{
            "programPath":"C:\\VPN\\client.exe","address":"203.0.113.8","port":443,"proto":"tcp"
        }]}}"#,
        )
        .unwrap();
        assert_eq!(policy.mode, NetMode::Whole);
        assert_eq!(
            Policy::from_json(policy.to_json().as_bytes()).unwrap(),
            policy
        );

        let mut changed = policy.clone();
        changed.whole_pc.as_mut().unwrap().peers[0].address = "2001:db8::8".parse().unwrap();
        assert!(weakenings(&policy, &changed).contains(&Weakening::VpnPeersAdded(1)));
        changed.whole_pc.as_mut().unwrap().peers[0].proto = Proto::Any;
        assert!(changed.validate().is_err());
    }

    #[test]
    fn bubble_exclusions_protect_vpn_control_without_widening_whole_pc_exceptions() {
        let mut policy = Policy::default();
        assert!(policy.bubble_path_reserved(r"C:\VPN\HaPp.ExE"));
        assert!(policy.bubble_path_reserved("happd.exe"));
        assert!(policy.bubble_path_reserved("Xray.exe"));
        assert!(policy.bubble_path_reserved(r"C:\Nullora\nullora-svc.exe"));
        assert!(!policy.bubble_path_reserved(r"C:\Apps\app.exe"));
        policy.bubbles[0].vpn_server = Some(VpnPeer {
            program_path: r"C:\VPN\custom.exe".into(),
            address: "203.0.113.8".parse().unwrap(),
            port: 443,
            proto: Proto::Tcp,
        });
        assert!(policy.bubble_path_reserved(r"c:/vpn/CUSTOM.exe"));
        assert!(policy.bubble_path_reserved("custom.exe"));
        assert!(!policy.bubble_path_reserved(r"D:\Apps\custom.exe"));
        assert!(policy.validate().is_ok());

        policy.bubbles[0].apps.push(App {
            name: "Old selection".into(),
            path: "Happ.exe".into(),
        });
        // Old configurations remain readable; the service refuses to cover this app.
        assert!(Policy::from_json(policy.to_json().as_bytes()).is_ok());
    }

    #[test]
    fn unknown_field_is_rejected() {
        assert!(matches!(
            Policy::from_json(br#"{ "foo": 1 }"#),
            Err(LoadError::Json(_))
        ));
    }

    #[test]
    fn unknown_enum_value_is_rejected() {
        assert!(matches!(
            Policy::from_json(br#"{ "mode": "everything" }"#),
            Err(LoadError::Json(_))
        ));
    }

    #[test]
    fn out_of_range_is_reported() {
        let err = Policy::from_json(br#"{ "rulesTimerS": 99 }"#).unwrap_err();
        match err {
            LoadError::Invalid(v) => assert!(v.contains(&PolicyError::OutOfRange {
                field: "rulesTimerS",
                value: 99,
                min: 6,
                max: 30
            })),
            other => panic!("unexpected {other:?}"),
        }
    }

    #[test]
    fn pause_default_accepts_only_listed_values() {
        let mut p = Policy::default();
        p.pause_default_min = 7;
        assert!(p.validate().is_err());
        p.pause_default_min = 0;
        assert!(p.validate().is_ok());
    }

    #[test]
    fn import_over_256_kb_is_refused() {
        let big = vec![b' '; MAX_IMPORT_BYTES + 1];
        assert!(matches!(Policy::from_json(&big), Err(LoadError::TooBig)));
    }

    #[test]
    fn list_limits_are_enforced() {
        let mut p = Policy::default();
        p.direct_apps = (0..21)
            .map(|i| App {
                name: format!("a{i}"),
                path: format!(r"C:\a{i}.exe"),
            })
            .collect();
        assert!(p.validate().unwrap_err().contains(&PolicyError::TooMany {
            field: "directApps",
            max: 20
        }));
    }

    #[test]
    fn a_valid_policy_must_also_fit_the_persisted_format_before_saving() {
        let normal = Policy::default();
        assert_eq!(normal.validate_for_save(), Ok(()));
        assert_eq!(
            Policy::from_json(normal.to_json().as_bytes()).unwrap(),
            normal
        );

        let mut oversized = Policy::default();
        oversized.bubbles = (0..32)
            .map(|index| {
                let mut b = bubble(&format!("bubble-{index}"), true, "valid.exe");
                b.apps = (0..50)
                    .map(|app| App {
                        name: format!("Program {index}/{app}"),
                        path: format!(r"C:\{}-{index}-{app}.exe", "a".repeat(220)),
                    })
                    .collect();
                b
            })
            .collect();
        // All individual field limits still pass; the on-disk read limit is separate.
        assert_eq!(oversized.validate(), Ok(()));
        let bytes = oversized.to_json().len();
        assert!(bytes > MAX_IMPORT_BYTES);
        assert!(matches!(
            Policy::from_json(oversized.to_json().as_bytes()),
            Err(LoadError::TooBig)
        ));
        assert_eq!(
            oversized.validate_for_save(),
            Err(vec![PolicyError::SerializedTooBig { bytes }])
        );

        let mut malformed = normal;
        malformed.hold_ms = 0;
        assert_eq!(malformed.validate_for_save(), malformed.validate());
    }

    #[test]
    fn app_must_point_to_exe() {
        let mut p = Policy::default();
        p.bubbles[0].apps.push(App {
            name: "Notes".into(),
            path: r"C:\notes.txt".into(),
        });
        assert!(matches!(
            p.validate().unwrap_err()[0],
            PolicyError::BadItem {
                field: "bubbles",
                ..
            }
        ));
    }

    fn bubble(id: &str, enabled: bool, exe: &str) -> Bubble {
        Bubble {
            id: id.into(),
            name: id.into(),
            enabled,
            preset: None,
            vpn_server: None,
            apps: vec![App {
                name: id.into(),
                path: exe.into(),
            }],
        }
    }

    #[test]
    fn unsafe_paths_and_system_processes_are_refused() {
        let bad = |path: &str| {
            let mut p = Policy::default();
            p.bubbles[0].apps = vec![App {
                name: "x".into(),
                path: path.into(),
            }];
            p.validate().is_err()
        };
        assert!(bad(r"\\evil\share\a.exe"));
        assert!(bad(r"\\?\C:\a.exe"));
        assert!(bad(r"C:\a\..\Windows\a.exe"));
        assert!(bad(r"C:\Windows\System32\winlogon.exe"));
        assert!(bad("svchost.exe"));
        assert!(bad("Explorer.EXE"));
        assert!(bad(r"D:\x\csrss.exe"));
        assert!(bad(r"C:a.exe"));
        assert!(!bad("Claude.exe"));
        assert!(!bad(r"C:\Program Files\App\app.exe"));
        assert!(!bad(r"%LOCALAPPDATA%\Programs\App\app.exe"));
    }

    #[test]
    fn bubble_ids_are_checked_and_unique() {
        let mut p = Policy::default();
        p.bubbles.push(bubble("Bad Id", true, "a.exe"));
        assert!(p.validate().is_err());
        p.bubbles.pop();
        p.bubbles.push(bubble("claude", true, "b.exe"));
        assert!(p.validate().is_err());
        p.bubbles.pop();
        p.bubbles.push(bubble("discord", false, "Discord.exe"));
        assert_eq!(p.validate(), Ok(()));
        assert_eq!(p.enabled_apps().count(), 1);
    }

    #[test]
    fn switching_a_bubble_off_or_dropping_a_program_weakens() {
        let mut old = Policy::default();
        old.bubbles.push(bubble("discord", true, "Discord.exe"));
        let mut new = old.clone();
        new.bubbles[1].enabled = false;
        assert_eq!(
            weakenings(&old, &new),
            [Weakening::BubblesOff(1), Weakening::ProgramsUnprotected(1)]
        );
        let mut added = old.clone();
        added.bubbles.push(bubble("tg", true, "Telegram.exe"));
        assert!(weakenings(&old, &added).is_empty());
    }

    #[test]
    fn moving_a_program_out_of_its_server_binding_needs_confirmation() {
        let mut old = Policy::default();
        old.bubbles[0].vpn_server = Some(VpnPeer {
            program_path: r"C:\VPN\client.exe".into(),
            address: "203.0.113.8".parse().unwrap(),
            port: 443,
            proto: Proto::Tcp,
        });
        let mut new = old.clone();
        let app = new.bubbles[0].apps.pop().unwrap();
        new.bubbles.push(bubble("other", true, &app.path));
        assert!(weakenings(&old, &new).contains(&Weakening::BubbleServerChanged));
        new.bubbles[1].vpn_server = old.bubbles[0].vpn_server.clone();
        assert!(weakenings(&old, &new).is_empty());
    }

    #[test]
    fn a_new_transport_reservation_cannot_silently_exclude_a_selected_program() {
        let old = Policy::default();
        let mut new = old.clone();
        new.whole_pc = Some(WholePc {
            peers: vec![VpnPeer {
                program_path: r"C:\Programs\Claude.exe".into(),
                address: "203.0.113.12".parse().unwrap(),
                port: 443,
                proto: Proto::Tcp,
            }],
        });
        assert!(new.validate().is_ok());
        assert!(weakenings(&old, &new).contains(&Weakening::ProgramsUnprotected(1)));
    }

    #[test]
    fn cidr_parsing() {
        assert!(parse_cidr("192.0.2.0/24").is_some());
        assert!(parse_cidr("203.0.113.7").is_some());
        assert!(parse_cidr("2001:db8::/32").is_some());
        assert!(parse_cidr("192.0.2.0/33").is_none());
        assert!(parse_cidr("2001:db8::/129").is_none());
        assert!(parse_cidr("300.0.0.1").is_none());
        assert!(parse_cidr("192.0.2.0/").is_none());
        assert!(parse_cidr("example.com").is_none());
    }

    #[test]
    fn domains() {
        assert!(is_domain("claude.ai"));
        assert!(is_domain("sub.example-site.org"));
        assert!(!is_domain("localhost"));
        assert!(!is_domain("-bad.com"));
        assert!(!is_domain("a..b"));
        assert!(!is_domain("https://claude.ai"));
    }

    #[test]
    fn exception_with_port_zero_is_invalid() {
        let mut p = Policy::default();
        p.exceptions.push(Exception {
            cidr: "192.0.2.1".into(),
            port: Some(0),
            proto: Proto::Tcp,
            note: String::new(),
            until_unix_ms: None,
        });
        assert!(p.validate().is_err());
    }

    #[test]
    fn check_targets_must_be_https() {
        let mut p = Policy::default();
        p.check_targets[0] = "http://www.cloudflare.com/cdn-cgi/trace".into();
        assert!(p.validate().is_err());
    }

    #[test]
    fn strictness_preset_sets_its_values() {
        let n = Policy::default().with_strictness(Strictness::Normal);
        assert_eq!((n.ipv6, n.canary_min), (Ipv6Mode::Block, 10));
        let s = n.with_strictness(Strictness::Strict);
        assert_eq!((s.ipv6, s.canary_min), (Ipv6Mode::Disable, 2));
    }

    #[test]
    fn weakenings_are_detected() {
        let old = Policy::default();
        let mut new = old.clone();
        new.direct = true;
        new.strict = Strictness::Normal;
        new.boot_rules = false;
        new.exceptions.push(Exception {
            cidr: "198.51.100.0/24".into(),
            port: None,
            proto: Proto::Any,
            note: "test".into(),
            until_unix_ms: None,
        });
        let w = weakenings(&old, &new);
        assert!(w.contains(&Weakening::DirectEnabled));
        assert!(w.contains(&Weakening::StrictToNormal));
        assert!(w.contains(&Weakening::BootRulesOff));
        assert!(w.contains(&Weakening::ExceptionsAdded(1)));
    }

    #[test]
    fn strengthening_is_not_a_weakening() {
        let mut old = Policy::default();
        old.private_addr = PrivateAddr::All;
        old.direct = true;
        let mut new = old.clone();
        new.private_addr = PrivateAddr::Gateway;
        new.direct = false;
        new.mode = NetMode::Whole;
        assert!(weakenings(&old, &new).is_empty());
    }
}
