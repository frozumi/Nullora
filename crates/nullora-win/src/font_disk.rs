use std::fs::File;
use std::os::windows::io::AsRawHandle;
use windows_sys::Win32::Storage::FileSystem::{
    GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_REPARSE_POINT,
};

// Check the already-open handle, not a second path. A cache entry hardlinked
// outside the app directory must never be treated as our own font bytes.
pub fn ordinary_single_link(file: &File) -> bool {
    let mut information: BY_HANDLE_FILE_INFORMATION = unsafe { std::mem::zeroed() };
    (unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut information) }) != 0
        && information.nNumberOfLinks == 1
        && information.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT == 0
}
