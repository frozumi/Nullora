use crate::font_model::{Cache, Pin, Status, MAX_CACHE_BYTES, MAX_FONT_BYTES};
use nullora_win::{font_disk, local_path};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
use std::path::{Component, Path, PathBuf, Prefix};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

const CACHE_FOLDER: &str = "font-cache-v1";
const MAX_ENTRIES: usize = 32;
const REPARSE: u32 = 0x400;
const OPEN_REPARSE_POINT: u32 = 0x0020_0000;
const BACKUP_SEMANTICS: u32 = 0x0200_0000;
const READ_ATTRIBUTES: u32 = 0x80;
const SHARE_READ: u32 = 1;
const SHARE_WRITE: u32 = 2;
static TEMP_SEQUENCE: AtomicU64 = AtomicU64::new(0);

fn error() -> Status {
    Status::CacheError
}
fn reparse(metadata: &fs::Metadata) -> bool {
    metadata.file_attributes() & REPARSE != 0
}
fn open_directory(path: &Path) -> io::Result<File> {
    // Hold each checked ancestor without FILE_SHARE_DELETE so a normal
    // concurrent rename/delete cannot replace it while using the cache path.
    // Open final components themselves, rather than following reparse points.
    let f = OpenOptions::new()
        .read(true)
        .access_mode(READ_ATTRIBUTES)
        .share_mode(SHARE_READ | SHARE_WRITE)
        .custom_flags(OPEN_REPARSE_POINT | BACKUP_SEMANTICS)
        .open(path)?;
    let metadata = f.metadata()?;
    if !metadata.is_dir() || reparse(&metadata) {
        return Err(io::Error::other("unsafe cache directory"));
    }
    Ok(f)
}
pub(crate) struct Directory {
    pub(crate) path: PathBuf,
    _guards: Vec<File>,
}
fn checked_dir(base: &Path, create: bool) -> Result<Option<Directory>, Status> {
    checked_child_dir(base, CACHE_FOLDER, create)
}

pub(crate) fn checked_child_dir(
    base: &Path,
    folder: &str,
    create: bool,
) -> Result<Option<Directory>, Status> {
    if !matches!(folder, CACHE_FOLDER | "connection-vault-v1") {
        return Err(error());
    }
    // Tauri provides the app-local data directory. Reject redirected UNC,
    // device, SUBST/relative or non-fixed-drive topology rather than fallback.
    let mut components = base.components();
    let letter = match components.next() {
        Some(Component::Prefix(prefix)) => match prefix.kind() {
            Prefix::Disk(letter) => letter,
            _ => return Err(error()),
        },
        _ => return Err(error()),
    };
    if components.next() != Some(Component::RootDir) {
        return Err(error());
    }
    let mut parts = Vec::new();
    for component in components {
        match component {
            Component::Normal(name) => {
                let text = name.to_str().ok_or_else(error)?;
                if text.is_empty()
                    || text.ends_with([' ', '.'])
                    || text.starts_with(' ')
                    || text.contains([':', '*', '?', '"', '<', '>', '|'])
                    || text.chars().any(char::is_control)
                {
                    return Err(error());
                }
                parts.push(name.to_owned());
            }
            _ => return Err(error()),
        }
    }
    if parts.is_empty() {
        return Err(error());
    }
    let root = format!("{}:\\", letter as char);
    if local_path::fixed_local_drive(&root) != Some(true) {
        return Err(error());
    }
    let base_len = parts.len();
    parts.push(folder.into());
    let mut path = PathBuf::from(root);
    let mut guards = vec![open_directory(&path).map_err(|_| error())?];
    for (index, part) in parts.iter().enumerate() {
        path.push(part);
        match open_directory(&path) {
            Ok(guard) => guards.push(guard),
            Err(e) if e.kind() == io::ErrorKind::NotFound && index + 1 >= base_len => {
                if !create {
                    return Ok(None);
                }
                // Only create the app directory itself and its one named cache
                // child, after checking all existing parent components.
                match fs::create_dir(&path) {
                    Ok(()) => {}
                    Err(e) if e.kind() == io::ErrorKind::AlreadyExists => {}
                    Err(_) => return Err(error()),
                }
                guards.push(open_directory(&path).map_err(|_| error())?);
            }
            Err(_) => return Err(error()),
        }
    }
    Ok(Some(Directory {
        path,
        _guards: guards,
    }))
}
pub(crate) fn file_entry(path: &Path) -> Result<Option<(File, u64)>, Status> {
    // OPEN_REPARSE_POINT also rejects a final symlink (even if dangling).
    let f = match OpenOptions::new()
        .read(true)
        .share_mode(SHARE_READ)
        .custom_flags(OPEN_REPARSE_POINT | BACKUP_SEMANTICS)
        .open(path)
    {
        Ok(f) => f,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err(error()),
    };
    let metadata = f.metadata().map_err(|_| error())?;
    if !metadata.is_file() || reparse(&metadata) || !font_disk::ordinary_single_link(&f) {
        return Err(error());
    }
    Ok(Some((f, metadata.len())))
}
fn cache_size(dir: &Directory, additional: usize) -> Result<(), Status> {
    let mut total = additional as u64;
    let mut count = 0usize;
    for entry in fs::read_dir(&dir.path).map_err(|_| error())? {
        count += 1;
        if count > MAX_ENTRIES {
            return Err(Status::CacheLimit);
        }
        let entry = entry.map_err(|_| error())?;
        let meta = fs::symlink_metadata(entry.path()).map_err(|_| error())?;
        if !meta.is_file() || reparse(&meta) {
            return Err(error());
        }
        total = total.checked_add(meta.len()).ok_or(Status::CacheLimit)?;
        if total > MAX_CACHE_BYTES {
            return Err(Status::CacheLimit);
        }
    }
    if count >= MAX_ENTRIES {
        return Err(Status::CacheLimit);
    }
    if total > MAX_CACHE_BYTES {
        return Err(Status::CacheLimit);
    }
    Ok(())
}
struct TempFile {
    path: PathBuf,
    consumed: bool,
}
impl Drop for TempFile {
    fn drop(&mut self) {
        if !self.consumed {
            // Exact unique entry created by this request, not a recursive or
            // wildcard cleanup. remove_file does not traverse a final link.
            let _ = fs::remove_file(&self.path);
        }
    }
}

pub struct NativeCache {
    base: PathBuf,
}
impl NativeCache {
    pub fn new(base: PathBuf) -> Self {
        Self { base }
    }
}
impl Cache for NativeCache {
    fn read(&mut self, pin: Pin) -> Result<Option<Vec<u8>>, Status> {
        let Some(dir) = checked_dir(&self.base, false)? else {
            return Ok(None);
        };
        let Some((file, len)) = file_entry(&dir.path.join(pin.filename()))? else {
            return Ok(None);
        };
        if len != pin.size as u64 || len > MAX_FONT_BYTES as u64 {
            return Err(Status::Corrupt);
        }
        let mut bytes = Vec::with_capacity(pin.size);
        file.take(pin.size as u64 + 1)
            .read_to_end(&mut bytes)
            .map_err(|_| error())?;
        if bytes.len() != pin.size {
            return Err(Status::Corrupt);
        }
        Ok(Some(bytes))
    }
    fn preflight(&mut self, pin: Pin) -> Result<(), Status> {
        if let Some(dir) = checked_dir(&self.base, false)? {
            cache_size(&dir, pin.size)?;
            // Refuse to overwrite any object that is not an ordinary cache entry.
            let _ = file_entry(&dir.path.join(pin.filename()))?;
        }
        Ok(())
    }
    fn write_verified(&mut self, pin: Pin, bytes: &[u8]) -> Result<(), Status> {
        if bytes.len() != pin.size || bytes.len() > MAX_FONT_BYTES {
            return Err(Status::SizeMismatch);
        }
        let dir = checked_dir(&self.base, true)?.ok_or_else(error)?;
        cache_size(&dir, pin.size)?;
        let target = dir.path.join(pin.filename());
        let _ = file_entry(&target)?;
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let sequence = TEMP_SEQUENCE.fetch_add(1, Ordering::Relaxed);
        let path = dir
            .path
            .join(format!("tmp-{}-{now}-{sequence}.part", std::process::id()));
        // create_new will never overwrite a stale file, hardlink or reparse
        // entry. Publish on the same filesystem with an atomic rename.
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .share_mode(SHARE_READ)
            .custom_flags(OPEN_REPARSE_POINT)
            .open(&path)
            .map_err(|_| error())?;
        let mut temp = TempFile {
            path,
            consumed: false,
        };
        let result = if !font_disk::ordinary_single_link(&file) {
            Err(error())
        } else {
            file.write_all(bytes)
                .and_then(|_| file.sync_all())
                .map_err(|_| error())
        };
        drop(file);
        result?;
        // Re-check the target immediately before publishing, never read
        // through a reparse point. Reopening+hashing handles the final bytes
        // under the same checked containment. This is not a proof against
        // an adversary with concurrent arbitrary access to the user account.
        let _ = file_entry(&target)?;
        fs::rename(&temp.path, &target).map_err(|_| error())?;
        temp.consumed = true;
        Ok(())
    }
}
