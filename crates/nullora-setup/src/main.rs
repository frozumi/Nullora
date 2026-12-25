#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use nullora_install::{
    layout, payload, Host, InstallOptions, Lang, Layout, Step, UninstallOptions, WinHost,
};
use nullora_win::{autostart, identity, sysinfo};
use serde::{Deserialize, Serialize};
use std::io;
use std::os::windows::ffi::OsStrExt;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{ipc::Channel, Manager, State};
use windows_sys::Win32::Foundation::{
    CloseHandle, ERROR_CANCELLED, HANDLE, WAIT_ABANDONED, WAIT_OBJECT_0, WAIT_TIMEOUT,
};
use windows_sys::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
use windows_sys::Win32::System::Threading::{
    CreateMutexW, GetExitCodeProcess, ReleaseMutex, WaitForSingleObject, INFINITE,
};
use windows_sys::Win32::UI::Shell::{
    ShellExecuteExW, SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC, SEE_MASK_NOCLOSEPROCESS,
    SHELLEXECUTEINFOW,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    MessageBoxW, IDYES, MB_ICONERROR, MB_ICONINFORMATION, MB_ICONQUESTION, MB_OK, MB_YESNO, SW_HIDE,
};

const PAYLOAD: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/payload.gz"));
const VERSION: &str = env!("CARGO_PKG_VERSION");
const DISPLAY_VERSION: &str = concat!(env!("CARGO_PKG_VERSION"), "-beta.1");
const STEPS: [Step; 8] = [
    Step::Stop,
    Step::Files,
    Step::Data,
    Step::Service,
    Step::Register,
    Step::Links,
    Step::Rules,
    Step::Prepare,
];

#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Mode {
    Install,
    Uninstall,
}

impl Mode {
    fn parse(value: &str) -> Option<Self> {
        match value {
            "install" => Some(Self::Install),
            "uninstall" => Some(Self::Uninstall),
            _ => None,
        }
    }

    fn arg(self) -> &'static str {
        match self {
            Self::Install => "install",
            Self::Uninstall => "uninstall",
        }
    }
}

#[derive(Clone, Copy, Deserialize)]
struct Options {
    russian: bool,
    checked: bool,
    #[serde(default)]
    accepted: bool,
    #[serde(default)]
    startup: bool,
}

impl Options {
    fn lang(self) -> Lang {
        if self.russian {
            Lang::Ru
        } else {
            Lang::En
        }
    }
}

struct Setup {
    mode: Mode,
    purge: bool,
    busy: AtomicBool,
    installed_now: AtomicBool,
}

#[derive(Serialize)]
struct Info {
    mode: Mode,
    version: &'static str,
    russian: bool,
    path: String,
    installed: bool,
    installed_version: Option<String>,
    desktop_link: bool,
    startup: bool,
    purge: bool,
    package_valid: bool,
    webview2: bool,
}

fn webview2_installed() -> bool {
    use nullora_win::registry::{string, Root};
    let client = r"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
    [
        (Root::Machine, format!(r"SOFTWARE\WOW6432Node\{client}")),
        (Root::Machine, format!(r"SOFTWARE\{client}")),
        (Root::User, format!(r"SOFTWARE\{client}")),
    ]
    .into_iter()
    .any(|(root, path)| string(root, &path, "pv").is_some_and(|v| !v.is_empty() && v != "0.0.0.0"))
}

fn package() -> io::Result<Vec<payload::Entry>> {
    let files = payload::unpack(PAYLOAD)?;
    let complete = files.len() == layout::SHIPPED_FILES.len()
        && layout::SHIPPED_FILES.iter().all(|name| {
            files.iter().any(|entry| {
                entry.name == *name
                    && !entry.data.is_empty()
                    && (!name.ends_with(".exe") || entry.data.starts_with(b"MZ"))
            })
        });
    if !complete {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "incomplete setup package",
        ));
    }
    Ok(files)
}

#[tauri::command]
async fn setup_info(setup: State<'_, Setup>) -> Result<Info, String> {
    let mode = setup.mode;
    let purge = setup.purge;
    tauri::async_runtime::spawn_blocking(move || {
        let layout = Layout::system().map_err(|_| "layout".to_string())?;
        Ok(Info {
            mode,
            version: DISPLAY_VERSION,
            russian: false,
            path: layout.install_dir.display().to_string(),
            installed: layout.app_exe().is_file(),
            installed_version: WinHost::system().installed_version(),
            desktop_link: layout.desktop_link().is_file(),
            startup: autostart::enabled(),
            purge,
            package_valid: mode == Mode::Uninstall || package().is_ok(),
            webview2: webview2_installed(),
        })
    })
    .await
    .map_err(|_| "internal".to_string())?
}

struct Handle(HANDLE);

impl Drop for Handle {
    fn drop(&mut self) {
        unsafe { CloseHandle(self.0) };
    }
}

struct SetupLock {
    handle: Handle,
}

impl SetupLock {
    fn acquire() -> Result<Self, u8> {
        let name = wide(r"Global\Nullora.Setup");
        let mutex = unsafe { CreateMutexW(std::ptr::null(), 0, name.as_ptr()) };
        if mutex.is_null() {
            return Err(4);
        }
        let handle = Handle(mutex);
        match unsafe { WaitForSingleObject(handle.0, 0) } {
            WAIT_OBJECT_0 | WAIT_ABANDONED => Ok(Self { handle }),
            WAIT_TIMEOUT => Err(4),
            _ => Err(1),
        }
    }
}

impl Drop for SetupLock {
    fn drop(&mut self) {
        unsafe { ReleaseMutex(self.handle.0) };
    }
}

fn worker(mode: Mode, opts: Options, from_account: Option<&str>) -> Result<(), u8> {
    if !sysinfo::is_admin() {
        return Err(5);
    }
    if mode == Mode::Install && !opts.accepted {
        return Err(6);
    }
    let _lock = SetupLock::acquire()?;
    let layout = Layout::system().map_err(|_| 3_u8)?;
    let host = WinHost::system();
    let result = match mode {
        Mode::Install => {
            let files = package().map_err(|_| 2_u8)?;
            let own_exe = std::env::current_exe().map_err(|_| 1_u8)?;
            let existing = host.service_exists().map_err(|_| 3_u8)?;
            let added_controller = identity::controller().is_none();
            if added_controller {
                let sid = match from_account {
                    Some(sid) => sid.to_string(),
                    None => identity::current_sid().map_err(|_| 5_u8)?,
                };
                identity::remember_controller(&sid).map_err(|_| 5_u8)?;
            }
            let result = nullora_install::install(
                &host,
                &layout,
                &files,
                &own_exe,
                &InstallOptions {
                    desktop_shortcut: opts.checked,
                    lang: opts.lang(),
                    version: VERSION.into(),
                },
                &mut |_, _| {},
            );
            if result.is_err()
                && added_controller
                && !existing
                && matches!(host.service_exists(), Ok(false))
            {
                identity::forget_controller().ok();
            }
            result
        }
        Mode::Uninstall => {
            if !layout.app_exe().is_file()
                && !layout.uninstaller().is_file()
                && !host.service_exists().map_err(|_| 3_u8)?
            {
                return Ok(());
            }
            nullora_install::uninstall(
                &host,
                &layout,
                &layout::SHIPPED_FILES.map(String::from),
                &UninstallOptions {
                    purge_data: opts.checked,
                },
                &mut |_, _| {},
            )
        }
    };
    result.map_err(|failure| {
        eprintln!("{failure}");
        failure_code(mode, failure.step)
    })?;
    if mode == Mode::Uninstall && opts.checked {
        identity::forget_controller().map_err(|_| 14_u8)?;
    }
    Ok(())
}

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(Some(0)).collect()
}

fn execute_elevated(mode: Mode, opts: Options, on_started: impl FnOnce()) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|_| "internal")?;
    let exe: Vec<u16> = exe.as_os_str().encode_wide().chain(Some(0)).collect();
    let verb = wide("runas");
    let language = if opts.russian { "ru" } else { "en" };
    let sid = identity::current_sid().map_err(|_| "elevation")?;
    let confirmation = if opts.accepted {
        " --confirm-license"
    } else {
        ""
    };
    let arguments = wide(&format!(
        "--execute {} {language} {} {sid}{confirmation}",
        mode.arg(),
        u8::from(opts.checked)
    ));
    let mut launch = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_FLAG_NO_UI | SEE_MASK_NOASYNC,
        lpVerb: verb.as_ptr(),
        lpFile: exe.as_ptr(),
        lpParameters: arguments.as_ptr(),
        nShow: SW_HIDE,
        ..Default::default()
    };
    let com = unsafe { CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32) } >= 0;
    let opened = unsafe { ShellExecuteExW(&mut launch) } != 0;
    let error = io::Error::last_os_error();
    if com {
        unsafe { CoUninitialize() };
    }
    if !opened {
        let reason = if error.raw_os_error() == Some(ERROR_CANCELLED as i32) {
            "cancelled"
        } else {
            "elevation"
        };
        return Err(reason.into());
    }
    let handle = Handle(launch.hProcess);
    if handle.0.is_null() {
        return Err("elevation".into());
    }
    on_started();
    if unsafe { WaitForSingleObject(handle.0, INFINITE) } != WAIT_OBJECT_0 {
        return Err("elevation".into());
    }
    let mut code = 0;
    if unsafe { GetExitCodeProcess(handle.0, &mut code) } == 0 {
        return Err("elevation".into());
    }
    if code == 0 {
        Ok(())
    } else {
        Err(error_key(code).into())
    }
}

// Register/Links are post-commit only on installation. Never imply that a
// failed uninstall left an installed/running service.
fn failure_code(mode: Mode, step: Step) -> u8 {
    match (mode, step) {
        (Mode::Install, Step::Register) => 18,
        (Mode::Install, Step::Links) => 19,
        _ => STEPS
            .iter()
            .position(|&candidate| candidate == step)
            .map_or(1, |index| 10 + index as u8),
    }
}

fn error_key(code: u32) -> &'static str {
    match code {
        2 => "package",
        3 => "layout",
        4 => "busy",
        5 => "elevation",
        6 => "consent",
        10..=17 => STEPS[code as usize - 10].id(),
        18 => "installedRegister",
        19 => "installedLinks",
        _ => "internal",
    }
}

#[derive(Serialize)]
struct SetupOutcome {
    startup_saved: bool,
}

#[tauri::command]
async fn run_setup(
    options: Options,
    on_started: Channel<()>,
    setup: State<'_, Setup>,
) -> Result<SetupOutcome, String> {
    let mode = setup.mode;
    if mode == Mode::Install && !options.accepted {
        return Err("consent".into());
    }
    if setup.busy.swap(true, Ordering::AcqRel) {
        return Err("busy".into());
    }
    let result = tauri::async_runtime::spawn_blocking(move || {
        let report_started = || {
            let _ = on_started.send(());
        };
        if sysinfo::is_admin() {
            report_started();
            worker(mode, options, None).map_err(|code| error_key(code.into()).to_string())
        } else {
            execute_elevated(mode, options, report_started)
        }?;
        let startup = if mode == Mode::Install && options.startup {
            Layout::system().and_then(|layout| autostart::enable(&layout.app_exe()))
        } else {
            autostart::disable()
        };
        Ok(SetupOutcome {
            startup_saved: startup.is_ok(),
        })
    })
    .await
    .unwrap_or_else(|_| Err("internal".into()));
    setup
        .installed_now
        .store(mode == Mode::Install && result.is_ok(), Ordering::Release);
    setup.busy.store(false, Ordering::Release);
    result
}

#[tauri::command]
fn open_installed(setup: State<'_, Setup>) -> Result<(), String> {
    if !setup.installed_now.load(Ordering::Acquire) {
        return Err("open".into());
    }
    let layout = Layout::system().map_err(|_| "open")?;
    std::process::Command::new(layout.app_exe())
        .current_dir(layout.install_dir)
        .spawn()
        .map(|_| ())
        .map_err(|_| "open".into())
}

#[tauri::command]
fn close_setup(app: tauri::AppHandle, setup: State<'_, Setup>) {
    if !setup.busy.load(Ordering::Acquire) {
        app.exit(0);
    }
}

fn message(text: &str, flags: u32) -> i32 {
    unsafe {
        MessageBoxW(
            std::ptr::null_mut(),
            wide(text).as_ptr(),
            wide("Nullora").as_ptr(),
            flags,
        )
    }
}

fn fallback(mode: Mode, purge: bool) -> std::process::ExitCode {
    if mode == Mode::Install {
        message(
            "The Nullora setup wizard could not open. Install or repair the Microsoft Edge WebView2 Runtime, then run setup again.",
            MB_OK | MB_ICONERROR,
        );
        return std::process::ExitCode::FAILURE;
    }
    let question = if purge {
        "Uninstall Nullora, remove its Windows rules and erase protection settings and history?"
    } else {
        "Uninstall Nullora and remove its Windows rules? Your settings and history will be kept."
    };
    if message(question, MB_YESNO | MB_ICONQUESTION) != IDYES {
        return std::process::ExitCode::SUCCESS;
    }
    let opts = Options {
        russian: false,
        checked: purge,
        accepted: false,
        startup: false,
    };
    let result = if sysinfo::is_admin() {
        worker(mode, opts, None).map_err(|code| error_key(code.into()).to_string())
    } else {
        execute_elevated(mode, opts, || {})
    };
    match result {
        Ok(()) => {
            let done = if autostart::disable().is_ok() {
                "Nullora was uninstalled."
            } else {
                "Nullora was uninstalled. Windows could not remove its startup entry."
            };
            message(done, MB_OK | MB_ICONINFORMATION);
            std::process::ExitCode::SUCCESS
        }
        Err(reason) => {
            message(
                &format!("The operation did not complete ({reason})."),
                MB_OK | MB_ICONERROR,
            );
            std::process::ExitCode::FAILURE
        }
    }
}

fn main() -> std::process::ExitCode {
    use std::process::ExitCode;
    let args: Vec<_> = std::env::args_os().skip(1).collect();
    let words: Vec<_> = args
        .iter()
        .map(|word| word.to_str().unwrap_or(""))
        .collect();
    let mode = match words.as_slice() {
        ["--verify-package"] => return ExitCode::from(u8::from(package().is_err())),
        ["--execute", mode, lang @ ("ru" | "en"), option @ ("0" | "1"), tail @ ..] => {
            let Some(mode) = Mode::parse(mode) else {
                return ExitCode::FAILURE;
            };
            let (account, accepted) = match tail.strip_suffix(&["--confirm-license"]) {
                Some(account) => (account, true),
                None => (tail, false),
            };
            if account.len() > 1 {
                return ExitCode::FAILURE;
            }
            let opts = Options {
                russian: *lang == "ru",
                checked: *option == "1",
                accepted,
                startup: false,
            };
            return ExitCode::from(
                worker(mode, opts, account.first().copied())
                    .err()
                    .unwrap_or(0),
            );
        }
        ["--uninstall"] | ["--uninstall", "--purge"] => Mode::Uninstall,
        [] => {
            let uninstall_exe = std::env::current_exe().ok().is_some_and(|path| {
                path.file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| name.eq_ignore_ascii_case(layout::UNINSTALLER))
            });
            if uninstall_exe {
                Mode::Uninstall
            } else {
                Mode::Install
            }
        }
        _ => return ExitCode::FAILURE,
    };
    let purge = words.as_slice() == ["--uninstall", "--purge"];
    let builder = tauri::Builder::default()
        .manage(Setup {
            mode,
            purge,
            busy: AtomicBool::new(false),
            installed_now: AtomicBool::new(false),
        })
        .invoke_handler(tauri::generate_handler![
            setup_info,
            run_setup,
            open_installed,
            close_setup
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.state::<Setup>().busy.load(Ordering::Acquire) {
                    api.prevent_close();
                }
            }
        });
    match builder.build(tauri::generate_context!()) {
        Ok(app) => {
            app.run(|_, _| {});
            ExitCode::SUCCESS
        }
        Err(_) => fallback(mode, purge),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_post_commit_install_errors_offer_install_repair() {
        for (step, key) in [
            (Step::Register, "installedRegister"),
            (Step::Links, "installedLinks"),
        ] {
            assert_eq!(error_key(failure_code(Mode::Install, step).into()), key);
            assert_eq!(
                error_key(failure_code(Mode::Uninstall, step).into()),
                step.id()
            );
        }
        assert_eq!(
            error_key(failure_code(Mode::Install, Step::Service).into()),
            "service"
        );
    }
}
