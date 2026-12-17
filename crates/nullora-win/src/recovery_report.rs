use crate::identity::{self, SecurityDescriptor};
use std::io::{self, Error, ErrorKind};
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::ptr::null_mut;
use windows_sys::Win32::Foundation::{GetLastError, ERROR_ALREADY_EXISTS, INVALID_HANDLE_VALUE};
use windows_sys::Win32::Security::Authorization::{GetSecurityInfo, SE_KERNEL_OBJECT};
use windows_sys::Win32::Security::Cryptography::{
    BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG,
};
use windows_sys::Win32::Security::{OWNER_SECURITY_INFORMATION, SECURITY_ATTRIBUTES};
use windows_sys::Win32::Storage::FileSystem::READ_CONTROL;
use windows_sys::Win32::System::Memory::{
    CreateFileMappingW, MapViewOfFile, OpenFileMappingW, UnmapViewOfFile, FILE_MAP, FILE_MAP_READ,
    FILE_MAP_WRITE, MEMORY_MAPPED_VIEW_ADDRESS, PAGE_READWRITE,
};

const CAPACITY: usize = 256 * 1024;
const HEADER: usize = std::mem::size_of::<u32>();

pub fn valid_token(token: &str) -> bool {
    token.len() == 32 && token.bytes().all(|byte| byte.is_ascii_hexdigit())
}

fn name(token: &str) -> Vec<u16> {
    format!(r"Local\NulloraRecovery.{token}")
        .encode_utf16()
        .chain(Some(0))
        .collect()
}

struct View(MEMORY_MAPPED_VIEW_ADDRESS);

impl View {
    fn open(handle: &OwnedHandle, access: FILE_MAP) -> io::Result<Self> {
        let view = unsafe { MapViewOfFile(handle.as_raw_handle(), access, 0, 0, CAPACITY) };
        if view.Value.is_null() {
            return Err(Error::last_os_error());
        }
        Ok(Self(view))
    }
}

impl Drop for View {
    fn drop(&mut self) {
        unsafe { UnmapViewOfFile(self.0) };
    }
}

pub struct Report {
    handle: OwnedHandle,
    token: String,
}

impl Report {
    pub fn create() -> io::Result<Self> {
        let mut nonce = [0u8; 16];
        let status = unsafe {
            BCryptGenRandom(
                null_mut(),
                nonce.as_mut_ptr(),
                nonce.len() as u32,
                BCRYPT_USE_SYSTEM_PREFERRED_RNG,
            )
        };
        if status != 0 {
            return Err(Error::other("could not create a recovery report name"));
        }
        let token = format!("{:032x}", u128::from_le_bytes(nonce));
        let owner = identity::current_sid()?;
        let acl = identity::security_descriptor(&format!(
            "O:{owner}D:P(A;;GA;;;{owner})(A;;GA;;;BA)(A;;GA;;;SY)"
        ))?;
        let attributes = SECURITY_ATTRIBUTES {
            nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
            lpSecurityDescriptor: acl.0,
            bInheritHandle: 0,
        };
        let handle = unsafe {
            CreateFileMappingW(
                INVALID_HANDLE_VALUE,
                &attributes,
                PAGE_READWRITE,
                0,
                CAPACITY as u32,
                name(&token).as_ptr(),
            )
        };
        let last = unsafe { GetLastError() };
        if handle.is_null() {
            return Err(Error::from_raw_os_error(last as i32));
        }
        let handle = unsafe { OwnedHandle::from_raw_handle(handle) };
        if last == ERROR_ALREADY_EXISTS {
            return Err(Error::from_raw_os_error(last as i32));
        }
        Ok(Self { handle, token })
    }

    pub fn token(&self) -> &str {
        &self.token
    }

    pub fn read(&self) -> io::Result<Option<Vec<u8>>> {
        let view = View::open(&self.handle, FILE_MAP_READ)?;
        let ptr = view.0.Value.cast::<u8>();
        let len = unsafe { ptr.cast::<u32>().read_volatile() as usize };
        if len == 0 {
            return Ok(None);
        }
        if len > CAPACITY - HEADER {
            return Err(Error::new(
                ErrorKind::InvalidData,
                "invalid recovery report length",
            ));
        }
        let data = (0..len)
            .map(|offset| unsafe { ptr.add(HEADER + offset).read_volatile() })
            .collect();
        Ok(Some(data))
    }
}

fn check_owner(handle: &OwnedHandle) -> io::Result<()> {
    let mut owner = null_mut();
    let mut descriptor = null_mut();
    let code = unsafe {
        GetSecurityInfo(
            handle.as_raw_handle(),
            SE_KERNEL_OBJECT,
            OWNER_SECURITY_INFORMATION,
            &mut owner,
            null_mut(),
            null_mut(),
            null_mut(),
            &mut descriptor,
        )
    };
    if code != 0 {
        return Err(Error::from_raw_os_error(code as i32));
    }
    let _descriptor = SecurityDescriptor(descriptor);
    let owner = identity::sid_string(owner)?;
    if owner != identity::current_sid()?
        && identity::controller().as_deref() != Some(owner.as_str())
    {
        return Err(Error::new(
            ErrorKind::PermissionDenied,
            "unexpected recovery report recipient",
        ));
    }
    Ok(())
}

pub fn write(token: &str, data: &[u8]) -> io::Result<()> {
    if !valid_token(token) || data.is_empty() || data.len() > CAPACITY - HEADER {
        return Err(Error::new(
            ErrorKind::InvalidInput,
            "invalid recovery report",
        ));
    }
    let handle =
        unsafe { OpenFileMappingW(FILE_MAP_WRITE | READ_CONTROL, 0, name(token).as_ptr()) };
    if handle.is_null() {
        return Err(Error::last_os_error());
    }
    let handle = unsafe { OwnedHandle::from_raw_handle(handle) };
    check_owner(&handle)?;
    let view = View::open(&handle, FILE_MAP_WRITE)?;
    let ptr = view.0.Value.cast::<u8>();
    unsafe {
        std::ptr::copy_nonoverlapping(data.as_ptr(), ptr.add(HEADER), data.len());
        ptr.cast::<u32>().write_volatile(data.len() as u32);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn transfers_only_the_current_report_between_processes() {
        const DATA: &[u8] = br#"{"closed":2,"closedApps":{"fixture.exe":2}}"#;
        if let Ok(token) = std::env::var("NULLORA_TEST_RECOVERY_REPORT") {
            write(&token, DATA).unwrap();
            return;
        }

        let report = Report::create().unwrap();
        let other = Report::create().unwrap();
        assert_eq!(report.read().unwrap(), None);
        assert!(write("..\\unrelated", DATA).is_err());
        let child = std::process::Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "recovery_report::tests::transfers_only_the_current_report_between_processes",
            ])
            .env("NULLORA_TEST_RECOVERY_REPORT", report.token())
            .output()
            .unwrap();
        assert!(
            child.status.success(),
            "{}",
            String::from_utf8_lossy(&child.stdout)
        );
        assert_eq!(report.read().unwrap().as_deref(), Some(DATA));
        assert_eq!(other.read().unwrap(), None);
    }
}
