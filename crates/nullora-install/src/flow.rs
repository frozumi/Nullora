use crate::host::{Host, LinkSpec, Registration};
use crate::layout::{self, Layout};
use crate::payload::{self, Entry};
use crate::replacement::Replacement;
use std::collections::HashSet;
use std::fmt;
use std::io::{self, ErrorKind};
use std::path::Path;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Lang {
    Ru,
    En,
}

impl Lang {
    pub fn parse(code: &str) -> Self {
        if code.to_ascii_lowercase().starts_with("ru") {
            Lang::Ru
        } else {
            Lang::En
        }
    }

    fn link_names(self) -> (&'static str, &'static str) {
        match self {
            Lang::Ru => ("Nullora - снять правила.lnk", "Удалить Nullora.lnk"),
            Lang::En => ("Nullora - release rules.lnk", "Uninstall Nullora.lnk"),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Step {
    Prepare,
    Stop,
    Files,
    Data,
    Service,
    Register,
    Links,
    Rules,
}

impl Step {
    pub fn id(self) -> &'static str {
        match self {
            Step::Prepare => "prepare",
            Step::Stop => "stop",
            Step::Files => "files",
            Step::Data => "data",
            Step::Service => "service",
            Step::Register => "register",
            Step::Links => "links",
            Step::Rules => "rules",
        }
    }
}

pub const INSTALL_STEPS: [Step; 7] = [
    Step::Prepare,
    Step::Data,
    Step::Stop,
    Step::Files,
    Step::Service,
    Step::Register,
    Step::Links,
];

pub const UNINSTALL_STEPS: [Step; 6] = [
    Step::Stop,
    Step::Rules,
    Step::Service,
    Step::Links,
    Step::Files,
    Step::Register,
];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    Start,
    Done,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Failure {
    pub step: Step,
    pub message: String,
}

impl fmt::Display for Failure {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.step.id(), self.message)
    }
}

#[derive(Clone, Debug)]
pub struct InstallOptions {
    pub desktop_shortcut: bool,
    pub lang: Lang,
    pub version: String,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct UninstallOptions {
    pub purge_data: bool,
}

type Report<'a> = &'a mut dyn FnMut(Step, Phase);

fn stage<T>(
    step: Step,
    report: Report,
    work: impl FnOnce() -> Result<T, String>,
) -> Result<T, Failure> {
    report(step, Phase::Start);
    let value = work().map_err(|message| Failure { step, message })?;
    report(step, Phase::Done);
    Ok(value)
}

fn text(e: std::io::Error) -> String {
    e.to_string()
}

fn remove_file(path: &Path) -> io::Result<()> {
    match std::fs::remove_file(path) {
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(()),
        result => result,
    }
}

fn remove_empty_dir(path: &Path) -> io::Result<()> {
    match std::fs::remove_dir(path) {
        Err(e) if e.kind() == ErrorKind::NotFound || e.raw_os_error() == Some(145) => Ok(()),
        result => result,
    }
}

pub fn emergency_release(host: &dyn Host, layout: &Layout) -> Result<usize, String> {
    emergency_release_after(host, layout, || Ok(()))
}

pub fn emergency_release_after(
    host: &dyn Host,
    layout: &Layout,
    close_apps: impl FnOnce() -> Result<(), String>,
) -> Result<usize, String> {
    layout::ensure_plain_tree(&layout.data_dir).map_err(text)?;
    if host.service_exists().map_err(text)? {
        host.stop_service().map_err(text)?;
    }
    close_apps()?;
    remove_file(&layout.data_dir.join(nullora_win::service::PROTECTION_FLAG)).map_err(text)?;
    host.release_rules()
}

fn require_program_files(files: &[Entry]) -> Result<(), Failure> {
    let mut names = HashSet::new();
    for file in files {
        if !layout::SHIPPED_FILES.contains(&file.name.as_str()) || !names.insert(&file.name) {
            return Err(Failure {
                step: Step::Files,
                message: format!("unexpected file: {}", file.name),
            });
        }
    }
    let has = |name: &str| files.iter().any(|f| f.name == name);
    match layout::REQUIRED.iter().find(|name| !has(name)) {
        None => Ok(()),
        Some(name) => Err(Failure {
            step: Step::Files,
            message: format!("this setup does not contain {name}"),
        }),
    }
}

fn write_links(host: &dyn Host, layout: &Layout, opts: &InstallOptions) -> Result<(), String> {
    let (release_name, uninstall_name) = opts.lang.link_names();
    let app = layout.app_exe();
    let script = layout.emergency_script();
    let script_args = format!(
        "-NoProfile -ExecutionPolicy Bypass -File \"{}\"",
        script.display()
    );
    let open = LinkSpec {
        target: &app,
        args: "",
        work_dir: &layout.install_dir,
        description: "Nullora",
        icon: &app,
    };
    let powershell = layout::system_tool(r"WindowsPowerShell\v1.0\powershell.exe").map_err(text)?;
    let release = LinkSpec {
        target: &powershell,
        args: &script_args,
        work_dir: &layout.install_dir,
        description: release_name.trim_end_matches(".lnk"),
        icon: &app,
    };
    let uninstaller = layout.uninstaller();
    let remove = LinkSpec {
        target: &uninstaller,
        args: "--uninstall",
        work_dir: &layout.install_dir,
        description: uninstall_name.trim_end_matches(".lnk"),
        icon: &app,
    };
    host.link(&layout.menu_dir.join("Nullora.lnk"), &open)
        .map_err(text)?;
    host.link(&layout.menu_dir.join(release_name), &release)
        .map_err(text)?;
    host.link(&layout.menu_dir.join(uninstall_name), &remove)
        .map_err(text)?;
    let other = if opts.lang == Lang::Ru {
        Lang::En
    } else {
        Lang::Ru
    };
    let (old_release, old_remove) = other.link_names();
    for old in [old_release, old_remove] {
        remove_file(&layout.menu_dir.join(old)).map_err(text)?;
    }
    if opts.desktop_shortcut {
        host.link(&layout.desktop_link(), &open).map_err(text)?;
    } else {
        remove_file(&layout.desktop_link()).map_err(text)?;
    }
    Ok(())
}

// Only inspect the exact entries the installer may replace/remove, never the
// rest of the public desktop. A .lnk must be a regular file, not a directory
// or reparse point. This does not predict locks or subsequent I/O failures.
fn preflight_links(layout: &Layout) -> io::Result<()> {
    let check = |path: &Path| -> io::Result<()> {
        if layout::existing_metadata(path)?.is_some_and(|meta| !meta.is_file()) {
            return Err(io::Error::new(
                ErrorKind::InvalidInput,
                "expected a shortcut file",
            ));
        }
        Ok(())
    };
    check(layout.desktop_link().as_path())?;
    check(layout.menu_dir.join("Nullora.lnk").as_path())?;
    for lang in [Lang::Ru, Lang::En] {
        let (release, uninstall) = lang.link_names();
        for name in [release, uninstall] {
            check(layout.menu_dir.join(name).as_path())?;
        }
    }
    Ok(())
}

struct PreviousService {
    existed: bool,
    was_running: bool,
}

fn stop_for_setup(host: &dyn Host, layout: &Layout) -> io::Result<PreviousService> {
    let existed = host.service_exists()?;
    let was_running = existed && host.service_was_running()?;
    host.stop_ui(&layout.install_dir);
    if existed {
        host.stop_service()?;
    }
    Ok(PreviousService {
        existed,
        was_running,
    })
}

pub fn install(
    host: &dyn Host,
    layout: &Layout,
    files: &[Entry],
    setup_exe: &Path,
    opts: &InstallOptions,
    report: Report,
) -> Result<(), Failure> {
    require_program_files(files)?;
    let mut replacement = stage(Step::Prepare, report, || {
        for dir in [&layout.install_dir, &layout.data_dir, &layout.menu_dir] {
            layout::ensure_plain_ancestors(dir).map_err(text)?;
            layout::ensure_plain_tree(dir).map_err(text)?;
        }
        layout::ensure_plain_ancestors(&layout.desktop_dir).map_err(text)?;
        preflight_links(layout).map_err(text)?;
        Replacement::prepare(&layout.install_dir, files, setup_exe).map_err(text)
    })?;
    stage(Step::Data, report, || {
        std::fs::create_dir_all(&layout.data_dir).map_err(text)?;
        host.secure_data_dir(&layout.data_dir).map_err(text)
    })?;
    let previous = stage(Step::Stop, report, || {
        stop_for_setup(host, layout).map_err(text)
    })?;
    let files_written = stage(Step::Files, report, || {
        let names = files
            .iter()
            .map(|file| file.name.clone())
            .chain(std::iter::once(layout::UNINSTALLER.into()));
        replacement.apply(names).map_err(text)
    });
    let result = files_written.and_then(|()| {
        stage(Step::Service, report, || {
            if !previous.existed {
                host.add_service(&layout.service_exe()).map_err(text)?;
            }
            host.start_service().map_err(text)
        })
    });
    if let Err(mut failure) = result {
        let recovery = (|| {
            if failure.step == Step::Service {
                host.stop_service()?;
                if !previous.existed {
                    host.remove_service()?;
                }
            }
            replacement.rollback()?;
            if previous.was_running {
                host.start_service()?;
            }
            Ok::<_, io::Error>(())
        })();
        if let Err(error) = recovery {
            replacement.preserve_backup();
            failure.message = format!("{}; recovery failed: {error}", failure.message);
        }
        return Err(failure);
    }
    drop(replacement);
    stage(Step::Register, report, || {
        let bytes: usize = files.iter().map(|f| f.data.len()).sum();
        host.register(&Registration {
            version: opts.version.clone(),
            install_dir: layout.install_dir.clone(),
            uninstall_command: format!("\"{}\" --uninstall", layout.uninstaller().display()),
            icon: layout.app_exe(),
            size_kb: u32::try_from(bytes / 1024 + 1).unwrap_or(u32::MAX),
        })
        .map_err(text)
    })?;
    stage(Step::Links, report, || write_links(host, layout, opts))
}

fn remove_files(layout: &Layout, owned: &[String]) -> Result<(), String> {
    let names = owned.iter().map(String::as_str).chain(layout::LEGACY_FILES);
    for name in names.filter(|n| payload::safe_name(n)) {
        remove_file(&layout.install_dir.join(name)).map_err(text)?;
    }
    Ok(())
}

pub fn uninstall(
    host: &dyn Host,
    layout: &Layout,
    owned_files: &[String],
    opts: &UninstallOptions,
    report: Report,
) -> Result<(), Failure> {
    let previous = stage(Step::Stop, report, || {
        for dir in [&layout.install_dir, &layout.data_dir, &layout.menu_dir] {
            layout::ensure_plain_ancestors(dir).map_err(text)?;
            layout::ensure_plain_tree(dir).map_err(text)?;
        }
        layout::ensure_plain_ancestors(&layout.desktop_dir).map_err(text)?;
        stop_for_setup(host, layout).map_err(text)
    })?;
    stage(Step::Rules, report, || {
        host.release_rules().inspect_err(|_| {
            if previous.was_running {
                let _ = host.start_service();
            }
        })?;
        remove_file(&layout.data_dir.join(nullora_win::service::PROTECTION_FLAG)).map_err(text)
    })?;
    stage(Step::Service, report, || {
        host.remove_service().map_err(text)
    })?;
    stage(Step::Links, report, || {
        for lang in [Lang::Ru, Lang::En] {
            let (release, uninstall) = lang.link_names();
            for name in [release, uninstall] {
                remove_file(&layout.menu_dir.join(name)).map_err(text)?;
            }
        }
        remove_file(&layout.menu_dir.join("Nullora.lnk")).map_err(text)?;
        remove_empty_dir(&layout.menu_dir).map_err(text)?;
        remove_file(&layout.desktop_link()).map_err(text)
    })?;
    stage(Step::Files, report, || {
        remove_files(layout, owned_files)?;
        if opts.purge_data {
            layout::remove_owned_dir(&layout.data_dir).map_err(text)?;
        }
        Ok(())
    })?;
    stage(Step::Register, report, || host.unregister().map_err(text))?;
    host.remove_uninstaller(&layout.uninstaller())
        .and_then(|()| remove_empty_dir(&layout.install_dir))
        .map_err(|error| Failure {
            step: Step::Files,
            message: text(error),
        })
}
