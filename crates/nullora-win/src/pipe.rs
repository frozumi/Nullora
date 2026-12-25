use crate::identity::{self, Peer, SecurityDescriptor};
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Write};
use std::os::windows::fs::OpenOptionsExt;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::ptr::{null, null_mut};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use windows_sys::Win32::Foundation::{
    ERROR_BROKEN_PIPE, ERROR_IO_PENDING, ERROR_PIPE_CONNECTED, HANDLE, INVALID_HANDLE_VALUE,
    WAIT_OBJECT_0, WAIT_TIMEOUT,
};
use windows_sys::Win32::Security::SECURITY_ATTRIBUTES;
use windows_sys::Win32::Storage::FileSystem::{
    ReadFile, WriteFile, FILE_FLAG_OVERLAPPED, FILE_GENERIC_READ, FILE_WRITE_DATA,
    SECURITY_IDENTIFICATION, SECURITY_SQOS_PRESENT,
};
use windows_sys::Win32::System::Pipes::{
    ConnectNamedPipe, CreateNamedPipeW, GetNamedPipeServerProcessId,
};
use windows_sys::Win32::System::Threading::{CreateEventW, WaitForSingleObject, INFINITE};
use windows_sys::Win32::System::IO::{CancelIoEx, GetOverlappedResult, OVERLAPPED};

pub const DEFAULT_SDDL: &str = "D:P(A;;GA;;;SY)(A;;GA;;;BA)(A;;GA;;;OW)";
pub const MAX_LINE: u64 = 300 * 1024;

const PIPE_ACCESS_DUPLEX: u32 = 3;
const FILE_FLAG_FIRST_PIPE_INSTANCE: u32 = 0x0008_0000;
const MAX_CLIENTS: usize = 16;
const RETRY_PAUSE: Duration = Duration::from_millis(200);
const PIPE_REJECT_REMOTE_CLIENTS: u32 = 8;
const PIPE_UNLIMITED_INSTANCES: u32 = 255;
const BUF: u32 = 64 * 1024;
const FRAME_TIMEOUT: Duration = Duration::from_secs(5);
const CLIENT_TIMEOUT: Duration = Duration::from_secs(24);

pub fn path(name: &str) -> String {
    format!(r"\\.\pipe\{name}")
}

pub fn control_acl(controller: Option<&str>) -> String {
    let mut acl = DEFAULT_SDDL.to_string();
    if let Some(sid) = controller.filter(|sid| identity::valid_sid(sid)) {
        acl.push_str(&format!(
            "(A;;0x{:x};;;{sid})",
            FILE_GENERIC_READ | FILE_WRITE_DATA
        ));
    }
    acl
}

static CLIENTS: AtomicUsize = AtomicUsize::new(0);

struct ClientSlot;

impl ClientSlot {
    fn take() -> Option<Self> {
        if CLIENTS.fetch_add(1, Ordering::SeqCst) < MAX_CLIENTS {
            return Some(Self);
        }
        CLIENTS.fetch_sub(1, Ordering::SeqCst);
        None
    }
}

impl Drop for ClientSlot {
    fn drop(&mut self) {
        CLIENTS.fetch_sub(1, Ordering::SeqCst);
    }
}

fn create_instance(name: &[u16], sd: &SecurityDescriptor, first: bool) -> std::io::Result<File> {
    let sa = SECURITY_ATTRIBUTES {
        nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
        lpSecurityDescriptor: sd.0,
        bInheritHandle: 0,
    };
    unsafe {
        let h = CreateNamedPipeW(
            name.as_ptr(),
            PIPE_ACCESS_DUPLEX
                | FILE_FLAG_OVERLAPPED
                | if first {
                    FILE_FLAG_FIRST_PIPE_INSTANCE
                } else {
                    0
                },
            PIPE_REJECT_REMOTE_CLIENTS,
            PIPE_UNLIMITED_INSTANCES,
            BUF,
            BUF,
            0,
            &sa,
        );
        if h == INVALID_HANDLE_VALUE {
            return Err(std::io::Error::last_os_error());
        }
        Ok(File::from_raw_handle(h))
    }
}

fn overlapped(
    pipe: HANDLE,
    deadline: Option<Instant>,
    start: impl FnOnce(*mut OVERLAPPED) -> i32,
) -> std::io::Result<u32> {
    let ms = match deadline {
        Some(deadline) => {
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return Err(std::io::ErrorKind::TimedOut.into());
            }
            u32::try_from(left.as_millis())
                .unwrap_or(INFINITE - 1)
                .max(1)
        }
        None => INFINITE,
    };
    // SAFETY: this operation owns both its event and OVERLAPPED storage until I/O completes.
    unsafe {
        let event = CreateEventW(null(), 1, 0, null());
        if event.is_null() {
            return Err(std::io::Error::last_os_error());
        }
        let _event = OwnedHandle::from_raw_handle(event);
        let mut operation = OVERLAPPED {
            hEvent: event,
            ..Default::default()
        };
        let mut transferred = 0;
        if start(&mut operation) == 0 {
            let error = std::io::Error::last_os_error();
            if error.raw_os_error() != Some(ERROR_IO_PENDING as i32) {
                return Err(error);
            }
            let wait = WaitForSingleObject(event, ms);
            if wait != WAIT_OBJECT_0 {
                let error = if wait == WAIT_TIMEOUT {
                    std::io::ErrorKind::TimedOut.into()
                } else {
                    std::io::Error::last_os_error()
                };
                CancelIoEx(pipe, &operation);
                GetOverlappedResult(pipe, &operation, &mut transferred, 1);
                return Err(error);
            }
        }
        if GetOverlappedResult(pipe, &operation, &mut transferred, 0) == 0 {
            return Err(std::io::Error::last_os_error());
        }
        Ok(transferred)
    }
}

fn connect(file: &File) -> std::io::Result<()> {
    let pipe = file.as_raw_handle();
    overlapped(pipe, None, |operation| unsafe {
        ConnectNamedPipe(pipe, operation)
    })
    .map(|_| ())
    .or_else(|error| {
        if error.raw_os_error() == Some(ERROR_PIPE_CONNECTED as i32) {
            Ok(())
        } else {
            Err(error)
        }
    })
}

pub struct Listener {
    wname: Vec<u16>,
    sd: SecurityDescriptor,
    first: File,
}

pub fn bind(name: &str, sddl: &str) -> std::io::Result<Listener> {
    let sd = identity::security_descriptor(sddl)?;
    let wname: Vec<u16> = path(name).encode_utf16().chain(Some(0)).collect();
    let first = create_instance(&wname, &sd, true)?;
    Ok(Listener { wname, sd, first })
}

impl Listener {
    pub fn run<F>(self, handler: F) -> std::io::Result<()>
    where
        F: Fn(&str, Option<&Peer>) -> String + Send + Sync + 'static,
    {
        let handler = Arc::new(handler);
        let mut next = Some(self.first);
        loop {
            let file = match next.take() {
                Some(f) => f,
                None => match create_instance(&self.wname, &self.sd, false) {
                    Ok(f) => f,
                    Err(_) => {
                        std::thread::sleep(RETRY_PAUSE);
                        continue;
                    }
                },
            };
            if connect(&file).is_err() {
                continue;
            }
            let Some(slot) = ClientSlot::take() else {
                continue;
            };
            let h = Arc::clone(&handler);
            std::thread::spawn(move || {
                let _slot = slot;
                client(file, &*h)
            });
        }
    }
}

pub fn serve<F>(name: &str, sddl: &str, handler: F) -> std::io::Result<()>
where
    F: Fn(&str, Option<&Peer>) -> String + Send + Sync + 'static,
{
    bind(name, sddl)?.run(handler)
}

type Handler = dyn Fn(&str, Option<&Peer>) -> String + Send + Sync;

struct FrameIo<'a> {
    pipe: &'a File,
    deadline: Instant,
}

impl Read for FrameIo<'_> {
    fn read(&mut self, data: &mut [u8]) -> std::io::Result<usize> {
        let pipe = self.pipe.as_raw_handle();
        let count = u32::try_from(data.len()).unwrap_or(u32::MAX);
        // SAFETY: overlapped completes or cancels I/O before the buffer leaves this scope.
        match overlapped(pipe, Some(self.deadline), |op| unsafe {
            ReadFile(pipe, data.as_mut_ptr(), count, null_mut(), op)
        }) {
            Ok(read) => Ok(read as usize),
            Err(error) if error.raw_os_error() == Some(ERROR_BROKEN_PIPE as i32) => Ok(0),
            Err(error) => Err(error),
        }
    }
}

impl Write for FrameIo<'_> {
    fn write(&mut self, data: &[u8]) -> std::io::Result<usize> {
        let pipe = self.pipe.as_raw_handle();
        let count = u32::try_from(data.len()).unwrap_or(u32::MAX);
        // SAFETY: overlapped completes or cancels I/O before the buffer leaves this scope.
        overlapped(pipe, Some(self.deadline), |op| unsafe {
            WriteFile(pipe, data.as_ptr(), count, null_mut(), op)
        })
        .map(|written| written as usize)
    }

    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

fn read_frame(reader: &mut impl BufRead, limit: u64) -> std::io::Result<Option<String>> {
    let mut line = String::new();
    if reader.take(limit).read_line(&mut line)? == 0 {
        return Ok(None);
    }
    if !line.ends_with('\n') {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            "incomplete pipe frame",
        ));
    }
    line.truncate(line.trim_end_matches(['\r', '\n']).len());
    Ok(Some(line))
}

fn client(file: File, handler: &Handler) {
    let mut reader = BufReader::new(FrameIo {
        pipe: &file,
        deadline: Instant::now() + FRAME_TIMEOUT,
    });
    loop {
        reader.get_mut().deadline = Instant::now() + FRAME_TIMEOUT;
        let Ok(Some(line)) = read_frame(&mut reader, MAX_LINE) else {
            return;
        };
        let peer = identity::pipe_peer(file.as_raw_handle()).ok();
        let reply = handler(&line, peer.as_ref());
        let mut out = FrameIo {
            pipe: &file,
            deadline: Instant::now() + FRAME_TIMEOUT,
        };
        if writeln!(out, "{reply}").is_err() {
            return;
        }
    }
}

pub fn request(name: &str, line: &str) -> std::io::Result<String> {
    request_checked(name, line, None)
}

pub fn request_checked(
    name: &str,
    line: &str,
    expected_server: Option<u32>,
) -> std::io::Result<String> {
    const ERROR_PIPE_BUSY: i32 = 231;
    if line.len() as u64 >= MAX_LINE || line.contains(['\n', '\r']) {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidInput,
            "invalid pipe request frame",
        ));
    }
    let open = || {
        std::fs::OpenOptions::new()
            .access_mode(FILE_GENERIC_READ | FILE_WRITE_DATA)
            .custom_flags(FILE_FLAG_OVERLAPPED)
            .security_qos_flags(SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION)
            .open(path(name))
    };
    let mut f = open();
    for _ in 0..40 {
        match &f {
            Err(e) if e.raw_os_error() == Some(ERROR_PIPE_BUSY) => {
                std::thread::sleep(std::time::Duration::from_millis(25));
                f = open();
            }
            _ => break,
        }
    }
    let f = f?;
    if let Some(expected) = expected_server {
        let mut actual = 0;
        if unsafe { GetNamedPipeServerProcessId(f.as_raw_handle(), &mut actual) } == 0 {
            return Err(std::io::Error::last_os_error());
        }
        if actual != expected {
            return Err(std::io::Error::new(
                std::io::ErrorKind::PermissionDenied,
                "unexpected Nullora service process",
            ));
        }
    }
    let mut io = FrameIo {
        pipe: &f,
        deadline: Instant::now() + CLIENT_TIMEOUT,
    };
    writeln!(io, "{line}")?;
    read_frame(&mut BufReader::new(io), MAX_LINE * 4)?
        .ok_or_else(|| std::io::ErrorKind::UnexpectedEof.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn framing_requires_complete_utf8_with_a_bounded_delimiter() {
        let mut input = &b"hello\r\nworld\n"[..];
        assert_eq!(read_frame(&mut input, 8).unwrap().as_deref(), Some("hello"));
        assert_eq!(read_frame(&mut input, 8).unwrap().as_deref(), Some("world"));
        assert!(read_frame(&mut input, 8).unwrap().is_none());
        for invalid in [&b"no newline"[..], &b"too long\n"[..], &b"\xff\n"[..]] {
            assert!(read_frame(&mut &*invalid, 8).is_err());
        }
    }

    #[test]
    fn round_trip_over_a_real_pipe() {
        let name = format!("nullora-test-{}", std::process::id());
        let n = name.clone();
        std::thread::spawn(move || {
            let own = identity::current_sid().unwrap();
            serve(&n, DEFAULT_SDDL, move |req, peer| {
                assert!(peer.is_some_and(|peer| peer.can_control(Some(&own))));
                format!("echo:{req}")
            })
        });
        let mut reply = Err(std::io::Error::other("not started"));
        for _ in 0..50 {
            reply = request(&name, "hello");
            if reply.is_ok() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
        assert_eq!(reply.unwrap(), "echo:hello");
        assert_eq!(request(&name, "second").unwrap(), "echo:second");
        assert_eq!(
            request_checked(&name, "verified", Some(std::process::id())).unwrap(),
            "echo:verified"
        );
        assert_eq!(
            request_checked(&name, "refused", Some(0))
                .unwrap_err()
                .kind(),
            std::io::ErrorKind::PermissionDenied
        );
    }

    #[test]
    fn a_second_server_on_the_same_name_is_refused() {
        let name = format!("nullora-test-dup-{}", std::process::id());
        let n = name.clone();
        std::thread::spawn(move || serve(&n, DEFAULT_SDDL, |req, _| format!("echo:{req}")));
        let mut up = false;
        for _ in 0..50 {
            if request(&name, "ping").is_ok() {
                up = true;
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
        assert!(up);
        assert!(serve(&name, DEFAULT_SDDL, |_, _| String::new()).is_err());
    }
}
