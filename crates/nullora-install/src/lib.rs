pub mod flow;
pub mod host;
pub mod layout;
pub mod payload;
mod replacement;
pub mod shortcut;

pub use flow::{install, uninstall, Failure, InstallOptions, Lang, Phase, Step, UninstallOptions};
pub use host::{Host, WinHost};
pub use layout::Layout;
