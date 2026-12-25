use nullora_win::{http, shell};
use serde::Deserialize;
use serde_json::{json, Value};
use std::time::Duration;

const HEADERS: &str = "Accept: application/vnd.github+json\r\nX-GitHub-Api-Version: 2022-11-28\r\n";

fn stable_version(tag: &str) -> Option<[u32; 3]> {
    let mut parts = tag.strip_prefix('v').unwrap_or(tag).split('.');
    let mut next = || {
        let part = parts.next()?;
        if part.is_empty()
            || (part.len() > 1 && part.starts_with('0'))
            || !part.bytes().all(|byte| byte.is_ascii_digit())
        {
            return None;
        }
        part.parse().ok()
    };
    let version = [next()?, next()?, next()?];
    parts.next().is_none().then_some(version)
}

fn valid_repository(value: &str) -> bool {
    let Some((owner, name)) = value.split_once('/') else {
        return false;
    };
    !owner.is_empty()
        && owner.len() <= 39
        && owner
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-')
        && !name.is_empty()
        && name.len() <= 100
        && !matches!(name, "." | "..")
        && name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'.' | b'-' | b'_'))
}

fn repository() -> Option<&'static str> {
    option_env!("NULLORA_RELEASE_REPO")
        .map(str::trim)
        .filter(|repo| valid_repository(repo))
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    draft: bool,
    prerelease: bool,
}

fn release_status(version: &str, body: &[u8]) -> Result<Value, &'static str> {
    let release: Release = serde_json::from_slice(body).map_err(|_| "invalid")?;
    if release.draft || release.prerelease {
        return Ok(json!({ "status": "unpublished" }));
    }
    let installed = stable_version(version).ok_or("invalid")?;
    let latest = stable_version(&release.tag_name).ok_or("invalid")?;
    let state = if latest > installed {
        "available"
    } else {
        "current"
    };
    Ok(json!({ "status": state, "tag": release.tag_name }))
}

#[tauri::command]
pub async fn check_for_updates() -> Result<Value, String> {
    let Some(repo) = repository() else {
        return Ok(json!({ "status": "unconfigured" }));
    };
    tauri::async_runtime::spawn_blocking(move || {
        let url = format!("https://api.github.com/repos/{repo}/releases/latest");
        let (status, body) = http::get_json(&url, Duration::from_secs(5), HEADERS)
            .map_err(|_| "unreachable".to_owned())?;
        match status {
            200 => release_status(env!("CARGO_PKG_VERSION"), &body).map_err(str::to_owned),
            403 | 429 => Err("unavailable".into()),
            404 => Ok(json!({ "status": "unpublished" })),
            _ => Err("unreachable".into()),
        }
    })
    .await
    .map_err(|_| "unreachable".to_owned())?
}

#[tauri::command]
pub fn open_update_release(tag: String) -> Result<(), String> {
    let repo = repository().ok_or("unconfigured")?;
    stable_version(&tag).ok_or("invalid")?;
    shell::open_https(&format!("https://github.com/{repo}/releases/tag/{tag}"))
        .map_err(|_| "unreachable".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn update_check_compares_only_stable_versions_from_the_configured_source() {
        assert!(valid_repository("nullora-org/Nullora"));
        assert!(!valid_repository("another.org/owner/repo"));
        assert!(!valid_repository("owner/.."));
        assert!(stable_version("v1.0.0?next=1").is_none());
        let body = br#"{"tag_name":"v0.10.0","draft":false,"prerelease":false}"#;
        assert_eq!(
            release_status("0.2.0", body).unwrap()["status"],
            "available"
        );
        assert_eq!(release_status("1.0.0", body).unwrap()["status"], "current");
        let preview = br#"{"tag_name":"v1.0.0-rc.1","draft":false,"prerelease":true}"#;
        assert_eq!(
            release_status("0.2.0", preview).unwrap()["status"],
            "unpublished"
        );
    }

    #[test]
    fn update_check_rejects_malformed_release_metadata() {
        let incomplete = br#"{"tag_name":"v1.3.2","draft":false}"#;
        let invalid_tag = br#"{"tag_name":"v1.03.2","draft":false,"prerelease":false}"#;
        assert_eq!(release_status("1.3.1", incomplete), Err("invalid"));
        assert_eq!(release_status("1.3.1", invalid_tag), Err("invalid"));
        assert_eq!(release_status("1.3.1", b"404 Not Found"), Err("invalid"));
    }

    #[test]
    fn update_check_returns_only_the_validated_tag_and_skips_drafts() {
        let body = br#"{"tag_name":"v1.3.2","draft":false,"prerelease":false,
            "html_url":"https://example.invalid/another/release"}"#;
        assert_eq!(
            release_status("1.3.1", body).unwrap(),
            json!({"status": "available", "tag": "v1.3.2"})
        );
        let draft = br#"{"tag_name":"v2.0.0","draft":true,"prerelease":false}"#;
        assert_eq!(
            release_status("1.3.1", draft).unwrap(),
            json!({"status": "unpublished"})
        );
    }
}
