use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::fs::{File, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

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
            ..Self::default()
        };
        for file in [path.with_extension("old.log"), path.to_path_buf()] {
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
        journal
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
