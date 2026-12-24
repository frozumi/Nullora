use crate::font_cache::NativeCache;
use crate::font_model::{self as model, Pin, Source, Status};
use nullora_win::font_http::{self, FetchError};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::sync::atomic::AtomicBool;
use std::sync::{mpsc, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

const CATALOG: &str = include_str!("../ui/fonts/catalog.json");
const DOWNLOAD_DEADLINE: Duration = Duration::from_secs(15);
const LOCAL_DEADLINE: Duration = Duration::from_secs(5);
static BUSY: AtomicBool = AtomicBool::new(false);
static CATALOG_VALID: OnceLock<bool> = OnceLock::new();

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Catalog {
    version: u32,
    source_commit: String,
    fonts: Vec<CatalogEntry>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CatalogEntry {
    id: String,
    mode: String,
    size: usize,
    sha256: Option<String>,
    url: Option<String>,
    format: Option<String>,
    source_url: Option<String>,
    version: Option<String>,
}
fn validate_catalog(text: &str) -> bool {
    let Ok(db) = serde_json::from_str::<Catalog>(text) else {
        return false;
    };
    if db.version != 1 || db.source_commit != model::SOURCE_COMMIT || db.fonts.len() > 32 {
        return false;
    }
    let mut ids = HashSet::new();
    let mut optional = 0usize;
    let mut total = 0u64;
    for entry in db.fonts {
        if !ids.insert(entry.id.clone()) {
            return false;
        }
        if entry.mode != "optional" {
            if model::pin(&entry.id).is_some() {
                return false;
            }
            continue;
        }
        let Some(pin) = model::pin(&entry.id) else {
            return false;
        };
        let url = entry.url.as_deref().unwrap_or("");
        if !model::manifest_matches(
            pin,
            &entry.id,
            url,
            entry.size,
            entry.sha256.as_deref().unwrap_or(""),
            entry.format.as_deref().unwrap_or(""),
        ) || entry.source_url.as_deref() != Some(url)
            || entry.version.as_deref() != Some(model::SOURCE_COMMIT)
            || !font_http::is_pinned_request(&pin.path(), pin.size)
        {
            return false;
        }
        optional += 1;
        let Some(next) = total.checked_add(pin.size as u64) else {
            return false;
        };
        total = next;
    }
    optional == model::PINS.len() && total <= model::MAX_CACHE_BYTES
}
fn checked_pin(id: &str) -> Option<Pin> {
    let pin = model::pin(id)?;
    (*CATALOG_VALID.get_or_init(|| validate_catalog(CATALOG))).then_some(pin)
}
fn digest(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

type Guard = model::JobGuard<'static>;
struct HttpSource {
    deadline: Instant,
}
impl Source for HttpSource {
    fn fetch(&mut self, pin: Pin) -> Result<Vec<u8>, Status> {
        font_http::get_font(&pin.path(), pin.size, self.deadline).map_err(|error| match error {
            FetchError::Invalid => Status::Invalid,
            FetchError::Unreachable => Status::Unreachable,
            FetchError::Timeout => Status::Timeout,
            FetchError::HttpError => Status::HttpError,
            FetchError::TooLarge => Status::TooLarge,
            FetchError::SizeMismatch => Status::SizeMismatch,
        })
    }
}
fn reply(pin: Option<Pin>, status: Status) -> Value {
    let mut value = json!({"status":status.as_str()});
    if let Some(pin) = pin {
        value["id"] = json!(pin.id);
        if status == Status::Ready {
            value["sha256"] = json!(pin.sha256);
        }
    }
    value
}
// The deadline bounds the IPC reply even if the OS is slow. The single job
// stays busy until its worker releases it; no hidden retry, overlapping fetch,
// UI activation or post-deadline publish initiated by a second request.
fn timed_work<T: Send + 'static>(
    guard: Guard,
    deadline: Instant,
    on_timeout: T,
    work: impl FnOnce() -> T + Send + 'static,
) -> T {
    let (tx, rx) = mpsc::sync_channel(1);
    let worker = std::thread::Builder::new()
        .name("nullora-font-cache".into())
        .spawn(move || {
            if Instant::now() >= deadline {
                return;
            }
            let result = work();
            drop(guard); // Release before reporting terminal ready.
            let _ = tx.send(result);
        });
    if worker.is_err() {
        return on_timeout;
    }
    rx.recv_timeout(deadline.saturating_duration_since(Instant::now()))
        .unwrap_or(on_timeout)
}

#[tauri::command]
pub async fn font_cache_status(app: AppHandle, id: String) -> Value {
    let Some(pin) = checked_pin(&id) else {
        return reply(None, Status::Invalid);
    };
    let Some(guard) = Guard::take(&BUSY) else {
        return reply(Some(pin), Status::Busy);
    };
    let Ok(base) = app.path().app_local_data_dir() else {
        return reply(Some(pin), Status::CacheError);
    };
    let deadline = Instant::now() + LOCAL_DEADLINE;
    let status = tauri::async_runtime::spawn_blocking(move || {
        timed_work(guard, deadline, Status::CacheError, move || {
            let mut cache = NativeCache::new(base);
            match model::cached_bytes(&mut cache, pin, &digest) {
                Ok(_) => Status::Ready,
                Err(error) => error,
            }
        })
    })
    .await
    .unwrap_or(Status::CacheError);
    reply(Some(pin), status)
}

#[tauri::command]
pub async fn download_font(app: AppHandle, id: String) -> Value {
    let Some(pin) = checked_pin(&id) else {
        return reply(None, Status::Invalid);
    };
    let Some(guard) = Guard::take(&BUSY) else {
        return reply(Some(pin), Status::Busy);
    };
    let Ok(base) = app.path().app_local_data_dir() else {
        return reply(Some(pin), Status::CacheError);
    };
    let deadline = Instant::now() + DOWNLOAD_DEADLINE;
    let status = tauri::async_runtime::spawn_blocking(move || {
        timed_work(guard, deadline, Status::Timeout, move || {
            let mut cache = NativeCache::new(base);
            let mut source = HttpSource { deadline };
            match model::fetch_or_cached(&mut cache, &mut source, pin, &digest, || {
                Instant::now() < deadline
            }) {
                Ok(()) => Status::Ready,
                Err(error) => error,
            }
        })
    })
    .await
    .unwrap_or(Status::Unreachable);
    reply(Some(pin), status)
}

#[tauri::command]
pub async fn font_bytes(app: AppHandle, id: String) -> Result<tauri::ipc::Response, String> {
    let pin = checked_pin(&id).ok_or_else(|| Status::Invalid.as_str().to_owned())?;
    let guard = Guard::take(&BUSY).ok_or_else(|| Status::Busy.as_str().to_owned())?;
    let base = app
        .path()
        .app_local_data_dir()
        .map_err(|_| Status::CacheError.as_str().to_owned())?;
    let deadline = Instant::now() + LOCAL_DEADLINE;
    let result = tauri::async_runtime::spawn_blocking(move || {
        timed_work(guard, deadline, Err(Status::CacheError), move || {
            let mut cache = NativeCache::new(base);
            // No network access or retry here. Every activation re-opens, caps and
            // hashes the actual app-private file before returning binary bytes.
            model::cached_bytes(&mut cache, pin, &digest)
        })
    })
    .await
    .unwrap_or(Err(Status::CacheError));
    result
        .map(tauri::ipc::Response::new)
        .map_err(|error| error.as_str().to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn every_catalog_pin_matches_transport_and_immutable_manifest() {
        assert!(validate_catalog(CATALOG));
        for pin in model::PINS {
            assert!(font_http::is_pinned_request(&pin.path(), pin.size));
            assert_eq!(checked_pin(pin.id), Some(pin));
        }
        assert!(checked_pin("inter").is_none());
        assert!(checked_pin(r"C:\private.ttf").is_none());
        assert!(!validate_catalog(
            &CATALOG.replace("raw.githubusercontent.com", "example.invalid")
        ));
    }
    #[test]
    fn native_digest_known_value_and_error_does_not_echo_input() {
        assert_eq!(
            digest(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(reply(None, Status::Invalid), json!({"status":"invalid"}));
    }
}
