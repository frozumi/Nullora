use std::io::{Error, ErrorKind, Result};
use std::os::windows::ffi::OsStringExt;
use std::os::windows::fs::MetadataExt;
use std::path::{Path, PathBuf};
use windows::core::GUID;
use windows::Win32::System::Com::CoTaskMemFree;
use windows::Win32::UI::Shell::{
    FOLDERID_CommonPrograms, FOLDERID_ProgramData, FOLDERID_ProgramFiles, FOLDERID_PublicDesktop,
    SHGetKnownFolderPath, KF_FLAG_DONT_VERIFY,
};
use windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT;
use windows_sys::Win32::System::SystemInformation::GetSystemDirectoryW;

pub const APP_EXE: &str = "Nullora.exe";
pub const SERVICE_EXE: &str = "nullora-svc.exe";
pub const CLI_EXE: &str = "nlr.exe";
pub const EMERGENCY_SCRIPT: &str = "emergency-release.ps1";
pub const UNINSTALLER: &str = "Uninstall-Nullora.exe";
pub const REQUIRED: [&str; 4] = [APP_EXE, SERVICE_EXE, CLI_EXE, EMERGENCY_SCRIPT];
pub const LEGACY_FILES: [&str; 3] = ["install.ps1", "uninstall.ps1", "release-rules.cmd"];
pub const SHIPPED_FILES: [&str; 40] = [
    APP_EXE,
    SERVICE_EXE,
    CLI_EXE,
    EMERGENCY_SCRIPT,
    "LICENSE",
    "DISCLAIMER.md",
    "PRIVACY.md",
    "THIRD_PARTY_NOTICES.md",
    "TRADEMARK.md",
    "SECURITY.md",
    "README.md",
    "AUTHORS.md",
    "RECOVERY.md",
    "THREAT_MODEL.md",
    "DATA_FLOW.md",
    "COMPATIBILITY.md",
    "KNOWN_ISSUES.md",
    "NLR-HELP-APP_ICONS.md",
    "NLR-HELP-BUBBLE_ORGANIZER.md",
    "NLR-HELP-FONTS.md",
    "NLR-HELP-PROCESS_INSPECTOR.md",
    "NLR-HELP-BUILD.md",
    "NLR-HELP-CHANGELOG.md",
    "NLR-HELP-CODE_OF_CONDUCT.md",
    "NLR-HELP-CONTRIBUTING.md",
    "NLR-HELP-FAQ.md",
    "NLR-HELP-RELEASE.md",
    "NLR-HELP-RELEASE_NOTES.md",
    "NLR-HELP-ROADMAP.md",
    "NLR-HELP-SECURITY_AUDIT.md",
    "NLR-HELP-SUPPORT.md",
    "NLR-HELP-TESTING.md",
    "NLR-HELP-TEST_RESULTS.md",
    "NLR-HELP-AVATAR.png",
    "NLR-HELP-HOME.png",
    "NLR-HELP-BUBBLES.png",
    "NLR-HELP-SETTINGS.png",
    "LICENSES.zip",
    "SBOM.cdx.json",
    "BUILD-INFO.json",
];

const OWNED_DIR: &str = "Nullora";

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Layout {
    pub install_dir: PathBuf,
    pub data_dir: PathBuf,
    pub menu_dir: PathBuf,
    pub desktop_dir: PathBuf,
}

fn known_folder(id: &GUID) -> Result<PathBuf> {
    let path = unsafe { SHGetKnownFolderPath(id, KF_FLAG_DONT_VERIFY, None) }?;
    let result = PathBuf::from(std::ffi::OsString::from_wide(unsafe { path.as_wide() }));
    unsafe { CoTaskMemFree(Some(path.0.cast())) };
    Ok(result)
}

impl Layout {
    pub fn system() -> Result<Self> {
        Ok(Self {
            install_dir: known_folder(&FOLDERID_ProgramFiles)?.join(OWNED_DIR),
            data_dir: known_folder(&FOLDERID_ProgramData)?.join(OWNED_DIR),
            menu_dir: known_folder(&FOLDERID_CommonPrograms)?.join(OWNED_DIR),
            desktop_dir: known_folder(&FOLDERID_PublicDesktop)?,
        })
    }

    pub fn under(root: &Path) -> Self {
        Self {
            install_dir: root.join("Program Files").join(OWNED_DIR),
            data_dir: root.join("ProgramData").join(OWNED_DIR),
            menu_dir: root.join("Start Menu").join(OWNED_DIR),
            desktop_dir: root.join("Desktop"),
        }
    }

    pub fn app_exe(&self) -> PathBuf {
        self.install_dir.join(APP_EXE)
    }

    pub fn service_exe(&self) -> PathBuf {
        self.install_dir.join(SERVICE_EXE)
    }

    pub fn emergency_script(&self) -> PathBuf {
        self.install_dir.join(EMERGENCY_SCRIPT)
    }

    pub fn uninstaller(&self) -> PathBuf {
        self.install_dir.join(UNINSTALLER)
    }

    pub fn desktop_link(&self) -> PathBuf {
        self.desktop_dir.join("Nullora.lnk")
    }
}

pub fn system_tool(name: &str) -> Result<PathBuf> {
    let mut buffer = vec![0; 32768];
    let size = unsafe { GetSystemDirectoryW(buffer.as_mut_ptr(), buffer.len() as u32) } as usize;
    if size == 0 || size >= buffer.len() {
        return Err(Error::last_os_error());
    }
    Ok(PathBuf::from(std::ffi::OsString::from_wide(&buffer[..size])).join(name))
}

pub fn existing_metadata(path: &Path) -> Result<Option<std::fs::Metadata>> {
    match std::fs::symlink_metadata(path) {
        Ok(meta) if meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 => Err(Error::new(
            ErrorKind::InvalidInput,
            format!("unexpected link: {}", path.display()),
        )),
        Ok(meta) => Ok(Some(meta)),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}

pub fn ensure_plain_tree(dir: &Path) -> Result<()> {
    if let Some(meta) = existing_metadata(dir)? {
        if !meta.is_dir() {
            return Err(Error::new(
                ErrorKind::InvalidInput,
                format!("expected a folder: {}", dir.display()),
            ));
        }
        for item in std::fs::read_dir(dir)? {
            let path = item?.path();
            if existing_metadata(&path)?.is_some_and(|meta| meta.is_dir()) {
                ensure_plain_tree(&path)?;
            }
        }
    }
    Ok(())
}

pub fn ensure_plain_ancestors(path: &Path) -> Result<()> {
    if !path.is_absolute() {
        return Err(Error::new(
            ErrorKind::InvalidInput,
            "expected an absolute setup path",
        ));
    }
    for ancestor in path.ancestors() {
        if existing_metadata(ancestor)?.is_some_and(|meta| !meta.is_dir()) {
            return Err(Error::new(
                ErrorKind::InvalidInput,
                "setup requires a plain directory path",
            ));
        }
    }
    Ok(())
}

pub fn remove_owned_dir(dir: &Path) -> Result<()> {
    if dir.file_name().and_then(|n| n.to_str()) != Some(OWNED_DIR) || dir.parent().is_none() {
        return Err(Error::new(
            ErrorKind::InvalidInput,
            format!("refusing to delete {}", dir.display()),
        ));
    }
    ensure_plain_tree(dir)?;
    ensure_plain_ancestors(dir)?;
    match std::fs::remove_dir_all(dir) {
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(()),
        other => other,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_folder_named_nullora_can_be_deleted() {
        let root = std::env::temp_dir().join(format!("nullora-layout-{}", std::process::id()));
        let victim = root.join("Documents");
        std::fs::create_dir_all(&victim).unwrap();
        assert!(remove_owned_dir(&victim).is_err());
        assert!(remove_owned_dir(Path::new(r"C:\")).is_err());
        assert!(victim.exists());
        let ours = root.join("Nullora");
        std::fs::create_dir_all(&ours).unwrap();
        remove_owned_dir(&ours).unwrap();
        remove_owned_dir(&ours).unwrap();
        assert!(!ours.exists());
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_test_layout_stays_inside_its_root() {
        let root = Path::new(r"C:\scratch");
        let layout = Layout::under(root);
        for dir in [
            &layout.install_dir,
            &layout.data_dir,
            &layout.menu_dir,
            &layout.desktop_dir,
        ] {
            assert!(dir.starts_with(root), "{dir:?}");
        }
    }
}
