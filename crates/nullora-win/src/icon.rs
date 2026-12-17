use std::ptr::null_mut;
use windows_sys::Win32::Graphics::Gdi::{
    CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, BITMAP, BITMAPINFO,
    BITMAPINFOHEADER,
};
use windows_sys::Win32::UI::Shell::SHDefExtractIconW;
use windows_sys::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, HICON, ICONINFO};

pub struct Rgba {
    pub width: u32,
    pub height: u32,
    pub pixels: Vec<u8>,
}

pub fn extract(path: &str, size: u32) -> Option<Rgba> {
    let w: Vec<u16> = path.encode_utf16().chain(Some(0)).collect();
    let mut icon: HICON = null_mut();
    let hr = unsafe { SHDefExtractIconW(w.as_ptr(), 0, 0, &mut icon, null_mut(), size) };
    if hr != 0 || icon.is_null() {
        return None;
    }
    let out = unsafe { pixels(icon) };
    unsafe { DestroyIcon(icon) };
    out
}

unsafe fn pixels(icon: HICON) -> Option<Rgba> {
    let mut info: ICONINFO = std::mem::zeroed();
    if GetIconInfo(icon, &mut info) == 0 {
        return None;
    }
    let result = (|| {
        if info.hbmColor.is_null() {
            return None;
        }
        let mut bmp: BITMAP = std::mem::zeroed();
        if GetObjectW(
            info.hbmColor,
            std::mem::size_of::<BITMAP>() as i32,
            &mut bmp as *mut BITMAP as *mut _,
        ) == 0
        {
            return None;
        }
        let (width, height) = (bmp.bmWidth.max(0) as u32, bmp.bmHeight.max(0) as u32);
        if width == 0 || height == 0 || width > 512 || height > 512 {
            return None;
        }
        let mut bmi: BITMAPINFO = std::mem::zeroed();
        bmi.bmiHeader = BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width as i32,
            biHeight: -(height as i32),
            biPlanes: 1,
            biBitCount: 32,
            ..std::mem::zeroed()
        };
        let mut buf = vec![0u8; (width * height * 4) as usize];
        let dc = CreateCompatibleDC(null_mut());
        let lines = GetDIBits(
            dc,
            info.hbmColor,
            0,
            height,
            buf.as_mut_ptr() as *mut _,
            &mut bmi,
            0,
        );
        DeleteDC(dc);
        if lines == 0 {
            return None;
        }
        let opaque = buf.chunks(4).all(|p| p[3] == 0);
        for p in buf.chunks_mut(4) {
            p.swap(0, 2);
            if opaque {
                p[3] = 255;
            }
        }
        Some(Rgba {
            width,
            height,
            pixels: buf,
        })
    })();
    if !info.hbmColor.is_null() {
        DeleteObject(info.hbmColor);
    }
    if !info.hbmMask.is_null() {
        DeleteObject(info.hbmMask);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explorer_has_an_icon() {
        let windir = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        let icon = extract(&format!(r"{windir}\explorer.exe"), 48).expect("explorer icon");
        assert_eq!(icon.pixels.len() as u32, icon.width * icon.height * 4);
        assert!(icon.pixels.chunks(4).any(|p| p[3] > 0));
    }

    #[test]
    fn missing_file_gives_none() {
        assert!(extract(r"Z:\nope\none.exe", 48).is_none());
    }
}
