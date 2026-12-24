use nullora_install::flow::{emergency_release_after, INSTALL_STEPS, UNINSTALL_STEPS};
use nullora_install::host::{LinkSpec, Registration};
use nullora_install::layout::{self, Layout};
use nullora_install::payload::Entry;
use nullora_install::{
    install, uninstall, Host, InstallOptions, Lang, Phase, Step, UninstallOptions,
};
use nullora_win::service::PROTECTION_FLAG;
use std::cell::{Cell, RefCell};
use std::fs;
use std::io::{self, Result};
use std::path::{Path, PathBuf};

struct TestDir(PathBuf);

impl TestDir {
    fn new(name: &str) -> Self {
        let dir = std::env::temp_dir().join(format!("nullora-setup-{}-{name}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        Self(dir)
    }

    fn setup(&self) -> PathBuf {
        let exe = self.0.join("Setup.exe");
        fs::write(&exe, b"setup").unwrap();
        exe
    }
}

impl Drop for TestDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[derive(Default)]
struct TestHost {
    service: Cell<bool>,
    running: Cell<bool>,
    fail_start: Cell<bool>,
    fail_release: Cell<bool>,
    fail_register: Cell<bool>,
    fail_link: Cell<bool>,
    registered_version: RefCell<Option<String>>,
    registration: RefCell<Option<String>>,
}

impl Host for TestHost {
    fn stop_ui(&self, _: &Path) {}

    fn service_exists(&self) -> Result<bool> {
        Ok(self.service.get())
    }

    fn service_was_running(&self) -> Result<bool> {
        Ok(self.running.get())
    }

    fn stop_service(&self) -> Result<()> {
        self.running.set(false);
        Ok(())
    }

    fn add_service(&self, exe: &Path) -> Result<()> {
        assert!(exe.is_file());
        self.service.set(true);
        Ok(())
    }

    fn start_service(&self) -> Result<()> {
        if self.fail_start.replace(false) {
            return Err(io::Error::other("test start failure"));
        }
        assert!(self.service.get());
        self.running.set(true);
        Ok(())
    }

    fn remove_service(&self) -> Result<()> {
        assert!(!self.running.get());
        self.service.set(false);
        Ok(())
    }

    fn secure_data_dir(&self, dir: &Path) -> Result<()> {
        assert!(dir.is_dir());
        Ok(())
    }

    fn release_rules(&self) -> std::result::Result<usize, String> {
        assert!(!self.running.get());
        if self.fail_release.get() {
            Err("test WFP failure".into())
        } else {
            Ok(4)
        }
    }

    fn register(&self, entry: &Registration) -> Result<()> {
        self.registered_version.replace(Some(entry.version.clone()));
        if self.fail_register.replace(false) {
            return Err(io::Error::other("test registration failure"));
        }
        self.registration
            .replace(Some(entry.uninstall_command.clone()));
        Ok(())
    }

    fn unregister(&self) -> Result<()> {
        self.registered_version.replace(None);
        self.registration.replace(None);
        Ok(())
    }

    fn link(&self, link: &Path, spec: &LinkSpec<'_>) -> Result<()> {
        if self.fail_link.get() && link.file_name() != Some(std::ffi::OsStr::new("Nullora.lnk")) {
            self.fail_link.set(false);
            return Err(io::Error::other("test shortcut failure"));
        }
        fs::create_dir_all(link.parent().unwrap())?;
        fs::write(link, spec.target.to_string_lossy().as_bytes())
    }

    fn remove_uninstaller(&self, path: &Path) -> Result<()> {
        fs::remove_file(path)
    }
}

fn files() -> Vec<Entry> {
    layout::SHIPPED_FILES
        .into_iter()
        .map(|name| Entry {
            name: name.into(),
            data: format!("current {name}").into_bytes(),
        })
        .collect()
}

fn names() -> Vec<String> {
    layout::SHIPPED_FILES.map(String::from).to_vec()
}

fn options() -> InstallOptions {
    InstallOptions {
        desktop_shortcut: true,
        lang: Lang::Ru,
        version: "0.1.0".into(),
    }
}

#[test]
fn setup_and_removal_keep_user_data_by_default() {
    let temp = TestDir::new("roundtrip");
    let layout = Layout::under(&temp.0);
    let host = TestHost::default();
    let mut steps = Vec::new();
    install(
        &host,
        &layout,
        &files(),
        &temp.setup(),
        &options(),
        &mut |step, phase| {
            if phase == Phase::Done {
                steps.push(step);
            }
        },
    )
    .unwrap();
    assert_eq!(steps, INSTALL_STEPS);
    assert!(host.running.get());
    assert!(host
        .registration
        .borrow()
        .as_ref()
        .unwrap()
        .ends_with("Uninstall-Nullora.exe\" --uninstall"));
    assert_eq!(fs::read(layout.uninstaller()).unwrap(), b"setup");
    assert!(layout.desktop_link().is_file());
    assert!(layout
        .menu_dir
        .join("Nullora - снять правила.lnk")
        .is_file());
    let policy = layout.data_dir.join("policy.json");
    let flag = layout.data_dir.join(PROTECTION_FLAG);
    fs::write(&policy, b"settings").unwrap();
    fs::write(&flag, b"on").unwrap();
    steps.clear();
    uninstall(
        &host,
        &layout,
        &names(),
        &UninstallOptions::default(),
        &mut |step, phase| {
            if phase == Phase::Done {
                steps.push(step);
            }
        },
    )
    .unwrap();
    assert_eq!(steps, UNINSTALL_STEPS);
    assert!(!host.service.get());
    assert!(host.registration.borrow().is_none());
    assert_eq!(fs::read(policy).unwrap(), b"settings");
    assert!(!flag.exists());
    assert!(!layout.install_dir.exists());
    assert!(!layout.desktop_link().exists());
    assert!(!layout.menu_dir.exists());
}

#[test]
fn failed_update_restores_files_and_restarts_the_previous_service() {
    let temp = TestDir::new("update-error");
    let layout = Layout::under(&temp.0);
    let host = TestHost {
        service: Cell::new(true),
        running: Cell::new(true),
        fail_start: Cell::new(true),
        ..Default::default()
    };
    fs::create_dir_all(&layout.install_dir).unwrap();
    fs::write(layout.app_exe(), b"old app").unwrap();
    fs::write(layout.service_exe(), b"old service").unwrap();
    let error = install(
        &host,
        &layout,
        &files(),
        &temp.setup(),
        &options(),
        &mut |_, _| {},
    )
    .unwrap_err();
    assert_eq!(error.step, Step::Service);
    assert_eq!(fs::read(layout.app_exe()).unwrap(), b"old app");
    assert_eq!(fs::read(layout.service_exe()).unwrap(), b"old service");
    assert!(!layout.uninstaller().exists());
    assert!(host.running.get());
}

#[test]
fn rollback_does_not_start_a_previously_stopped_service() {
    let temp = TestDir::new("update-stopped");
    let layout = Layout::under(&temp.0);
    let host = TestHost {
        service: Cell::new(true),
        fail_start: Cell::new(true),
        ..Default::default()
    };
    fs::create_dir_all(&layout.install_dir).unwrap();
    fs::write(layout.service_exe(), b"old service").unwrap();
    let error = install(
        &host,
        &layout,
        &files(),
        &temp.setup(),
        &options(),
        &mut |_, _| {},
    )
    .unwrap_err();
    assert_eq!(error.step, Step::Service);
    assert!(host.service.get());
    assert!(!host.running.get());
    assert_eq!(fs::read(layout.service_exe()).unwrap(), b"old service");
}

#[test]
fn shortcut_destination_is_preflighted_before_installing_or_stopping_the_app() {
    let temp = TestDir::new("shortcut-occupied");
    let layout = Layout::under(&temp.0);
    let host = TestHost::default();
    fs::create_dir_all(layout.desktop_link()).unwrap();
    let error = install(
        &host,
        &layout,
        &files(),
        &temp.setup(),
        &options(),
        &mut |_, _| {},
    )
    .unwrap_err();
    assert_eq!(error.step, Step::Prepare);
    assert!(!layout.install_dir.exists());
    assert!(!layout.data_dir.exists());
    assert!(layout.desktop_link().is_dir());
    assert!(host.registration.borrow().is_none());
    assert!(!host.service.get());
}

#[test]
fn late_registration_or_shortcut_errors_leave_a_retryable_install() {
    for (name, stage) in [("arp-retry", Step::Register), ("links-retry", Step::Links)] {
        let temp = TestDir::new(name);
        let layout = Layout::under(&temp.0);
        let host = TestHost::default();
        let setup = temp.setup();
        fs::create_dir_all(&layout.data_dir).unwrap();
        let policy = layout.data_dir.join("policy.json");
        fs::write(&policy, b"preserve my settings").unwrap();
        host.fail_register.set(stage == Step::Register);
        host.fail_link.set(stage == Step::Links);
        let error =
            install(&host, &layout, &files(), &setup, &options(), &mut |_, _| {}).unwrap_err();
        assert_eq!(error.step, stage);
        assert!(host.running.get());
        assert!(layout.uninstaller().is_file());
        assert!(!layout.desktop_link().exists());
        assert_eq!(host.registered_version.borrow().as_deref(), Some("0.1.0"));
        assert_eq!(host.registration.borrow().is_some(), stage == Step::Links);
        assert_eq!(
            layout.menu_dir.join("Nullora.lnk").exists(),
            stage == Step::Links
        );
        install(&host, &layout, &files(), &setup, &options(), &mut |_, _| {}).unwrap();
        assert!(host.running.get());
        assert!(host.registration.borrow().is_some());
        assert!(layout.desktop_link().is_file());
        assert_eq!(fs::read(policy).unwrap(), b"preserve my settings");
    }
}

#[test]
fn emergency_release_waits_for_closed_apps_and_keeps_rules_if_closing_fails() {
    let temp = TestDir::new("emergency");
    let layout = Layout::under(&temp.0);
    fs::create_dir_all(&layout.data_dir).unwrap();
    let flag = layout.data_dir.join(PROTECTION_FLAG);
    fs::write(&flag, b"on").unwrap();
    let host = TestHost {
        service: Cell::new(true),
        running: Cell::new(true),
        fail_release: Cell::new(true),
        ..Default::default()
    };
    let error = emergency_release_after(&host, &layout, || {
        assert!(!host.running.get());
        assert!(flag.is_file());
        Err("program still running".into())
    })
    .unwrap_err();
    assert_eq!(error, "program still running");
    assert!(flag.is_file());

    host.fail_release.set(false);
    assert_eq!(
        emergency_release_after(&host, &layout, || Ok(())).unwrap(),
        4
    );
    assert!(!flag.exists());
}

#[test]
fn failed_rules_removal_preserves_setup_for_retry_and_purge_is_explicit() {
    let temp = TestDir::new("removal-error");
    let layout = Layout::under(&temp.0);
    let host = TestHost::default();
    install(
        &host,
        &layout,
        &files(),
        &temp.setup(),
        &options(),
        &mut |_, _| {},
    )
    .unwrap();
    let flag = layout.data_dir.join(PROTECTION_FLAG);
    fs::write(&flag, b"on").unwrap();
    host.fail_release.set(true);
    let opts = UninstallOptions { purge_data: true };
    let error = uninstall(&host, &layout, &names(), &opts, &mut |_, _| {}).unwrap_err();
    assert_eq!(error.step, Step::Rules);
    assert!(host.running.get());
    assert!(layout.uninstaller().exists());
    assert!(flag.exists());
    host.running.set(false);
    let error = uninstall(&host, &layout, &names(), &opts, &mut |_, _| {}).unwrap_err();
    assert_eq!(error.step, Step::Rules);
    assert!(!host.running.get());
    host.fail_release.set(false);
    uninstall(&host, &layout, &names(), &opts, &mut |_, _| {}).unwrap();
    assert!(!layout.data_dir.exists());
}
