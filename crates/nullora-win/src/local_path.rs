use windows_sys::Win32::Storage::FileSystem::{GetDriveTypeW, QueryDosDeviceW};

/// Inspect only the local DOS-device mapping before asking for the drive type.
/// A SUBST path, mapped network drive, removable drive or unknown topology
/// will not be used by the metadata-only path probe.
pub fn fixed_local_drive(root: &str) -> Option<bool> {
    let b = root.as_bytes();
    if b.len() != 3 || !b[0].is_ascii_alphabetic() || b[1] != b':' || b[2] != b'\\' {
        return Some(false);
    }
    let device: Vec<u16> = root[..2].encode_utf16().chain(Some(0)).collect();
    let mut mapping = [0u16; 1024];
    let length =
        unsafe { QueryDosDeviceW(device.as_ptr(), mapping.as_mut_ptr(), mapping.len() as u32) };
    if length == 0 {
        return None;
    }
    let text = String::from_utf16_lossy(
        &mapping[..mapping
            .iter()
            .position(|&n| n == 0)
            .unwrap_or(mapping.len())],
    )
    .to_ascii_lowercase();
    let Some(volume) = text.strip_prefix(r"\device\harddiskvolume") else {
        return Some(false);
    };
    if volume.is_empty() || !volume.bytes().all(|n| n.is_ascii_digit()) {
        return Some(false);
    }
    let wide: Vec<u16> = root.encode_utf16().chain(Some(0)).collect();
    // Windows GetDriveType: 0=unknown, 1=no root directory, 3=fixed.
    match unsafe { GetDriveTypeW(wide.as_ptr()) } {
        0 | 1 => None,
        3 => Some(true),
        _ => Some(false),
    }
}
