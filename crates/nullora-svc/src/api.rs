use nullora_policy::Policy;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub const PIPE: &str = "nullora";
pub const DRY_PIPE: &str = "nullora-dry";
pub const MAX_PAUSE_MIN: u32 = 24 * 60;
pub const ACCESS_DENIED: &str = "access denied: Windows account";
pub const BUBBLE_CLOSE_CONFIRM: &str = "bubble:close-confirmation-required";
pub const BUBBLE_CONNECTION_APP: &str = "bubble:connection-app";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReviewedOutageApp {
    pub path: String,
    pub revision: String,
    pub scope: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "cmd", rename_all = "camelCase", deny_unknown_fields)]
pub enum Request {
    Status,
    Pause {
        #[serde(default)]
        minutes: Option<u32>,
    },
    Resume,
    ProtectNow,
    Check,
    Diagnose,
    VpnConnectionHints,
    Lockdown,
    Unlock,
    Release,
    EmergencyRelease {
        #[serde(default)]
        confirm: bool,
    },
    AckReopenedApps {
        paths: Vec<String>,
    },
    AckReviewedOutageApp {
        entry: ReviewedOutageApp,
    },
    SetupDone,
    Portal,
    PortalEnd,
    PolicyGet,
    PolicyDefault,
    PolicySet {
        policy: Box<Policy>,
        #[serde(default)]
        confirm: bool,
        #[serde(default, rename = "confirmClose", skip_serializing_if = "is_false")]
        confirm_close: bool,
    },
    Log {
        #[serde(default)]
        since: u64,
    },
    ClearLog,
    SetHistoryRetention {
        #[serde(rename = "expectedSession")]
        expected_session: String,
        #[serde(rename = "expectedRevision")]
        expected_revision: String,
        days: Option<u32>,
        #[serde(default)]
        confirm: bool,
    },
}

fn is_false(value: &bool) -> bool {
    !value
}

pub fn ok(data: Value) -> String {
    json!({ "ok": true, "data": data }).to_string()
}

pub fn err(message: impl Into<String>) -> String {
    json!({ "ok": false, "error": message.into() }).to_string()
}

pub fn parse_reply(line: &str) -> Result<Value, String> {
    let v: Value = serde_json::from_str(line).map_err(|e| format!("bad reply: {e}"))?;
    match v.get("ok").and_then(Value::as_bool) {
        Some(true) => Ok(v.get("data").cloned().unwrap_or(Value::Null)),
        _ => Err(v
            .get("error")
            .and_then(Value::as_str)
            .unwrap_or("unknown error")
            .to_string()),
    }
}

#[cfg(windows)]
pub fn call(req: &Request) -> Result<(&'static str, Value), String> {
    let line = serde_json::to_string(req).map_err(|e| e.to_string())?;
    let pid = nullora_win::service::process_id().map_err(|e| e.to_string())?;
    let pipe = if pid.is_some() { PIPE } else { DRY_PIPE };
    let reply = nullora_win::pipe::request_checked(pipe, &line, pid).map_err(|error| {
        if error.kind() == std::io::ErrorKind::PermissionDenied {
            ACCESS_DENIED.to_string()
        } else {
            format!("service is not running ({error})")
        }
    })?;
    parse_reply(&reply).map(|value| (pipe, value))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn requests_use_cmd_tags() {
        let r: Request = serde_json::from_str(r#"{"cmd":"pause","minutes":15}"#).unwrap();
        assert_eq!(r, Request::Pause { minutes: Some(15) });
        let r: Request = serde_json::from_str(r#"{"cmd":"pause"}"#).unwrap();
        assert_eq!(r, Request::Pause { minutes: None });
        assert_eq!(
            serde_json::to_string(&Request::ProtectNow).unwrap(),
            r#"{"cmd":"protectNow"}"#
        );
        assert!(serde_json::from_str::<Request>(r#"{"cmd":"rm -rf"}"#).is_err());
        assert!(serde_json::from_str::<Request>(r#"{"cmd":"pause","minutes":5,"x":1}"#).is_err());
    }

    #[test]
    fn replies_round_trip() {
        assert_eq!(parse_reply(&ok(json!({"a":1}))).unwrap(), json!({"a":1}));
        assert_eq!(parse_reply(&err("nope")).unwrap_err(), "nope");
        assert!(parse_reply("garbage").is_err());
    }
}
