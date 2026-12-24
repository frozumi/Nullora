use nullora_win::{http, net};
use serde::Serialize;
use std::net::{IpAddr, ToSocketAddrs};
use std::sync::atomic::{AtomicUsize, Ordering};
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

fn public_target(address: IpAddr) -> bool {
    match address.to_canonical() {
        IpAddr::V4(address) => {
            let [first, second, third, _] = address.octets();
            !address.is_private()
                && !address.is_loopback()
                && !address.is_link_local()
                && !address.is_documentation()
                && first != 0
                && first < 224
                && !(first == 100 && (64..=127).contains(&second))
                && !(first == 192 && second == 0 && third == 0)
                && !(first == 198 && (18..=19).contains(&second))
        }
        IpAddr::V6(address) => {
            let [prefix, subnet, ..] = address.segments();
            prefix & 0xe000 == 0x2000
                && !(prefix == 0x2001 && subnet <= 0x01ff)
                && !(prefix == 0x2001 && subnet == 0x0db8)
                && prefix != 0x2002
        }
    }
}

fn one(url: &str, tun_luid: u64, tun_index: u32, timeout: Duration) -> CheckResult {
    let started = Instant::now();
    let target = http::parse_https(url);
    let label = target.as_ref().map(|t| t.host.clone()).unwrap_or_default();
    let fail = |via_tunnel: bool, reason: &'static str, error: String| CheckResult {
        ok: false,
        ms: started.elapsed().as_millis() as u64,
        target: label.clone(),
        via_tunnel,
        error: Some(error),
        reason: Some(reason),
        at: Some(Instant::now()),
    };
    let Some(t) = target else {
        return fail(false, "target", "not an https URL".into());
    };
    let host = t.host.to_ascii_lowercase();
    let domain = host.trim_end_matches('.');
    if t.path.contains('?')
        || (host.parse::<IpAddr>().is_err()
            && (!domain.contains('.')
                || [".local", ".localhost", ".internal", ".home.arpa"]
                    .iter()
                    .any(|suffix| domain.ends_with(suffix))))
    {
        return fail(
            false,
            "target",
            "use a public probe target without a query string".into(),
        );
    }
    let mut addrs = match (t.host.as_str(), t.port).to_socket_addrs() {
        Ok(addrs) => addrs,
        Err(e) => return fail(false, "dns", format!("dns: {e}")),
    };
    let Some(peer) = addrs.find_map(|address| {
        let ip = address.ip().to_canonical();
        (public_target(ip) && net::best_interface(ip).is_ok_and(|i| i == tun_index)).then_some(ip)
    }) else {
        return fail(
            false,
            "route",
            "no public target address via the tunnel".into(),
        );
    };
    match http::probe_status(url, timeout, peer) {
        Ok((_, source))
            if !net::has_source_address(tun_luid, tun_index, source)
                || !net::best_interface(peer).is_ok_and(|i| i == tun_index) =>
        {
            fail(
                false,
                "route",
                "the HTTPS connection did not confirm the tunnel".into(),
            )
        }
        Ok((200..=299, _)) => CheckResult {
            ok: true,
            ms: started.elapsed().as_millis() as u64,
            target: label,
            via_tunnel: true,
            error: None,
            reason: None,
            at: Some(Instant::now()),
        },
        Ok((code, _)) => fail(true, "response", format!("http {code}")),
        Err(e) => fail(false, "connection", e),
    }
}

pub const MIN_TIMEOUT: Duration = Duration::from_secs(5);
pub const CHECKS_DISABLED: &str = "checks disabled";
const MAX_ACTIVE_TARGETS: usize = 20;
static ACTIVE_TARGETS: AtomicUsize = AtomicUsize::new(0);

struct TargetSlot;

impl Drop for TargetSlot {
    fn drop(&mut self) {
        ACTIVE_TARGETS.fetch_sub(1, Ordering::Relaxed);
    }
}

pub fn run(targets: &[String], tunnel: Option<&net::Iface>, timeout: Duration) -> CheckResult {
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
    let Some(tun) = tunnel else {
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
    let (luid, index) = (tun.luid, tun.index);
    let (tx, rx) = channel();
    for url in targets {
        if ACTIVE_TARGETS.fetch_add(1, Ordering::Relaxed) >= MAX_ACTIVE_TARGETS {
            ACTIVE_TARGETS.fetch_sub(1, Ordering::Relaxed);
            break;
        }
        let slot = TargetSlot;
        let (tx, url) = (tx.clone(), url.clone());
        std::thread::spawn(move || {
            let _slot = slot;
            tx.send(one(&url, luid, index, timeout)).ok()
        });
    }
    drop(tx);
    let deadline = Instant::now() + timeout + Duration::from_millis(500);
    let mut failure: Option<CheckResult> = None;
    while let Ok(r) = rx.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
        if r.ok {
            return r;
        }
        if failure.as_ref().is_none_or(|previous| !previous.via_tunnel) {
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
        let result = run(&[], None, Duration::from_secs(5));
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
        let r = one("https://127.0.0.1:9", 0, 0, Duration::from_millis(300));
        assert!(!r.ok && !r.via_tunnel);
    }

    #[test]
    fn probe_addresses_are_public_and_credentials_are_not_returned() {
        for address in [
            "10.0.0.9",
            "100.64.0.1",
            "127.0.0.1",
            "::ffff:192.168.1.1",
            "fd00::1",
        ] {
            assert!(!public_target(address.parse().unwrap()));
        }
        for address in ["1.1.1.1", "2606:4700:4700::1111"] {
            assert!(public_target(address.parse().unwrap()));
        }
        let result = one(
            "https://example.test/health?token=synthetic-secret",
            1,
            1,
            MIN_TIMEOUT,
        );
        assert_eq!(result.reason, Some("target"));
        assert_eq!(result.target, "example.test");
    }
}
