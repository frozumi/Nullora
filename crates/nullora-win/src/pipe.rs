use crate::identity::{self, Peer, SecurityDescriptor};
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Write};
use std::os::windows::fs::OpenOptionsExt;
use std::os::windows::io::{AsRawHandle, FromRawHandle};
use std::ptr::null_mut;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;
use windows_sys::Win32::Foundation::{ERROR_PIPE_CONNECTED, INVALID_HANDLE_VALUE};
use windows_sys::Win32::Security::SECURITY_ATTRIBUTES;
use windows_sys::Win32::Storage::FileSystem::{
    FILE_GENERIC_READ, FILE_WRITE_DATA, SECURITY_IDENTIFICATION, SECURITY_SQOS_PRESENT,
};
use windows_sys::Win32::System::Pipes::{
    ConnectNamedPipe, CreateNamedPipeW, GetNamedPipeServerProcessId,
};

pub const DEFAULT_SDDL: &str = "D:P(A;;GA;;;SY)(A;;GA;;;BA)(A;;GA;;;OW)";
pub const MAX_LINE: u64 = 300 * 1024;

const PIPE_ACCESS_DUPLEX: u32 = 3;
const FILE_FLAG_FIRST_PIPE_INSTANCE: u32 = 0x0008_0000;
const MAX_CLIENTS: usize = 16;
const RETRY_PAUSE: Duration = Duration::from_millis(200);
const PIPE_REJECT_REMOTE_CLIENTS: u32 = 8;
const PIPE_UNLIMITED_INSTANCES: u32 = 255;
const BUF: u32 = 64 * 1024;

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

fn connect(file: &File) -> std::io::Result<()> {
    if unsafe { ConnectNamedPipe(file.as_raw_handle(), null_mut()) } != 0 {
        return Ok(());
    }
    let e = std::io::Error::last_os_error();
    if e.raw_os_error() == Some(ERROR_PIPE_CONNECTED as i32) {
        return Ok(());
    }
    Err(e)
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

fn client(file: File, handler: &Handler) {
    let Ok(mut out) = file.try_clone() else {
        return;
    };
    let mut reader = BufReader::new(file.take(u64::MAX));
    loop {
        let mut line = String::new();
        reader.get_mut().set_limit(MAX_LINE);
        match reader.read_line(&mut line) {
            Ok(0) | Err(_) => return,
            Ok(_) if !line.ends_with('\n') => {
                let _ = writeln!(out, r#"{{"ok":false,"error":"request too long"}}"#);
                return;
            }
            Ok(_) => {
                let peer = identity::pipe_peer(out.as_raw_handle()).ok();
                let reply = handler(line.trim_end(), peer.as_ref());
                if writeln!(out, "{reply}").and_then(|_| out.flush()).is_err() {
                    return;
                }
            }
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
    let open = || {
        std::fs::OpenOptions::new()
            .access_mode(FILE_GENERIC_READ | FILE_WRITE_DATA)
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
    let mut f = f?;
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
    writeln!(f, "{line}")?;
    f.flush()?;
    let mut reply = String::new();
    BufReader::new(f.take(MAX_LINE * 4)).read_line(&mut reply)?;
    Ok(reply.trim_end().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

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
