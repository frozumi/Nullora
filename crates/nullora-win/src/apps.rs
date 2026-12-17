use std::path::{Path, PathBuf};
use std::ptr::{null, null_mut};
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegEnumKeyExW, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_CURRENT_USER,
    HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY,
};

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

pub(crate) fn open(root: HKEY, path: &str, view: u32) -> Option<Key> {
    let w = wide(path);
    let mut key: HKEY = null_mut();
    let code = unsafe { RegOpenKeyExW(root, w.as_ptr(), 0, KEY_READ | view, &mut key) };
    (code == 0).then_some(Key(key))
}

fn subkeys(key: &Key) -> Vec<String> {
    let mut out = Vec::new();
    for index in 0.. {
        let mut buf = [0u16; 256];
        let mut len = buf.len() as u32;
        let code = unsafe {
            RegEnumKeyExW(
                key.0,
                index,
                buf.as_mut_ptr(),
                &mut len,
                null(),
                null_mut(),
                null_mut(),
                null_mut(),
            )
        };
        if code != 0 {
            break;
        }
        out.push(String::from_utf16_lossy(&buf[..len as usize]));
    }
    out
}

pub(crate) fn string(key: &Key, name: &str) -> Option<String> {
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
    if code != 0 || !(kind == 1 || kind == 2) {
        return None;
    }
    let text = String::from_utf16_lossy(&buf[..(bytes as usize / 2)]);
    let text = text.trim_end_matches('\0').trim().to_string();
    (!text.is_empty()).then_some(text)
}

pub fn exe_from_icon(icon: &str) -> Option<PathBuf> {
    let raw = icon.split(',').next()?.trim().trim_matches('"');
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

fn similarity(stem: &str, name: &str) -> usize {
    let stem = stem.to_lowercase();
    name.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| w.len() > 1 && stem.contains(*w))
        .map(str::len)
        .sum()
}

pub fn guess_exe(folder: &Path, name: &str) -> Option<PathBuf> {
    std::fs::read_dir(folder)
        .ok()?
        .filter_map(Result::ok)
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe")) && !is_helper(p))
        .max_by_key(|p| similarity(&p.file_stem().unwrap_or_default().to_string_lossy(), name))
}

pub fn installed() -> Vec<Installed> {
    let roots = [
        (HKEY_LOCAL_MACHINE, KEY_WOW64_64KEY),
        (HKEY_LOCAL_MACHINE, KEY_WOW64_32KEY),
        (HKEY_CURRENT_USER, 0),
    ];
    let mut out: Vec<Installed> = Vec::new();
    for (root, view) in roots {
        let Some(list) = open(root, UNINSTALL, view) else {
            continue;
        };
        for sub in subkeys(&list) {
            let Some(app) = open(root, &format!(r"{UNINSTALL}\{sub}"), view) else {
                continue;
            };
            let Some(name) = string(&app, "DisplayName") else {
                continue;
            };
            if out.iter().any(|o| o.name == name) {
                continue;
            }
            let exe = string(&app, "DisplayIcon")
                .and_then(|i| exe_from_icon(&i))
                .filter(|p| p.is_file())
                .or_else(|| {
                    string(&app, "InstallLocation")
                        .and_then(|dir| guess_exe(Path::new(dir.trim_matches('"')), &name))
                });
            out.push(Installed {
                name,
                publisher: string(&app, "Publisher"),
                exe,
            });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn icon_strings_become_exe_paths() {
        assert_eq!(
            exe_from_icon(r#""C:\Apps\Discord\app.exe",0"#),
            Some(PathBuf::from(r"C:\Apps\Discord\app.exe"))
        );
        assert_eq!(exe_from_icon(r"C:\x\icon.ico"), None);
        assert_eq!(exe_from_icon(r"C:\x\unins000.exe,0"), None);
    }

    #[test]
    fn names_rank_matching_executables_first() {
        assert!(
            similarity("Telegram", "Telegram Desktop") > similarity("Updater", "Telegram Desktop")
        );
    }

    #[test]
    fn registry_can_be_read() {
        assert!(!installed().is_empty());
    }
}
