use crate::registry::{self, Root};
use std::io::{Error, ErrorKind, Result};
use std::ptr::null_mut;
use windows_sys::Win32::Foundation::{CloseHandle, LocalFree, HANDLE};
use windows_sys::Win32::Security::Authorization::{
    ConvertSidToStringSidW, ConvertStringSecurityDescriptorToSecurityDescriptorW,
    ConvertStringSidToSidW,
};
use windows_sys::Win32::Security::{
    CheckTokenMembership, CreateWellKnownSid, GetTokenInformation, RevertToSelf, TokenUser,
    WinBuiltinAdministratorsSid, PSECURITY_DESCRIPTOR, PSID, TOKEN_QUERY, TOKEN_USER,
};
use windows_sys::Win32::System::Pipes::ImpersonateNamedPipeClient;
use windows_sys::Win32::System::Threading::{
    GetCurrentProcess, GetCurrentThread, OpenProcessToken, OpenThreadToken,
};

const KEY: &str = r"SOFTWARE\Nullora";
const VALUE: &str = "Controller";

pub(crate) struct SecurityDescriptor(pub PSECURITY_DESCRIPTOR);

// The descriptor is owned and Windows can free it from any thread.
unsafe impl Send for SecurityDescriptor {}

impl Drop for SecurityDescriptor {
    fn drop(&mut self) {
        unsafe { LocalFree(self.0) };
    }
}

pub(crate) fn security_descriptor(sddl: &str) -> Result<SecurityDescriptor> {
    let wide: Vec<u16> = sddl.encode_utf16().chain(Some(0)).collect();
    let mut descriptor = null_mut();
    if unsafe {
        ConvertStringSecurityDescriptorToSecurityDescriptorW(
            wide.as_ptr(),
            1,
            &mut descriptor,
            null_mut(),
        )
    } == 0
    {
        return Err(Error::last_os_error());
    }
    Ok(SecurityDescriptor(descriptor))
}

struct Token(HANDLE);

impl Drop for Token {
    fn drop(&mut self) {
        unsafe { CloseHandle(self.0) };
    }
}

fn token_sid(token: &Token) -> Result<String> {
    let mut size = 0;
    unsafe { GetTokenInformation(token.0, TokenUser, null_mut(), 0, &mut size) };
    if size == 0 {
        return Err(Error::last_os_error());
    }
    let mut buffer = vec![0usize; (size as usize).div_ceil(std::mem::size_of::<usize>())];
    if unsafe {
        GetTokenInformation(
            token.0,
            TokenUser,
            buffer.as_mut_ptr().cast(),
            size,
            &mut size,
        )
    } == 0
    {
        return Err(Error::last_os_error());
    }
    let user = unsafe { &*buffer.as_ptr().cast::<TOKEN_USER>() };
    sid_string(user.User.Sid)
}

pub(crate) fn sid_string(sid: PSID) -> Result<String> {
    let mut text = null_mut();
    if unsafe { ConvertSidToStringSidW(sid, &mut text) } == 0 {
        return Err(Error::last_os_error());
    }
    let len = (0..184)
        .find(|&i| unsafe { *text.add(i) } == 0)
        .unwrap_or(184);
    let sid = String::from_utf16_lossy(unsafe { std::slice::from_raw_parts(text, len) });
    unsafe { LocalFree(text.cast()) };
    Ok(sid)
}

pub fn current_sid() -> Result<String> {
    let mut token = null_mut();
    if unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) } == 0 {
        return Err(Error::last_os_error());
    }
    token_sid(&Token(token))
}

fn administrator(token: HANDLE) -> bool {
    let mut sid = [0usize; 16];
    let mut len = std::mem::size_of_val(&sid) as u32;
    let mut member = 0;
    unsafe {
        CreateWellKnownSid(
            WinBuiltinAdministratorsSid,
            null_mut(),
            sid.as_mut_ptr().cast(),
            &mut len,
        ) != 0
            && CheckTokenMembership(token, sid.as_ptr().cast_mut().cast(), &mut member) != 0
            && member != 0
    }
}

pub fn current_is_admin() -> bool {
    administrator(null_mut())
}

pub struct Peer {
    sid: String,
    admin: bool,
}

impl Peer {
    pub fn can_control(&self, controller: Option<&str>) -> bool {
        self.admin || self.sid == "S-1-5-18" || controller == Some(self.sid.as_str())
    }
}

pub(crate) fn pipe_peer(pipe: HANDLE) -> Result<Peer> {
    if unsafe { ImpersonateNamedPipeClient(pipe) } == 0 {
        return Err(Error::last_os_error());
    }
    let mut token = null_mut();
    let open = unsafe { OpenThreadToken(GetCurrentThread(), TOKEN_QUERY, 1, &mut token) } != 0;
    let error = Error::last_os_error();
    if unsafe { RevertToSelf() } == 0 {
        std::process::abort();
    }
    if !open {
        return Err(error);
    }
    let token = Token(token);
    Ok(Peer {
        sid: token_sid(&token)?,
        admin: administrator(token.0),
    })
}

pub fn valid_sid(sid: &str) -> bool {
    if sid.len() > 183
        || !sid.starts_with("S-1-")
        || !sid[2..].bytes().all(|c| c.is_ascii_digit() || c == b'-')
    {
        return false;
    }
    let text: Vec<u16> = sid.encode_utf16().chain(Some(0)).collect();
    let mut value: PSID = null_mut();
    if unsafe { ConvertStringSidToSidW(text.as_ptr(), &mut value) } == 0 {
        return false;
    }
    unsafe { LocalFree(value) };
    true
}

pub fn controller() -> Option<String> {
    registry::string(Root::Machine, KEY, VALUE).filter(|sid| valid_sid(sid))
}

pub fn remember_controller(sid: &str) -> Result<()> {
    if !valid_sid(sid) {
        return Err(Error::new(
            ErrorKind::InvalidInput,
            "invalid Windows account",
        ));
    }
    if controller().is_none() {
        registry::set_string(Root::Machine, KEY, VALUE, sid)?;
    }
    Ok(())
}

pub fn forget_controller() -> Result<()> {
    registry::delete_tree(Root::Machine, KEY)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_unassigned_account_has_no_control() {
        let sid = current_sid().unwrap();
        let peer = Peer {
            sid: sid.clone(),
            admin: false,
        };
        assert!(peer.can_control(Some(&sid)));
        assert!(!peer.can_control(Some("S-1-5-19")));
        assert!(!peer.can_control(None));
        assert!(!valid_sid("S-1-5-18)(A;;GA;;;WD"));
    }
}
