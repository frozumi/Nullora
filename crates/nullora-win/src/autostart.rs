use crate::registry::{self, Root};
use std::io::{self, ErrorKind};
use std::path::Path;

const KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const NAME: &str = "Nullora";
pub const HIDDEN_ARG: &str = "--tray";

fn launch_command(executable: &Path) -> io::Result<String> {
    let path = executable
        .to_str()
        .filter(|path| executable.is_absolute() && !path.contains('"'))
        .ok_or_else(|| io::Error::new(ErrorKind::InvalidInput, "invalid startup path"))?;
    let command = format!(r#""{path}" {HIDDEN_ARG}"#);
    if command.encode_utf16().count() > 260 {
        return Err(io::Error::new(
            ErrorKind::InvalidInput,
            "startup path is too long",
        ));
    }
    Ok(command)
}

pub fn enabled() -> bool {
    registry::string(Root::User, KEY, NAME).is_some_and(|command| !command.trim().is_empty())
}

pub fn enable(executable: &Path) -> io::Result<()> {
    registry::set_string(Root::User, KEY, NAME, &launch_command(executable)?)
}

pub fn disable() -> io::Result<()> {
    registry::delete_value(Root::User, KEY, NAME)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn startup_command_quotes_the_executable_and_requests_the_tray() {
        let exe = Path::new(r"C:\Program Files\Nullora\Nullora.exe");
        assert_eq!(
            launch_command(exe).unwrap(),
            r#""C:\Program Files\Nullora\Nullora.exe" --tray"#
        );
        assert!(launch_command(Path::new("Nullora.exe")).is_err());
    }
}
