use std::sync::mpsc::Sender;
use std::sync::{Mutex, OnceLock};
use windows_sys::Win32::System::Console::SetConsoleCtrlHandler;

static STOP: OnceLock<Mutex<Option<Sender<()>>>> = OnceLock::new();

unsafe extern "system" fn handler(_: u32) -> windows_sys::core::BOOL {
    if let Some(tx) = STOP.get().and_then(|m| m.lock().ok()?.take()) {
        tx.send(()).ok();
        std::thread::sleep(std::time::Duration::from_secs(3));
    }
    1
}

pub fn on_stop(tx: Sender<()>) -> std::io::Result<()> {
    *STOP
        .get_or_init(|| Mutex::new(None))
        .lock()
        .map_err(|_| std::io::Error::other("poisoned"))? = Some(tx);
    if unsafe { SetConsoleCtrlHandler(Some(handler), 1) } == 0 {
        return Err(std::io::Error::last_os_error());
    }
    Ok(())
}
