use crate::discovery_model::{
    self as model, Candidate, DiscoveryError, DiscoveryProvider, DriveKind, Entry, EntryKind,
    InstalledName, InstalledSnapshot, PathCheck, PathProbe, Presence, ProcessName, SearchResult,
};
use nullora_win::{apps, local_path, procs};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::ErrorKind;
use std::os::windows::fs::MetadataExt;
use std::time::{Duration, Instant};

const MAX_GROUPS: usize = 40;
const MAX_CHILDREN: usize = 8;
const CHECK_BUDGET: Duration = Duration::from_secs(4);
const REPARSE_ATTRIBUTE: u32 = 0x400;

fn windows_dir() -> String {
    std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into())
}
fn drive(root: &str) -> DriveKind {
    match local_path::fixed_local_drive(root) {
        Some(true) => DriveKind::Fixed,
        Some(false) => DriveKind::Other,
        None => DriveKind::Unknown,
    }
}

struct Native;
impl DiscoveryProvider for Native {
    fn processes(&mut self) -> Result<Vec<ProcessName>, DiscoveryError> {
        procs::processes()
            .map(|list| {
                list.into_iter()
                    .map(|p| ProcessName {
                        pid: p.pid,
                        name: p.name,
                    })
                    .collect()
            })
            .map_err(|_| DiscoveryError)
    }
    fn image_path(&mut self, pid: u32) -> Option<String> {
        procs::image_path(pid)
    }
    fn installed(&mut self, predicate: &dyn Fn(&str) -> bool, limit: usize) -> InstalledSnapshot {
        let r = apps::installed_matching(predicate, limit);
        InstalledSnapshot {
            items: r
                .items
                .into_iter()
                .filter_map(|row| {
                    Some(InstalledName {
                        name: row.name,
                        path: row.exe?.to_str()?.to_owned(),
                        publisher: row.publisher,
                    })
                })
                .collect(),
            available: r.available,
            incomplete: r.incomplete,
            truncated: r.truncated,
        }
    }
    fn drive(&mut self, root: &str) -> DriveKind {
        drive(root)
    }
}
impl PathProbe for Native {
    fn drive(&mut self, root: &str) -> DriveKind {
        drive(root)
    }
    fn metadata(&mut self, path: &str) -> Result<Entry, ErrorKind> {
        // symlink_metadata does not follow the final reparse component.
        // The model checks each existing ancestor before asking about its child.
        let m = std::fs::symlink_metadata(path).map_err(|e| e.kind())?;
        let kind = if m.is_dir() {
            EntryKind::Directory
        } else if m.is_file() {
            EntryKind::File
        } else {
            EntryKind::Other
        };
        Ok(Entry {
            kind,
            reparse: m.file_attributes() & REPARSE_ATTRIBUTE != 0,
        })
    }
}
fn candidate_json(c: Candidate) -> Value {
    json!({"name":c.name,"path":c.path,"exe":c.exe,"source":c.source,"kind":c.kind,"publisher":c.publisher})
}
fn search_json(result: SearchResult) -> Value {
    json!({"status":result.status,"items":result.items.into_iter().map(candidate_json).collect::<Vec<_>>(),
        "incomplete":result.incomplete,"truncated":result.truncated})
}
pub fn search_failed() -> Value {
    search_json(SearchResult::failed())
}
pub fn find(query: &str) -> Value {
    // Reject invalid input before even retrieving the process list.
    if !model::valid_query(query) {
        return search_json(SearchResult::invalid());
    }
    let me = std::env::current_exe()
        .ok()
        .and_then(|p| p.to_str().map(str::to_owned));
    search_json(model::search(
        query,
        &mut Native,
        &windows_dir(),
        me.as_deref(),
    ))
}
fn check_json(check: PathCheck) -> Value {
    let status = match check.status {
        Presence::Found => "found",
        Presence::Missing => "missing",
        Presence::Denied => "denied",
        Presence::Unsupported => "unsupported",
        Presence::Unknown => "unknown",
    };
    json!({"status":status,"reason":check.reason})
}
pub fn check_unknown() -> Value {
    json!({"status":"unknown","reason":"metadataUnavailable"})
}
pub fn inspect(path: &str) -> Value {
    check_json(model::inspect_selected(path, &mut Native))
}
pub fn inspect_many(paths: &[String]) -> Value {
    let start = Instant::now();
    match model::inspect_selected_many(paths, &mut Native, || start.elapsed() < CHECK_BUDGET) {
        Some(results) => {
            json!({"status":"ok","results":results.into_iter().map(check_json).collect::<Vec<_>>()})
        }
        None => json!({"status":"invalid","results":[]}),
    }
}

// Legacy running-program chooser, explicitly separate from name search. It
// observes bounded process image paths only; names come from the basename.
// No app file version, signature, icon, directory or executable contents.
pub fn running() -> Vec<Value> {
    let Ok(list) = procs::processes() else {
        return vec![json!({"hidden":0,"incomplete":true})];
    };
    let me = std::process::id();
    let mut groups: HashMap<String, (String, Vec<u32>)> = HashMap::new();
    let mut paths: HashMap<u32, String> = HashMap::new();
    let mut hidden = 0usize;
    let mut drives = HashMap::new();
    let candidates: Vec<_> = list.iter().filter(|p| p.pid > 4 && p.pid != me).collect();
    hidden += candidates.len().saturating_sub(model::MAX_LOOKUPS);
    for p in candidates.into_iter().take(model::MAX_LOOKUPS) {
        let Some(path) = procs::image_path(p.pid) else {
            hidden += 1;
            continue;
        };
        if !model::local_exe(&path) {
            hidden += 1;
            continue;
        }
        let root = path[..3].to_ascii_uppercase();
        if *drives.entry(root.clone()).or_insert_with(|| drive(&root)) != DriveKind::Fixed {
            hidden += 1;
            continue;
        }
        paths.insert(p.pid, path.clone());
        groups
            .entry(model::path_key(&path))
            .or_insert_with(|| (path, Vec::new()))
            .1
            .push(p.pid);
    }
    let windir = windows_dir();
    let mut out: Vec<(bool, usize, String, Value)> = Vec::new();
    for (key, (path, pids)) in &groups {
        let roots: Vec<&procs::Proc> = list.iter().filter(|p| pids.contains(&p.pid)).collect();
        let mut children: Vec<String> = Vec::new();
        for d in procs::descendants(&list, &roots) {
            let other = paths
                .get(&d.pid)
                .is_some_and(|p| model::path_key(p) != *key);
            if other && !children.iter().any(|c| c.eq_ignore_ascii_case(&d.name)) {
                children.push(d.name.clone());
            }
        }
        children.truncate(MAX_CHILDREN);
        let system = model::system_path(path, &windir);
        out.push((
            system,
            pids.len(),
            key.clone(),
            json!({
                "name":model::exe_stem(path),"path":path,"exe":model::exe_name(path),
                "instances":pids.len(),"children":children,"publisher":Value::Null,
                "kind":if system{"system"}else{"app"},
            }),
        ));
    }
    out.sort_by(|a, b| a.0.cmp(&b.0).then(b.1.cmp(&a.1)).then(a.2.cmp(&b.2)));
    let truncated = out.len() > MAX_GROUPS;
    let mut result: Vec<_> = out
        .into_iter()
        .take(MAX_GROUPS)
        .map(|(_, _, _, v)| v)
        .collect();
    result.push(json!({"hidden":hidden,"incomplete":hidden>0||truncated,"truncated":truncated}));
    result
}
