//! User-scoped encrypted vault. The on-disk contents, atomic staging files and
//! drafts never contain plaintext credentials. No provider engine or network.
use crate::connection_input::{clean_label, parse, Format, Secret, MAX_DRAFT};
use crate::font_cache::{checked_child_dir, file_entry};
use base64::{engine::general_purpose::STANDARD, Engine};
use nullora_win::{font_disk, native_secrets as os};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeSet;
use std::fs::{File, OpenOptions};
use std::io::{Read, Write};
use std::os::windows::fs::OpenOptionsExt;
use std::path::Path;
use std::time::{Duration, Instant};

pub type R<T> = Result<T, &'static str>;
pub const FAIL: &str = "connections:unavailable";
const STALE: &str = "connections:stale-review";
const FULL: &str = "connections:limit";
const MAX_DISK: usize = 2 * 1024 * 1024;
const MAX_ROWS: usize = 200;
const MAX_REV: u64 = 9_007_199_254_740_991;
const TTL: Duration = Duration::from_secs(120);
const FOLDER: &str = "connection-vault-v1";
const FILENAME: &str = "catalog.dpapi";
fn id() -> R<String> {
    os::random_id().map_err(|_| FAIL)
}
fn is_id(s: &str) -> bool {
    s.len() == 32 && s.bytes().all(|b| b.is_ascii_hexdigit())
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Row {
    id: String,
    name: String,
    format: Format,
    sealed: String,
}
impl Row {
    fn summary(&self, saved: bool) -> Value {
        let mut v = json!({"name":self.name,"kind":self.format.kind,"security":self.format.security,
            "transport":self.format.transport,"status":self.format.stored_status(),"canConnect":false});
        if saved {
            v["id"] = json!(self.id);
            v["source"] = json!("clipboard");
        }
        v
    }
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Vault {
    version: u8,
    session: String,
    revision: u64,
    rows: Vec<Row>,
}
impl Vault {
    fn valid(&self) -> bool {
        let mut ids = BTreeSet::new();
        self.version == 1
            && is_id(&self.session)
            && (1..=MAX_REV).contains(&self.revision)
            && self.rows.len() <= MAX_ROWS
            && self.rows.iter().all(|e| {
                is_id(&e.id)
                    && clean_label(&e.name)
                    && e.format.valid()
                    && !e.sealed.is_empty()
                    && e.sealed.len() < 96 * 1024
                    && ids.insert(&e.id)
            })
    }
    fn summary(&self) -> Value {
        json!({"version":1,"session":self.session,"revision":self.revision,
            "profiles":self.rows.iter().map(|p|p.summary(true)).collect::<Vec<_>>(),
            "capabilities":{"clipboardImport":true,"subscriptionFetch":false,"connectionActivation":false}})
    }
}
fn load(base: &Path, empty: &str) -> R<Vault> {
    let new = || Vault {
        version: 1,
        session: empty.into(),
        revision: 1,
        rows: vec![],
    };
    let Some(dir) = checked_child_dir(base, FOLDER, false).map_err(|_| FAIL)? else {
        return Ok(new());
    };
    let Some((f, len)) = file_entry(&dir.path.join(FILENAME)).map_err(|_| FAIL)? else {
        return Ok(new());
    };
    if len == 0 || len > MAX_DISK as u64 {
        return Err(FAIL);
    }
    let mut blob = Vec::with_capacity(len as usize);
    f.take(MAX_DISK as u64 + 1)
        .read_to_end(&mut blob)
        .map_err(|_| FAIL)?;
    if blob.len() != len as usize {
        return Err(FAIL);
    }
    let plain = Secret(os::unprotect_user(&blob).map_err(|_| FAIL)?);
    let parsed: Vault = serde_json::from_slice(&plain.0).map_err(|_| FAIL)?;
    parsed.valid().then_some(parsed).ok_or(FAIL)
}
fn save(base: &Path, next: &Vault) -> R<()> {
    if !next.valid() {
        return Err(FULL);
    }
    let dir = checked_child_dir(base, FOLDER, true)
        .map_err(|_| FAIL)?
        .ok_or(FAIL)?;
    let plain = Secret(serde_json::to_vec(next).map_err(|_| FAIL)?);
    if plain.0.len() > MAX_DISK - 4096 {
        return Err(FULL);
    }
    let blob = os::protect_user(&plain.0).map_err(|_| FAIL)?;
    if blob.len() > MAX_DISK {
        return Err(FULL);
    }
    let name = dir.path.join(FILENAME);
    let _ = file_entry(&name).map_err(|_| FAIL)?;
    let tmp = dir.path.join(format!("pending-{}.dpapi", id()?));
    // Windows will replace the old target atomically on the same volume. If
    // the rename fails the prior vault is untouched; remove only our temp.
    let mut f = OpenOptions::new()
        .write(true)
        .create_new(true)
        .share_mode(0)
        .custom_flags(0x0020_0000)
        .open(&tmp)
        .map_err(|_| FAIL)?;
    let result = (|| {
        if !font_disk::ordinary_single_link(&f) {
            return Err(FAIL);
        }
        f.write_all(&blob)
            .and_then(|_| f.sync_all())
            .map_err(|_| FAIL)?;
        drop(f);
        let _ = file_entry(&name).map_err(|_| FAIL)?;
        std::fs::rename(&tmp, &name).map_err(|_| FAIL)
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(tmp);
    }
    result
}
// Serializes disk transactions even if another instance starts. No plaintext
// data or process identities in the lock file. Returning busy is preferable to
// applying an old plan after the caller stopped waiting.
fn lock(base: &Path) -> R<(crate::font_cache::Directory, File)> {
    let dir = checked_child_dir(base, FOLDER, true)
        .map_err(|_| FAIL)?
        .ok_or(FAIL)?;
    let file = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .share_mode(0)
        .custom_flags(0x0020_0000)
        .open(dir.path.join("catalog.lock"))
        .map_err(|_| FAIL)?;
    if !font_disk::ordinary_single_link(&file) {
        return Err(FAIL);
    }
    Ok((dir, file))
}

struct Draft {
    id: String,
    session: String,
    revision: u64,
    created: Instant,
    rows: Vec<Row>,
}
pub struct Catalog {
    empty_session: String,
    draft: Option<Draft>,
}
impl Catalog {
    pub fn new() -> R<Self> {
        Ok(Self {
            empty_session: id()?,
            draft: None,
        })
    }
    pub fn status(&mut self, base: &Path) -> R<Value> {
        self.expire(Instant::now());
        Ok(load(base, &self.empty_session)?.summary())
    }
    fn expire(&mut self, now: Instant) {
        if self
            .draft
            .as_ref()
            .is_some_and(|d| now.saturating_duration_since(d.created) >= TTL)
        {
            self.draft = None
        }
    }
    pub fn preview(&mut self, base: &Path, input: Secret, now: Instant) -> R<Value> {
        self.draft = None;
        let catalog = load(base, &self.empty_session)?;
        let parsed = parse(&input.0)?;
        if parsed.items.len() > MAX_DRAFT || parsed.items.len() + catalog.rows.len() > MAX_ROWS {
            return Err(FULL);
        }
        let mut rows = Vec::new();
        for src in parsed.items {
            let protected = os::protect_user(&src.raw.0).map_err(|_| FAIL)?;
            rows.push(Row {
                id: id()?,
                name: format!(
                    "{} {}",
                    src.format.label(),
                    catalog.rows.len() + rows.len() + 1
                ),
                format: src.format,
                sealed: STANDARD.encode(protected),
            });
        }
        let draft = Draft {
            id: id()?,
            session: catalog.session.clone(),
            revision: catalog.revision,
            created: now,
            rows,
        };
        let reply = json!({"version":1,"session":draft.session,"revision":draft.revision,"draftId":draft.id,
            "profiles":draft.rows.iter().map(|r|r.summary(false)).collect::<Vec<_>>(),"skipped":parsed.skipped});
        self.draft = Some(draft);
        Ok(reply)
    }
    pub fn cancel(&mut self, draft_id: &str) {
        if self.draft.as_ref().is_some_and(|d| d.id == draft_id) {
            self.draft = None
        }
    }
    fn change(
        &mut self,
        base: &Path,
        session: &str,
        revision: u64,
        action: impl FnOnce(&mut Vault) -> R<()>,
    ) -> R<Value> {
        if !is_id(session) || !(1..MAX_REV).contains(&revision) {
            return Err(STALE);
        }
        let _lock = lock(base)?;
        let mut v = load(base, &self.empty_session)?;
        if v.session != session || v.revision != revision {
            return Err(STALE);
        }
        action(&mut v)?;
        v.revision += 1;
        save(base, &v)?;
        self.draft = None;
        Ok(v.summary())
    }
    pub fn commit(
        &mut self,
        base: &Path,
        session: &str,
        revision: u64,
        draft_id: &str,
        now: Instant,
    ) -> R<Value> {
        self.expire(now);
        if !self
            .draft
            .as_ref()
            .is_some_and(|d| d.session == session && d.revision == revision && d.id == draft_id)
        {
            return Err(STALE);
        }
        let d = self.draft.take().ok_or(STALE)?;
        self.change(base, session, revision, |v| {
            if v.rows.len() + d.rows.len() > MAX_ROWS {
                return Err(FULL);
            }
            v.rows.extend(d.rows);
            Ok(())
        })
    }
    /// User-selected, read-only schema preparation; never returns settings,
    /// material, endpoints, native diagnostics, or a claim about an engine.
    pub fn inspect(
        &self,
        base: &Path,
        session: &str,
        revision: u64,
        entry: &str,
    ) -> R<&'static str> {
        if !is_id(session) || !is_id(entry) {
            return Err(STALE);
        }
        let v = load(base, &self.empty_session)?;
        if v.session != session || v.revision != revision {
            return Err(STALE);
        }
        let row = v.rows.iter().find(|r| r.id == entry).ok_or(STALE)?;
        if row.format.kind != crate::connection_input::Kind::Vless
            || row.format.transport.as_deref() != Some("tcp")
        {
            return Ok("unsupported");
        }
        let cipher = STANDARD.decode(&row.sealed).map_err(|_| FAIL)?;
        let plain = Secret(os::unprotect_user(&cipher).map_err(|_| FAIL)?);
        if !crate::connection_input::can_prepare_xray(&plain.0, &row.format) {
            return Ok("unsupported");
        }
        Ok("prepared")
    }
    pub fn rename(
        &mut self,
        base: &Path,
        session: &str,
        revision: u64,
        entry: &str,
        name: &str,
    ) -> R<Value> {
        if !is_id(entry) || !clean_label(name) {
            return Err("connections:invalid-name");
        }
        self.change(base, session, revision, |v| {
            let row = v.rows.iter_mut().find(|r| r.id == entry).ok_or(STALE)?;
            if row.name == name {
                return Err(STALE);
            }
            row.name = name.to_owned();
            Ok(())
        })
    }
    pub fn remove(&mut self, base: &Path, session: &str, revision: u64, entry: &str) -> R<Value> {
        if !is_id(entry) {
            return Err(STALE);
        }
        self.change(base, session, revision, |v| {
            let i = v.rows.iter().position(|r| r.id == entry).ok_or(STALE)?;
            v.rows.remove(i);
            Ok(())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    // Only this test creates this random, previously nonexistent child of TEMP.
    // Never read the real app directory, clipboard, network, or installed VPN.
    struct Fixture(PathBuf);
    impl Fixture {
        fn new() -> Self {
            let p = std::env::temp_dir().join(format!("nullora-vault-test-{}", id().unwrap()));
            std::fs::create_dir(&p).unwrap();
            Self(p)
        }
    }
    impl Drop for Fixture {
        fn drop(&mut self) {
            let dir = self.0.join(FOLDER);
            for name in [FILENAME, "catalog.lock"] {
                let _ = std::fs::remove_file(dir.join(name));
            }
            let _ = std::fs::remove_dir(dir);
            let _ = std::fs::remove_dir(&self.0);
        }
    }

    const SAMPLE: &[u8] = b"https://fixture.invalid/subscription?token=synthetic-only-marker";
    fn text<'a>(v: &'a Value, key: &str) -> &'a str {
        v[key].as_str().unwrap()
    }
    fn rev(v: &Value) -> u64 {
        v["revision"].as_u64().unwrap()
    }
    fn fresh_draft(c: &mut Catalog, f: &Fixture, now: Instant) -> Value {
        c.preview(&f.0, Secret(SAMPLE.to_vec()), now).unwrap()
    }
    fn save_draft(c: &mut Catalog, f: &Fixture, d: &Value, now: Instant) -> R<Value> {
        c.commit(&f.0, text(d, "session"), rev(d), text(d, "draftId"), now)
    }
    #[test]
    fn review_commit_reopen_rename_and_remove_use_only_redacted_rows() {
        let f = Fixture::new();
        let now = Instant::now();
        let mut c = Catalog::new().unwrap();
        let d = fresh_draft(&mut c, &f, now);
        assert!(
            !f.0.join(FOLDER).exists(),
            "preview must not persist anything"
        );
        let s = save_draft(&mut c, &f, &d, now).unwrap();
        assert_eq!(rev(&s), 2);
        assert_eq!(s["profiles"][0]["canConnect"], false);
        assert_eq!(s["capabilities"]["connectionActivation"], false);
        let serialized = format!("{d} {s}");
        for secret in [
            "fixture.invalid",
            "subscription?token",
            "synthetic-only-marker",
            "sealed",
        ] {
            assert!(!serialized.contains(secret));
            let on_disk = std::fs::read(f.0.join(FOLDER).join(FILENAME)).unwrap();
            assert!(!on_disk
                .windows(secret.len())
                .any(|b| b == secret.as_bytes()));
        }
        let mut other = Catalog::new().unwrap();
        assert_eq!(
            other.status(&f.0).unwrap(),
            s,
            "new process sees same durable state"
        );
        let sess = text(&s, "session");
        let row = text(&s["profiles"][0], "id");
        let renamed = other
            .rename(&f.0, sess, rev(&s), row, "Local test profile")
            .unwrap();
        assert_eq!(renamed["profiles"][0]["name"], "Local test profile");
        assert_eq!(c.remove(&f.0, sess, rev(&s), row), Err(STALE));
        let removed = c.remove(&f.0, sess, rev(&renamed), row).unwrap();
        assert_eq!(removed["profiles"], json!([]));
        assert_eq!(other.status(&f.0).unwrap(), removed);
    }
    #[test]
    fn preflight_reads_only_the_selected_revision_and_does_not_write() {
        let f = Fixture::new();
        let now = Instant::now();
        let mut c = Catalog::new().unwrap();
        let uri=b"vless://00000000-0000-4000-8000-000000000001@edge.example.invalid:443?type=tcp&security=tls&sni=test.example.invalid";
        let d = c.preview(&f.0, Secret(uri.to_vec()), now).unwrap();
        let s = save_draft(&mut c, &f, &d, now).unwrap();
        let session = text(&s, "session");
        let entry = text(&s["profiles"][0], "id");
        let path = f.0.join(FOLDER).join(FILENAME);
        let before = std::fs::read(&path).unwrap();
        assert_eq!(c.inspect(&f.0, session, rev(&s), entry), Ok("prepared"));
        assert_eq!(std::fs::read(&path).unwrap(), before);
        let reloaded = c.status(&f.0).unwrap();
        assert_eq!(s, reloaded);
        c.rename(&f.0, session, rev(&s), entry, "Renamed test")
            .unwrap();
        assert_eq!(c.inspect(&f.0, session, rev(&s), entry), Err(STALE));
    }

    #[test]
    fn cancelled_expired_and_superseded_drafts_never_commit() {
        let f = Fixture::new();
        let now = Instant::now();
        let mut c = Catalog::new().unwrap();
        let first = fresh_draft(&mut c, &f, now);
        let second = fresh_draft(&mut c, &f, now);
        assert_eq!(save_draft(&mut c, &f, &first, now), Err(STALE));
        c.cancel(text(&second, "draftId"));
        assert_eq!(save_draft(&mut c, &f, &second, now), Err(STALE));
        let expired = fresh_draft(&mut c, &f, now);
        assert_eq!(save_draft(&mut c, &f, &expired, now + TTL), Err(STALE));
        assert!(!f.0.join(FOLDER).exists());
    }
}
