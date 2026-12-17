use std::collections::{HashMap, HashSet};
use std::io;
use std::time::Duration;
use windows_sys::Win32::Foundation::{
    CloseHandle, ERROR_INVALID_PARAMETER, ERROR_NO_MORE_FILES, FILETIME, HANDLE,
    INVALID_HANDLE_VALUE, WAIT_OBJECT_0, WAIT_TIMEOUT,
};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::SystemInformation::GetSystemTimePreciseAsFileTime;
use windows_sys::Win32::System::Threading::{
    GetProcessTimes, IsProcessCritical, OpenProcess, QueryFullProcessImageNameW, TerminateProcess,
    WaitForSingleObject, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
    PROCESS_SUSPEND_RESUME, PROCESS_SYNCHRONIZE, PROCESS_TERMINATE,
};

#[link(name = "ntdll", kind = "raw-dylib")]
extern "system" {
    fn NtSuspendProcess(process: HANDLE) -> i32;
    fn NtResumeProcess(process: HANDLE) -> i32;
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Proc {
    pub pid: u32,
    pub ppid: u32,
    pub name: String,
}

pub struct ProcessInfo {
    pub path: String,
    pub start: u64,
}

struct ProcessHandle(HANDLE);

impl Drop for ProcessHandle {
    fn drop(&mut self) {
        unsafe { CloseHandle(self.0) };
    }
}

fn open_current(pid: u32, access: u32) -> io::Result<Option<ProcessHandle>> {
    let handle = unsafe { OpenProcess(access, 0, pid) };
    if handle.is_null() {
        let error = io::Error::last_os_error();
        return match error.raw_os_error() {
            Some(code) if code == ERROR_INVALID_PARAMETER as i32 => Ok(None),
            _ => Err(error),
        };
    }
    Ok(Some(ProcessHandle(handle)))
}

pub(crate) fn from_wide(w: &[u16]) -> String {
    let end = w.iter().position(|&c| c == 0).unwrap_or(w.len());
    String::from_utf16_lossy(&w[..end])
}

pub fn processes() -> std::io::Result<Vec<Proc>> {
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE {
            return Err(std::io::Error::last_os_error());
        }
        let mut e: PROCESSENTRY32W = std::mem::zeroed();
        e.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        let mut out = Vec::new();
        if Process32FirstW(snap, &mut e) == 0 {
            let error = io::Error::last_os_error();
            CloseHandle(snap);
            return Err(error);
        }
        loop {
            out.push(Proc {
                pid: e.th32ProcessID,
                ppid: e.th32ParentProcessID,
                name: from_wide(&e.szExeFile),
            });
            if Process32NextW(snap, &mut e) == 0 {
                let error = io::Error::last_os_error();
                CloseHandle(snap);
                return if error.raw_os_error() == Some(ERROR_NO_MORE_FILES as i32) {
                    Ok(out)
                } else {
                    Err(error)
                };
            }
        }
    }
}

pub fn image_path(pid: u32) -> Option<String> {
    let handle = open_current(pid, PROCESS_QUERY_LIMITED_INFORMATION).ok()??;
    path_of(&handle).ok()
}

pub fn start_time(pid: u32) -> Option<u64> {
    let handle = open_current(pid, PROCESS_QUERY_LIMITED_INFORMATION).ok()??;
    start_of(&handle).ok()
}

fn path_of(handle: &ProcessHandle) -> io::Result<String> {
    let mut buffer = [0u16; 1024];
    let mut len = buffer.len() as u32;
    let ok = unsafe {
        QueryFullProcessImageNameW(handle.0, PROCESS_NAME_WIN32, buffer.as_mut_ptr(), &mut len)
    };
    if ok == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(String::from_utf16_lossy(&buffer[..len as usize]))
}

fn start_of(handle: &ProcessHandle) -> io::Result<u64> {
    let zero = FILETIME {
        dwLowDateTime: 0,
        dwHighDateTime: 0,
    };
    let (mut created, mut exited, mut kernel, mut user) = (zero, zero, zero, zero);
    if unsafe { GetProcessTimes(handle.0, &mut created, &mut exited, &mut kernel, &mut user) } == 0
    {
        return Err(io::Error::last_os_error());
    }
    Ok(file_time(created))
}

fn file_time(time: FILETIME) -> u64 {
    (u64::from(time.dwHighDateTime) << 32) | u64::from(time.dwLowDateTime)
}

pub fn current_file_time() -> u64 {
    let mut time = FILETIME {
        dwLowDateTime: 0,
        dwHighDateTime: 0,
    };
    unsafe { GetSystemTimePreciseAsFileTime(&mut time) };
    file_time(time)
}

pub fn process_info(pid: u32) -> io::Result<Option<ProcessInfo>> {
    let Some(handle) = open_current(pid, PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE)?
    else {
        return Ok(None);
    };
    if unsafe { WaitForSingleObject(handle.0, 0) } == WAIT_OBJECT_0 {
        return Ok(None);
    }
    let result = path_of(&handle).and_then(|path| {
        Ok(ProcessInfo {
            path,
            start: start_of(&handle)?,
        })
    });
    match result {
        Err(_) if unsafe { WaitForSingleObject(handle.0, 0) } == WAIT_OBJECT_0 => Ok(None),
        other => other.map(Some),
    }
}

fn open_instance(pid: u32, expected_start: u64, access: u32) -> io::Result<Option<ProcessHandle>> {
    let access = access | PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE;
    let Some(handle) = open_current(pid, access)? else {
        return Ok(None);
    };
    match unsafe { WaitForSingleObject(handle.0, 0) } {
        WAIT_OBJECT_0 => Ok(None),
        WAIT_TIMEOUT => Ok((start_of(&handle)? == expected_start).then_some(handle)),
        _ => Err(io::Error::last_os_error()),
    }
}

fn ensure_not_critical(handle: &ProcessHandle) -> io::Result<()> {
    let mut critical = 0;
    if unsafe { IsProcessCritical(handle.0, &mut critical) } == 0 {
        return Err(io::Error::last_os_error());
    }
    if critical != 0 {
        return Err(io::Error::new(
            io::ErrorKind::PermissionDenied,
            "critical process",
        ));
    }
    Ok(())
}

fn stop_instance(handle: &ProcessHandle) -> io::Result<bool> {
    ensure_not_critical(handle)?;
    if unsafe { TerminateProcess(handle.0, 1) } == 0 {
        let error = io::Error::last_os_error();
        return if unsafe { WaitForSingleObject(handle.0, 0) } == WAIT_OBJECT_0 {
            Ok(false)
        } else {
            Err(error)
        };
    }
    Ok(true)
}

pub fn terminate_instance(pid: u32, expected_start: u64) -> io::Result<bool> {
    match open_instance(pid, expected_start, PROCESS_TERMINATE)? {
        Some(handle) => stop_instance(&handle),
        None => Ok(false),
    }
}

pub fn terminate_and_wait(pid: u32, expected_start: u64, timeout: Duration) -> io::Result<bool> {
    let Some(handle) = open_instance(pid, expected_start, PROCESS_TERMINATE)? else {
        return Ok(false);
    };
    if !stop_instance(&handle)? {
        return Ok(false);
    }
    let millis = timeout.as_millis().min(u128::from(u32::MAX - 1)) as u32;
    match unsafe { WaitForSingleObject(handle.0, millis) } {
        WAIT_OBJECT_0 => Ok(true),
        WAIT_TIMEOUT => Err(io::Error::new(
            io::ErrorKind::TimedOut,
            "process did not stop",
        )),
        _ => Err(io::Error::last_os_error()),
    }
}

pub fn descendants<'a>(procs: &'a [Proc], roots: &[&'a Proc]) -> Vec<&'a Proc> {
    let mut kids: HashMap<u32, Vec<&Proc>> = HashMap::new();
    for p in procs.iter().filter(|p| p.pid != p.ppid) {
        kids.entry(p.ppid).or_default().push(p);
    }
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    let mut stack: Vec<&Proc> = roots.iter().rev().copied().collect();
    while let Some(p) = stack.pop() {
        if !seen.insert(p.pid) {
            continue;
        }
        out.push(p);
        if let Some(k) = kids.get(&p.pid) {
            stack.extend(k.iter().rev());
        }
    }
    out
}

fn with_process(pid: u32, access: u32, f: impl FnOnce(HANDLE) -> bool) -> std::io::Result<()> {
    unsafe {
        let h = OpenProcess(access, 0, pid);
        if h.is_null() {
            return Err(std::io::Error::last_os_error());
        }
        let ok = f(h);
        CloseHandle(h);
        if ok {
            Ok(())
        } else {
            Err(std::io::Error::other(format!("process {pid}: call failed")))
        }
    }
}

fn change_suspension(pid: u32, start: u64, suspend: bool) -> io::Result<bool> {
    let Some(handle) = open_instance(pid, start, PROCESS_SUSPEND_RESUME)? else {
        return Ok(false);
    };
    let status = if suspend {
        ensure_not_critical(&handle)?;
        unsafe { NtSuspendProcess(handle.0) }
    } else {
        unsafe { NtResumeProcess(handle.0) }
    };
    if status >= 0 {
        Ok(true)
    } else if unsafe { WaitForSingleObject(handle.0, 0) } == WAIT_OBJECT_0 {
        Ok(false)
    } else {
        Err(io::Error::other(format!(
            "process {pid}: status {status:#x}"
        )))
    }
}

pub fn suspend(pid: u32, start: u64) -> io::Result<bool> {
    change_suspension(pid, start, true)
}

pub fn resume(pid: u32, start: u64) -> io::Result<bool> {
    change_suspension(pid, start, false)
}

pub fn terminate(pid: u32) -> std::io::Result<()> {
    with_process(pid, PROCESS_TERMINATE, |h| unsafe {
        TerminateProcess(h, 1) != 0
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(pid: u32, ppid: u32) -> Proc {
        Proc {
            pid,
            ppid,
            name: format!("p{pid}"),
        }
    }

    #[test]
    fn tree_walk_handles_cycles_and_self_parents() {
        let procs = vec![p(1, 0), p(2, 1), p(3, 2), p(4, 4), p(5, 3), p(3, 5)];
        let root = &procs[0];
        let pids: Vec<u32> = descendants(&procs, &[root]).iter().map(|p| p.pid).collect();
        assert_eq!(pids[0], 1);
        assert!(pids.contains(&2) && pids.contains(&3) && pids.contains(&5));
        assert!(!pids.contains(&4));
        assert_eq!(pids.len(), 4, "each pid once: {pids:?}");
    }

    #[test]
    fn start_time_identifies_a_process_instance() {
        let me = std::process::id();
        let a = start_time(me).expect("own start time");
        assert_eq!(start_time(me), Some(a));
        assert!(a > 0);
    }

    #[test]
    fn own_process_is_visible_with_a_path() {
        let me = std::process::id();
        assert!(processes().unwrap().iter().any(|p| p.pid == me));
        assert!(image_path(me).unwrap().to_lowercase().ends_with(".exe"));
    }

    #[test]
    fn closes_only_the_expected_child_and_waits_for_exit() {
        use std::path::PathBuf;
        use std::process::{Child, Command, Stdio};

        struct TestChild(Child);
        impl Drop for TestChild {
            fn drop(&mut self) {
                self.0.kill().ok();
                self.0.wait().ok();
            }
        }

        let windows = PathBuf::from(std::env::var_os("SystemRoot").unwrap());
        let mut child = TestChild(
            Command::new(windows.join("System32").join("cmd.exe"))
                .args(["/d", "/c", "pause"])
                .stdin(Stdio::piped())
                .stdout(Stdio::null())
                .spawn()
                .unwrap(),
        );
        let pid = child.0.id();
        let actual = start_time(pid).unwrap();
        let timeout = Duration::from_secs(2);
        assert!(!suspend(pid, actual - 1).unwrap());
        assert!(suspend(pid, actual).unwrap());
        assert!(!resume(pid, actual - 1).unwrap());
        assert!(resume(pid, actual).unwrap());
        assert!(!terminate_and_wait(pid, actual - 1, timeout).unwrap());
        assert!(child.0.try_wait().unwrap().is_none());
        assert!(terminate_and_wait(pid, actual, timeout).unwrap());
        assert!(child.0.try_wait().unwrap().is_some());
    }
}
