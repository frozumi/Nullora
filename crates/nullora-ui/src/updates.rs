use nullora_win::{http, shell};
use serde_json::Value;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

mod metadata;
use metadata::{
    allowed_repository, release_url, response_from_http, status_response, OFFICIAL_API,
};

const HEADERS: &str = "Accept: application/vnd.github+json\r\nX-GitHub-Api-Version: 2022-11-28\r\n";
const VERSION: &str = env!("CARGO_PKG_VERSION");
static CHECK_IN_PROGRESS: AtomicBool = AtomicBool::new(false);

// Keep at most one manual metadata request in flight. All exit paths release
// the guard, including a failed worker.
struct CheckGuard;
impl Drop for CheckGuard {
    fn drop(&mut self) {
        CHECK_IN_PROGRESS.store(false, Ordering::Release);
    }
}

fn checked_at() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .try_into()
        .unwrap_or(u64::MAX)
}

fn configured() -> bool {
    allowed_repository(option_env!("NULLORA_RELEASE_REPO"))
}

#[tauri::command]
pub async fn check_for_updates() -> Result<Value, String> {
    if !configured() {
        return Ok(status_response("unconfigured", VERSION, checked_at()));
    }
    if CHECK_IN_PROGRESS.swap(true, Ordering::AcqRel) {
        return Ok(status_response("busy", VERSION, checked_at()));
    }
    let guard = CheckGuard;
    // The existing WinHTTP client disables redirects, cookies and authentication
    // and caps the response at 256 KiB. No local policy, version or other system
    // details are sent in the request; GitHub sees the connection IP as usual.
    let result = tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        match http::get_json(OFFICIAL_API, Duration::from_secs(5), HEADERS) {
            Ok((status, body)) => response_from_http(status, VERSION, &body, checked_at()),
            Err(error) if error == "response is too large" => {
                status_response("invalid", VERSION, checked_at())
            }
            Err(_) => status_response("unreachable", VERSION, checked_at()),
        }
    })
    .await;
    Ok(result.unwrap_or_else(|_| status_response("unreachable", VERSION, checked_at())))
}

#[tauri::command]
pub fn open_update_release(tag: String) -> Result<(), String> {
    if !configured() {
        return Err("unconfigured".into());
    }
    // Only the pinned GitHub release page is opened on explicit user action;
    // no binary is downloaded, verified, executed, or installed by this command.
    let url = release_url(&tag).ok_or("invalid")?;
    shell::open_https(&url).map_err(|_| "unreachable".into())
}
