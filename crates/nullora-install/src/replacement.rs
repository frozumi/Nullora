use crate::{layout, payload};
use std::fs;
use std::io::{Error, ErrorKind, Result};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

struct OldFile {
    name: String,
    backed_up: bool,
    replaced: bool,
}

pub(super) struct Replacement {
    dir: PathBuf,
    scratch: PathBuf,
    changes: Vec<OldFile>,
    keep_backup: bool,
}

impl Replacement {
    pub fn prepare(dir: &Path, entries: &[payload::Entry], setup: &Path) -> Result<Self> {
        fs::create_dir_all(dir)?;
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(Error::other)?;
        let scratch = dir.join(format!(
            ".setup-{}-{}",
            std::process::id(),
            stamp.as_nanos()
        ));
        fs::create_dir(&scratch)?;
        let replacement = Self {
            dir: dir.into(),
            scratch,
            changes: Vec::new(),
            keep_backup: false,
        };
        fs::create_dir(replacement.scratch.join("old"))?;
        let new = replacement.scratch.join("new");
        payload::extract(entries, &new)?;
        fs::copy(setup, new.join(layout::UNINSTALLER))?;
        Ok(replacement)
    }

    pub fn apply(&mut self, names: impl Iterator<Item = String>) -> Result<()> {
        for name in names {
            let target = self.dir.join(&name);
            let existing = layout::existing_metadata(&target)?;
            if existing.as_ref().is_some_and(|meta| !meta.is_file()) {
                return Err(Error::new(
                    ErrorKind::InvalidInput,
                    format!("expected a file: {}", target.display()),
                ));
            }
            if existing.is_some() {
                fs::rename(&target, self.scratch.join("old").join(&name))?;
            }
            let new = self.scratch.join("new").join(&name);
            self.changes.push(OldFile {
                name,
                backed_up: existing.is_some(),
                replaced: false,
            });
            fs::rename(new, target)?;
            self.changes
                .last_mut()
                .expect("recorded replacement")
                .replaced = true;
        }
        Ok(())
    }

    pub fn rollback(&mut self) -> Result<()> {
        self.keep_backup = true;
        for change in self.changes.iter().rev() {
            let target = self.dir.join(&change.name);
            if change.replaced {
                fs::remove_file(&target)?;
            }
            if change.backed_up {
                fs::rename(self.scratch.join("old").join(&change.name), target)?;
            }
        }
        self.keep_backup = false;
        Ok(())
    }

    pub fn preserve_backup(&mut self) {
        self.keep_backup = true;
    }
}

impl Drop for Replacement {
    fn drop(&mut self) {
        if !self.keep_backup {
            let _ = fs::remove_dir_all(&self.scratch);
        }
    }
}
