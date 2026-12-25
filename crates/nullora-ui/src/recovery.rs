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

fn can_retry_as_admin(error: &str) -> bool {
    matches!(
        error,
        recovery::NEEDS_ADMIN
            | recovery::RULES_FAILED
            | recovery::EXPIRED
            | "service is stopping"
            | "service did not answer in time"
    ) || error.starts_with("service is not running (")
        || error.starts_with("bad request:")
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
    let _guard = RECOVERY.try_lock().map_err(|_| "busy:emergency")?;
    let (send, receive) = mpsc::channel();
    std::thread::spawn(move || {
        send.send(api::call(&Request::EmergencyRelease { confirm: true }))
            .ok();
    });
    match receive.recv_timeout(Duration::from_secs(22)) {
        Ok(Ok((_, data))) => Ok(data),
        Ok(Err(error)) if can_retry_as_admin(&error) => release_as_admin(),
        Ok(Err(error)) => Err(error),
        Err(_) => release_as_admin(),
    }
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

fn reopen(paths: Vec<String>) -> Result<Value, String> {
    let _guard = REOPEN.try_lock().map_err(|_| "outage:busy")?;
    let (pipe, status) = api::call(&Request::Status)?;
    if pipe != PIPE
        // The 1.3 protocol cannot attest applied conditions for these apps.
        || status["version"] != env!("CARGO_PKG_VERSION")
        || status["rules"]["verified"].as_bool() != Some(true)
        || status["state"] != "OK"
        || status["tunnel"].is_null()
        || !status["lastFailure"].is_null()
        || status["canary"]["leaked"].as_bool() == Some(true)
        || status["rules"]["filters"].as_u64().unwrap_or_default() == 0
    {
        return Err("outage:waiting-for-vpn".into());
    }

    let apps = status["outageApps"]
        .as_array()
        .ok_or("outage:unavailable")?;
    let running = procs::processes().map_err(|_| "outage:unavailable")?;
    let mut opened = Vec::new();
    let mut failed = Vec::new();
    for app in apps {
        let Some(path) = app["path"]
            .as_str()
            .filter(|path| paths.iter().any(|p| p.as_str() == *path))
        else {
            continue;
        };
        let executable = Path::new(path);
        let eligible = app["canReopen"].as_bool() == Some(true)
            && executable.is_absolute()
            && executable
                .extension()
                .is_some_and(|ext| ext.eq_ignore_ascii_case("exe"))
            && executable.is_file();
        let already_running = running.iter().any(|proc| {
            executable
                .file_name()
                .is_some_and(|name| name.eq_ignore_ascii_case(&proc.name))
                && procs::image_path(proc.pid)
                    .is_some_and(|running| running.eq_ignore_ascii_case(path))
        });
        if eligible
            && (already_running
                || executable.parent().is_some_and(|parent| {
                    Command::new(executable).current_dir(parent).spawn().is_ok()
                }))
        {
            opened.push(path.to_owned());
        } else {
            failed.push(app["name"].as_str().unwrap_or("Program"));
        }
    }
    let count = opened.len();
    if count > 0 {
        api::call(&Request::AckReopenedApps { paths: opened }).ok();
    }
    Ok(json!({ "opened": count, "failed": failed }))
}

#[tauri::command]
pub async fn reopen_outage_apps(paths: Vec<String>) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || reopen(paths))
        .await
        .map_err(|_| "outage:unavailable".to_string())?
}
