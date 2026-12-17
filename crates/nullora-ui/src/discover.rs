use nullora_win::apps::{self, Installed};
use nullora_win::sysinfo::{self, Signature, VersionInfo};
use nullora_win::{icon, procs};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, Instant};

const MAX_RESULTS: usize = 40;
const INSTALLED_TTL: Duration = Duration::from_secs(120);
const ICON_SIZE: u32 = 64;

static INSTALLED: Mutex<Option<(Instant, Vec<Installed>)>> = Mutex::new(None);
static ICONS: Mutex<Option<HashMap<String, Option<Vec<u8>>>>> = Mutex::new(None);
static VERSIONS: Mutex<Option<HashMap<String, VersionInfo>>> = Mutex::new(None);
static SIGNATURES: Mutex<Option<HashMap<String, Signature>>> = Mutex::new(None);

const MAX_GROUPS: usize = 160;
const MAX_CHILDREN: usize = 8;

fn installed() -> Vec<Installed> {
    let mut cache = INSTALLED.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((at, list)) = cache.as_ref() {
        if at.elapsed() < INSTALLED_TTL {
            return list.clone();
        }
    }
    let list = apps::installed();
    *cache = Some((Instant::now(), list.clone()));
    list
}

fn windows_dir() -> String {
    std::env::var("SystemRoot")
        .unwrap_or_else(|_| r"C:\Windows".into())
        .to_lowercase()
}

pub fn score(query: &str, name: &str, path: &str) -> u32 {
    let (name, path) = (name.to_lowercase(), path.to_lowercase());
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
            } else if path.contains(word) {
                1
            } else {
                0
            }
        })
        .try_fold(0, |acc, s| (s > 0).then_some(acc + s))
        .unwrap_or(0)
}

fn candidate(name: &str, path: &Path, source: &str, publisher: Option<&str>) -> Value {
    json!({
        "name": name,
        "path": path.to_string_lossy(),
        "exe": path.file_name().map(|n| n.to_string_lossy().to_string()),
        "source": source,
        "publisher": publisher,
    })
}

pub fn find(query: &str) -> Vec<Value> {
    let query = query.trim();
    let windir = windows_dir();
    let me = std::env::current_exe().ok();
    let mut seen: Vec<String> = Vec::new();
    let mut ranked: Vec<(u32, bool, Value)> = Vec::new();
    let mut running_names: Vec<String> = Vec::new();
    for p in procs::processes().unwrap_or_default() {
        let key = p.name.to_lowercase();
        if running_names.contains(&key) {
            continue;
        }
        running_names.push(key);
        let Some(path) = procs::image_path(p.pid) else {
            continue;
        };
        let lower = path.to_lowercase();
        if lower.starts_with(&windir)
            || me
                .as_ref()
                .is_some_and(|m| m.to_string_lossy().eq_ignore_ascii_case(&path))
        {
            continue;
        }
        let stem = Path::new(&path)
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default();
        let s = if query.is_empty() {
            1
        } else {
            score(query, &stem, &path)
        };
        if s > 0 && !seen.contains(&lower) {
            seen.push(lower);
            ranked.push((
                s + 1,
                true,
                candidate(&stem, Path::new(&path), "running", None),
            ));
        }
    }
    if !query.is_empty() {
        for app in installed() {
            let Some(exe) = &app.exe else { continue };
            let lower = exe.to_string_lossy().to_lowercase();
            let s = score(query, &app.name, &lower);
            if s > 0 && !seen.contains(&lower) {
                seen.push(lower);
                ranked.push((
                    s,
                    false,
                    candidate(&app.name, exe, "installed", app.publisher.as_deref()),
                ));
            }
        }
    }
    ranked.sort_by(|a, b| b.0.cmp(&a.0).then(b.1.cmp(&a.1)));
    ranked
        .into_iter()
        .take(MAX_RESULTS)
        .map(|(_, _, v)| v)
        .collect()
}

fn encode_png(img: &icon::Rgba) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    let mut enc = png::Encoder::new(&mut out, img.width, img.height);
    enc.set_color(png::ColorType::Rgba);
    enc.set_depth(png::BitDepth::Eight);
    let mut writer = enc.write_header().ok()?;
    writer.write_image_data(&img.pixels).ok()?;
    writer.finish().ok()?;
    Some(out)
}

pub fn icon_png(path: &str) -> Option<Vec<u8>> {
    let valid = path.len() <= 1024
        && path.to_lowercase().ends_with(".exe")
        && !path.chars().any(char::is_control);
    if !valid {
        return None;
    }
    let mut cache = ICONS.lock().unwrap_or_else(|e| e.into_inner());
    let map = cache.get_or_insert_with(HashMap::new);
    if let Some(hit) = map.get(path) {
        return hit.clone();
    }
    let png = icon::extract(path, ICON_SIZE).and_then(|img| encode_png(&img));
    map.insert(path.to_string(), png.clone());
    png
}

fn cached<T: Clone>(
    store: &Mutex<Option<HashMap<String, T>>>,
    key: &str,
    make: impl FnOnce() -> T,
) -> T {
    let mut guard = store.lock().unwrap_or_else(|e| e.into_inner());
    let map = guard.get_or_insert_with(HashMap::new);
    if let Some(hit) = map.get(key) {
        return hit.clone();
    }
    let value = make();
    map.insert(key.to_string(), value.clone());
    value
}

fn version(path: &str) -> VersionInfo {
    cached(&VERSIONS, &path.to_lowercase(), || {
        sysinfo::version_info(Path::new(path))
    })
}

pub fn is_system_path(path: &str) -> bool {
    path.to_lowercase().starts_with(&windows_dir())
}

fn valid_exe_path(path: &str) -> bool {
    let absolute = path.len() > 3 && (path.as_bytes()[1] == b':' || path.starts_with("\\\\"));
    absolute
        && path.len() <= 1024
        && path.to_lowercase().ends_with(".exe")
        && !path.chars().any(char::is_control)
}

fn stem(path: &str) -> String {
    Path::new(path)
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default()
}

pub fn running() -> Vec<Value> {
    let list = procs::processes().unwrap_or_default();
    let me = std::process::id();
    let mut paths: HashMap<u32, String> = HashMap::new();
    let mut hidden = 0usize;
    for p in list.iter().filter(|p| p.pid > 4 && p.pid != me) {
        match procs::image_path(p.pid) {
            Some(path) => {
                paths.insert(p.pid, path);
            }
            None => hidden += 1,
        }
    }
    let mut groups: HashMap<String, (String, Vec<u32>)> = HashMap::new();
    for (pid, path) in &paths {
        let entry = groups
            .entry(path.to_lowercase())
            .or_insert_with(|| (path.clone(), Vec::new()));
        entry.1.push(*pid);
    }
    let mut out: Vec<(usize, Value)> = Vec::new();
    for (key, (path, pids)) in &groups {
        let roots: Vec<&procs::Proc> = list.iter().filter(|p| pids.contains(&p.pid)).collect();
        let mut children: Vec<String> = Vec::new();
        for d in procs::descendants(&list, &roots) {
            let other = paths.get(&d.pid).is_some_and(|p| p.to_lowercase() != *key);
            if other && !children.iter().any(|c| c.eq_ignore_ascii_case(&d.name)) {
                children.push(d.name.clone());
            }
        }
        children.truncate(MAX_CHILDREN);
        let info = version(path);
        let name = info
            .product
            .clone()
            .or_else(|| info.description.clone())
            .unwrap_or_else(|| stem(path));
        let system = is_system_path(path);
        out.push((
            pids.len(),
            json!({
                "name": name,
                "path": path,
                "exe": Path::new(path).file_name().map(|n| n.to_string_lossy().to_string()),
                "instances": pids.len(),
                "children": children,
                "publisher": info.company,
                "kind": if system { "system" } else { "app" },
            }),
        ));
    }
    out.sort_by(|a, b| {
        let kind = |v: &Value| v["kind"] == "system";
        kind(&a.1).cmp(&kind(&b.1)).then(b.0.cmp(&a.0))
    });
    let mut result: Vec<Value> = out.into_iter().take(MAX_GROUPS).map(|(_, v)| v).collect();
    result.push(json!({ "hidden": hidden }));
    result
}

pub fn inspect(path: &str) -> Value {
    if !valid_exe_path(path) {
        return json!({ "valid": false });
    }
    let exists = Path::new(path).is_file();
    if !exists {
        return json!({ "valid": true, "exists": false });
    }
    let info = version(path);
    let signature = cached(&SIGNATURES, &path.to_lowercase(), || {
        sysinfo::signature(Path::new(path))
    });
    json!({
        "valid": true,
        "exists": true,
        "system": is_system_path(path),
        "publisher": info.company,
        "product": info.product,
        "description": info.description,
        "signature": match signature {
            Signature::Valid => "valid",
            Signature::Unsigned => "unsigned",
            Signature::Invalid => "invalid",
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_word_must_match_and_names_beat_paths() {
        assert_eq!(score("disc", "Discord", r"C:\x\Discord.exe"), 6);
        assert!(
            score("tele", "Telegram Desktop", "") > score("tele", "Foo", r"C:\telemetry\foo.exe")
        );
        assert_eq!(score("discord xyz", "Discord", ""), 0);
        assert_eq!(score("desk", "Telegram Desktop", ""), 4);
    }

    #[test]
    fn path_validation_and_system_detection() {
        assert!(valid_exe_path(r"C:\Apps\a.exe"));
        assert!(!valid_exe_path("a.exe"));
        assert!(!valid_exe_path(r"C:\Apps\a.txt"));
        assert!(!valid_exe_path("C:\\Apps\\a\n.exe"));
        let windir = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        assert!(is_system_path(&format!(r"{windir}\System32\cmd.exe")));
        assert!(!is_system_path(r"C:\Program Files\Git\git.exe"));
    }

    #[test]
    fn running_groups_include_us_never_and_inspect_reads_a_system_file() {
        let groups = running();
        let me = std::env::current_exe()
            .unwrap()
            .to_string_lossy()
            .to_lowercase();
        assert!(groups
            .iter()
            .all(|g| g["path"].as_str().map_or(true, |p| p.to_lowercase() != me)));
        let windir = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        let info = inspect(&format!(r"{windir}\System32\notepad.exe"));
        assert_eq!(info["exists"], true);
        assert_eq!(info["system"], true);
        assert_eq!(inspect("nope")["valid"], false);
        assert_eq!(inspect(r"Z:\nope\x.exe")["exists"], false);
    }

    #[test]
    fn own_process_is_never_suggested_and_icons_are_png() {
        let me = std::env::current_exe().unwrap();
        let name = me.file_stem().unwrap().to_string_lossy().to_string();
        assert!(find(&name).iter().all(|v| !v["path"]
            .as_str()
            .unwrap()
            .eq_ignore_ascii_case(&me.to_string_lossy())));
        let windir = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        let png = icon_png(&format!(r"{windir}\explorer.exe")).expect("png");
        assert_eq!(&png[1..4], b"PNG");
        assert!(icon_png(r"C:\x\notes.txt").is_none());
    }
}
