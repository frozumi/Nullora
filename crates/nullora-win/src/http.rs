use std::ffi::c_void;
use std::ptr::{null, null_mut};
use std::time::Duration;
use windows_sys::Win32::Networking::WinHttp::{
    WinHttpCloseHandle, WinHttpConnect, WinHttpOpen, WinHttpOpenRequest, WinHttpQueryHeaders,
    WinHttpReadData, WinHttpReceiveResponse, WinHttpSendRequest, WinHttpSetOption,
    WinHttpSetTimeouts, WINHTTP_ACCESS_TYPE_NO_PROXY, WINHTTP_DISABLE_AUTHENTICATION,
    WINHTTP_DISABLE_COOKIES, WINHTTP_DISABLE_REDIRECTS, WINHTTP_FLAG_SECURE,
    WINHTTP_OPTION_DISABLE_FEATURE, WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_QUERY_STATUS_CODE,
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Target {
    pub host: String,
    pub port: u16,
    pub path: String,
}

pub fn parse_https(url: &str) -> Option<Target> {
    let rest = url.strip_prefix("https://")?;
    if rest.contains('#') {
        return None;
    }
    let (authority, path) = match rest.find(['/', '?']) {
        Some(i) => (&rest[..i], &rest[i..]),
        None => (rest, "/"),
    };
    let (host, port) = if let Some(address) = authority.strip_prefix('[') {
        let (host, port) = address.split_once(']')?;
        host.parse::<std::net::Ipv6Addr>().ok()?;
        (
            host,
            if port.is_empty() {
                443
            } else {
                port.strip_prefix(':')?.parse().ok()?
            },
        )
    } else {
        let (host, port) = match authority.rsplit_once(':') {
            Some((host, port)) => (host, port.parse().ok()?),
            None => (authority, 443),
        };
        if !host
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'.' | b'-'))
        {
            return None;
        }
        (host, port)
    };
    (!host.is_empty() && port != 0 && !path.chars().any(char::is_control)).then(|| Target {
        host: host.to_string(),
        port,
        path: if path.starts_with('?') {
            format!("/{path}")
        } else {
            path.to_string()
        },
    })
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

struct H(*mut c_void);

impl Drop for H {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe { WinHttpCloseHandle(self.0) };
        }
    }
}

fn last_error(step: &str) -> String {
    format!("{step}: {}", std::io::Error::last_os_error())
}

fn get(
    url: &str,
    timeout: Duration,
    headers: &str,
    body_limit: usize,
) -> Result<(u16, Vec<u8>), String> {
    let t = parse_https(url).ok_or_else(|| format!("not an https URL: {url}"))?;
    let ms = i32::try_from(timeout.as_millis()).unwrap_or(i32::MAX);
    let agent = wide("Nullora-check/1");
    let host = wide(&t.host);
    let path = wide(&t.path);
    let verb = wide("GET");
    let headers_wide = wide(headers);
    let header_ptr = if headers.is_empty() {
        null()
    } else {
        headers_wide.as_ptr()
    };
    unsafe {
        let session = H(WinHttpOpen(
            agent.as_ptr(),
            WINHTTP_ACCESS_TYPE_NO_PROXY,
            null(),
            null(),
            0,
        ));
        if session.0.is_null() {
            return Err(last_error("open"));
        }
        WinHttpSetTimeouts(session.0, ms, ms, ms, ms);
        let conn = H(WinHttpConnect(session.0, host.as_ptr(), t.port, 0));
        if conn.0.is_null() {
            return Err(last_error("connect"));
        }
        let req = H(WinHttpOpenRequest(
            conn.0,
            verb.as_ptr(),
            path.as_ptr(),
            null(),
            null(),
            null(),
            WINHTTP_FLAG_SECURE,
        ));
        if req.0.is_null() {
            return Err(last_error("request"));
        }
        let features =
            WINHTTP_DISABLE_COOKIES | WINHTTP_DISABLE_REDIRECTS | WINHTTP_DISABLE_AUTHENTICATION;
        if WinHttpSetOption(
            req.0,
            WINHTTP_OPTION_DISABLE_FEATURE,
            (&features as *const u32).cast(),
            std::mem::size_of_val(&features) as u32,
        ) == 0
        {
            return Err(last_error("request options"));
        }
        if WinHttpSendRequest(
            req.0,
            header_ptr,
            (headers_wide.len() - 1) as u32,
            null(),
            0,
            0,
            0,
        ) == 0
        {
            return Err(last_error("send"));
        }
        if WinHttpReceiveResponse(req.0, null_mut()) == 0 {
            return Err(last_error("receive"));
        }
        let mut code = 0u32;
        let mut len = std::mem::size_of::<u32>() as u32;
        if WinHttpQueryHeaders(
            req.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            null(),
            &mut code as *mut u32 as *mut c_void,
            &mut len,
            null_mut(),
        ) == 0
        {
            return Err(last_error("status"));
        }
        let status = u16::try_from(code).map_err(|_| format!("bad status {code}"))?;
        let mut body = Vec::new();
        if status == 200 && body_limit > 0 {
            let mut chunk = [0u8; 8192];
            loop {
                let mut read = 0;
                if WinHttpReadData(
                    req.0,
                    chunk.as_mut_ptr().cast(),
                    chunk.len() as u32,
                    &mut read,
                ) == 0
                {
                    return Err(last_error("read"));
                }
                if read == 0 {
                    break;
                }
                if body.len() + read as usize > body_limit {
                    return Err("response is too large".into());
                }
                body.extend_from_slice(&chunk[..read as usize]);
            }
        }
        Ok((status, body))
    }
}

pub fn get_status(url: &str, timeout: Duration) -> Result<u16, String> {
    get(url, timeout, "", 0).map(|(status, _)| status)
}

pub fn get_json(url: &str, timeout: Duration, headers: &str) -> Result<(u16, Vec<u8>), String> {
    get(url, timeout, headers, 256 * 1024)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_only_https() {
        assert_eq!(
            parse_https("https://api.ipify.org"),
            Some(Target {
                host: "api.ipify.org".into(),
                port: 443,
                path: "/".into()
            })
        );
        let t = parse_https("https://vds.example:8443/ip?x=1").unwrap();
        assert_eq!(
            (t.host.as_str(), t.port, t.path.as_str()),
            ("vds.example", 8443, "/ip?x=1")
        );
        assert!(parse_https("http://a.b").is_none());
        assert!(parse_https("https://").is_none());
        assert!(parse_https("https://a b/").is_none());
        assert!(parse_https("https://a.b:99999/").is_none());
        assert!(parse_https("https://a.b:0/").is_none());
        assert!(parse_https("https://a.b/#part").is_none());
        assert!(parse_https("https://user@a.b").is_none());
        assert_eq!(parse_https("https://[::1]:8443?test").unwrap().host, "::1");
        assert_eq!(
            parse_https("https://[::1]:8443?test").unwrap().path,
            "/?test"
        );
    }
}
