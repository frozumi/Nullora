use std::ptr::{null, null_mut};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Mutex, OnceLock};
use windows_sys::Win32::System::Services::*;

pub const NAME: &str = "Nullora";
pub const DISPLAY: &str = "Nullora";
pub const PROTECTION_FLAG: &str = "protected.flag";
pub const DESCRIPTION: &str = "Maintains Nullora network protection for selected apps or this PC.";

const SERVICE_WIN32_OWN_PROCESS: u32 = 0x10;
const START_PENDING: u32 = 2;
const STOP_PENDING: u32 = 3;
const RUNNING: u32 = 4;
const STOPPED: u32 = 1;
const ACCEPT_STOP_SHUTDOWN: u32 = 0x1 | 0x4;
const CONTROL_STOP: u32 = 1;
const CONTROL_SHUTDOWN: u32 = 5;
const SERVICE_DELETE: u32 = 0x0001_0000;
const AUTO_START: u32 = 2;
const ERROR_NORMAL: u32 = 1;
const CONFIG_DESCRIPTION: u32 = 1;
const CONFIG_FAILURE_ACTIONS: u32 = 2;
const CONFIG_FAILURE_ACTIONS_FLAG: u32 = 4;
const ERROR_SERVICE_SPECIFIC_ERROR: u32 = 1066;
const FAILURE_COUNT_RESET_SECS: u32 = 24 * 60 * 60;
const RESTART_DELAYS_MS: [u32; 3] = [5_000, 5_000, 60_000];

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

fn last() -> std::io::Error {
    std::io::Error::last_os_error()
}

struct Ctx {
    name: Vec<u16>,
    body: fn(Receiver<()>) -> bool,
    stop: Mutex<Option<Sender<()>>>,
    handle: Mutex<usize>,
}

static CTX: OnceLock<Ctx> = OnceLock::new();

fn report(state: u32, wait_ms: u32, failed: bool) {
    let Some(ctx) = CTX.get() else { return };
    let h = *ctx.handle.lock().unwrap_or_else(|e| e.into_inner()) as SERVICE_STATUS_HANDLE;
    let st = SERVICE_STATUS {
        dwServiceType: SERVICE_WIN32_OWN_PROCESS as _,
        dwCurrentState: state as _,
        dwControlsAccepted: if state == RUNNING {
            ACCEPT_STOP_SHUTDOWN
        } else {
            0
        },
        dwWin32ExitCode: if failed {
            ERROR_SERVICE_SPECIFIC_ERROR
        } else {
            0
        },
        dwServiceSpecificExitCode: u32::from(failed),
        dwCheckPoint: 0,
        dwWaitHint: wait_ms,
    };
    unsafe { SetServiceStatus(h, &st) };
}

unsafe extern "system" fn control(
    code: u32,
    _: u32,
    _: *mut std::ffi::c_void,
    _: *mut std::ffi::c_void,
) -> u32 {
    if code == CONTROL_STOP || code == CONTROL_SHUTDOWN {
        report(STOP_PENDING, 10_000, false);
        if let Some(tx) = CTX.get().and_then(|c| c.stop.lock().ok()?.take()) {
            let _ = tx.send(());
        }
    }
    0
}

unsafe extern "system" fn service_main(_: u32, _: *mut windows_sys::core::PWSTR) {
    let Some(ctx) = CTX.get() else { return };
    let h = unsafe { RegisterServiceCtrlHandlerExW(ctx.name.as_ptr(), Some(control), null()) };
    if h.is_null() {
        return;
    }
    *ctx.handle.lock().unwrap_or_else(|e| e.into_inner()) = h as usize;
    report(START_PENDING, 5_000, false);
    let (tx, rx) = channel();
    *ctx.stop.lock().unwrap_or_else(|e| e.into_inner()) = Some(tx);
    report(RUNNING, 0, false);
    let ok = (ctx.body)(rx);
    report(STOPPED, 0, !ok);
}

pub fn run(name: &str, body: fn(Receiver<()>) -> bool) -> std::io::Result<()> {
    let ctx = CTX.get_or_init(|| Ctx {
        name: wide(name),
        body,
        stop: Mutex::new(None),
        handle: Mutex::new(0),
    });
    let table = [
        SERVICE_TABLE_ENTRYW {
            lpServiceName: ctx.name.as_ptr() as *mut u16,
            lpServiceProc: Some(service_main),
        },
        SERVICE_TABLE_ENTRYW {
            lpServiceName: null_mut(),
            lpServiceProc: None,
        },
    ];
    if unsafe { StartServiceCtrlDispatcherW(table.as_ptr()) } == 0 {
        return Err(last());
    }
    Ok(())
}

struct Sc(SC_HANDLE);

impl Drop for Sc {
    fn drop(&mut self) {
        unsafe { CloseServiceHandle(self.0) };
    }
}

fn manager(access: u32) -> std::io::Result<Sc> {
    let h = unsafe { OpenSCManagerW(null(), null(), access) };
    if h.is_null() {
        return Err(last());
    }
    Ok(Sc(h))
}

fn open(name: &str, access: u32) -> std::io::Result<Sc> {
    let m = manager(SC_MANAGER_CONNECT)?;
    let n = wide(name);
    let h = unsafe { OpenServiceW(m.0, n.as_ptr(), access) };
    if h.is_null() {
        return Err(last());
    }
    Ok(Sc(h))
}

pub fn process_id() -> std::io::Result<Option<u32>> {
    let manager = unsafe { OpenSCManagerW(null(), null(), SC_MANAGER_CONNECT) };
    if manager.is_null() {
        return Err(last());
    }
    let manager = Sc(manager);
    let name = wide(NAME);
    let handle = unsafe { OpenServiceW(manager.0, name.as_ptr(), SERVICE_QUERY_STATUS) };
    if handle.is_null() {
        let error = last();
        if error.raw_os_error() == Some(1060) {
            return Ok(None);
        }
        return Err(error);
    }
    let handle = Sc(handle);
    let mut status = SERVICE_STATUS_PROCESS::default();
    let mut used = 0;
    if unsafe {
        QueryServiceStatusEx(
            handle.0,
            SC_STATUS_PROCESS_INFO,
            (&mut status as *mut SERVICE_STATUS_PROCESS).cast(),
            std::mem::size_of_val(&status) as u32,
            &mut used,
        )
    } == 0
    {
        return Err(last());
    }
    Ok((status.dwProcessId != 0 && status.dwCurrentState == RUNNING).then_some(status.dwProcessId))
}

pub fn registered_as(name: &str, expected: &str) -> std::io::Result<bool> {
    use std::io::{Error, ErrorKind};
    use windows_sys::Win32::Foundation::ERROR_SERVICE_DOES_NOT_EXIST;

    let m = manager(SC_MANAGER_CONNECT)?;
    let name = wide(name);
    // SAFETY: name is NUL terminated; the returned handle is owned by Sc.
    let handle = unsafe { OpenServiceW(m.0, name.as_ptr(), SERVICE_QUERY_CONFIG) };
    if handle.is_null() {
        let error = last();
        return if error.raw_os_error() == Some(ERROR_SERVICE_DOES_NOT_EXIST as i32) {
            Ok(false)
        } else {
            Err(error)
        };
    }
    let handle = Sc(handle);
    const CAPACITY: usize = 8 * 1024;
    let mut buffer = vec![0usize; CAPACITY / std::mem::size_of::<usize>()];
    let mut needed = 0;
    let config = buffer.as_mut_ptr().cast::<QUERY_SERVICE_CONFIGW>();
    // SAFETY: the aligned writable buffer holds up to the API's documented 8 KiB maximum.
    if unsafe { QueryServiceConfigW(handle.0, config, CAPACITY as u32, &mut needed) } == 0 {
        return Err(last());
    }
    let start = buffer.as_ptr().addr();
    let end = start + CAPACITY;
    let command = unsafe { (*config).lpBinaryPathName };
    if !(start..end).contains(&command.addr()) || command.addr() % std::mem::align_of::<u16>() != 0
    {
        return Err(ErrorKind::InvalidData.into());
    }
    // SAFETY: the pointer and maximum length have been checked against the live buffer.
    let command = unsafe { std::slice::from_raw_parts(command, (end - command.addr()) / 2) };
    let length = command
        .iter()
        .position(|&word| word == 0)
        .ok_or(ErrorKind::InvalidData)?;
    let actual = String::from_utf16(&command[..length]).map_err(|_| ErrorKind::InvalidData)?;
    if actual.eq_ignore_ascii_case(expected)
        && unsafe { (*config).dwServiceType } == SERVICE_WIN32_OWN_PROCESS
    {
        Ok(true)
    } else {
        Err(Error::new(
            ErrorKind::PermissionDenied,
            "another service is registered under the Nullora name",
        ))
    }
}

pub fn install(
    name: &str,
    display: &str,
    description: &str,
    command_line: &str,
) -> std::io::Result<()> {
    let m = manager(SC_MANAGER_CONNECT | SC_MANAGER_CREATE_SERVICE)?;
    let (n, d, cmd) = (wide(name), wide(display), wide(command_line));
    let deps: Vec<u16> = "BFE\0\0".encode_utf16().collect();
    let h = unsafe {
        CreateServiceW(
            m.0,
            n.as_ptr(),
            d.as_ptr(),
            SERVICE_CHANGE_CONFIG | SERVICE_START,
            SERVICE_WIN32_OWN_PROCESS as _,
            AUTO_START as _,
            ERROR_NORMAL as _,
            cmd.as_ptr(),
            null(),
            null_mut(),
            deps.as_ptr(),
            null(),
            null(),
        )
    };
    if h.is_null() {
        return Err(last());
    }
    let s = Sc(h);
    let mut desc = wide(description);
    let info = SERVICE_DESCRIPTIONW {
        lpDescription: desc.as_mut_ptr(),
    };
    unsafe { ChangeServiceConfig2W(s.0, CONFIG_DESCRIPTION as _, &info as *const _ as _) };
    restart_on_failure(&s)
}

fn restart_on_failure(s: &Sc) -> std::io::Result<()> {
    let mut actions = RESTART_DELAYS_MS.map(|delay| SC_ACTION {
        Type: SC_ACTION_RESTART,
        Delay: delay,
    });
    let failure = SERVICE_FAILURE_ACTIONSW {
        dwResetPeriod: FAILURE_COUNT_RESET_SECS,
        lpRebootMsg: null_mut(),
        lpCommand: null_mut(),
        cActions: actions.len() as u32,
        lpsaActions: actions.as_mut_ptr(),
    };
    let set = unsafe {
        ChangeServiceConfig2W(s.0, CONFIG_FAILURE_ACTIONS as _, &failure as *const _ as _)
    };
    if set == 0 {
        return Err(last());
    }
    let flag = SERVICE_FAILURE_ACTIONS_FLAG {
        fFailureActionsOnNonCrashFailures: 1,
    };
    let set = unsafe {
        ChangeServiceConfig2W(
            s.0,
            CONFIG_FAILURE_ACTIONS_FLAG as _,
            &flag as *const _ as _,
        )
    };
    if set == 0 {
        return Err(last());
    }
    Ok(())
}

pub fn start(name: &str) -> std::io::Result<()> {
    let s = open(name, SERVICE_START)?;
    if unsafe { StartServiceW(s.0, 0, null()) } == 0 {
        return Err(last());
    }
    Ok(())
}

pub fn stop(name: &str) -> std::io::Result<()> {
    let s = open(name, SERVICE_STOP)?;
    let mut st: SERVICE_STATUS = unsafe { std::mem::zeroed() };
    if unsafe { ControlService(s.0, CONTROL_STOP, &mut st) } == 0 {
        return Err(last());
    }
    Ok(())
}

pub fn uninstall(name: &str) -> std::io::Result<()> {
    let _ = stop(name);
    let s = open(name, SERVICE_DELETE)?;
    if unsafe { DeleteService(s.0) } == 0 {
        return Err(last());
    }
    Ok(())
}
