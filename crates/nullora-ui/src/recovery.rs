use nullora_svc::api::{self, Request, PIPE};
use nullora_svc::recovery;
use nullora_win::{procs, recovery_report::Report, shell};
use serde_json::{json, Value};
use std::os::windows::fs::MetadataExt;
use std::path::Path;
use std::process::Command;
use std::sync::{mpsc, Mutex};
use std::time::Duration;

static RECOVERY: Mutex<()> = Mutex::new(());
static REOPEN: Mutex<()> = Mutex::new(());

fn release_error(error: String, service_stopped: bool) -> String {
    if error.starts_with("service is not running (") {
        return if service_stopped {
            recovery::NEEDS_ADMIN
        } else {
            "emergency:outcome-unknown"
        }
        .into();
    }
    if matches!(
        error.as_str(),
        recovery::EXPIRED | "service did not answer in time" | "service is stopping"
    ) {
        return "emergency:outcome-unknown".into();
    }
    if matches!(
        error.as_str(),
        recovery::NEEDS_ADMIN | recovery::RULES_FAILED
    ) {
        return recovery::NEEDS_ADMIN.into();
    }
    error
}

fn plain_path(path: &Path, is_dir: bool) -> bool {
    const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
    std::fs::symlink_metadata(path).is_ok_and(|meta| {
        meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT == 0
            && if is_dir {
                meta.is_dir()
            } else {
                meta.is_file()
            }
    })
}

fn release_as_admin() -> Result<Value, String> {
    let unavailable = "emergency:unavailable";
    let install = shell::program_files()
        .map_err(|_| unavailable)?
        .join("Nullora");
    let current = std::env::current_exe().map_err(|_| unavailable)?;
    let installed_app = install.join("Nullora.exe");
    let helper = install.join("nlr.exe");
    if !current
        .to_string_lossy()
        .eq_ignore_ascii_case(&installed_app.to_string_lossy())
        || !plain_path(&install, true)
        || !plain_path(&helper, false)
    {
        return Err(unavailable.into());
    }
    let report = Report::create().ok();
    let mut arguments = "emergency-release --confirm".to_owned();
    if let Some(report) = &report {
        arguments.push_str(" --report ");
        arguments.push_str(report.token());
    }
    match shell::elevated_status(&helper, &arguments) {
        Ok(0) => {
            let closed = report
                .and_then(|report| report.read().ok().flatten())
                .and_then(|data| serde_json::from_slice::<recovery::ClosedApps>(&data).ok());
            Ok(match closed {
                Some(closed) => {
                    json!({ "dryRun": false, "admin": true, "closed": closed.count, "closedApps": closed.names })
                }
                None => json!({ "dryRun": false, "admin": true }),
            })
        }
        Ok(code) if code == u32::from(recovery::APPS_RUNNING_EXIT) => {
            Err(recovery::APPS_RUNNING.into())
        }
        Ok(code) if code == u32::from(recovery::POLICY_UNAVAILABLE_EXIT) => {
            Err(recovery::POLICY_UNAVAILABLE.into())
        }
        Err(error) if error.raw_os_error() == Some(1223) => Err("emergency:cancelled".into()),
        _ => Err(unavailable.into()),
    }
}

fn release() -> Result<Value, String> {
    let (send, receive) = mpsc::channel();
    std::thread::spawn(move || {
        // Keep ownership until the original request settles, even if the UI times out.
        let result = RECOVERY
            .try_lock()
            .map_err(|_| "busy:emergency".to_owned())
            .and_then(|_guard| {
                api::call(&Request::EmergencyRelease { confirm: true })
                    .map(|(_, data)| data)
                    .map_err(|error| {
                        let stopped = error.starts_with("service is not running (")
                            && nullora_win::service::process_id().is_ok_and(|pid| pid.is_none());
                        release_error(error, stopped)
                    })
            });
        let _ = send.send(result);
    });
    // The operation may already have taken effect. Never start a second release on a lost reply.
    receive
        .recv_timeout(Duration::from_secs(22))
        .map_err(|_| "emergency:outcome-unknown".to_owned())?
}

#[tauri::command]
pub async fn emergency_release(
    confirm: bool,
    retry_as_admin: Option<bool>,
) -> Result<Value, String> {
    if !confirm {
        return Err("emergency:confirmation-required".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        if retry_as_admin == Some(true) {
            let _guard = RECOVERY.try_lock().map_err(|_| "busy:emergency")?;
            release_as_admin()
        } else {
            release()
        }
    })
    .await
    .map_err(|_| "emergency:unavailable".to_string())?
}

// Pin every call, including the write acknowledgement, to the live service process
// for this operation. Never route a recovery mutation through the dry pipe.
fn live_recovery(pid: u32, request: &Request) -> Option<Value> {
    if nullora_win::service::process_id().ok().flatten() != Some(pid) {
        return None;
    }
    let line = serde_json::to_string(request).ok()?;
    let reply = nullora_win::pipe::request_checked(PIPE, &line, Some(pid)).ok()?;
    api::parse_reply(&reply).ok()
}

fn running_exact(path: &str) -> Option<bool> {
    use std::path::{Component, Prefix};
    let executable = Path::new(path);
    if !matches!(executable.components().next(), Some(Component::Prefix(p)) if matches!(p.kind(),Prefix::Disk(_) | Prefix::VerbatimDisk(_)))
        || !executable.is_absolute()
        || !executable
            .extension()
            .is_some_and(|e| e.eq_ignore_ascii_case("exe"))
        || !plain_path(executable, false)
    {
        return None;
    }
    let name = executable.file_name()?;
    let mut unknown = false;
    for p in procs::processes()
        .ok()?
        .into_iter()
        .filter(|p| name.eq_ignore_ascii_case(&p.name))
    {
        match procs::image_path(p.pid) {
            Some(p) if p.eq_ignore_ascii_case(path) => return Some(true),
            Some(_) => {}
            None => unknown = true,
        }
    }
    if unknown {
        None
    } else {
        Some(false)
    }
}

fn reopen(entries: Vec<api::ReviewedOutageApp>) -> Result<Value, String> {
    let _guard = REOPEN.try_lock().map_err(|_| "outage:busy")?;
    let pid = nullora_win::service::process_id()
        .ok()
        .flatten()
        .ok_or("outage:waiting-for-vpn")?;
    let rows = crate::reopen_plan::run(
        &entries,
        || live_recovery(pid, &Request::Status),
        running_exact,
        |path| {
            let executable = Path::new(path);
            executable
                .parent()
                .is_some_and(|parent| Command::new(executable).current_dir(parent).spawn().is_ok())
        },
        |e| {
            live_recovery(pid, &Request::AckReviewedOutageApp { entry: e.clone() })
                == Some(Value::Bool(true))
        },
    )?;
    Ok(json!({"results":rows}))
}

#[tauri::command]
pub async fn reopen_outage_apps(entries: Vec<api::ReviewedOutageApp>) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || reopen(entries))
        .await
        .map_err(|_| "outage:unavailable".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn release_retry_distinguishes_unavailable_from_uncertain() {
        for error in [
            recovery::EXPIRED,
            "service did not answer in time",
            "service is stopping",
        ] {
            assert_eq!(
                release_error(error.into(), true),
                "emergency:outcome-unknown"
            );
        }
        assert_eq!(
            release_error("service is not running (fixture)".into(), false),
            "emergency:outcome-unknown"
        );
        for error in [
            recovery::RULES_FAILED,
            recovery::NEEDS_ADMIN,
            "service is not running (fixture)",
        ] {
            assert_eq!(release_error(error.into(), true), recovery::NEEDS_ADMIN);
        }
        assert_eq!(
            release_error(recovery::APPS_RUNNING.into(), false),
            recovery::APPS_RUNNING
        );
        assert_eq!(
            release_error("bad request: fixture".into(), false),
            "bad request: fixture"
        );
    }
}
