use super::{legacy_entry, Entry, MAX_FILE_BYTES};
use serde::{Deserialize, Serialize};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

pub(super) const DAY_MS: u64 = 86_400_000;
const MIN_CLOCK: u64 = 1_577_836_800_000; // Do not purge against an uninitialized clock.
const MAX_CLOCK: u64 = 8_640_000_000_000_000;
const SWEEP_INTERVAL: Duration = Duration::from_secs(900);
const RETRY_INTERVAL: Duration = Duration::from_secs(60);
const MAX_LOG_READ: u64 = MAX_FILE_BYTES + 64 * 1024;
const MAX_CONFIG: u64 = 4096;

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Config {
    version: u8,
    revision: u64,
    days: Option<u32>,
    saved_at: u64,
}

#[derive(Clone, Copy, Default, PartialEq, Eq)]
enum Health {
    #[default]
    Off,
    Active,
    Pending,
    Unavailable,
}

#[derive(Default)]
pub(super) struct Retention {
    session: String,
    config: Config,
    health: Health,
    last_good: Option<u64>,
    next: Option<Instant>,
}

fn invalid() -> io::Error {
    io::Error::other("journal retention unavailable")
}

pub(super) fn safe_regular(path: &Path) -> io::Result<Option<u64>> {
    let Some(parent) = path.parent() else {
        return Err(invalid());
    };
    for part in parent.ancestors().filter(|p| !p.as_os_str().is_empty()) {
        match fs::symlink_metadata(part) {
            Ok(m) if !m.is_dir() || reparse(&m) => return Err(invalid()),
            Ok(_) => {}
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            Err(e) => return Err(e),
        }
    }
    match fs::symlink_metadata(path) {
        Ok(m) if m.is_file() && !reparse(&m) => Ok(Some(m.len())),
        Ok(_) => Err(invalid()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}
#[cfg(windows)]
fn reparse(m: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    m.file_attributes() & 0x400 != 0
}
#[cfg(not(windows))]
fn reparse(m: &fs::Metadata) -> bool {
    m.file_type().is_symlink()
}
fn tmp_for(path: &Path) -> io::Result<PathBuf> {
    let mut name = path.file_name().ok_or_else(invalid)?.to_os_string();
    name.push(".retention-tmp");
    Ok(path.with_file_name(name))
}
fn remove_stage(path: &Path) -> io::Result<()> {
    let tmp = tmp_for(path)?;
    if safe_regular(&tmp)?.is_some() {
        fs::remove_file(tmp)?;
    }
    Ok(())
}
fn atomic_replace(path: &Path, bytes: &[u8]) -> io::Result<()> {
    safe_regular(path)?;
    remove_stage(path)?;
    let tmp = tmp_for(path)?;
    let mut f = OpenOptions::new().create_new(true).write(true).open(&tmp)?;
    let result = f.write_all(bytes).and_then(|_| f.sync_all());
    drop(f);
    let result = result.and_then(|_| fs::rename(&tmp, path));
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}
fn read_bounded(path: &Path, max: u64) -> io::Result<Option<Vec<u8>>> {
    let Some(len) = safe_regular(path)? else {
        return Ok(None);
    };
    if len > max {
        return Err(invalid());
    }
    let mut data = Vec::with_capacity(len as usize);
    File::open(path)?.take(max + 1).read_to_end(&mut data)?;
    if data.len() as u64 > max {
        return Err(invalid());
    }
    Ok(Some(data))
}
fn prune_file(path: &Path, cutoff: u64, now: u64) -> io::Result<()> {
    remove_stage(path)?;
    let Some(bytes) = read_bounded(path, MAX_LOG_READ)? else {
        return Ok(());
    };
    let mut retained = Vec::with_capacity(bytes.len());
    let mut unreadable = false;
    for chunk in bytes.split_inclusive(|v| *v == b'\n') {
        let t = std::str::from_utf8(chunk)
            .ok()
            .and_then(|s| {
                serde_json::from_str::<Entry>(s)
                    .ok()
                    .or_else(|| legacy_entry(s))
            })
            .map(|e| e.t);
        match t {
            Some(t) if t > 0 && t <= now => {
                if t >= cutoff {
                    retained.extend_from_slice(chunk);
                }
            }
            _ => {
                retained.extend_from_slice(chunk);
                unreadable = true;
            }
        }
    }
    // Never discard an unparsable record or a future-dated record. Surface
    // pending cleanup rather than pretending that every entry was classified.
    if retained.len() != bytes.len() {
        atomic_replace(path, &retained)?;
    }
    if unreadable {
        return Err(invalid());
    }
    Ok(())
}

impl Retention {
    pub(super) fn open(path: &Path) -> Self {
        static SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let session = format!(
            "{:x}-{:x}-{:x}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos(),
            std::process::id(),
            SEQ.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
        );
        let config_path = path.with_file_name("journal-retention-v1.json");
        let loaded = read_bounded(&config_path, MAX_CONFIG).and_then(|bytes| match bytes {
            None => Ok(Config {
                version: 1,
                ..Config::default()
            }),
            Some(bytes) => serde_json::from_slice::<Config>(&bytes).map_err(|_| invalid()),
        });
        match loaded {
            Ok(config)
                if config.version == 1
                    && config.days.is_none_or(|d| (7..=90).contains(&d))
                    && config.revision < u64::MAX
                    && config.saved_at <= MAX_CLOCK =>
            {
                Self {
                    session,
                    health: if config.days.is_some() {
                        Health::Pending
                    } else {
                        Health::Off
                    },
                    config,
                    ..Self::default()
                }
            }
            _ => Self {
                session,
                health: Health::Unavailable,
                ..Self::default()
            },
        }
    }
    pub(super) fn status(&self) -> serde_json::Value {
        let active = self.health == Health::Active;
        serde_json::json!({"version":1,"session":self.session,"revision":self.config.revision.to_string(),
            "configuredDays":self.config.days,"days":if active {self.config.days}else{None},
            "enforced":active,"state":match self.health{Health::Off=>"off",Health::Active=>"active",Health::Pending=>"cleanupPending",Health::Unavailable=>"unavailable"},
            "lastSweepAt":self.last_good})
    }
    pub(super) fn configure(
        &mut self,
        path: &Path,
        session: &str,
        expected: &str,
        days: Option<u32>,
        confirmed: bool,
        now: u64,
    ) -> Result<(), &'static str> {
        if self.health == Health::Unavailable || path.as_os_str().is_empty() {
            return Err("retention:unavailable");
        }
        if !confirmed || session != self.session || expected != self.config.revision.to_string() {
            return Err("retention:review-required");
        }
        if days.is_some_and(|d| !(7..=90).contains(&d)) {
            return Err("retention:invalid-days");
        }
        if !(MIN_CLOCK..=MAX_CLOCK).contains(&now) || now < self.config.saved_at {
            return Err("retention:clock");
        }
        if days == self.config.days {
            self.next = None;
            return Ok(());
        }
        let revision = self
            .config
            .revision
            .checked_add(1)
            .filter(|r| *r < u64::MAX)
            .ok_or("retention:unavailable")?;
        let config = Config {
            version: 1,
            revision,
            days,
            saved_at: now,
        };
        let destination = path.with_file_name("journal-retention-v1.json");
        atomic_replace(
            &destination,
            &serde_json::to_vec(&config).map_err(|_| "retention:unavailable")?,
        )
        .map_err(|_| "retention:save-failed")?;
        self.config = config;
        self.last_good = None;
        self.health = if days.is_some() {
            Health::Pending
        } else {
            Health::Off
        };
        self.next = None;
        Ok(())
    }
    pub(super) fn due(&self, now: Instant) -> bool {
        self.config.days.is_some()
            && self.health != Health::Unavailable
            && self.next.is_none_or(|v| now >= v)
    }
    pub(super) fn sweep(&mut self, path: &Path, now: u64, steady: Instant) -> Option<u64> {
        let days = self.config.days?;
        let cutoff = now.saturating_sub(u64::from(days) * DAY_MS);
        let valid_clock = (MIN_CLOCK..=MAX_CLOCK).contains(&now)
            && now >= self.config.saved_at
            && self.last_good.is_none_or(|t| t <= now);
        let ok = if valid_clock {
            let current = prune_file(path, cutoff, now);
            let rotated = prune_file(&path.with_extension("old.log"), cutoff, now);
            current.is_ok() && rotated.is_ok()
        } else {
            false
        };
        if ok {
            self.health = Health::Active;
            self.last_good = Some(now)
        } else {
            self.health = Health::Pending
        }
        self.next = Some(steady + if ok { SWEEP_INTERVAL } else { RETRY_INTERVAL });
        valid_clock.then_some(cutoff)
    }
}
