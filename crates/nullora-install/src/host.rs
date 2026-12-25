use crate::layout;
pub use crate::shortcut::LinkSpec;
use nullora_win::registry::{self, Root};
use nullora_win::service;
use nullora_win::sysinfo::{self, ServiceState};
use nullora_win::{identity, procs};
use std::io::{Error, ErrorKind, Result};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;
use windows_sys::Win32::Storage::FileSystem::{MoveFileExW, MOVEFILE_DELAY_UNTIL_REBOOT};

pub const ARP_KEY: &str = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Nullora";
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const ERROR_SERVICE_NOT_ACTIVE: i32 = 1062;
const POLL_STEP: Duration = Duration::from_millis(250);
const STOP_POLLS: u32 = 120;
const REMOVE_POLLS: u32 = 40;
const ADMINISTRATORS: &str = "*S-1-5-32-544";

pub struct Registration {
    pub version: String,
    pub install_dir: PathBuf,
    pub uninstall_command: String,
    pub icon: PathBuf,
    pub size_kb: u32,
}

pub trait Host {
    fn stop_ui(&self, install_dir: &Path);
    fn service_exists(&self) -> Result<bool>;
    fn service_was_running(&self) -> Result<bool>;
    fn stop_service(&self) -> Result<()>;
    fn remove_service(&self) -> Result<()>;
    fn add_service(&self, exe: &Path) -> Result<()>;
    fn start_service(&self) -> Result<()>;
    fn secure_data_dir(&self, dir: &Path) -> Result<()>;
    fn release_rules(&self) -> std::result::Result<usize, String>;
    fn register(&self, entry: &Registration) -> Result<()>;
    fn unregister(&self) -> Result<()>;
    fn link(&self, link: &Path, spec: &LinkSpec) -> Result<()>;
    fn remove_uninstaller(&self, path: &Path) -> Result<()>;
}

pub struct WinHost {
    arp_root: Root,
    arp_key: String,
}

impl WinHost {
    pub fn installed_version(&self) -> Option<String> {
        registry::string(self.arp_root, &self.arp_key, "DisplayVersion")
    }

    pub fn system() -> Self {
        Self::with_registry(Root::Machine, ARP_KEY)
    }

    pub fn with_registry(root: Root, key: &str) -> Self {
        Self {
            arp_root: root,
            arp_key: key.to_string(),
        }
    }
}

fn wide(path: &Path) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    path.as_os_str().encode_wide().chain(Some(0)).collect()
}

fn same_file(a: &Path, b: &Path) -> bool {
    a.to_string_lossy().to_lowercase() == b.to_string_lossy().to_lowercase()
}

fn icacls(args: &[&std::ffi::OsStr]) -> Result<()> {
    let out = Command::new(layout::system_tool("icacls.exe")?)
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()?;
    if out.status.success() {
        return Ok(());
    }
    let text = String::from_utf8_lossy(&out.stdout);
    Err(Error::other(format!(
        "icacls failed ({}): {}",
        out.status,
        text.lines().last().unwrap_or("").trim()
    )))
}

fn protect_root(dir: &Path) -> Result<()> {
    use windows::core::{HSTRING, PCWSTR};
    use windows::Win32::Foundation::LocalFree;
    use windows::Win32::Security::Authorization::ConvertStringSecurityDescriptorToSecurityDescriptorW;
    use windows::Win32::Security::{
        SetFileSecurityW, DACL_SECURITY_INFORMATION, OWNER_SECURITY_INFORMATION,
        PROTECTED_DACL_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR,
    };

    let mut acl = String::from("O:BAD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)");
    if let Some(sid) = identity::controller() {
        acl.push_str(&format!("(A;OICI;GRGX;;;{sid})"));
    }
    let mut descriptor = PSECURITY_DESCRIPTOR::default();
    unsafe {
        ConvertStringSecurityDescriptorToSecurityDescriptorW(
            &HSTRING::from(acl),
            1,
            &mut descriptor,
            None,
        )?;
        let result = SetFileSecurityW(
            PCWSTR(wide(dir).as_ptr()),
            OWNER_SECURITY_INFORMATION
                | DACL_SECURITY_INFORMATION
                | PROTECTED_DACL_SECURITY_INFORMATION,
            descriptor,
        )
        .ok();
        LocalFree(Some(windows::Win32::Foundation::HLOCAL(descriptor.0)));
        result.map_err(Error::from)
    }
}

fn state(name: &str) -> Result<ServiceState> {
    sysinfo::service_state(name)
}

fn wait_for(want: impl Fn(&ServiceState) -> bool, polls: u32, what: &str) -> Result<()> {
    for _ in 0..polls {
        if want(&state(service::NAME)?) {
            return Ok(());
        }
        std::thread::sleep(POLL_STEP);
    }
    Err(Error::new(ErrorKind::TimedOut, what.to_string()))
}

impl Host for WinHost {
    fn stop_ui(&self, install_dir: &Path) {
        let ours = install_dir.join(crate::layout::APP_EXE);
        let me = std::process::id();
        let Ok(running) = procs::processes() else {
            return;
        };
        for p in running {
            if p.pid == me || !p.name.eq_ignore_ascii_case(crate::layout::APP_EXE) {
                continue;
            }
            if let Ok(Some(info)) = procs::process_info(p.pid) {
                if same_file(Path::new(&info.path), &ours) {
                    let _ = procs::terminate_and_wait(p.pid, info.start, Duration::from_secs(2));
                }
            }
        }
    }

    fn service_exists(&self) -> Result<bool> {
        let exe = layout::Layout::system()?.service_exe();
        service::registered_as(service::NAME, &format!("\"{}\" service", exe.display()))
    }

    fn service_was_running(&self) -> Result<bool> {
        match state(service::NAME)? {
            ServiceState::Starting | ServiceState::Running => Ok(true),
            ServiceState::Stopping | ServiceState::Stopped => Ok(false),
            // Identity was just verified. A disappearing/unknown service cannot
            // be restored to a known prior state, so leave it alone.
            _ => Err(Error::other(
                "cannot determine the previous Nullora service state",
            )),
        }
    }

    fn stop_service(&self) -> Result<()> {
        if !self.service_exists()? {
            return Ok(());
        }
        match state(service::NAME)? {
            ServiceState::Missing | ServiceState::Stopped => return Ok(()),
            ServiceState::Stopping => {}
            _ => {
                if let Err(e) = service::stop(service::NAME) {
                    if e.raw_os_error() != Some(ERROR_SERVICE_NOT_ACTIVE) {
                        return Err(e);
                    }
                }
            }
        }
        wait_for(
            |s| matches!(s, ServiceState::Missing | ServiceState::Stopped),
            STOP_POLLS,
            "the Nullora service did not stop in 30 seconds",
        )
    }

    fn remove_service(&self) -> Result<()> {
        if !self.service_exists()? {
            return Ok(());
        }
        service::uninstall(service::NAME)?;
        wait_for(
            |s| matches!(s, ServiceState::Missing),
            REMOVE_POLLS,
            "Windows has not finished deleting the Nullora service; restart the computer and run setup again",
        )
    }

    fn add_service(&self, exe: &Path) -> Result<()> {
        service::install(
            service::NAME,
            service::DISPLAY,
            service::DESCRIPTION,
            &format!("\"{}\" service", exe.display()),
        )
    }

    fn start_service(&self) -> Result<()> {
        if !self.service_exists()? {
            return Err(ErrorKind::NotFound.into());
        }
        if !matches!(
            state(service::NAME)?,
            ServiceState::Running | ServiceState::Starting
        ) {
            service::start(service::NAME)?;
        }
        wait_for(
            |state| matches!(state, ServiceState::Running),
            STOP_POLLS,
            "the Nullora service did not start in 30 seconds",
        )
    }

    fn secure_data_dir(&self, dir: &Path) -> Result<()> {
        use std::ffi::OsStr;
        layout::ensure_plain_tree(dir)?;
        protect_root(dir)?;
        layout::ensure_plain_tree(dir)?;
        for item in std::fs::read_dir(dir)? {
            let path = item?.path();
            let child = path.as_os_str();
            icacls(&[
                child,
                OsStr::new("/setowner"),
                OsStr::new(ADMINISTRATORS),
                OsStr::new("/T"),
            ])?;
            icacls(&[child, OsStr::new("/reset"), OsStr::new("/T")])?;
        }
        Ok(())
    }

    fn release_rules(&self) -> std::result::Result<usize, String> {
        let engine = nullora_wfp::Engine::open(nullora_wfp::Session::Persistent)
            .map_err(|e| e.to_string())?;
        engine.release_all().map_err(|e| e.to_string())
    }

    fn register(&self, entry: &Registration) -> Result<()> {
        let (root, key) = (self.arp_root, self.arp_key.as_str());
        let text = |name: &str, value: &str| registry::set_string(root, key, name, value);
        text("DisplayName", "Nullora")?;
        text("DisplayVersion", &entry.version)?;
        text("Publisher", "Veyl Github")?;
        text("InstallLocation", &entry.install_dir.to_string_lossy())?;
        text("UninstallString", &entry.uninstall_command)?;
        text("DisplayIcon", &entry.icon.to_string_lossy())?;
        registry::set_dword(root, key, "EstimatedSize", entry.size_kb)?;
        registry::set_dword(root, key, "NoModify", 1)?;
        registry::set_dword(root, key, "NoRepair", 1)
    }

    fn unregister(&self) -> Result<()> {
        registry::delete_tree(self.arp_root, &self.arp_key)
    }

    fn link(&self, link: &Path, spec: &LinkSpec) -> Result<()> {
        crate::shortcut::create(link, spec)
    }

    fn remove_uninstaller(&self, path: &Path) -> Result<()> {
        match std::fs::remove_file(path) {
            Ok(()) => return Ok(()),
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(()),
            Err(e) if matches!(e.raw_os_error(), Some(5 | 32)) => {}
            Err(e) => return Err(e),
        }
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(Error::other)?;
        let retired = path.with_file_name(format!(".uninstaller-{}.old", stamp.as_nanos()));
        std::fs::rename(path, &retired)?;
        let ok = unsafe {
            MoveFileExW(
                wide(&retired).as_ptr(),
                std::ptr::null(),
                MOVEFILE_DELAY_UNTIL_REBOOT,
            )
        };
        if ok == 0 {
            let error = Error::last_os_error();
            std::fs::rename(retired, path)?;
            return Err(error);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_uninstall_entry_is_written_and_removed() {
        let key = format!(r"Software\NulloraSetupFixture-{}", std::process::id());
        let host = WinHost::with_registry(Root::User, &key);
        let entry = Registration {
            version: "9.9.9".into(),
            install_dir: PathBuf::from(r"C:\Program Files\Nullora"),
            uninstall_command: r#""C:\Program Files\Nullora\Uninstall-Nullora.exe" --uninstall"#
                .into(),
            icon: PathBuf::from(r"C:\Program Files\Nullora\Nullora.exe"),
            size_kb: 1234,
        };
        host.register(&entry).unwrap();
        assert_eq!(
            registry::string(Root::User, &key, "UninstallString").as_deref(),
            Some(entry.uninstall_command.as_str())
        );
        assert_eq!(
            registry::string(Root::User, &key, "DisplayVersion").as_deref(),
            Some("9.9.9")
        );
        host.unregister().unwrap();
        assert_eq!(registry::string(Root::User, &key, "DisplayName"), None);
    }

    #[test]
    fn only_the_exact_install_path_counts_as_ours() {
        assert!(same_file(
            Path::new(r"C:\Program Files\Nullora\Nullora.exe"),
            Path::new(r"c:\program files\nullora\NULLORA.EXE")
        ));
        assert!(!same_file(
            Path::new(r"C:\Users\x\Downloads\Nullora.exe"),
            Path::new(r"C:\Program Files\Nullora\Nullora.exe")
        ));
    }
}
