use std::io::{Error, ErrorKind, Result};
use std::ptr::{null, null_mut};
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegDeleteTreeW, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW,
    RegSetValueExW, HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_SET_VALUE,
    KEY_WRITE, REG_DWORD, REG_OPTION_NON_VOLATILE, REG_SZ,
};

const ERROR_FILE_NOT_FOUND: u32 = 2;

#[derive(Clone, Copy, Debug)]
pub enum Root {
    Machine,
    User,
}

impl Root {
    fn hkey(self) -> HKEY {
        match self {
            Root::Machine => HKEY_LOCAL_MACHINE,
            Root::User => HKEY_CURRENT_USER,
        }
    }
}

struct Key(HKEY);

impl Drop for Key {
    fn drop(&mut self) {
        unsafe { RegCloseKey(self.0) };
    }
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

fn check(code: u32) -> Result<()> {
    if code == 0 {
        Ok(())
    } else {
        Err(Error::from_raw_os_error(code as i32))
    }
}

fn valid_path(path: &str) -> Result<()> {
    if path.trim_matches('\\').contains('\\') {
        Ok(())
    } else {
        Err(Error::new(
            ErrorKind::InvalidInput,
            "registry path must be at least two levels deep",
        ))
    }
}

fn create(root: Root, path: &str) -> Result<Key> {
    valid_path(path)?;
    let mut key: HKEY = null_mut();
    let code = unsafe {
        RegCreateKeyExW(
            root.hkey(),
            wide(path).as_ptr(),
            0,
            null(),
            REG_OPTION_NON_VOLATILE,
            KEY_WRITE,
            null(),
            &mut key,
            null_mut(),
        )
    };
    check(code)?;
    Ok(Key(key))
}

pub fn set_string(root: Root, path: &str, name: &str, value: &str) -> Result<()> {
    let key = create(root, path)?;
    let data = wide(value);
    let code = unsafe {
        RegSetValueExW(
            key.0,
            wide(name).as_ptr(),
            0,
            REG_SZ,
            data.as_ptr().cast(),
            (data.len() * 2) as u32,
        )
    };
    check(code)
}

pub fn set_dword(root: Root, path: &str, name: &str, value: u32) -> Result<()> {
    let key = create(root, path)?;
    let code = unsafe {
        RegSetValueExW(
            key.0,
            wide(name).as_ptr(),
            0,
            REG_DWORD,
            (&value as *const u32).cast(),
            4,
        )
    };
    check(code)
}

pub fn string(root: Root, path: &str, name: &str) -> Option<String> {
    let mut key: HKEY = null_mut();
    let code = unsafe { RegOpenKeyExW(root.hkey(), wide(path).as_ptr(), 0, KEY_READ, &mut key) };
    if code != 0 {
        return None;
    }
    let key = Key(key);
    let name = wide(name);
    let mut size = 0u32;
    let mut kind = 0u32;
    let probe = unsafe {
        RegQueryValueExW(
            key.0,
            name.as_ptr(),
            null(),
            &mut kind,
            null_mut(),
            &mut size,
        )
    };
    if probe != 0 || kind != REG_SZ || size == 0 {
        return None;
    }
    let mut buf = vec![0u16; size as usize / 2 + 1];
    let mut size = (buf.len() * 2) as u32;
    let read = unsafe {
        RegQueryValueExW(
            key.0,
            name.as_ptr(),
            null(),
            &mut kind,
            buf.as_mut_ptr().cast(),
            &mut size,
        )
    };
    if read != 0 {
        return None;
    }
    let len = (size as usize / 2).min(buf.len());
    Some(
        String::from_utf16_lossy(&buf[..len])
            .trim_end_matches('\0')
            .to_string(),
    )
}

pub fn dword(root: Root, path: &str, name: &str) -> Option<u32> {
    let mut key: HKEY = null_mut();
    if unsafe { RegOpenKeyExW(root.hkey(), wide(path).as_ptr(), 0, KEY_READ, &mut key) } != 0 {
        return None;
    }
    let key = Key(key);
    let mut value = 0u32;
    let mut size = std::mem::size_of_val(&value) as u32;
    let mut kind = 0u32;
    let code = unsafe {
        RegQueryValueExW(
            key.0,
            wide(name).as_ptr(),
            null(),
            &mut kind,
            (&mut value as *mut u32).cast(),
            &mut size,
        )
    };
    (code == 0 && kind == REG_DWORD && size == std::mem::size_of_val(&value) as u32)
        .then_some(value)
}

pub fn delete_value(root: Root, path: &str, name: &str) -> Result<()> {
    valid_path(path)?;
    let mut key: HKEY = null_mut();
    let code =
        unsafe { RegOpenKeyExW(root.hkey(), wide(path).as_ptr(), 0, KEY_SET_VALUE, &mut key) };
    if code == ERROR_FILE_NOT_FOUND {
        return Ok(());
    }
    check(code)?;
    let key = Key(key);
    let code = unsafe { RegDeleteValueW(key.0, wide(name).as_ptr()) };
    if code == ERROR_FILE_NOT_FOUND {
        return Ok(());
    }
    check(code)
}

pub fn delete_tree(root: Root, path: &str) -> Result<()> {
    valid_path(path)?;
    let code = unsafe { RegDeleteTreeW(root.hkey(), wide(path).as_ptr()) };
    if code == ERROR_FILE_NOT_FOUND {
        return Ok(());
    }
    check(code)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch() -> String {
        format!(r"Software\NulloraTest\{}", std::process::id())
    }

    #[test]
    fn values_round_trip_and_the_tree_is_removed() {
        let path = scratch();
        set_string(Root::User, &path, "DisplayName", "Nullora тест").unwrap();
        set_dword(Root::User, &path, "NoModify", 1).unwrap();
        assert_eq!(
            string(Root::User, &path, "DisplayName").as_deref(),
            Some("Nullora тест")
        );
        assert_eq!(string(Root::User, &path, "NoModify"), None);
        set_string(Root::User, &path, "Other", "Keep").unwrap();
        delete_value(Root::User, &path, "DisplayName").unwrap();
        delete_value(Root::User, &path, "DisplayName").unwrap();
        assert_eq!(string(Root::User, &path, "DisplayName"), None);
        assert_eq!(string(Root::User, &path, "Other").as_deref(), Some("Keep"));
        delete_tree(Root::User, &path).unwrap();
        assert_eq!(string(Root::User, &path, "DisplayName"), None);
        delete_tree(Root::User, &path).unwrap();
        delete_tree(Root::User, r"Software\NulloraTest").unwrap();
    }

    #[test]
    fn shallow_paths_are_refused() {
        assert!(set_string(Root::User, "Software", "a", "b").is_err());
        assert!(delete_tree(Root::User, "").is_err());
        assert!(delete_tree(Root::Machine, "SOFTWARE").is_err());
    }
}
