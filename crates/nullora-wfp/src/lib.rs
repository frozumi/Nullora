pub mod plan;

#[cfg(windows)]
mod engine;

#[cfg(windows)]
pub use engine::{Engine, Result, Session, Txn, WfpError, PROVIDER_KEY, SUBLAYER_KEY};
pub use plan::{
    bubble, lockdown, portal, tunnel_only, whole_pc, Action, Cond, FilterSpec, Layer, Net,
    VpnTransport, PRIVATE_ALL,
};
