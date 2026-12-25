//! Offline import validation. A saved profile is inert: no scripts/includes,
//! fetch, network change or engine activation. Never return raw input as text.
use base64::{engine::general_purpose as b64, Engine};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::net::{IpAddr, SocketAddr};
use url::Url;

mod xray_preflight;
/// Only the bounded capability verdict crosses the native bridge.
pub fn can_prepare_xray(input: &[u8], expected: &Format) -> bool {
    let Some(raw) = std::str::from_utf8(input).ok() else {
        return false;
    };
    if parse_link(raw).as_ref() != Some(expected) {
        return false;
    }
    xray_preflight::compile(input).is_some()
}

pub const MAX_INPUT: usize = 256 * 1024;
pub const MAX_DRAFT: usize = 50;
pub const MAX_PROFILE: usize = 48 * 1024;
pub const INVALID: &str = "connections:invalid-input";
pub struct Secret(pub Vec<u8>);
impl Drop for Secret {
    fn drop(&mut self) {
        nullora_win::native_secrets::erase(&mut self.0)
    }
}
#[derive(Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Vless,
    Subscription,
    Wireguard,
    Openvpn,
}
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Format {
    pub kind: Kind,
    pub security: Option<String>,
    pub transport: Option<String>,
}
impl Format {
    pub fn label(&self) -> &'static str {
        match self.kind {
            Kind::Vless if self.security.as_deref() == Some("reality") => "VLESS REALITY",
            Kind::Vless => "VLESS TLS",
            Kind::Subscription => "Subscription",
            Kind::Wireguard => "WireGuard",
            Kind::Openvpn => "OpenVPN",
        }
    }
    pub fn stored_status(&self) -> &'static str {
        if self.kind == Kind::Subscription {
            "sourceStored"
        } else {
            "stored"
        }
    }
    pub fn valid(&self) -> bool {
        if self.kind != Kind::Vless {
            return self.security.is_none() && self.transport.is_none();
        }
        matches!(self.security.as_deref(), Some("tls" | "reality"))
            && matches!(self.transport.as_deref(), Some("tcp" | "ws" | "grpc"))
            && !(self.security.as_deref() == Some("reality")
                && self.transport.as_deref() == Some("ws"))
    }
}
pub struct Input {
    pub format: Format,
    pub raw: Secret,
}
pub struct Parsed {
    pub items: Vec<Input>,
    pub skipped: usize,
}
fn types(kind: Kind) -> Format {
    Format {
        kind,
        security: None,
        transport: None,
    }
}
pub fn clean_label(s: &str) -> bool {
    !s.is_empty()&&s.trim()==s&&s.chars().count()<=80&&!s.chars().any(|c|c.is_control()||matches!(c,'\u{061c}'|'\u{200e}'|'\u{200f}'|'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'))
}
fn clean_host(v: &str) -> bool {
    if v.is_empty() || v.len() > 253 {
        return false;
    }
    if v.parse::<IpAddr>().is_ok() {
        return true;
    }
    // A fully qualified name may end in one root dot, not a run of empty labels.
    let v = v.strip_suffix('.').unwrap_or(v);
    !v.is_empty()
        && v.split('.').all(|s| {
            !s.is_empty()
                && s.len() <= 63
                && !s.starts_with('-')
                && !s.ends_with('-')
                && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
        })
}
fn bounded_arg(s: &str, limit: usize) -> bool {
    s.len() <= limit
        && !s
            .chars()
            .any(|c| c.is_control() || matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'))
}
fn uuid(s: &str) -> bool {
    s.len() == 36
        && s.bytes().enumerate().all(|(i, b)| {
            if [8, 13, 18, 23].contains(&i) {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        })
}
fn parse_link(s: &str) -> Option<Format> {
    if s.len() > 8192
        || s.contains('\\')
        || s.chars().any(char::is_whitespace)
        || !bounded_arg(s, 8192)
    {
        return None;
    }
    let url = Url::parse(s).ok()?;
    let host = url.host_str()?.trim_matches(['[', ']']);
    if !clean_host(host) {
        return None;
    }
    if s.starts_with("https://")
        && url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
    {
        // Remote origin is never fetched by import, startup or preview. Tokens
        // in query/path must stay strictly on the encrypted native side.
        return Some(types(Kind::Subscription));
    }
    if !s.starts_with("vless://")
        || url.scheme() != "vless"
        || !uuid(url.username())
        || url.password().is_some()
        || url.port().is_none_or(|p| p == 0)
        || !matches!(url.path(), "" | "/")
    {
        return None;
    }
    let mut args = BTreeMap::new();
    for (k, v) in url.query_pairs() {
        if !matches!(
            &*k,
            "type"
                | "security"
                | "encryption"
                | "sni"
                | "fp"
                | "pbk"
                | "sid"
                | "spx"
                | "flow"
                | "alpn"
                | "host"
                | "path"
                | "serviceName"
                | "mode"
                | "headerType"
        ) || !bounded_arg(&v, 1024)
            || args.insert(k.to_string(), v.to_string()).is_some()
        {
            return None;
        }
    }
    let get = |key: &str| args.get(key).map(String::as_str);
    let secure = get("security")?;
    let transport = match get("type").unwrap_or("tcp") {
        "tcp" | "raw" => "tcp",
        "ws" => "ws",
        "grpc" => "grpc",
        _ => return None,
    };
    if !matches!(secure, "tls" | "reality")
        || get("encryption").is_some_and(|x| x != "none")
        || get("sni").is_some_and(|x| !clean_host(x))
        || get("fp").is_some_and(|x| {
            !matches!(
                x,
                "chrome"
                    | "firefox"
                    | "safari"
                    | "edge"
                    | "ios"
                    | "android"
                    | "qq"
                    | "360"
                    | "random"
                    | "randomized"
            )
        })
        || get("flow").is_some_and(|x| !x.is_empty() && x != "xtls-rprx-vision")
        || get("alpn").is_some_and(|x| !x.split(',').all(|a| matches!(a, "h2" | "http/1.1" | "h3")))
        || get("headerType").is_some_and(|x| x != "none")
    {
        return None;
    }
    if secure == "reality" {
        if transport == "ws"
            || get("sni").is_none()
            || get("pbk").is_none_or(|v| {
                b64::URL_SAFE_NO_PAD
                    .decode(v)
                    .map_or(true, |bytes| bytes.len() != 32)
            })
            || get("sid").is_some_and(|x| {
                x.len() > 16 || x.len() % 2 != 0 || !x.bytes().all(|b| b.is_ascii_hexdigit())
            })
        {
            return None;
        }
    } else if ["pbk", "sid", "spx"].iter().any(|k| args.contains_key(*k)) {
        return None;
    }
    if get("host").is_some_and(|v| transport != "ws" || !clean_host(v))
        || get("path").is_some_and(|v| transport != "ws" || !v.starts_with('/'))
        || get("serviceName").is_some_and(|_| transport != "grpc")
        || get("mode").is_some_and(|v| transport != "grpc" || !matches!(v, "gun" | "multi"))
    {
        return None;
    }
    Some(Format {
        kind: Kind::Vless,
        security: Some(secure.into()),
        transport: Some(transport.into()),
    })
}

fn cidr(s: &str) -> bool {
    let Some((ip, bits)) = s.split_once('/') else {
        return false;
    };
    let Ok(ip) = ip.parse::<IpAddr>() else {
        return false;
    };
    bits.parse::<u8>()
        .is_ok_and(|v| v <= if ip.is_ipv4() { 32 } else { 128 })
}
fn key32(s: &str) -> bool {
    b64::STANDARD.decode(s).is_ok_and(|mut v| {
        let ok = v.len() == 32;
        nullora_win::native_secrets::erase(&mut v);
        ok
    })
}
fn endpoint(s: &str) -> bool {
    s.parse::<SocketAddr>().is_ok_and(|v| v.port() > 0)
        || s.rsplit_once(':').is_some_and(|(host, port)| {
            clean_host(host) && !host.contains(':') && port.parse::<u16>().is_ok_and(|p| p > 0)
        })
}
fn wireguard(text: &str) -> bool {
    let (mut iface, mut peer, mut private, mut public, mut routes, mut ep) =
        (false, false, false, false, false, false);
    let mut seen = std::collections::BTreeSet::new();
    for raw in text.lines() {
        let line = raw.split('#').next().unwrap_or("").trim();
        if line.is_empty() {
            continue;
        }
        if line == "[Interface]" {
            if iface || peer {
                return false;
            }
            iface = true;
            continue;
        }
        if line == "[Peer]" {
            if !iface || peer {
                return false;
            }
            peer = true;
            continue;
        } // one remote per managed catalog record
        let Some((k, val)) = line.split_once('=') else {
            return false;
        };
        let k = k.trim();
        let v = val.trim();
        if !iface || !seen.insert((peer, k)) || v.is_empty() || v.len() > 2048 {
            return false;
        }
        let ok = match (peer, k) {
            (false, "PrivateKey") => {
                private = key32(v);
                private
            }
            (false, "Address") => v.split(',').all(|x| cidr(x.trim())),
            (false, "DNS") => v.split(',').all(|x| x.trim().parse::<IpAddr>().is_ok()),
            (false, "MTU") => v.parse::<u16>().is_ok_and(|n| (576..=9000).contains(&n)),
            (false, "ListenPort") => v.parse::<u16>().is_ok(),
            (true, "PublicKey") => {
                public = key32(v);
                public
            }
            (true, "PresharedKey") => key32(v),
            (true, "AllowedIPs") => {
                routes = v.split(',').all(|x| cidr(x.trim()));
                routes
            }
            (true, "Endpoint") => {
                ep = endpoint(v);
                ep
            }
            (true, "PersistentKeepalive") => v.parse::<u16>().is_ok(),
            _ => false,
        };
        if !ok {
            return false;
        }
    }
    iface && peer && private && public && routes && ep
}

fn openvpn(text: &str) -> bool {
    let (mut client, mut tun, mut remote) = (false, false, false);
    let mut blocks = std::collections::BTreeSet::new();
    let mut block: Option<&str> = None;
    let mut block_bytes = 0;
    let mut lines = 0;
    for raw in text.lines() {
        lines += 1;
        if lines > 1800 {
            return false;
        }
        let s = raw.trim();
        if s.len() > 4096 {
            return false;
        }
        if let Some(tag) = block {
            if s.strip_prefix("</").and_then(|v| v.strip_suffix('>')) == Some(tag) {
                if block_bytes == 0 {
                    return false;
                }
                block = None;
                continue;
            }
            // A restricted inline block: never accept a nested directive, path,
            // external reference, management command, include or script.
            if s.starts_with('<')
                || s.chars()
                    .any(|c| !(c.is_ascii_alphanumeric() || " +/=-:#".contains(c)))
            {
                return false;
            }
            block_bytes += s.len();
            continue;
        }
        if s.is_empty() || s.starts_with(['#', ';']) {
            continue;
        }
        if let Some(tag) = s.strip_prefix('<').and_then(|v| v.strip_suffix('>')) {
            if !matches!(tag, "ca" | "cert" | "key" | "tls-auth" | "tls-crypt")
                || !blocks.insert(tag)
            {
                return false;
            }
            block = Some(tag);
            block_bytes = 0;
            continue;
        }
        let p = s.split_ascii_whitespace().collect::<Vec<_>>();
        let ok = match p.as_slice() {
            ["client"] => {
                client = true;
                true
            }
            ["dev", "tun"] => {
                tun = true;
                true
            }
            ["remote", host, port] => {
                let ok = clean_host(host) && port.parse::<u16>().is_ok_and(|v| v > 0);
                remote |= ok;
                ok
            }
            ["proto", "udp" | "udp4" | "udp6" | "tcp-client" | "tcp4-client" | "tcp6-client"] => {
                true
            }
            ["nobind" | "persist-key" | "persist-tun" | "auth-nocache" | "auth-user-pass"
            | "remote-random"] => true,
            ["resolv-retry", "infinite"]
            | ["remote-cert-tls", "server"]
            | ["key-direction", "0" | "1"] => true,
            ["verb", n] => n.parse::<u8>().is_ok_and(|v| v <= 6),
            ["auth", "SHA256" | "SHA384" | "SHA512"] => true,
            ["cipher" | "data-ciphers" | "data-ciphers-fallback", v] => v
                .split(':')
                .all(|x| matches!(x, "AES-128-GCM" | "AES-256-GCM" | "CHACHA20-POLY1305")),
            ["tls-version-min", "1.2" | "1.3"] => true,
            _ => false,
        };
        if !ok {
            return false;
        }
    }
    block.is_none()
        && client
        && tun
        && remote
        && blocks.contains("ca")
        && blocks.contains("cert") == blocks.contains("key")
}

fn single(raw: &str, format: Format) -> Parsed {
    Parsed {
        items: vec![Input {
            format,
            raw: Secret(raw.as_bytes().to_vec()),
        }],
        skipped: 0,
    }
}
fn parse_lines(text: &str) -> Result<Parsed, &'static str> {
    let mut items = Vec::new();
    let mut skipped = 0;
    let mut count = 0;
    for line in text.lines().map(str::trim).filter(|s| !s.is_empty()) {
        count += 1;
        if count > 256 {
            return Err(INVALID);
        }
        if let Some(format) = parse_link(line) {
            if items.len() == MAX_DRAFT {
                return Err(INVALID);
            }
            items.push(Input {
                format,
                raw: Secret(line.as_bytes().to_vec()),
            });
        } else {
            skipped += 1;
        }
    }
    if items.is_empty() {
        Err(INVALID)
    } else {
        Ok(Parsed { items, skipped })
    }
}
pub fn parse(input: &[u8]) -> Result<Parsed, &'static str> {
    if input.is_empty() || input.len() > MAX_INPUT {
        return Err(INVALID);
    }
    let s = std::str::from_utf8(input).map_err(|_| INVALID)?.trim();
    if s.is_empty()
        || s.chars()
            .any(|c| c.is_control() && !matches!(c, '\n' | '\r' | '\t'))
    {
        return Err(INVALID);
    }
    let first = s
        .lines()
        .map(str::trim)
        .find(|v| !v.is_empty() && !v.starts_with(['#', ';']))
        .ok_or(INVALID)?;
    if first == "[Interface]" {
        return if s.len() <= MAX_PROFILE && wireguard(s) {
            Ok(single(s, types(Kind::Wireguard)))
        } else {
            Err(INVALID)
        };
    }
    if s.lines().map(str::trim).any(|s| s == "client") {
        return if s.len() <= MAX_PROFILE && openvpn(s) {
            Ok(single(s, types(Kind::Openvpn)))
        } else {
            Err(INVALID)
        };
    }
    if let Ok(v) = parse_lines(s) {
        return Ok(v);
    }
    if s.contains("://") || s.contains(['<', '>', '[', ']']) {
        return Err(INVALID);
    }
    // Offline decoding only: no URL requests. Bound before allocating and
    // disallow recursive base64, extra unknown lines are counted, not retained.
    let compact = Secret(s.bytes().filter(|b| !b.is_ascii_whitespace()).collect());
    let bytes = [
        b64::STANDARD,
        b64::STANDARD_NO_PAD,
        b64::URL_SAFE,
        b64::URL_SAFE_NO_PAD,
    ]
    .iter()
    .find_map(|e| e.decode(&compact.0).ok())
    .map(Secret)
    .ok_or(INVALID)?;
    let inner = std::str::from_utf8(&bytes.0).map_err(|_| INVALID)?;
    parse_lines(inner)
}

#[cfg(test)]
mod tests {
    use super::*;
    const V:&str="vless://00000000-0000-4000-8000-000000000001@edge.example.invalid:443?security=tls&type=ws&path=%2Fstream&sni=edge.example.invalid#private-person";
    fn vpn(input: &str, kind: Kind) -> bool {
        parse(input.as_bytes())
            .is_ok_and(|r| r.items.len() == 1 && r.items[0].format.kind == kind && r.skipped == 0)
    }
    #[test]
    fn endpoint_hosts_accept_a_single_dns_root_and_support_ip_literals() {
        assert!(clean_host("edge.example.invalid."));
        assert!(clean_host("192.0.2.1"));
        assert!(clean_host("2001:db8::1"));
        for s in [
            "edge.example.invalid..",
            ".example.invalid",
            "edge..example.invalid",
            ".",
            "..",
        ] {
            assert!(!clean_host(s));
        }
    }
    #[test]
    fn strict_vless_and_reference_are_inert_and_bounded() {
        assert!(vpn(V, Kind::Vless));
        assert!(vpn(
            "https://sub.example.invalid/path?token=redacted",
            Kind::Subscription
        ));
        assert!(vpn(&format!("vless://00000000-0000-4000-8000-000000000001@edge.invalid:443?security=reality&type=tcp&fp=chrome&sni=sni.invalid&pbk={}&sid=fefe",b64::URL_SAFE_NO_PAD.encode([7;32])),Kind::Vless));
        for bad in [
            "http://insecure.invalid/path",
            "https://u:pwd@sub.invalid/q",
            "file:///c:/private",
            "vless://invalid@x:443?security=tls",
            "vless://00000000-0000-4000-8000-000000000001@host:443?security=none",
        ] {
            assert!(parse(bad.as_bytes()).is_err(), "unexpected input accepted")
        }
        for suffix in [
            "&allowInsecure=1",
            "&security=tls",
            "&path=%00",
            "&foo=test",
        ] {
            let item = format!("{}{suffix}", V.split('#').next().unwrap());
            assert!(parse(item.as_bytes()).is_err())
        }
        let b = parse(format!("{V}\nunsupported://private-secret").as_bytes()).unwrap();
        assert_eq!(b.skipped, 1);
        assert_eq!(b.items.len(), 1);
    }
    #[test]
    fn subscription_content_decoded_offline_once_and_capped() {
        let encoded = b64::STANDARD.encode(format!("{V}\nhttps://sub.example.invalid/token"));
        assert_eq!(parse(encoded.as_bytes()).unwrap().items.len(), 2);
        assert!(parse(b64::STANDARD.encode(encoded).as_bytes()).is_err());
        assert!(parse("vless://bad\n".repeat(300).as_bytes()).is_err());
        assert!(parse(format!("{V}\n").repeat(51).as_bytes()).is_err());
        assert!(parse(&vec![b'a'; MAX_INPUT + 1]).is_err());
    }
    #[test]
    fn wireguard_checked_one_peer_and_no_hooks() {
        let k = b64::STANDARD.encode([1; 32]);
        let wg=format!("[Interface]\nPrivateKey = {k}\nAddress = 10.1.1.2/32, fd00::2/128\nDNS=10.1.1.1\n[Peer]\nPublicKey={k}\nAllowedIPs=0.0.0.0/0, ::/0\nEndpoint=vpn.example.invalid:51820");
        assert!(vpn(&wg, Kind::Wireguard));
        for variant in [
            wg.replace("10.1.1.2/32", "10.1.1.2/64"),
            wg.replace("DNS=", "PreUp="),
            wg.replace(&k, "!!!"),
            wg.replace("Endpoint=", "Table="),
            format!("{wg}\n[Peer]"),
            format!("{wg}\nEndpoint=two.example:80"),
        ] {
            assert!(parse(variant.as_bytes()).is_err())
        }
    }
    #[test]
    fn openvpn_narrow_inline_client_no_external_paths_or_executables() {
        let config="client\ndev tun\nproto udp\nremote vpn.example.invalid 1194\nnobind\nremote-cert-tls server\nauth-user-pass\n<ca>\n-----BEGIN CERTIFICATE-----\nAQID\n-----END CERTIFICATE-----\n</ca>";
        assert!(vpn(config, Kind::Openvpn));
        for extra in [
            "ca other.pem",
            "up script.cmd",
            "plugin foo.dll",
            "management localhost 1234",
            "auth-user-pass c:/private.txt",
            "config a.ovpn",
            "remote ambiguous/path 443",
            "<auth-user-pass>\nfoo\n</auth-user-pass>",
        ] {
            assert!(parse(format!("{config}\n{extra}").as_bytes()).is_err())
        }
        assert!(parse(config.replace("</ca>", "").as_bytes()).is_err());
    }
}
