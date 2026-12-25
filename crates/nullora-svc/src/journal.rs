mod retention;

use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::fs::{File, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

const KEEP: usize = 500;
const MAX_FILE_BYTES: u64 = 4 * 1024 * 1024;
const MAX_EVENT_BYTES: usize = 1024;
const MAX_ENTRY_ID: u64 = (1 << 53) - 1_000_000;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Entry {
    pub id: u64,
    pub t: u64,
    pub level: String,
    pub code: String,
    pub text: String,
}

#[derive(Default)]
pub struct Journal {
    retention: retention::Retention,
    entries: VecDeque<Entry>,
    next: u64,
    cleared: u64,
    file: Option<File>,
    path: PathBuf,
    written: u64,
}

pub fn unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

fn open_log(path: &Path) -> Option<(File, u64)> {
    retention::safe_regular(path).ok()?;
    retention::safe_regular(&path.with_extension("old.log")).ok()?;
    std::fs::create_dir_all(path.parent()?).ok()?;
    if std::fs::metadata(path).is_ok_and(|m| m.len() > MAX_FILE_BYTES) {
        std::fs::rename(path, path.with_extension("old.log")).ok();
    }
    let file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .ok()?;
    let len = file.metadata().map_or(0, |m| m.len());
    Some((file, len))
}

fn legacy_entry(line: &str) -> Option<Entry> {
    let (time, rest) = line.split_once(' ')?;
    let (level, rest) = rest.trim_start().split_once(' ')?;
    let (code, text) = rest.trim_start().split_once(' ')?;
    Some(Entry {
        id: 0,
        t: time.parse().ok()?,
        level: level.to_owned(),
        code: code.to_owned(),
        text: text.trim_start().to_owned(),
    })
}

fn bounded_text(text: String) -> String {
    let mut bounded = String::new();
    for ch in text
        .chars()
        .filter(|ch| !ch.is_control() || matches!(ch, '\n' | '\t'))
    {
        if bounded.len() + ch.len_utf8() > MAX_EVENT_BYTES {
            break;
        }
        bounded.push(ch);
    }
    bounded
}

impl Journal {
    pub fn open(path: &Path) -> Self {
        let mut journal = Self {
            path: path.to_path_buf(),
            retention: retention::Retention::open(path),
            ..Self::default()
        };
        for file in [path.with_extension("old.log"), path.to_path_buf()] {
            if !matches!(retention::safe_regular(&file), Ok(Some(_))) {
                continue;
            }
            let Ok(file) = File::open(file) else { continue };
            for line in BufReader::new(file).lines().map_while(Result::ok) {
                let entry = serde_json::from_str::<Entry>(&line)
                    .ok()
                    .or_else(|| legacy_entry(&line));
                let Some(mut entry) = entry else { continue };
                if entry.id > MAX_ENTRY_ID
                    || entry.code.len() > 80
                    || entry.t > 8_640_000_000_000_000
                    || !matches!(entry.level.as_str(), "info" | "warn" | "alarm" | "notice")
                {
                    continue;
                }
                entry.id = entry.id.max(journal.next + 1);
                entry.text = bounded_text(entry.text);
                journal.next = entry.id;
                journal.push(entry);
            }
        }
        let (file, written) = open_log(path).unzip();
        journal.file = file;
        journal.written = written.unwrap_or(0);
        journal.next = journal.next.max(unix_ms() * 1_000);
        journal.maintain_retention(Instant::now());
        journal
    }

    /// Separate opt-in: old policy.logDays was not enforced and upgrading must
    /// not implicitly discard user history.
    pub fn retention_status(&self) -> serde_json::Value {
        self.retention.status()
    }

    pub fn set_retention(
        &mut self,
        session: &str,
        revision: &str,
        days: Option<u32>,
        confirm: bool,
    ) -> Result<serde_json::Value, &'static str> {
        let now = unix_ms();
        self.retention
            .configure(&self.path, session, revision, days, confirm, now)?;
        self.maintain_retention(Instant::now());
        Ok(self.retention_status())
    }

    pub fn maintain_retention(&mut self, steady: Instant) {
        if self.retention.due(steady) {
            self.sweep_at(unix_ms(), steady);
        }
    }

    fn sweep_at(&mut self, wall: u64, steady: Instant) {
        self.file = None;
        if let Some(cutoff) = self.retention.sweep(&self.path, wall, steady) {
            let old = self.entries.len();
            self.entries.retain(|e| e.t >= cutoff);
            if old != self.entries.len() {
                self.next += 1;
                self.cleared = self.next;
            }
        }
        let (file, written) = open_log(&self.path).unzip();
        self.file = file;
        self.written = written.unwrap_or(0);
    }

    pub fn add(&mut self, level: &'static str, code: &str, text: impl Into<String>) {
        self.next += 1;
        let e = Entry {
            id: self.next,
            t: unix_ms(),
            level: level.to_owned(),
            code: code.to_string(),
            text: bounded_text(text.into()),
        };
        if let Some(f) = &mut self.file {
            if let Ok(mut line) = serde_json::to_vec(&e) {
                line.push(b'\n');
                if f.write_all(&line).is_ok() {
                    self.written += line.len() as u64;
                }
            }
        }
        if self.written > MAX_FILE_BYTES {
            self.file = None;
            let (file, written) = open_log(&self.path).unzip();
            self.file = file;
            self.written = written.unwrap_or(0);
        }
        self.push(e);
    }

    fn push(&mut self, entry: Entry) {
        self.entries.push_back(entry);
        if self.entries.len() > KEEP {
            self.entries.pop_front();
        }
    }

    pub fn since(&self, id: u64) -> Vec<Entry> {
        self.entries.iter().filter(|e| e.id > id).cloned().collect()
    }

    pub fn clear(&mut self) -> std::io::Result<()> {
        self.file = None;
        let deletion = [&self.path, &self.path.with_extension("old.log")]
            .into_iter()
            .try_for_each(|path| match std::fs::remove_file(path) {
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
                result => result,
            });
        let (file, written) = open_log(&self.path).unzip();
        self.file = file;
        self.written = written.unwrap_or(0);
        deletion?;
        self.entries.clear();
        self.next += 1;
        self.cleared = self.next;
        Ok(())
    }

    pub fn last_id(&self) -> u64 {
        self.next
    }

    pub fn cleared_at(&self) -> u64 {
        self.cleared
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_tail_and_filters_by_id() {
        let mut j = Journal::default();
        for i in 0..KEEP + 10 {
            j.add("info", "x", format!("{i}"));
        }
        assert_eq!(j.since(0).len(), KEEP);
        assert_eq!(j.since(j.last_id() - 2).len(), 2);
        assert_eq!(j.since(j.last_id()).len(), 0);
    }

    #[test]
    fn the_file_is_rotated_while_the_service_keeps_running() {
        let dir = std::env::temp_dir().join(format!("nullora-rotate-{}", std::process::id()));
        let path = dir.join("log").join("service.log");
        let mut j = Journal::open(&path);
        let text = "x".repeat(200);
        for _ in 0..(MAX_FILE_BYTES / 200 + 2000) {
            j.add("info", "fill", text.as_str());
        }
        drop(j);
        assert!(path.with_extension("old.log").is_file());
        assert!(std::fs::metadata(&path).unwrap().len() < MAX_FILE_BYTES);
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn writes_the_file() {
        let dir = std::env::temp_dir().join(format!("nullora-journal-{}", std::process::id()));
        let path = dir.join("log").join("service.log");
        let mut j = Journal::open(&path);
        j.add("warn", "test", "hello");
        drop(j);
        assert!(std::fs::read_to_string(&path).unwrap().contains("hello"));
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn reads_legacy_and_current_history_after_restart() {
        let dir = std::env::temp_dir().join(format!("nullora-reopen-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("service.log");
        std::fs::write(
            path.with_extension("old.log"),
            "1700000000000 warn   tunnel             Tunnel lost\n",
        )
        .unwrap();
        let mut journal = Journal::open(&path);
        assert_eq!(journal.since(0)[0].text, "Tunnel lost");
        journal.add("info", "state", "Recovered\nSecond line");
        let before = journal.last_id();
        drop(journal);
        let mut journal = Journal::open(&path);
        let entries = journal.since(0);
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[1].id, before);
        assert_eq!(entries[1].text, "Recovered\nSecond line");
        journal.add("info", "start", "Started");
        assert_eq!(journal.since(before).len(), 1);
        drop(journal);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn clears_log_files_and_keeps_future_events() {
        let dir = std::env::temp_dir().join(format!("nullora-clear-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("service.log");
        let rotated = path.with_extension("old.log");
        std::fs::write(&rotated, "old event").unwrap();
        let mut journal = Journal::open(&path);
        journal.add("info", "before", "previous event");
        let last = journal.last_id();

        journal.clear().unwrap();
        assert!(journal.since(0).is_empty());
        assert!(!rotated.exists());
        assert_eq!(std::fs::metadata(&path).unwrap().len(), 0);

        journal.add("info", "after", "next event");
        assert_eq!(journal.since(last).len(), 1);
        drop(journal);
        assert!(std::fs::read_to_string(&path)
            .unwrap()
            .contains("next event"));
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
#[cfg(test)]
mod retention_tests {
    use super::*;
    use std::fs;

    struct Scratch(PathBuf);
    impl Scratch {
        fn new(tag: &str) -> Self {
            let p = std::env::temp_dir().join(format!(
                "nullora-retention-{}-{}-{}",
                tag,
                std::process::id(),
                unix_ms()
            ));
            fs::create_dir(&p).unwrap();
            Self(p)
        }
        fn path(&self) -> PathBuf {
            self.0.join("service.log")
        }
    }
    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    fn write_rows(file: &Path, rows: &[(u64, &str)]) {
        let s = rows
            .iter()
            .enumerate()
            .map(|(i, (t, text))| {
                serde_json::json!({"id":i+1,"t":t,"level":"info","code":"example","text":text})
                    .to_string()
                    + "\n"
            })
            .collect::<String>();
        fs::write(file, s).unwrap()
    }
    fn session(j: &Journal) -> String {
        j.retention_status()["session"].as_str().unwrap().into()
    }

    #[test]
    fn upgrade_preserves_unconfigured_files_and_explicit_review_is_required() {
        let x = Scratch::new("migration");
        let p = x.path();
        write_rows(&p, &[(1_700_000_000_000, "previous-version-entry")]);
        let before = fs::read(&p).unwrap();
        let mut j = Journal::open(&p);
        assert_eq!(j.retention_status()["state"], "off");
        let s = session(&j);
        assert!(j.set_retention(&s, "0", Some(7), false).is_err());
        assert!(j
            .set_retention("wrong-session", "0", Some(7), true)
            .is_err());
        assert!(j.set_retention(&s, "00", Some(7), true).is_err());
        assert!(j.set_retention(&s, "0", Some(1), true).is_err());
        assert_eq!(fs::read(&p).unwrap(), before);
        assert!(!x.0.join("journal-retention-v1.json").exists());
    }
    #[test]
    fn expires_active_rotated_and_memory_and_persists_revision() {
        let x = Scratch::new("both");
        let p = x.path();
        let old = p.with_extension("old.log");
        let now = unix_ms();
        write_rows(
            &p,
            &[
                (now - retention::DAY_MS * 10, "old-current"),
                (now - 5, "kept-current"),
            ],
        );
        write_rows(
            &old,
            &[
                (now - retention::DAY_MS * 20, "old-rotated"),
                (now - 5, "kept-rotated"),
            ],
        );
        let mut j = Journal::open(&p);
        let s = session(&j);
        let v = j.set_retention(&s, "0", Some(7), true).unwrap();
        assert_eq!(v["enforced"], true);
        assert_eq!(v["days"], 7);
        assert_eq!(v["revision"], "1");
        assert_eq!(j.since(0).len(), 2);
        assert!(j.cleared_at() > 0);
        let c = fs::read_to_string(&p).unwrap();
        let r = fs::read_to_string(&old).unwrap();
        assert!(!c.contains("old-current") && c.contains("kept-current"));
        assert!(!r.contains("old-rotated") && r.contains("kept-rotated"));
        assert!(j.set_retention(&s, "0", None, true).is_err());
        drop(j);
        let mut second = Journal::open(&p);
        assert_ne!(session(&second), s);
        assert_eq!(second.retention_status()["revision"], "1");
        assert!(second.set_retention(&s, "1", None, true).is_err());
        let reply = second
            .set_retention(&session(&second), "1", None, true)
            .unwrap();
        assert_eq!(reply["state"], "off");
        assert_eq!(reply["revision"], "2");
    }
    #[test]
    fn unknown_records_remain_unmodified_and_pending_retries() {
        let x = Scratch::new("pending");
        let p = x.path();
        let old = p.with_extension("old.log");
        let now = unix_ms();
        fs::write(&old, "unrecognized legacy record\n").unwrap();
        write_rows(
            &p,
            &[
                (now - retention::DAY_MS * 20, "expired"),
                (now - 5, "current"),
            ],
        );
        let mut j = Journal::open(&p);
        let mut s = j.set_retention(&session(&j), "0", Some(7), true).unwrap();
        assert_eq!(s["state"], "cleanupPending");
        assert_eq!(s["enforced"], false);
        assert!(s["days"].is_null());
        assert!(fs::read_to_string(&old).unwrap().contains("unrecognized"));
        fs::write(&old, "").unwrap();
        j.maintain_retention(Instant::now() + std::time::Duration::from_secs(61));
        s = j.retention_status();
        assert_eq!(s["state"], "active");
        assert!(s["lastSweepAt"].is_number());
    }
    #[test]
    fn invalid_config_never_silently_resets_or_claims_enforcement() {
        let x = Scratch::new("config");
        let p = x.path();
        let cfg = x.0.join("journal-retention-v1.json");
        fs::write(&cfg, r#"{"version":3,"revision":0,"days":1,"savedAt":0}"#).unwrap();
        let mut j = Journal::open(&p);
        assert_eq!(j.retention_status()["state"], "unavailable");
        assert!(j.set_retention(&session(&j), "0", Some(7), true).is_err());
        assert!(fs::read_to_string(&cfg).unwrap().contains(r#""version":3"#));
    }
    #[test]
    fn backward_clock_and_failed_write_never_claim_success() {
        let x = Scratch::new("clock");
        let p = x.path();
        let mut j = Journal::open(&p);
        let s = session(&j);
        j.set_retention(&s, "0", Some(30), true).unwrap();
        let now = unix_ms();
        j.sweep_at(now - retention::DAY_MS, Instant::now());
        assert_eq!(j.retention_status()["state"], "cleanupPending");
        fs::create_dir(x.0.join("journal-retention-v1.json.retention-tmp")).unwrap();
        assert!(j.set_retention(&s, "1", Some(7), true).is_err());
        assert_eq!(j.retention_status()["configuredDays"], 30);
    }
}
