use std::collections::{HashMap, HashSet};
use std::io::ErrorKind;

pub const MAX_RESULTS: usize = 40;
pub const MAX_LOOKUPS: usize = 160;
pub const MAX_SELECTED: usize = 50;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DriveKind {
    Fixed,
    Other,
    Unknown,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EntryKind {
    File,
    Directory,
    Other,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Entry {
    pub kind: EntryKind,
    pub reparse: bool,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Presence {
    Found,
    Missing,
    Denied,
    Unsupported,
    Unknown,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PathCheck {
    pub status: Presence,
    pub reason: &'static str,
}
impl PathCheck {
    fn new(status: Presence, reason: &'static str) -> Self {
        Self { status, reason }
    }
}
pub trait PathProbe {
    fn drive(&mut self, root: &str) -> DriveKind;
    fn metadata(&mut self, path: &str) -> Result<Entry, ErrorKind>;
}

// Keep path syntax wholly independent of the host filesystem. This is a
// conservative exact-selector shape, never a path expansion or canonicalize.
fn unsafe_text(c: char) -> bool {
    c.is_control()
        || matches!(c,'\u{061c}'|'\u{200e}'|'\u{200f}'|'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'|'\u{fffd}')
}
fn reserved_component(component: &str) -> bool {
    let stem = component
        .split('.')
        .next()
        .unwrap_or("")
        .trim_end_matches([' ', '.'])
        .to_ascii_uppercase();
    if matches!(
        stem.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
    ) {
        return true;
    }
    ["COM", "LPT"].iter().any(|prefix| {
        stem.strip_prefix(prefix).is_some_and(|n| {
            matches!(
                n,
                "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "¹" | "²" | "³"
            )
        })
    })
}
pub fn local_exe(path: &str) -> bool {
    let b = path.as_bytes();
    if b.len() < 7 || b.len()>1040
        // Conservative Win32 probe length; longer scalar-valid selectors
        // remain configured but their metadata is unsupported, not missing.
        || path.encode_utf16().count() > 260
        || !b[0].is_ascii_alphabetic()
        || b[1] != b':'
        || b[2] != b'\\'
        || !path.to_ascii_lowercase().ends_with(".exe")
        || path[3..].contains(['/', ':', '*', '?', '"', '<', '>', '|', '%'])
        || path.contains("..")
        || path.chars().any(unsafe_text)
        || path.rsplit('\\').next().is_none_or(|name|name.len()<=4)
    {
        return false;
    }
    path[3..].split('\\').all(|segment| {
        !segment.is_empty()
            && !segment.starts_with(' ')
            && !segment.ends_with([' ', '.'])
            && !reserved_component(segment)
    })
}
fn error_check(error: ErrorKind, root: bool) -> PathCheck {
    match error {
        ErrorKind::NotFound if !root => PathCheck::new(Presence::Missing, "notFound"),
        ErrorKind::PermissionDenied => PathCheck::new(Presence::Denied, "permissionDenied"),
        ErrorKind::NotADirectory => PathCheck::new(Presence::Unsupported, "notFile"),
        _ => PathCheck::new(Presence::Unknown, "metadataUnavailable"),
    }
}

pub fn inspect_selected(path: &str, probe: &mut impl PathProbe) -> PathCheck {
    if !local_exe(path) {
        return PathCheck::new(Presence::Unsupported, "pathShape");
    }
    let root = &path[..3];
    match probe.drive(root) {
        DriveKind::Fixed => {}
        DriveKind::Other => return PathCheck::new(Presence::Unsupported, "nonFixedDrive"),
        DriveKind::Unknown => return PathCheck::new(Presence::Unknown, "driveUnknown"),
    }
    // Visit one lexical prefix at a time; stop at any reparse point instead
    // of reading through it. Metadata is an observation, not stable identity:
    // a concurrent filesystem change can still race these separate reads.
    let mut prefix = root.to_owned();
    let root_entry = match probe.metadata(&prefix) {
        Ok(m) => m,
        Err(e) => return error_check(e, true),
    };
    if root_entry.reparse {
        return PathCheck::new(Presence::Unsupported, "reparse");
    }
    if root_entry.kind != EntryKind::Directory {
        return PathCheck::new(Presence::Unsupported, "notFile");
    }
    let mut parts = path[3..].split('\\').peekable();
    while let Some(part) = parts.next() {
        if !prefix.ends_with('\\') {
            prefix.push('\\');
        }
        prefix.push_str(part);
        let entry = match probe.metadata(&prefix) {
            Ok(m) => m,
            Err(e) => return error_check(e, false),
        };
        if entry.reparse {
            return PathCheck::new(Presence::Unsupported, "reparse");
        }
        if parts.peek().is_none() {
            return if entry.kind == EntryKind::File {
                PathCheck::new(Presence::Found, "metadataOnly")
            } else {
                PathCheck::new(Presence::Unsupported, "notFile")
            };
        }
        if entry.kind != EntryKind::Directory {
            return PathCheck::new(Presence::Unsupported, "notFile");
        }
    }
    PathCheck::new(Presence::Unknown, "metadataUnavailable")
}

// Only caller-selected paths, in their original order. Check the budget before
// each path, and never resume probing once exhausted.
pub fn inspect_selected_many(
    paths: &[String],
    probe: &mut impl PathProbe,
    mut within_budget: impl FnMut() -> bool,
) -> Option<Vec<PathCheck>> {
    if paths.is_empty() || paths.len() > MAX_SELECTED {
        return None;
    }
    let mut stopped = false;
    Some(
        paths
            .iter()
            .map(|path| {
                stopped |= !within_budget();
                if stopped {
                    PathCheck::new(Presence::Unknown, "budget")
                } else {
                    inspect_selected(path, probe)
                }
            })
            .collect(),
    )
}

#[derive(Debug, Clone)]
pub struct ProcessName {
    pub pid: u32,
    pub name: String,
}
#[derive(Debug, Clone)]
pub struct InstalledName {
    pub name: String,
    pub path: String,
    pub publisher: Option<String>,
}
#[derive(Debug, Clone, Default)]
pub struct InstalledSnapshot {
    pub items: Vec<InstalledName>,
    pub available: bool,
    pub incomplete: bool,
    pub truncated: bool,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DiscoveryError;

pub trait DiscoveryProvider {
    fn processes(&mut self) -> Result<Vec<ProcessName>, DiscoveryError>;
    fn image_path(&mut self, pid: u32) -> Option<String>;
    // Must evaluate predicate on DisplayName before reading its icon/publisher;
    // no filesystem metadata, directory guessing or resource extraction.
    fn installed(&mut self, predicate: &dyn Fn(&str) -> bool, limit: usize) -> InstalledSnapshot;
    fn drive(&mut self, root: &str) -> DriveKind;
}
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Candidate {
    pub name: String,
    pub path: String,
    pub exe: String,
    pub source: &'static str,
    pub kind: &'static str,
    pub publisher: Option<String>,
}
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SearchResult {
    pub status: &'static str,
    pub items: Vec<Candidate>,
    pub incomplete: bool,
    pub truncated: bool,
}
impl SearchResult {
    pub fn invalid() -> Self {
        Self {
            status: "invalid",
            items: vec![],
            incomplete: true,
            truncated: false,
        }
    }
    pub fn failed() -> Self {
        Self {
            status: "error",
            items: vec![],
            incomplete: true,
            truncated: false,
        }
    }
}
pub fn valid_query(query: &str) -> bool {
    let q = query.trim();
    query.len() <= 400
        && !query.chars().any(unsafe_text)
        && (2..=100).contains(&q.chars().count())
        && q.chars().any(char::is_alphanumeric)
        && !q.chars().any(char::is_control)
        && !q.contains(['\\', '/', ':', '%', '*', '?', '"', '<', '>', '|'])
}
pub fn score(query: &str, name: &str) -> u32 {
    let name = name.to_lowercase();
    query
        .to_lowercase()
        .split_whitespace()
        .map(|word| {
            if name.starts_with(word) {
                6
            } else if name
                .split(|c: char| !c.is_alphanumeric())
                .any(|w| w.starts_with(word))
            {
                4
            } else if name.contains(word) {
                3
            } else {
                0
            }
        })
        .try_fold(0, |sum, s| (s > 0).then_some(sum + s))
        .unwrap_or(0)
}
pub fn exe_name(path: &str) -> &str {
    path.rsplit('\\').next().unwrap_or("")
}
pub fn exe_stem(path: &str) -> &str {
    let n = exe_name(path);
    n.rsplit_once('.').map_or(n, |(s, _)| s)
}
pub fn path_key(path: &str) -> String {
    path.to_ascii_lowercase()
}
pub fn system_path(path: &str, windows_dir: &str) -> bool {
    let dir = windows_dir.trim_end_matches('\\').to_ascii_lowercase();
    let key = path_key(path);
    !dir.is_empty()
        && (key == dir
            || key
                .strip_prefix(&dir)
                .is_some_and(|rest| rest.starts_with('\\')))
}
fn label(text: &str, fallback: &str) -> String {
    let clean: String = text.chars().filter(|c| !unsafe_text(*c)).take(80).collect();
    if clean.trim().is_empty() {
        fallback.chars().take(80).collect()
    } else {
        clean
    }
}
fn candidate(
    name: &str,
    path: String,
    source: &'static str,
    publisher: Option<String>,
    windir: &str,
) -> Candidate {
    Candidate {
        name: label(name, exe_stem(&path)),
        exe: exe_name(&path).to_owned(),
        source,
        kind: if system_path(&path, windir) {
            "system"
        } else {
            "app"
        },
        publisher: publisher.map(|s| label(&s, "")).filter(|s| !s.is_empty()),
        path,
    }
}
fn local_candidate(
    path: &str,
    provider: &mut impl DiscoveryProvider,
    drives: &mut HashMap<String, DriveKind>,
) -> bool {
    if !local_exe(path) {
        return false;
    }
    let root = path[..3].to_ascii_uppercase();
    *drives
        .entry(root.clone())
        .or_insert_with(|| provider.drive(&root))
        == DriveKind::Fixed
}
pub fn search(
    query: &str,
    provider: &mut impl DiscoveryProvider,
    windows_dir: &str,
    own_path: Option<&str>,
) -> SearchResult {
    if !valid_query(query) {
        return SearchResult::invalid();
    }
    let query = query.trim();
    let mut incomplete = false;
    let mut truncated = false;
    let mut ranked: Vec<(u32, bool, Candidate)> = vec![];
    let mut seen = HashSet::new();
    let mut drives = HashMap::new();
    let own = own_path.map(path_key);
    let mut process_available = false;
    match provider.processes() {
        Ok(processes) => {
            process_available = true;
            let mut matching: Vec<_> = processes
                .into_iter()
                .filter_map(|p| {
                    let rank = score(query, &p.name);
                    (rank > 0 && p.pid > 4).then_some((rank, p))
                })
                .collect();
            matching.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.pid.cmp(&b.1.pid)));
            if matching.len() > MAX_LOOKUPS {
                incomplete = true;
                truncated = true;
            }
            for (rank, p) in matching.into_iter().take(MAX_LOOKUPS) {
                let Some(path) = provider.image_path(p.pid) else {
                    incomplete = true;
                    continue;
                };
                if !local_candidate(&path, provider, &mut drives) {
                    incomplete = true;
                    continue;
                }
                let key = path_key(&path);
                if own.as_ref() == Some(&key)
                    || system_path(&path, windows_dir)
                    || !seen.insert(key)
                {
                    continue;
                }
                let name = exe_stem(&path).to_owned();
                ranked.push((
                    rank,
                    true,
                    candidate(&name, path, "running", None, windows_dir),
                ));
            }
        }
        Err(_) => incomplete = true,
    }
    let installed = provider.installed(&|name| score(query, name) > 0, MAX_LOOKUPS);
    incomplete |= installed.incomplete || !installed.available || installed.truncated;
    truncated |= installed.truncated || installed.items.len() > MAX_LOOKUPS;
    if installed.items.len() > MAX_LOOKUPS {
        incomplete = true;
    }
    for entry in installed.items.into_iter().take(MAX_LOOKUPS) {
        let rank = score(query, &entry.name);
        if rank == 0 {
            incomplete = true;
            continue;
        }
        if !local_candidate(&entry.path, provider, &mut drives) {
            incomplete = true;
            continue;
        }
        let key = path_key(&entry.path);
        if own.as_ref() == Some(&key) || system_path(&entry.path, windows_dir) || !seen.insert(key)
        {
            continue;
        }
        ranked.push((
            rank,
            false,
            candidate(
                &entry.name,
                entry.path,
                "installed",
                entry.publisher,
                windows_dir,
            ),
        ));
    }
    if !process_available && !installed.available {
        return SearchResult::failed();
    }
    ranked.sort_by(|a, b| {
        b.0.cmp(&a.0)
            .then(b.1.cmp(&a.1))
            .then_with(|| path_key(&a.2.path).cmp(&path_key(&b.2.path)))
    });
    if ranked.len() > MAX_RESULTS {
        truncated = true;
        incomplete = true;
    }
    SearchResult {
        status: "ok",
        incomplete,
        truncated,
        items: ranked
            .into_iter()
            .take(MAX_RESULTS)
            .map(|(_, _, c)| c)
            .collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[derive(Default)]
    struct Probe {
        calls: Vec<String>,
        drive: Option<DriveKind>,
        entries: HashMap<String, Result<Entry, ErrorKind>>,
    }
    impl PathProbe for Probe {
        fn drive(&mut self, path: &str) -> DriveKind {
            self.calls.push(format!("drive:{path}"));
            self.drive.unwrap_or(DriveKind::Fixed)
        }
        fn metadata(&mut self, path: &str) -> Result<Entry, ErrorKind> {
            self.calls.push(path.into());
            self.entries
                .get(path)
                .copied()
                .unwrap_or(Err(ErrorKind::NotFound))
        }
    }
    fn entry(kind: EntryKind) -> Result<Entry, ErrorKind> {
        Ok(Entry {
            kind,
            reparse: false,
        })
    }
    fn fixture() -> Probe {
        Probe {
            entries: HashMap::from([
                (r"C:\".into(), entry(EntryKind::Directory)),
                (r"C:\Synthetic".into(), entry(EntryKind::Directory)),
                (r"C:\Synthetic\App.exe".into(), entry(EntryKind::File)),
            ]),
            ..Default::default()
        }
    }
    #[test]
    fn lexical_rejections_never_probe() {
        for value in [
            r"\\server\share\app.exe",
            r"\\?\C:\app.exe",
            r"\\.\C:\app.exe",
            r"C:app.exe",
            r"..\app.exe",
            r"app.exe",
            r"%TEMP%\app.exe",
            r"C:\dir\..\app.exe",
            r"C:\a\.\app.exe",
            r"C:\a\\app.exe",
            r"C:\a\NUL.exe",
            r"C:\AUX\app.exe",
            r"C:\a\app.exe:stream.exe",
            r"C:/app.exe",
            r"C:\a.\app.exe",
            r"C:\a \app.exe",
            r"C:\%x%\app.exe",
            r"C:\COM¹\app.exe",
        ] {
            let mut p = fixture();
            assert_eq!(
                inspect_selected(value, &mut p).status,
                Presence::Unsupported,
                "{value}"
            );
            assert!(p.calls.is_empty(), "{value}");
        }
    }
    #[test]
    fn fixed_local_observation_retains_error_distinction() {
        let path = r"C:\Synthetic\App.exe";
        let mut p = fixture();
        assert_eq!(inspect_selected(path, &mut p).status, Presence::Found);
        assert_eq!(p.calls, vec![r"drive:C:\", r"C:\", r"C:\Synthetic", path]);
        for (error, status) in [
            (ErrorKind::NotFound, Presence::Missing),
            (ErrorKind::PermissionDenied, Presence::Denied),
            (ErrorKind::Other, Presence::Unknown),
            (ErrorKind::NotADirectory, Presence::Unsupported),
        ] {
            let mut p = fixture();
            p.entries.insert(path.into(), Err(error));
            assert_eq!(inspect_selected(path, &mut p).status, status);
        }
        let mut p = fixture();
        p.entries.insert(path.into(), entry(EntryKind::Directory));
        assert_eq!(inspect_selected(path, &mut p).reason, "notFile");
    }
    #[test]
    fn reparse_or_nonfixed_drive_stops_before_child_path() {
        let path = r"C:\Synthetic\App.exe";
        for drive in [DriveKind::Other, DriveKind::Unknown] {
            let mut p = fixture();
            p.drive = Some(drive);
            assert_ne!(inspect_selected(path, &mut p).status, Presence::Found);
            assert_eq!(p.calls.len(), 1);
        }
        let mut p = fixture();
        p.entries.insert(
            r"C:\Synthetic".into(),
            Ok(Entry {
                kind: EntryKind::Directory,
                reparse: true,
            }),
        );
        assert_eq!(inspect_selected(path, &mut p).reason, "reparse");
        assert!(!p.calls.contains(&path.to_owned()));
        let mut p = fixture();
        p.entries.insert(
            path.into(),
            Ok(Entry {
                kind: EntryKind::File,
                reparse: true,
            }),
        );
        assert_eq!(inspect_selected(path, &mut p).reason, "reparse");
    }
    #[test]
    fn selected_batch_preserves_order_caps_and_stops_before_budgeted_path() {
        let path = r"C:\Synthetic\App.exe".to_owned();
        let other = r"C:\Synthetic\Second.exe".to_owned();
        let mut p = fixture();
        assert!(inspect_selected_many(&vec![path.clone(); 51], &mut p, || true).is_none());
        assert!(p.calls.is_empty());
        let mut budget = 0;
        let result = inspect_selected_many(&[path.clone(), other.clone()], &mut p, || {
            budget += 1;
            budget == 1
        })
        .unwrap();
        assert_eq!(result[0].status, Presence::Found);
        assert_eq!(result[1], PathCheck::new(Presence::Unknown, "budget"));
        assert!(!p.calls.contains(&other));
    }

    #[derive(Default)]
    struct Provider {
        procs: Vec<ProcessName>,
        paths: HashMap<u32, String>,
        registry: Vec<InstalledName>,
        calls: Vec<String>,
        fail_process: bool,
        fail_registry: bool,
    }
    impl DiscoveryProvider for Provider {
        fn processes(&mut self) -> Result<Vec<ProcessName>, DiscoveryError> {
            self.calls.push("processes".into());
            if self.fail_process {
                Err(DiscoveryError)
            } else {
                Ok(self.procs.clone())
            }
        }
        fn image_path(&mut self, pid: u32) -> Option<String> {
            self.calls.push(format!("pid:{pid}"));
            self.paths.get(&pid).cloned()
        }
        fn installed(
            &mut self,
            predicate: &dyn Fn(&str) -> bool,
            limit: usize,
        ) -> InstalledSnapshot {
            self.calls.push("registryNames".into());
            if self.fail_registry {
                return InstalledSnapshot::default();
            }
            let matched: Vec<_> = self
                .registry
                .iter()
                .filter(|r| predicate(&r.name))
                .cloned()
                .collect();
            for row in matched.iter().take(limit) {
                self.calls.push(format!("icon:{}", row.path));
            }
            InstalledSnapshot {
                available: true,
                incomplete: matched.len() > limit,
                truncated: matched.len() > limit,
                items: matched.into_iter().take(limit).collect(),
            }
        }
        fn drive(&mut self, root: &str) -> DriveKind {
            self.calls.push(format!("drive:{root}"));
            if root == "Z:\\" {
                DriveKind::Other
            } else {
                DriveKind::Fixed
            }
        }
    }
    fn proc(pid: u32, name: &str) -> ProcessName {
        ProcessName {
            pid,
            name: name.into(),
        }
    }
    fn reg(name: &str, path: &str) -> InstalledName {
        InstalledName {
            name: name.into(),
            path: path.into(),
            publisher: None,
        }
    }
    #[test]
    fn query_first_distinct_paths_and_inaccessible_first_pid() {
        let mut p = Provider {
            procs: vec![
                proc(10, "Editor.exe"),
                proc(11, "editor.exe"),
                proc(12, "Editor.exe"),
                proc(13, "Unrelated.exe"),
            ],
            paths: HashMap::from([
                (11, r"C:\A\Editor.exe".into()),
                (12, r"C:\B\Editor.exe".into()),
                (13, r"Z:\Other.exe".into()),
            ]),
            registry: vec![
                reg("Editor", r"C:\A\Editor.exe"),
                reg("Editor", r"C:\C\Editor.exe"),
                reg("Editor", r"C:\D\Editor.exe"),
                reg("Other", r"Z:\Unrelated.exe"),
            ],
            ..Default::default()
        };
        let result = search("Editor", &mut p, r"C:\Windows", None);
        assert_eq!(result.status, "ok");
        assert!(result.incomplete);
        assert_eq!(result.items.len(), 4);
        assert!(p.calls.contains(&"pid:10".into()));
        assert!(p.calls.contains(&"pid:11".into()));
        assert!(!p.calls.contains(&"pid:13".into()));
        assert!(!p.calls.iter().any(|s| s.contains("Unrelated")));
        assert_eq!(
            result
                .items
                .iter()
                .filter(|c| c.path == r"C:\A\Editor.exe")
                .count(),
            1
        );
    }
    #[test]
    fn query_empty_invalid_has_no_calls_and_limits_are_explicit() {
        let mut p = Provider::default();
        for q in ["", "a", "C:\\private", "%temp%", "*", "x\ny"] {
            assert_eq!(search(q, &mut p, "", None).status, "invalid");
        }
        assert!(p.calls.is_empty());
        p.registry = (0..60)
            .map(|i| reg("Editor", &format!(r"C:\{}\Editor.exe", i)))
            .collect();
        let r = search("Editor", &mut p, "", None);
        assert_eq!(r.items.len(), 40);
        assert!(r.truncated && r.incomplete);
        p.fail_process = true;
        p.fail_registry = true;
        assert_eq!(search("Editor", &mut p, "", None).status, "error");
    }
    #[test]
    fn bounded_lookups_and_partial_source_keep_distinct_unicode_selectors() {
        let mut p = Provider {
            registry: vec![
                reg("Editor", r"C:\Ä\Editor.exe"),
                reg("Editor", r"C:\ä\Editor.exe"),
            ],
            fail_process: true,
            ..Default::default()
        };
        let r = search("Editor", &mut p, "", None);
        assert_eq!(r.items.len(), 2);
        assert!(r.incomplete);
        p.calls.clear();
        p.registry = (0..200)
            .map(|i| reg("Editor", &format!(r"C:\{}\Editor.exe", i)))
            .collect();
        let r = search("Editor", &mut p, "", None);
        assert_eq!(r.items.len(), MAX_RESULTS);
        assert!(r.incomplete && r.truncated);
        assert_eq!(
            p.calls.iter().filter(|s| s.starts_with("icon:")).count(),
            MAX_LOOKUPS
        );
    }

    #[test]
    fn remote_or_unc_candidates_not_selected_and_system_boundary_exact() {
        let mut p = Provider {
            registry: vec![
                reg("Editor", r"Z:\Editor.exe"),
                reg("Editor", r"\\server\share\Editor.exe"),
                reg("Editor", r"C:\Windows\Editor.exe"),
                reg("Editor", r"C:\WindowsTools\Editor.exe"),
            ],
            ..Default::default()
        };
        let r = search("Editor", &mut p, r"C:\Windows", None);
        assert_eq!(r.items.len(), 1);
        assert_eq!(r.items[0].path, r"C:\WindowsTools\Editor.exe");
        assert!(r.incomplete);
    }
}
