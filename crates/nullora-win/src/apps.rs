use std::path::{Path, PathBuf};
use std::ptr::{null, null_mut};
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegEnumKeyExW, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_CURRENT_USER,
    HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY,
};

const MAX_SUBKEYS: u32 = 4096;
const UNINSTALL: &str = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall";
const SKIP_EXE: [&str; 8] = [
    "unins",
    "uninstall",
    "update",
    "crash",
    "helper",
    "setup",
    "installer",
    "elevate",
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Installed {
    pub name: String,
    pub publisher: Option<String>,
    pub exe: Option<PathBuf>,
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

pub(crate) struct Key(pub(crate) HKEY);

impl Drop for Key {
    fn drop(&mut self) {
        unsafe { RegCloseKey(self.0) };
    }
}

fn open_checked(root: HKEY, path: &str, view: u32) -> Result<Key, u32> {
    let w = wide(path);
    let mut key: HKEY = null_mut();
    let code = unsafe { RegOpenKeyExW(root, w.as_ptr(), 0, KEY_READ | view, &mut key) };
    if code == 0 {
        Ok(Key(key))
    } else {
        Err(code)
    }
}

pub(crate) fn open(root: HKEY, path: &str, view: u32) -> Option<Key> {
    open_checked(root, path, view).ok()
}

fn missing(code: u32) -> bool {
    matches!(code, 2 | 3)
}

fn string_checked(key: &Key, name: &str) -> Result<Option<String>, u32> {
    let w = wide(name);
    let mut buf = vec![0u16; 1024];
    let mut bytes = (buf.len() * 2) as u32;
    let mut kind = 0;
    let code = unsafe {
        RegQueryValueExW(
            key.0,
            w.as_ptr(),
            null(),
            &mut kind,
            buf.as_mut_ptr() as *mut u8,
            &mut bytes,
        )
    };
    if missing(code) {
        return Ok(None);
    }
    if code != 0 {
        return Err(code);
    }
    if !matches!(kind, 1 | 2) || bytes as usize > buf.len() * 2 || !bytes.is_multiple_of(2) {
        return Ok(None);
    }
    let text = String::from_utf16_lossy(&buf[..(bytes as usize / 2)]);
    let text = text.trim_end_matches('\0').trim().to_string();
    Ok((!text.is_empty()).then_some(text))
}

pub(crate) fn string(key: &Key, name: &str) -> Option<String> {
    string_checked(key, name).ok().flatten()
}

// DisplayIcon is only an advisory direct path string. Do not resolve
// environment variables, command line arguments or any install directory.
pub fn exe_from_icon(icon: &str) -> Option<PathBuf> {
    let icon = icon.trim();
    let quoted = icon.starts_with('"');
    let raw = if let Some(quoted) = icon.strip_prefix('"') {
        let (raw, tail) = quoted.split_once('"')?;
        let tail = tail.trim();
        if !tail.is_empty()
            && !tail
                .strip_prefix(',')
                .is_some_and(|s| s.trim().parse::<i32>().is_ok())
        {
            return None;
        }
        raw
    } else if let Some((raw, index)) = icon.rsplit_once(',') {
        if index.trim().parse::<i32>().is_ok() {
            raw.trim()
        } else if index.contains('\\') {
            // An unquoted comma may be part of a directory component.
            icon
        } else {
            return None;
        }
    } else {
        icon
    };
    let lower = raw.to_ascii_lowercase();
    if raw.contains('"') || (!quoted && (lower.contains(".exe ") || lower.contains(".exe\t"))) {
        return None;
    }
    let path = PathBuf::from(raw);
    let is_exe = path
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("exe"));
    (is_exe && !is_helper(&path)).then_some(path)
}

fn is_helper(path: &Path) -> bool {
    let stem = path
        .file_stem()
        .map(|s| s.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    SKIP_EXE.iter().any(|s| stem.contains(s))
}

#[derive(Debug, Default)]
pub struct InstalledQuery {
    pub items: Vec<Installed>,
    pub available: bool,
    pub incomplete: bool,
    pub truncated: bool,
}

// A match budget is separate from the results cap. Enumerate bounded uninstall
// names, then read direct DisplayIcon/publisher ONLY for matching names. Never
// stat or search InstallLocation; an absent icon is unconfirmed, not no app.
pub fn installed_matching(predicate: &dyn Fn(&str) -> bool, limit: usize) -> InstalledQuery {
    let roots = [
        (HKEY_LOCAL_MACHINE, KEY_WOW64_64KEY),
        (HKEY_LOCAL_MACHINE, KEY_WOW64_32KEY),
        (HKEY_CURRENT_USER, 0),
    ];
    let mut result = InstalledQuery::default();
    let mut matched = 0usize;
    for (root, view) in roots {
        let list = match open_checked(root, UNINSTALL, view) {
            Ok(list) => {
                result.available = true;
                list
            }
            Err(code) if missing(code) => {
                result.available = true;
                continue;
            }
            Err(_) => {
                result.incomplete = true;
                continue;
            }
        };
        let mut exhausted = true;
        for index in 0..MAX_SUBKEYS {
            let mut buf = [0u16; 256];
            let mut len = buf.len() as u32;
            let code = unsafe {
                RegEnumKeyExW(
                    list.0,
                    index,
                    buf.as_mut_ptr(),
                    &mut len,
                    null(),
                    null_mut(),
                    null_mut(),
                    null_mut(),
                )
            };
            if code == 259 {
                exhausted = false;
                break;
            } // ERROR_NO_MORE_ITEMS
            if code == 234 {
                result.incomplete = true;
                continue;
            } // ERROR_MORE_DATA: skip oversized name
            if code != 0 || len as usize > buf.len() {
                result.incomplete = true;
                exhausted = false;
                break;
            }
            let sub = String::from_utf16_lossy(&buf[..len as usize]);
            // Open the enumerated child only; never use caller input as a key.
            let app = match open_checked(root, &format!(r"{UNINSTALL}\{sub}"), view) {
                Ok(app) => app,
                Err(_) => {
                    result.incomplete = true;
                    continue;
                }
            };
            let name = match string_checked(&app, "DisplayName") {
                Ok(Some(name)) => name,
                Ok(None) => continue,
                Err(_) => {
                    result.incomplete = true;
                    continue;
                }
            };
            if !predicate(&name) {
                continue;
            }
            if matched >= limit {
                result.incomplete = true;
                result.truncated = true;
                return result;
            }
            matched += 1;
            let icon = match string_checked(&app, "DisplayIcon") {
                Ok(Some(icon)) => icon,
                _ => {
                    result.incomplete = true;
                    continue;
                }
            };
            let Some(exe) = exe_from_icon(&icon) else {
                result.incomplete = true;
                continue;
            };
            let publisher = match string_checked(&app, "Publisher") {
                Ok(publisher) => publisher,
                Err(_) => {
                    result.incomplete = true;
                    None
                }
            };
            result.items.push(Installed {
                name,
                publisher,
                exe: Some(exe),
            });
        }
        if exhausted {
            result.truncated = true;
            result.incomplete = true;
        }
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn icon_strings_become_direct_exe_paths_only() {
        assert_eq!(
            exe_from_icon(r#""C:\Apps\Discord\app.exe",0"#),
            Some(PathBuf::from(r"C:\Apps\Discord\app.exe"))
        );
        assert_eq!(
            exe_from_icon(r"C:\Apps, LLC\App.exe,-1"),
            Some(PathBuf::from(r"C:\Apps, LLC\App.exe"))
        );
        assert_eq!(exe_from_icon(r"C:\x\icon.ico"), None);
        assert_eq!(exe_from_icon(r"C:\x\unins000.exe,0"), None);
        assert_eq!(exe_from_icon(r#""C:\x\app.exe" --arg"#), None);
        assert_eq!(exe_from_icon(r"C:\x\app.exe --arg.exe"), None);
    }
}
