use crate::host::expand_env;
use nullora_policy::{file_name, is_system_exe, App, Policy};
use nullora_win::procs::{self, Proc, ProcessInfo};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::io;
use std::time::{Duration, Instant};

pub const APPS_RUNNING: &str = "emergency:apps-running";
pub const POLICY_UNAVAILABLE: &str = "emergency:policy-unavailable";
pub const NEEDS_ADMIN: &str = "emergency:needs-admin";
pub const EXPIRED: &str = "emergency:expired";
pub const RULES_FAILED: &str = "emergency:rules";
pub const APPS_RUNNING_EXIT: u8 = 2;
pub const POLICY_UNAVAILABLE_EXIT: u8 = 3;

#[derive(Default)]
struct Targets(HashMap<String, HashSet<String>>);

impl Targets {
    fn from_apps<'a>(apps: impl Iterator<Item = &'a App>) -> Self {
        let mut targets = Self::default();
        for app in apps {
            let path = normal_path(&expand_env(&app.path));
            let name = file_name(&path).to_owned();
            let exact = if path != name { path } else { String::new() };
            targets.0.entry(name).or_default().insert(exact);
        }
        targets
    }

    fn from_policy(policy: &Policy) -> Self {
        Self::from_apps(policy.bubbles.iter().flat_map(|bubble| &bubble.apps))
    }

    fn contains(&self, name: &str, path: &str) -> bool {
        self.0
            .get(name)
            .is_some_and(|paths| paths.contains("") || paths.contains(&normal_path(path)))
    }
}

pub(crate) fn normal_path(path: &str) -> String {
    path.replace('/', "\\").to_lowercase()
}

fn can_close(p: &Proc) -> bool {
    let name = p.name.to_ascii_lowercase();
    p.pid > 4
        && p.pid != std::process::id()
        && !is_system_exe(&name)
        && !matches!(
            name.as_str(),
            "nullora.exe" | "nullora-svc.exe" | "nullorasetup.exe" | "nlr.exe"
        )
}

struct CloseTarget {
    pid: u32,
    start: u64,
    configured_path: Option<String>,
}

fn selected(
    running: &[Proc],
    wanted: &Targets,
    windows: &str,
    sampled_from: u64,
    inspect: impl Fn(u32) -> io::Result<Option<ProcessInfo>>,
) -> io::Result<Vec<CloseTarget>> {
    let mut children: HashMap<u32, Vec<&Proc>> = HashMap::new();
    let mut seen = HashSet::new();
    let mut selected = Vec::new();
    for p in running.iter().filter(|p| can_close(p)) {
        if p.pid != p.ppid {
            children.entry(p.ppid).or_default().push(p);
        }
        let name = p.name.to_lowercase();
        if wanted.0.contains_key(&name) {
            if let Some(info) = inspect(p.pid)? {
                if info.start <= sampled_from
                    && file_name(&info.path).to_lowercase() == name
                    && wanted.contains(&name, &info.path)
                {
                    seen.insert(p.pid);
                    selected.push(CloseTarget {
                        pid: p.pid,
                        start: info.start,
                        configured_path: Some(info.path),
                    });
                }
            }
        }
    }
    let mut index = 0;
    while let Some(target) = selected.get(index) {
        let (parent, parent_start) = (target.pid, target.start);
        index += 1;
        for child in children.get(&parent).into_iter().flatten() {
            if seen.contains(&child.pid) {
                continue;
            }
            if let Some(info) = inspect(child.pid)? {
                if info.start < parent_start
                    || info.start > sampled_from
                    || file_name(&info.path).to_lowercase() != child.name.to_lowercase()
                    || normal_path(&info.path).starts_with(windows)
                {
                    continue;
                }
                seen.insert(child.pid);
                selected.push(CloseTarget {
                    pid: child.pid,
                    start: info.start,
                    configured_path: None,
                });
            }
        }
    }
    Ok(selected)
}

#[derive(Default, serde::Deserialize, serde::Serialize)]
pub struct ClosedApps {
    #[serde(rename = "closed")]
    pub count: usize,
    #[serde(rename = "closedApps")]
    pub names: BTreeMap<String, usize>,
}

fn windows_folder() -> String {
    let path = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
    format!("{}\\", normal_path(&path).trim_end_matches('\\'))
}

pub fn stop_enabled_bubble_apps(policy: &Policy) -> io::Result<(usize, usize)> {
    let report = stop_enabled_apps_with_report(policy)?;
    Ok((report.closed, report.failed))
}

#[derive(Default)]
pub(crate) struct OutageClosure {
    pub closed: usize,
    pub failed: usize,
    pub apps: Vec<String>,
}

pub(crate) fn stop_enabled_apps_with_report(policy: &Policy) -> io::Result<OutageClosure> {
    let wanted = Targets::from_apps(policy.enabled_apps().map(|(_, app)| app));
    let mut report = OutageClosure::default();
    if wanted.0.is_empty() {
        return Ok(report);
    }
    let sampled_from = procs::current_file_time();
    let running = procs::processes()?;
    let targets = selected(&running, &wanted, &windows_folder(), sampled_from, |pid| {
        Ok(procs::process_info(pid).ok().flatten())
    })?;
    for target in targets {
        match procs::terminate_instance(target.pid, target.start) {
            Ok(true) => {
                report.closed += 1;
                report.apps.extend(target.configured_path);
            }
            Ok(false) => {}
            Err(_) => report.failed += 1,
        }
    }
    Ok(report)
}

pub fn close_bubble_apps(policy: &Policy) -> io::Result<ClosedApps> {
    let wanted = Targets::from_policy(policy);
    let mut closed = ClosedApps::default();
    if wanted.0.is_empty() {
        return Ok(closed);
    }
    let windows = windows_folder();
    let deadline = Instant::now() + Duration::from_secs(8);
    loop {
        let sampled_from = procs::current_file_time();
        let running = procs::processes()?;
        let targets = selected(
            &running,
            &wanted,
            &windows,
            sampled_from,
            procs::process_info,
        )?;
        if targets.is_empty() {
            return Ok(closed);
        }
        for target in targets {
            let timeout = deadline.saturating_duration_since(Instant::now());
            if timeout.is_zero() {
                return Err(io::Error::new(
                    io::ErrorKind::TimedOut,
                    "bubble apps are still running",
                ));
            }
            if procs::terminate_and_wait(target.pid, target.start, timeout)? {
                closed.count += 1;
                if let Some(process) = running.iter().find(|process| process.pid == target.pid) {
                    *closed.names.entry(process.name.to_lowercase()).or_default() += 1;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use nullora_policy::{App, Bubble};

    #[test]
    fn disconnect_targets_exclude_disabled_bubbles() {
        let mut policy = Policy::default();
        policy.bubbles.push(Bubble {
            id: "editing".into(),
            name: "Editing".into(),
            enabled: false,
            preset: None,
            vpn_server: None,
            apps: vec![App {
                name: "Editor".into(),
                path: "edit.exe".into(),
            }],
        });
        let targets = Targets::from_apps(policy.enabled_apps().map(|(_, app)| app));
        assert!(targets.contains("claude.exe", r"C:\Apps\Claude.exe"));
        assert!(!targets.contains("edit.exe", r"C:\Apps\edit.exe"));
        assert!(Targets::from_policy(&policy).contains("edit.exe", r"C:\Apps\edit.exe"));
    }

    #[test]
    fn closes_configured_instances_and_current_helpers_across_all_bubbles() {
        let policy = Policy {
            bubbles: vec![Bubble {
                id: "editing".into(),
                name: "Editing".into(),
                enabled: false,
                preset: None,
                vpn_server: None,
                apps: vec![
                    App {
                        name: "Editor".into(),
                        path: r"C:\Apps\edit.exe".into(),
                    },
                    App {
                        name: "Viewer".into(),
                        path: "viewer.exe".into(),
                    },
                    App {
                        name: "Nullora".into(),
                        path: "nullora.exe".into(),
                    },
                ],
            }],
            ..Policy::default()
        };
        let samples = [
            (100001, 0, "edit.exe", r"c:\APPS\edit.exe", 10),
            (100002, 0, "edit.exe", r"D:\Other\edit.exe", 11),
            (100003, 100001, "helper.exe", r"C:\Apps\helper.exe", 12),
            (100004, 100001, "stale.exe", r"C:\Apps\stale.exe", 9),
            (100005, 0, "viewer.exe", r"D:\Apps\viewer.exe", 13),
            (
                100006,
                100001,
                "conhost.exe",
                r"C:\Windows\System32\conhost.exe",
                14,
            ),
            (100007, 100003, "worker.exe", r"C:\Apps\worker.exe", 16),
            (100008, 100001, "nullora.exe", r"C:\Nullora\Nullora.exe", 15),
        ];
        let running: Vec<_> = samples
            .iter()
            .map(|&(pid, ppid, name, _, _)| Proc {
                pid,
                ppid,
                name: name.into(),
            })
            .collect();
        let found = selected(
            &running,
            &Targets::from_policy(&policy),
            "c:\\windows\\",
            20,
            |pid| {
                Ok(samples
                    .iter()
                    .find(|row| row.0 == pid)
                    .map(|row| ProcessInfo {
                        path: row.3.into(),
                        start: row.4,
                    }))
            },
        )
        .unwrap();
        assert_eq!(
            found.iter().map(|p| (p.pid, p.start)).collect::<Vec<_>>(),
            [(100001, 10), (100005, 13), (100003, 12), (100007, 16)]
        );
        assert!(found[..2].iter().all(|p| p.configured_path.is_some()));
        assert!(found[2..].iter().all(|p| p.configured_path.is_none()));
    }
}
