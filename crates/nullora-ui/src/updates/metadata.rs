//! Pure release metadata parsing; no OS calls, paths, or network requests.
use serde::Deserialize;
use serde_json::{json, Value};

pub(super) const OFFICIAL_REPOSITORY: &str = "frozumi/Nullora";
pub(super) const OFFICIAL_API: &str =
    "https://api.github.com/repos/frozumi/Nullora/releases/latest";
const MAX_RESPONSE: usize = 256 * 1024;
const MAX_NOTES_CHARS: usize = 16_000;

pub(super) fn allowed_repository(configured: Option<&str>) -> bool {
    configured.is_none_or(|value| value.trim().eq_ignore_ascii_case(OFFICIAL_REPOSITORY))
}

// A public release tag is deliberately limited to the project's X.Y.Z or
// vX.Y.Z convention. No user-supplied URL/path can pass this parser.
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

fn valid_identifiers(s: &str, prerelease: bool) -> bool {
    s.split('.').all(|part| {
        !part.is_empty()
            && part.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
            && !(prerelease
                && part.len() > 1
                && part.starts_with('0')
                && part.bytes().all(|b| b.is_ascii_digit()))
    })
}

// Cargo builds may have a prerelease or local build metadata suffix. A stable
// release wins against an installed prerelease with the same numeric core.
fn installed_version(value: &str) -> Option<([u32; 3], bool)> {
    let core_and_prerelease = match value.split_once('+') {
        Some((core, build)) if valid_identifiers(build, false) => core,
        Some(_) => return None,
        None => value,
    };
    let (core, prerelease) = match core_and_prerelease.split_once('-') {
        Some((core, pre)) if valid_identifiers(pre, true) => (core, true),
        Some(_) => return None,
        None => (core_and_prerelease, false),
    };
    Some((stable_version(core)?, prerelease))
}

pub(super) fn release_url(tag: &str) -> Option<String> {
    stable_version(tag)?;
    Some(format!(
        "https://github.com/{OFFICIAL_REPOSITORY}/releases/tag/{tag}"
    ))
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    draft: bool,
    prerelease: bool,
    name: Option<String>,
    body: Option<String>,
    published_at: Option<String>,
}

fn clean_text(value: &str, limit: usize, multiline: bool) -> (String, bool) {
    // Drop terminal controls and bidi overrides; the UI still must set textContent
    // because Markdown/HTML and links are untrusted presentation data.
    let normalized = value.replace("\r\n", "\n").replace('\r', "\n");
    let mut result = String::new();
    let mut count = 0;
    for c in normalized.chars() {
        let c = match c {
            '\n' | '\t' if multiline => c,
            '\n' | '\t' => ' ',
            c if c.is_control()
                || matches!(c, '\u{061c}' | '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}') =>
            {
                continue
            }
            c => c,
        };
        if count == limit {
            return (result.trim().to_owned(), true);
        }
        result.push(c);
        count += 1;
    }
    (result.trim().to_owned(), false)
}

fn published_date(value: Option<String>) -> Option<String> {
    let value = value?;
    let b = value.as_bytes();
    if b.len() != 20
        || b[4] != b'-'
        || b[7] != b'-'
        || b[10] != b'T'
        || b[13] != b':'
        || b[16] != b':'
        || b[19] != b'Z'
        || b.iter()
            .enumerate()
            .any(|(i, x)| ![4, 7, 10, 13, 16, 19].contains(&i) && !x.is_ascii_digit())
    {
        return None;
    }
    let year: u32 = value[0..4].parse().ok()?;
    let month: usize = value[5..7].parse().ok()?;
    let day: u32 = value[8..10].parse().ok()?;
    let hour: u32 = value[11..13].parse().ok()?;
    let minute: u32 = value[14..16].parse().ok()?;
    let second: u32 = value[17..19].parse().ok()?;
    let leap = year.is_multiple_of(4) && (!year.is_multiple_of(100) || year.is_multiple_of(400));
    let days = [
        31,
        if leap { 29 } else { 28 },
        31,
        30,
        31,
        30,
        31,
        31,
        30,
        31,
        30,
        31,
    ];
    if year == 0
        || !(1..=12).contains(&month)
        || day == 0
        || day > days[month - 1]
        || hour > 23
        || minute > 59
        || second > 59
    {
        return None;
    }
    Some(value)
}

pub(super) fn status_response(status: &str, version: &str, checked_at: u64) -> Value {
    json!({
        "status": status,
        "currentVersion": version,
        "repository": OFFICIAL_REPOSITORY,
        "checkedAt": checked_at,
    })
}

pub(super) fn response_from_http(
    status: u16,
    version: &str,
    body: &[u8],
    checked_at: u64,
) -> Value {
    match status {
        200 => match release_status(version, body, checked_at) {
            Ok(value) => value,
            Err(error) => status_response(error, version, checked_at),
        },
        403 | 429 => status_response("rate_limited", version, checked_at),
        404 => status_response("unpublished", version, checked_at),
        _ => status_response("unreachable", version, checked_at),
    }
}

fn release_status(version: &str, bytes: &[u8], checked_at: u64) -> Result<Value, &'static str> {
    if bytes.len() > MAX_RESPONSE {
        return Err("invalid");
    }
    let release: Release = serde_json::from_slice(bytes).map_err(|_| "invalid")?;
    if release.draft || release.prerelease {
        return Ok(status_response("unpublished", version, checked_at));
    }
    let (installed, prerelease) = installed_version(version).ok_or("invalid")?;
    let latest = stable_version(&release.tag_name).ok_or("invalid")?;
    let url = release_url(&release.tag_name).ok_or("invalid")?;
    let status = if latest > installed || (latest == installed && prerelease) {
        "available"
    } else if latest == installed {
        "current"
    } else {
        "ahead"
    };
    let tag = release.tag_name;
    let (title, _) = clean_text(release.name.as_deref().unwrap_or(&tag), 160, false);
    let (notes, truncated) = clean_text(
        release.body.as_deref().unwrap_or_default(),
        MAX_NOTES_CHARS,
        true,
    );
    let mut result = status_response(status, version, checked_at);
    result["tag"] = json!(tag);
    result["latestVersion"] = json!(format!("{}.{}.{}", latest[0], latest[1], latest[2]));
    result["name"] = json!(if title.is_empty() { tag } else { title });
    result["publishedAt"] = json!(published_date(release.published_at));
    result["notes"] = json!(notes);
    result["notesTruncated"] = json!(truncated);
    result["releaseUrl"] = json!(url);
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn stable(tag: &str) -> Vec<u8> {
        serde_json::to_vec(&json!({"tag_name": tag, "draft": false, "prerelease": false})).unwrap()
    }

    #[test]
    fn candidate_identity_offers_same_core_stable_without_offering_prereleases() {
        let installed = super::super::VERSION;
        assert_eq!(installed, "2.0.0-beta.4");
        let available = release_status(installed, &stable("v2.0.0"), 1).unwrap();
        assert_eq!(available["status"], "available");
        assert_eq!(available["currentVersion"], installed);
        let older = release_status(installed, &stable("v1.13.2"), 2).unwrap();
        assert_eq!(older["status"], "ahead");
        assert!(release_status(installed, &stable("v2.0.0-beta.2"), 3).is_err());
        assert!(release_status(installed, &stable("v2.0.0-beta.3"), 4).is_err());
        assert!(release_status(installed, &stable("v2.0.0-beta.4"), 5).is_err());
    }
    #[test]
    fn only_the_official_repository_can_be_used() {
        assert!(allowed_repository(None));
        assert!(allowed_repository(Some("frozumi/Nullora")));
        assert!(allowed_repository(Some("FROZUMI/nullora")));
        for bad in [
            "",
            "other/Nullora",
            "frozumi/Nullora.git",
            "frozumi/../Nullora",
            "https://github.com/frozumi/Nullora",
            "frozumi/Nullora?x=1",
        ] {
            assert!(!allowed_repository(Some(bad)), "{bad}");
        }
        assert_eq!(
            OFFICIAL_API,
            "https://api.github.com/repos/frozumi/Nullora/releases/latest"
        );
    }

    #[test]
    fn compares_latest_stable_against_the_local_build_without_downgrading() {
        for (installed, tag, status) in [
            ("1.3.1", "v1.5.0", "available"),
            ("1.5.0", "v1.5.0", "current"),
            ("1.5.0", "v1.3.1", "ahead"),
            ("0.2.0", "v0.10.0", "available"),
            ("1.9.0", "v1.10.0", "available"),
            ("1.10.0", "v1.9.0", "ahead"),
            ("1.5.0-rc.2", "v1.5.0", "available"),
            ("1.6.0-beta.1", "v1.5.0", "ahead"),
            ("1.5.0+build.123", "1.5.0", "current"),
        ] {
            let r = response_from_http(200, installed, &stable(tag), 1000);
            assert_eq!(r["status"], status, "{installed}, {tag}");
            assert_eq!(r["checkedAt"], 1000);
            assert_eq!(r["currentVersion"], installed);
            assert_eq!(r["repository"], OFFICIAL_REPOSITORY);
        }
    }

    #[test]
    fn malformed_or_unsafe_versions_are_rejected() {
        for tag in [
            "v1.03.1",
            "1.2",
            "v1.2.3.4",
            "v4294967296.0.0",
            "v1.0.0?next=1",
            "v1.0.0/../../",
            "v1.2.3-rc.1",
            "v1.2.3+build",
            "v-1.2.3",
            "v1.2.3%2f",
        ] {
            assert!(release_url(tag).is_none());
            assert_eq!(
                response_from_http(200, "1.3.1", &stable(tag), 1)["status"],
                "invalid"
            );
        }
        for local in ["1.5", "1.5.0+", "1.5.0-01", "1.5.0+a+b", "1.5.0-rc..1"] {
            assert_eq!(
                response_from_http(200, local, &stable("v1.5.0"), 1)["status"],
                "invalid"
            );
        }
    }

    #[test]
    fn preview_and_draft_metadata_never_offer_an_update() {
        let draft = br#"{"tag_name":"v9.0.0","draft":true,"prerelease":false}"#;
        let preview = br#"{"tag_name":"v9.0.0-beta.1","draft":false,"prerelease":true}"#;
        for body in [draft.as_slice(), preview.as_slice()] {
            let r = response_from_http(200, "1.5.0", body, 1);
            assert_eq!(r["status"], "unpublished");
            assert!(r.get("tag").is_none());
            assert!(r.get("releaseUrl").is_none());
        }
    }

    #[test]
    fn metadata_cannot_replace_the_official_link_or_supply_an_installer() {
        let body = br#"{"tag_name":"v1.5.0","draft":false,"prerelease":false,
          "html_url":"https://evil.invalid/release",
          "assets":[{"browser_download_url":"https://evil.invalid/a.exe"}],
          "name":"New\u202e title\nline",
          "body":"<script>alert(1)</script>\r\nHello\u0000",
          "published_at":"2026-12-24T11:22:33Z"}"#;
        let r = response_from_http(200, "1.4.2", body, 1);
        assert_eq!(
            r["releaseUrl"],
            "https://github.com/frozumi/Nullora/releases/tag/v1.5.0"
        );
        assert!(r.get("assets").is_none());
        assert!(r.get("html_url").is_none());
        assert_eq!(r["name"], "New title line");
        // Literal text, not markup: the UI uses textContent, never innerHTML.
        assert_eq!(r["notes"], "<script>alert(1)</script>\nHello");
        assert_eq!(r["publishedAt"], "2026-12-24T11:22:33Z");
    }

    #[test]
    fn notes_body_and_dates_are_bounded_and_invalid_responses_are_explicit() {
        let body = serde_json::to_vec(&json!({
            "tag_name":"v2.0.0", "draft":false, "prerelease":false,
            "body":"я".repeat(MAX_NOTES_CHARS + 10), "published_at":"2026-02-31T12:00:00Z",
            "name":"x".repeat(200),
        }))
        .unwrap();
        let r = response_from_http(200, "1.5.0", &body, 1);
        assert_eq!(
            r["notes"].as_str().unwrap().chars().count(),
            MAX_NOTES_CHARS
        );
        assert_eq!(r["notesTruncated"], true);
        assert_eq!(r["name"].as_str().unwrap().len(), 160);
        assert!(r["publishedAt"].is_null());
        for malformed in [
            b"{}".as_slice(),
            b"not-json".as_slice(),
            br#"{"tag_name":"v2.0.0","draft":false}"#,
        ] {
            assert_eq!(
                response_from_http(200, "1.5.0", malformed, 1)["status"],
                "invalid"
            );
        }
        let huge = vec![b' '; MAX_RESPONSE + 1];
        assert_eq!(
            response_from_http(200, "1.5.0", &huge, 1)["status"],
            "invalid"
        );
        for (http, expected) in [
            (403, "rate_limited"),
            (429, "rate_limited"),
            (404, "unpublished"),
            (500, "unreachable"),
            (302, "unreachable"),
        ] {
            let status = response_from_http(http, "1.5.0", b"", 1);
            assert_eq!(status["status"], expected);
            assert!(status.get("tag").is_none());
        }
    }
}
