// Dedicated, manually requested pinned font fetch. Deliberately separate from
// http.rs: never reuse or alter Nullora's protected route-verification client.
use std::ffi::c_void;
use std::ptr::{null, null_mut};
use std::time::{Duration, Instant};
use windows_sys::Win32::Networking::WinHttp::{
    WinHttpCloseHandle, WinHttpConnect, WinHttpOpen, WinHttpOpenRequest, WinHttpQueryHeaders,
    WinHttpReadData, WinHttpReceiveResponse, WinHttpSendRequest, WinHttpSetOption,
    WinHttpSetTimeouts, ERROR_WINHTTP_HEADER_NOT_FOUND, ERROR_WINHTTP_TIMEOUT,
    WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_AUTOLOGON_SECURITY_LEVEL_HIGH,
    WINHTTP_DISABLE_AUTHENTICATION, WINHTTP_DISABLE_COOKIES, WINHTTP_DISABLE_KEEP_ALIVE,
    WINHTTP_DISABLE_REDIRECTS, WINHTTP_FLAG_ESCAPE_DISABLE, WINHTTP_FLAG_SECURE,
    WINHTTP_OPTION_AUTOLOGON_POLICY, WINHTTP_OPTION_CONNECT_RETRIES,
    WINHTTP_OPTION_DISABLE_FEATURE, WINHTTP_QUERY_CONTENT_LENGTH, WINHTTP_QUERY_FLAG_NUMBER,
    WINHTTP_QUERY_STATUS_CODE,
};

const HOST: &str = "raw.githubusercontent.com";
const PREFIX: &str = "/google/fonts/99c71a05dd6b9e1224bd42d3ecef52ad91f72f65/ofl/";
const MAX_BYTES: usize = 1024 * 1024;
const PHASE_TIMEOUT: Duration = Duration::from_secs(4);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FetchError {
    Invalid,
    Unreachable,
    Timeout,
    HttpError,
    TooLarge,
    SizeMismatch,
}
pub fn is_pinned_request(path: &str, expected: usize) -> bool {
    path.strip_prefix(PREFIX).is_some_and(|suffix| {
        matches!(
            (suffix, expected),
            ("ibmplexsans/IBMPlexSans%5Bwdth%2Cwght%5D.ttf", 537244)
                | (
                    "nunitosans/NunitoSans%5BYTLC%2Copsz%2Cwdth%2Cwght%5D.ttf",
                    571240
                )
                | ("montserrat/Montserrat%5Bwght%5D.ttf", 744936)
                | ("literata/Literata%5Bopsz%2Cwght%5D.ttf", 955132)
                | ("jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf", 187208)
        )
    })
}
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}
struct Handle(*mut c_void);
impl Drop for Handle {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe { WinHttpCloseHandle(self.0) };
        }
    }
}
fn error() -> FetchError {
    if std::io::Error::last_os_error().raw_os_error() == Some(ERROR_WINHTTP_TIMEOUT as i32) {
        FetchError::Timeout
    } else {
        FetchError::Unreachable
    }
}
fn remaining(deadline: Instant) -> Result<i32, FetchError> {
    let left = deadline
        .checked_duration_since(Instant::now())
        .ok_or(FetchError::Timeout)?;
    if left.is_zero() {
        return Err(FetchError::Timeout);
    }
    Ok(left.min(PHASE_TIMEOUT).as_millis().max(1) as i32)
}
fn timeouts(handle: &Handle, deadline: Instant) -> Result<(), FetchError> {
    let ms = remaining(deadline)?;
    if unsafe { WinHttpSetTimeouts(handle.0, ms, ms, ms, ms) } == 0 {
        return Err(error());
    }
    Ok(())
}
fn option(handle: &Handle, name: u32, value: u32) -> Result<(), FetchError> {
    if unsafe {
        WinHttpSetOption(
            handle.0,
            name,
            (&value as *const u32).cast(),
            std::mem::size_of::<u32>() as u32,
        )
    } == 0
    {
        return Err(error());
    }
    Ok(())
}
fn number_header(handle: &Handle, query: u32) -> Result<Option<u32>, FetchError> {
    let mut value = 0u32;
    let mut len = std::mem::size_of::<u32>() as u32;
    if unsafe {
        WinHttpQueryHeaders(
            handle.0,
            query | WINHTTP_QUERY_FLAG_NUMBER,
            null(),
            (&mut value as *mut u32).cast(),
            &mut len,
            null_mut(),
        )
    } == 0
    {
        if std::io::Error::last_os_error().raw_os_error()
            == Some(ERROR_WINHTTP_HEADER_NOT_FOUND as i32)
        {
            return Ok(None);
        }
        return Err(error());
    }
    if len != std::mem::size_of::<u32>() as u32 {
        return Err(FetchError::SizeMismatch);
    }
    Ok(Some(value))
}

/// Only one known immutable HTTPS path, through the OS/per-user proxy
/// configuration. No alternate direct connection, cookies, credentials,
/// redirects, user headers, compression, or retry chosen by the application.
/// Finite per-phase timeouts plus an absolute deadline checked at each stage.
pub fn get_font(path: &str, expected: usize, deadline: Instant) -> Result<Vec<u8>, FetchError> {
    if !is_pinned_request(path, expected) {
        return Err(FetchError::Invalid);
    }
    remaining(deadline)?;
    let agent = wide("Nullora-Fonts/1");
    let host = wide(HOST);
    let path = wide(path);
    let get = wide("GET");
    let headers =
        wide("Accept: font/ttf, application/octet-stream\r\nAccept-Encoding: identity\r\n");
    unsafe {
        let session = Handle(WinHttpOpen(
            agent.as_ptr(),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            null(),
            null(),
            0,
        ));
        if session.0.is_null() {
            return Err(error());
        }
        timeouts(&session, deadline)?;
        option(&session, WINHTTP_OPTION_CONNECT_RETRIES, 1)?;
        let connection = Handle(WinHttpConnect(session.0, host.as_ptr(), 443, 0));
        if connection.0.is_null() {
            return Err(error());
        }
        let request = Handle(WinHttpOpenRequest(
            connection.0,
            get.as_ptr(),
            path.as_ptr(),
            null(),
            null(),
            null(),
            WINHTTP_FLAG_SECURE | WINHTTP_FLAG_ESCAPE_DISABLE,
        ));
        if request.0.is_null() {
            return Err(error());
        }
        option(
            &request,
            WINHTTP_OPTION_DISABLE_FEATURE,
            WINHTTP_DISABLE_AUTHENTICATION
                | WINHTTP_DISABLE_COOKIES
                | WINHTTP_DISABLE_REDIRECTS
                | WINHTTP_DISABLE_KEEP_ALIVE,
        )?;
        option(
            &request,
            WINHTTP_OPTION_AUTOLOGON_POLICY,
            WINHTTP_AUTOLOGON_SECURITY_LEVEL_HIGH,
        )?;
        timeouts(&request, deadline)?;
        if WinHttpSendRequest(
            request.0,
            headers.as_ptr(),
            (headers.len() - 1) as u32,
            null(),
            0,
            0,
            0,
        ) == 0
        {
            return Err(error());
        }
        timeouts(&request, deadline)?;
        if WinHttpReceiveResponse(request.0, null_mut()) == 0 {
            return Err(error());
        }
        remaining(deadline)?;
        if number_header(&request, WINHTTP_QUERY_STATUS_CODE)? != Some(200) {
            return Err(FetchError::HttpError);
        }
        if let Some(len) = number_header(&request, WINHTTP_QUERY_CONTENT_LENGTH)? {
            if len as usize > MAX_BYTES {
                return Err(FetchError::TooLarge);
            }
            if len as usize != expected {
                return Err(FetchError::SizeMismatch);
            }
        }
        let mut bytes = Vec::with_capacity(expected);
        let mut chunk = [0u8; 8192];
        loop {
            timeouts(&request, deadline)?;
            // Read no more than one extra byte beyond the exact expected size.
            // Avoid an unbounded allocation even if Content-Length is absent.
            let amount = chunk.len().min(expected + 1 - bytes.len());
            let mut read = 0u32;
            if WinHttpReadData(
                request.0,
                chunk.as_mut_ptr().cast(),
                amount as u32,
                &mut read,
            ) == 0
            {
                return Err(error());
            }
            remaining(deadline)?;
            if read == 0 {
                break;
            }
            if read as usize > amount || bytes.len() + read as usize > MAX_BYTES {
                return Err(FetchError::TooLarge);
            }
            if bytes.len() + read as usize > expected {
                return Err(FetchError::SizeMismatch);
            }
            bytes.extend_from_slice(&chunk[..read as usize]);
        }
        if bytes.len() != expected {
            return Err(FetchError::SizeMismatch);
        }
        Ok(bytes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn no_arbitrary_path_or_oversized_font() {
        let path = format!("{PREFIX}jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf");
        assert!(is_pinned_request(&path, 187208));
        assert!(!is_pinned_request(&path, 187207));
        assert!(!is_pinned_request(&(path.clone() + "?x=1"), 187208));
        assert!(!is_pinned_request(
            "https://example.invalid/font.ttf",
            187208
        ));
        assert!(!is_pinned_request(&path, MAX_BYTES + 1));
        assert!(!is_pinned_request(&format!("{PREFIX}../other.ttf"), 100));
    }
}
