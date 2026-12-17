use std::ffi::OsString;
use std::io::{self, ErrorKind};
use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::path::{Path, PathBuf};
use std::ptr::{null, null_mut};
use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, MAX_PATH, WAIT_OBJECT_0};
use windows_sys::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
use windows_sys::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject, INFINITE};
use windows_sys::Win32::UI::Shell::{
    SHGetFolderPathW, ShellExecuteExW, ShellExecuteW, CSIDL_PROGRAM_FILES, SEE_MASK_FLAG_NO_UI,
    SEE_MASK_NOASYNC, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{SW_HIDE, SW_SHOWNORMAL};

struct ChildHandle(HANDLE);

pub const APP_USER_MODEL_ID: &str = "org.nullora.desktop";

pub fn open_https(url: &str) -> io::Result<()> {
    crate::http::parse_https(url)
        .ok_or_else(|| io::Error::new(ErrorKind::InvalidInput, "expected HTTPS"))?;
    let file: Vec<u16> = url.encode_utf16().chain(Some(0)).collect();
    let verb: Vec<u16> = "open".encode_utf16().chain(Some(0)).collect();
    let result = unsafe {
        ShellExecuteW(
            null_mut(),
            verb.as_ptr(),
            file.as_ptr(),
            null(),
            null(),
            SW_SHOWNORMAL,
        )
    };
    if result as isize > 32 {
        Ok(())
    } else {
        Err(io::Error::other(format!(
            "could not open web page ({})",
            result as isize
        )))
    }
}

impl Drop for ChildHandle {
    fn drop(&mut self) {
        unsafe { CloseHandle(self.0) };
    }
}

pub fn program_files() -> io::Result<PathBuf> {
    let mut buffer = [0; MAX_PATH as usize];
    let status = unsafe {
        SHGetFolderPathW(
            null_mut(),
            CSIDL_PROGRAM_FILES as i32,
            null_mut(),
            0,
            buffer.as_mut_ptr(),
        )
    };
    let end = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
    if status < 0 || end == 0 {
        return Err(io::Error::other("could not locate Program Files"));
    }
    Ok(PathBuf::from(OsString::from_wide(&buffer[..end])))
}

pub fn elevated_status(exe: &Path, arguments: &str) -> io::Result<u32> {
    let parent = exe
        .parent()
        .ok_or_else(|| io::Error::other("missing recovery directory"))?;
    let directory: Vec<u16> = parent.as_os_str().encode_wide().chain(Some(0)).collect();
    let file: Vec<u16> = exe.as_os_str().encode_wide().chain(Some(0)).collect();
    let verb: Vec<u16> = "runas".encode_utf16().chain(Some(0)).collect();
    let parameters: Vec<u16> = arguments.encode_utf16().chain(Some(0)).collect();
    let mut launch = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_FLAG_NO_UI | SEE_MASK_NOASYNC,
        lpFile: file.as_ptr(),
        lpVerb: verb.as_ptr(),
        lpParameters: parameters.as_ptr(),
        lpDirectory: directory.as_ptr(),
        nShow: SW_HIDE,
        ..Default::default()
    };
    let initialized = unsafe { CoInitializeEx(null(), COINIT_APARTMENTTHREADED as u32) } >= 0;
    let opened = unsafe { ShellExecuteExW(&mut launch) } != 0;
    let error = io::Error::last_os_error();
    if initialized {
        unsafe { CoUninitialize() };
    }
    if !opened {
        return Err(error);
    }
    if launch.hProcess.is_null() {
        return Err(io::Error::new(
            ErrorKind::NotFound,
            "missing recovery process",
        ));
    }
    let child = ChildHandle(launch.hProcess);
    if unsafe { WaitForSingleObject(child.0, INFINITE) } != WAIT_OBJECT_0 {
        return Err(io::Error::last_os_error());
    }
    let mut code = 0;
    if unsafe { GetExitCodeProcess(child.0, &mut code) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(code)
}
