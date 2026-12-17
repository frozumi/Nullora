use nullora_win::{http, net};
use serde::Serialize;
use std::net::ToSocketAddrs;
use std::sync::mpsc::channel;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckResult {
    pub ok: bool,
    pub ms: u64,
    pub target: String,
    pub via_tunnel: bool,
    pub error: Option<String>,
    pub reason: Option<&'static str>,
    #[serde(skip)]
    pub at: Option<Instant>,
}

fn one(url: &str, tun_index: u32, timeout: Duration) -> CheckResult {
    let started = Instant::now();
    let fail = |via_tunnel: bool, reason: &'static str, error: String| CheckResult {
        ok: false,
        ms: started.elapsed().as_millis() as u64,
        target: url.to_string(),
        via_tunnel,
        error: Some(error),
        reason: Some(reason),
        at: Some(Instant::now()),
    };
    let Some(t) = http::parse_https(url) else {
        return fail(false, "target", "not an https URL".into());
    };
    let mut addrs = match (t.host.as_str(), t.port).to_socket_addrs() {
        Ok(addrs) => addrs.peekable(),
        Err(e) => return fail(false, "dns", format!("dns: {e}")),
    };
    if addrs.peek().is_none() {
        return fail(false, "dns", "no address".into());
    }
    let via_tunnel =
        addrs.all(|address| net::best_interface(address.ip()).is_ok_and(|i| i == tun_index));
    if !via_tunnel {
        return fail(false, "route", "route bypasses the tunnel".into());
    }
    match http::get_status(url, timeout) {
        Ok(200..=299) => CheckResult {
            ok: true,
            ms: started.elapsed().as_millis() as u64,
            target: url.to_string(),
            via_tunnel,
            error: None,
            reason: None,
            at: Some(Instant::now()),
        },
        Ok(code) => fail(via_tunnel, "response", format!("http {code}")),
        Err(e) => fail(via_tunnel, "connection", e),
    }
}

pub const MIN_TIMEOUT: Duration = Duration::from_secs(5);
pub const CHECKS_DISABLED: &str = "checks disabled";

pub fn run(targets: &[String], tun_index: Option<u32>, timeout: Duration) -> CheckResult {
    let timeout = timeout.max(MIN_TIMEOUT);
    if targets.is_empty() {
        return CheckResult {
            ok: false,
            ms: 0,
            target: String::new(),
            via_tunnel: false,
            error: Some(CHECKS_DISABLED.into()),
            reason: Some("disabled"),
            at: None,
        };
    }
    let Some(tun) = tun_index else {
        return CheckResult {
            ok: false,
            ms: 0,
            target: String::new(),
            via_tunnel: false,
            error: Some("no tunnel adapter".into()),
            reason: Some("tunnel"),
            at: Some(Instant::now()),
        };
    };
    let (tx, rx) = channel();
    for url in targets {
        let (tx, url) = (tx.clone(), url.clone());
        std::thread::spawn(move || tx.send(one(&url, tun, timeout)).ok());
    }
    drop(tx);
    let deadline = Instant::now() + timeout + Duration::from_millis(500);
    let mut failure: Option<CheckResult> = None;
    while let Ok(r) = rx.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
        if r.ok {
            return r;
        }
        if failure
            .as_ref()
            .map_or(true, |previous| !previous.via_tunnel)
        {
            failure = Some(r);
        }
    }
    failure.unwrap_or(CheckResult {
        ok: false,
        ms: timeout.as_millis() as u64,
        target: String::new(),
        via_tunnel: false,
        error: Some("timeout".into()),
        reason: Some("timeout"),
        at: Some(Instant::now()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn disabled_checks_do_not_report_a_probe() {
        let result = run(&[], Some(1), Duration::from_secs(5));
        assert!(!result.ok);
        assert!(result.at.is_none());
        assert_eq!(result.error.as_deref(), Some(CHECKS_DISABLED));
    }

    #[test]
    fn without_a_tunnel_nothing_is_sent() {
        let r = run(
            &["https://example.org".into()],
            None,
            Duration::from_secs(1),
        );
        assert!(!r.ok && r.error.as_deref() == Some("no tunnel adapter"));
    }

    #[test]
    fn a_target_outside_the_tunnel_is_a_failure() {
        let r = run(
            &["https://127.0.0.1:9".into()],
            Some(0),
            Duration::from_millis(300),
        );
        assert!(!r.ok && !r.via_tunnel);
    }
}
