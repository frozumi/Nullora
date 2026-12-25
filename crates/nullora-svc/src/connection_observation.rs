//! Observe Windows' existing tunnel candidates; no VPN lifecycle or route changes.
use nullora_win::net::{self, Iface};
use serde::Serialize;
use serde_json::{json, Value};
use std::time::Instant;

#[derive(Default)]
pub(crate) struct Observation {
    at: Option<Instant>,
    count: Option<usize>,
    candidates: Vec<Candidate>,
}

#[derive(Serialize)]
struct Candidate {
    kind: &'static str,
    name: String,
    selected: bool,
}
const MAX_CANDIDATES: usize = 16;

fn label(alias: &str) -> String {
    if !alias.trim().is_empty()
        && alias.chars().count() <= 80
        && !alias.chars().any(|c| c.is_control() || matches!(c, '\u{061c}'|'\u{200e}'|'\u{200f}'|'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'))
    {
        alias.to_owned()
    } else {
        "Adapter".into()
    }
}
fn kind(i: &Iface) -> &'static str {
    let name = format!("{} {}", i.alias, i.description).to_lowercase();
    if name.contains("happ") {
        "happ"
    } else if ["xray", "sing-box", "v2ray"]
        .iter()
        .any(|v| name.contains(v))
    {
        "xray"
    } else if name.contains("wireguard") {
        "wireguard"
    } else if ["openvpn", "ovpn-dco", "tap-windows"]
        .iter()
        .any(|v| name.contains(v))
    {
        "openvpn"
    } else {
        "other"
    }
}
impl Observation {
    /// Exactly the old selector with richer typed observation. An error is not
    /// evidence of zero adapters; ambiguity never auto-selects an interface.
    pub fn poll(&mut self, now: Instant) -> Option<Iface> {
        self.sample(now, net::interfaces())
    }
    fn sample(&mut self, now: Instant, input: std::io::Result<Vec<Iface>>) -> Option<Iface> {
        let Ok(all) = input else {
            *self = Self::default();
            return None;
        };
        let recognized = all
            .iter()
            .filter(|i| i.up && i.luid != 0 && i.index != 0 && i.looks_like_tun());
        let count = recognized.clone().count();
        let selected = net::pick_tunnel(all.clone());
        self.candidates = recognized
            .take(MAX_CANDIDATES)
            .map(|i| Candidate {
                kind: kind(i),
                name: label(&i.alias),
                selected: selected
                    .as_ref()
                    .is_some_and(|s| s.luid == i.luid && s.index == i.index),
            })
            .collect();
        self.at = Some(now);
        self.count = Some(count);
        selected
    }
    pub fn status(&self, now: Instant) -> Value {
        let state = match self.count {
            None => "unavailable",
            Some(0) => "none",
            Some(1) => "unique",
            Some(_) => "ambiguous",
        };
        json!({"version":1,"external":{"state":state,
            "ageMs":self.at.map(|at|now.saturating_duration_since(at).as_millis().min(u128::from(u32::MAX)) as u64),
            "candidateCount":self.count,"truncated":self.count.is_some_and(|n|n>MAX_CANDIDATES),
            "candidates":self.candidates},"managed":{"activationAvailable":false}})
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn adapter(id: u32, name: &str) -> Iface {
        Iface {
            luid: u64::from(id),
            index: id,
            alias: name.into(),
            description: String::new(),
            up: true,
            if_type: 53,
        }
    }
    #[test]
    fn connection_observation_matches_old_selector_and_distinguishes_failure() {
        let mut o = Observation::default();
        let now = Instant::now();
        assert_eq!(o.status(now)["external"]["state"], "unavailable");
        let a = adapter(1, "Happ Tunnel");
        assert!(o.sample(now, Ok(vec![])).is_none());
        assert_eq!(o.status(now)["external"]["state"], "none");
        assert_eq!(o.sample(now, Ok(vec![a.clone()])), Some(a.clone()));
        let v = o.status(now + std::time::Duration::from_secs(2));
        assert_eq!(v["external"]["ageMs"], 2000);
        assert_eq!(v["external"]["candidates"][0]["kind"], "happ");
        assert_eq!(v["external"]["candidates"][0]["selected"], true);
        assert!(o
            .sample(now, Ok(vec![a, adapter(2, "WireGuard")]))
            .is_none());
        let v = o.status(now);
        assert_eq!(v["external"]["state"], "ambiguous");
        assert_eq!(v["external"]["candidateCount"], 2);
        assert_eq!(v["external"]["candidates"][0]["selected"], false);
        assert!(o
            .sample(now, Err(std::io::Error::other("fixture")))
            .is_none());
        let v = o.status(now);
        assert!(v["external"]["candidateCount"].is_null());
        assert!(v["external"]["ageMs"].is_null());
    }
    #[test]
    fn connection_observation_is_bounded_and_never_activates() {
        let now = Instant::now();
        let mut o = Observation::default();
        o.sample(now, Ok((1..=30).map(|id| adapter(id, "xray")).collect()));
        let v = o.status(now);
        assert_eq!(v["external"]["candidateCount"], 30);
        assert_eq!(v["external"]["candidates"].as_array().unwrap().len(), 16);
        assert_eq!(v["external"]["truncated"], true);
        assert_eq!(v["managed"]["activationAvailable"], false);
        assert_eq!(label("\u{202e}test"), "Adapter");
    }
}
