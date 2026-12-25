//! User-bound DPAPI and explicit bounded Unicode clipboard import. No content logs.
use std::io;
use std::ptr::{null, null_mut};
use windows_sys::Win32::Foundation::LocalFree;
use windows_sys::Win32::Security::Cryptography::{
    BCryptGenRandom, CryptProtectData, CryptUnprotectData, BCRYPT_USE_SYSTEM_PREFERRED_RNG,
    CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
};
use windows_sys::Win32::System::DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard};
use windows_sys::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};

const MAX_BLOB: usize = 2 * 1024 * 1024;
const CF_UNICODETEXT: u32 = 13;
// Context only, not a password. Prevent interpreting unrelated DPAPI blobs as this vault.
const PURPOSE: &[u8] = b"Nullora local connection catalog v1";

pub fn erase(bytes: &mut [u8]) {
    for b in bytes {
        unsafe { std::ptr::write_volatile(b, 0) };
    }
    std::sync::atomic::compiler_fence(std::sync::atomic::Ordering::SeqCst);
}
fn blob(input: &[u8]) -> CRYPT_INTEGER_BLOB {
    CRYPT_INTEGER_BLOB {
        cbData: input.len() as u32,
        pbData: input.as_ptr().cast_mut(),
    }
}
fn transform(input: &[u8], protect: bool) -> io::Result<Vec<u8>> {
    if input.is_empty() || input.len() > MAX_BLOB {
        return Err(io::Error::other("invalid vault data"));
    }
    let input = blob(input);
    let entropy = blob(PURPOSE);
    let mut output = CRYPT_INTEGER_BLOB::default();
    let ok = unsafe {
        if protect {
            CryptProtectData(
                &input,
                null(),
                &entropy,
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        } else {
            CryptUnprotectData(
                &input,
                null_mut(),
                &entropy,
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        }
    };
    if ok == 0 || output.pbData.is_null() || output.cbData == 0 {
        if !output.pbData.is_null() {
            unsafe {
                LocalFree(output.pbData.cast());
            }
        }
        return Err(io::Error::other("vault unavailable"));
    }
    let len = output.cbData as usize;
    let data = unsafe { std::slice::from_raw_parts_mut(output.pbData, len) };
    let copy = (len <= MAX_BLOB).then(|| data.to_vec());
    if !protect {
        erase(data);
    }
    unsafe {
        LocalFree(output.pbData.cast());
    }
    copy.ok_or_else(|| io::Error::other("vault exceeds limit"))
}
pub fn protect_user(input: &[u8]) -> io::Result<Vec<u8>> {
    transform(input, true)
}
pub fn unprotect_user(input: &[u8]) -> io::Result<Vec<u8>> {
    transform(input, false)
}
pub fn random_id() -> io::Result<String> {
    let mut bytes = [0u8; 16];
    if unsafe {
        BCryptGenRandom(
            null_mut(),
            bytes.as_mut_ptr(),
            bytes.len() as u32,
            BCRYPT_USE_SYSTEM_PREFERRED_RNG,
        )
    } != 0
    {
        return Err(io::Error::other("random unavailable"));
    }
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

/// Only call after a user's explicit import action. Never inspect other formats,
/// clipboard history, existing files, or web content. Does not change clipboard.
pub fn clipboard_unicode(max_units: usize) -> io::Result<String> {
    struct Clip;
    impl Drop for Clip {
        fn drop(&mut self) {
            unsafe {
                CloseClipboard();
            }
        }
    }
    if unsafe { OpenClipboard(null_mut()) } == 0 {
        return Err(io::Error::other("clipboard unavailable"));
    }
    let _guard = Clip;
    let handle = unsafe { GetClipboardData(CF_UNICODETEXT) };
    if handle.is_null() {
        return Err(io::Error::other("clipboard text unavailable"));
    }
    let size = unsafe { GlobalSize(handle) };
    if size == 0 || size % 2 != 0 || size > max_units.saturating_add(1).saturating_mul(2) {
        return Err(io::Error::other("clipboard input exceeds limit"));
    }
    struct Lock(windows_sys::Win32::Foundation::HGLOBAL);
    impl Drop for Lock {
        fn drop(&mut self) {
            unsafe {
                GlobalUnlock(self.0);
            }
        }
    }
    let p = unsafe { GlobalLock(handle) };
    if p.is_null() {
        return Err(io::Error::other("clipboard text unavailable"));
    }
    let _locked = Lock(handle);
    let units = unsafe { std::slice::from_raw_parts(p.cast::<u16>(), size / 2) };
    let end = units
        .iter()
        .position(|u| *u == 0)
        .ok_or_else(|| io::Error::other("clipboard text unavailable"))?;
    String::from_utf16(&units[..end]).map_err(|_| io::Error::other("clipboard text unavailable"))
}

#[cfg(test)]
mod tests {
    #[test]
    fn user_bound_ciphertext_roundtrip_synthetic_only() {
        let fixture = b"non-secret test fixture";
        let encrypted = super::protect_user(fixture).unwrap();
        assert_ne!(encrypted, fixture);
        assert_eq!(super::unprotect_user(&encrypted).unwrap(), fixture);
        let mut bad = encrypted;
        bad[20] ^= 1;
        assert!(super::unprotect_user(&bad).is_err());
    }
    #[test]
    fn identifiers_are_random_and_opaque() {
        let a = super::random_id().unwrap();
        assert_eq!(a.len(), 32);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(a, super::random_id().unwrap());
    }
}
