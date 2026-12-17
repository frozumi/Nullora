use std::io::{Error, Result};
use std::path::Path;
use windows::core::{Interface, HSTRING};
use windows::Win32::Storage::EnhancedStorage::PKEY_AppUserModel_ID;
use windows::Win32::System::Com::StructuredStorage::{PropVariantClear, PROPVARIANT};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoUninitialize, IPersistFile, CLSCTX_INPROC_SERVER,
    COINIT_APARTMENTTHREADED,
};
use windows::Win32::System::Variant::VT_LPWSTR;
use windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore;
use windows::Win32::UI::Shell::{IShellLinkW, SHStrDupW, ShellLink};

pub struct LinkSpec<'a> {
    pub target: &'a Path,
    pub args: &'a str,
    pub work_dir: &'a Path,
    pub description: &'a str,
    pub icon: &'a Path,
}

fn save(link: &Path, spec: &LinkSpec) -> windows::core::Result<()> {
    let shell: IShellLinkW = unsafe { CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)? };
    unsafe {
        shell.SetPath(&HSTRING::from(spec.target.as_os_str()))?;
        shell.SetArguments(&HSTRING::from(spec.args))?;
        shell.SetWorkingDirectory(&HSTRING::from(spec.work_dir.as_os_str()))?;
        shell.SetDescription(&HSTRING::from(spec.description))?;
        shell.SetIconLocation(&HSTRING::from(spec.icon.as_os_str()), 0)?;
    }
    if spec
        .target
        .file_name()
        .is_some_and(|name| name.eq_ignore_ascii_case("Nullora.exe"))
    {
        let props: IPropertyStore = shell.cast()?;
        let mut value = PROPVARIANT::default();
        let app_id = HSTRING::from(nullora_win::shell::APP_USER_MODEL_ID);
        unsafe {
            let text = SHStrDupW(&app_id)?;
            let fields = &mut *value.Anonymous.Anonymous;
            fields.vt = VT_LPWSTR;
            fields.Anonymous.pwszVal = text;
            let result = props.SetValue(&PKEY_AppUserModel_ID, &value);
            PropVariantClear(&mut value).ok();
            result?;
            props.Commit()?;
        }
    }
    let file: IPersistFile = shell.cast()?;
    unsafe { file.Save(&HSTRING::from(link.as_os_str()), true) }
}

pub fn create(link: &Path, spec: &LinkSpec) -> Result<()> {
    if let Some(parent) = link.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let entered = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.is_ok();
    let saved = save(link, spec);
    if entered {
        unsafe { CoUninitialize() };
    }
    saved.map_err(Error::from)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_shortcut_file_is_written() {
        let dir = std::env::temp_dir().join(format!("nullora-link-{}", std::process::id()));
        let link = dir.join("Test.lnk");
        let target = std::env::current_exe().unwrap();
        let spec = LinkSpec {
            target: &target,
            args: "--flag",
            work_dir: target.parent().unwrap(),
            description: "Nullora test",
            icon: &target,
        };
        create(&link, &spec).unwrap();
        assert!(std::fs::metadata(&link).unwrap().len() > 100);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
