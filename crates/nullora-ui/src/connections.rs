//! The WebView never receives the clipboard, endpoint, subscription URL/key,
//! private profile payload, raw OS error or vault path. All IPC replies bounded.
use crate::connection_input::{Secret, MAX_INPUT};
use crate::connection_vault::{Catalog, FAIL, R};
use nullora_win::native_secrets;
use serde_json::Value;
use std::path::Path;
use std::sync::{Mutex, OnceLock};
use std::time::Instant;
use tauri::{Manager, WebviewWindow};

static STATE: OnceLock<Mutex<Option<Catalog>>> = OnceLock::new();
async fn work<T: Send + 'static>(
    window: WebviewWindow,
    action: impl FnOnce(&mut Catalog, &Path) -> R<T> + Send + 'static,
) -> Result<T, String> {
    let url = window.url().map_err(|_| FAIL)?;
    if window.label() != "main"
        || !matches!(
            (url.scheme(), url.host_str()),
            ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost"))
        )
    {
        return Err(FAIL.into());
    }
    let base = window
        .app_handle()
        .path()
        .app_local_data_dir()
        .map_err(|_| FAIL)?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut slot = STATE
            .get_or_init(|| Mutex::new(None))
            .try_lock()
            .map_err(|_| FAIL)?;
        if slot.is_none() {
            *slot = Some(Catalog::new()?);
        }
        action(slot.as_mut().ok_or(FAIL)?, &base)
    })
    .await
    .map_err(|_| FAIL)?
    .map_err(str::to_owned)
}

#[tauri::command]
pub async fn connection_profile_preflight(
    window: WebviewWindow,
    session: String,
    revision: u64,
    id: String,
) -> Result<&'static str, String> {
    work(window, move |m, base| {
        m.inspect(base, &session, revision, &id)
    })
    .await
}
#[tauri::command]
pub async fn connection_catalog(window: WebviewWindow) -> Result<Value, String> {
    work(window, |m, base| m.status(base)).await
}
#[tauri::command]
pub async fn connection_import_preview(window: WebviewWindow) -> Result<Value, String> {
    work(window, |m, base| {
        let v = native_secrets::clipboard_unicode(MAX_INPUT)
            .map_err(|_| "connections:invalid-input")?;
        m.preview(base, Secret(v.into_bytes()), Instant::now())
    })
    .await
}
#[tauri::command]
pub async fn connection_import_commit(
    window: WebviewWindow,
    session: String,
    revision: u64,
    draft_id: String,
) -> Result<Value, String> {
    work(window, move |m, base| {
        m.commit(base, &session, revision, &draft_id, Instant::now())
    })
    .await
}
#[tauri::command]
pub async fn connection_import_cancel(
    window: WebviewWindow,
    draft_id: String,
) -> Result<(), String> {
    work(window, move |m, _| {
        m.cancel(&draft_id);
        Ok(())
    })
    .await
}
#[tauri::command]
pub async fn connection_remove_profile(
    window: WebviewWindow,
    session: String,
    revision: u64,
    id: String,
) -> Result<Value, String> {
    work(window, move |m, base| {
        m.remove(base, &session, revision, &id)
    })
    .await
}
#[tauri::command]
pub async fn connection_rename_profile(
    window: WebviewWindow,
    session: String,
    revision: u64,
    id: String,
    name: String,
) -> Result<Value, String> {
    work(window, move |m, base| {
        m.rename(base, &session, revision, &id, &name)
    })
    .await
}
