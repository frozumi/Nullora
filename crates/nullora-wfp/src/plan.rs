use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::path::PathBuf;

pub type Net = (IpAddr, u8);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Layer {
    ConnectV4,
    ConnectV6,
    RecvAcceptV4,
    RecvAcceptV6,
    ForwardV4,
    ForwardV6,
}

impl Layer {
    pub const BUBBLE: [Layer; 4] = [
        Layer::ConnectV4,
        Layer::ConnectV6,
        Layer::RecvAcceptV4,
        Layer::RecvAcceptV6,
    ];
    pub const ALL: [Layer; 6] = [
        Layer::ConnectV4,
        Layer::ConnectV6,
        Layer::RecvAcceptV4,
        Layer::RecvAcceptV6,
        Layer::ForwardV4,
        Layer::ForwardV6,
    ];

    pub fn is_v6(self) -> bool {
        matches!(
            self,
            Layer::ConnectV6 | Layer::RecvAcceptV6 | Layer::ForwardV6
        )
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    Permit,
    Block,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Cond {
    App(PathBuf),
    LocalInterface(u64),
    Loopback,
    Protocol(u8),
    LocalPort(u16),
    RemotePort(u16),
    RemoteNet(Net),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FilterSpec {
    pub name: &'static str,
    pub layer: Layer,
    pub weight: u8,
    pub action: Action,
    pub conds: Vec<Cond>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VpnTransport {
    pub app: PathBuf,
    pub address: IpAddr,
    pub port: u16,
    pub protocol: u8,
}

pub const PRIVATE_ALL: [Net; 7] = [
    (IpAddr::V4(Ipv4Addr::new(10, 0, 0, 0)), 8),
    (IpAddr::V4(Ipv4Addr::new(172, 16, 0, 0)), 12),
    (IpAddr::V4(Ipv4Addr::new(192, 168, 0, 0)), 16),
    (IpAddr::V4(Ipv4Addr::new(169, 254, 0, 0)), 16),
    (IpAddr::V4(Ipv4Addr::new(100, 64, 0, 0)), 10),
    (IpAddr::V6(Ipv6Addr::new(0xfc00, 0, 0, 0, 0, 0, 0, 0)), 7),
    (IpAddr::V6(Ipv6Addr::new(0xfe80, 0, 0, 0, 0, 0, 0, 0)), 10),
];

pub const DNS_PORTS: [u16; 2] = [53, 853];

pub fn whole_pc(tun_luid: u64, vpn: &[VpnTransport], quarantined: bool) -> Vec<FilterSpec> {
    let mut rules = Vec::new();
    for layer in Layer::BUBBLE {
        if !quarantined {
            if tun_luid != 0 {
                rules.push(spec(
                    "tunnel",
                    layer,
                    15,
                    Action::Permit,
                    vec![Cond::LocalInterface(tun_luid)],
                ));
            }
            for peer in vpn
                .iter()
                .filter(|peer| peer.address.is_ipv6() == layer.is_v6())
            {
                rules.push(spec(
                    "VPN transport",
                    layer,
                    15,
                    Action::Permit,
                    vec![
                        Cond::App(peer.app.clone()),
                        Cond::RemoteNet((peer.address, if layer.is_v6() { 128 } else { 32 })),
                        Cond::RemotePort(peer.port),
                        Cond::Protocol(peer.protocol),
                    ],
                ));
            }
        }
        rules.push(spec(
            "loopback",
            layer,
            14,
            Action::Permit,
            vec![Cond::Loopback],
        ));
        let (client, server) = if layer.is_v6() { (546, 547) } else { (68, 67) };
        let dhcp_group = if layer.is_v6() {
            (IpAddr::V6(Ipv6Addr::new(0xff02, 0, 0, 0, 0, 0, 1, 2)), 128)
        } else {
            (IpAddr::V4(Ipv4Addr::BROADCAST), 32)
        };
        for network in PRIVATE_ALL
            .iter()
            .copied()
            .filter(|(address, _)| address.is_ipv6() == layer.is_v6())
            .chain(std::iter::once(dhcp_group))
        {
            rules.push(spec(
                "local DHCP",
                layer,
                12,
                Action::Permit,
                vec![
                    Cond::Protocol(17),
                    Cond::LocalPort(client),
                    Cond::RemotePort(server),
                    Cond::RemoteNet(network),
                ],
            ));
        }
        if layer.is_v6() {
            let link_local = (IpAddr::V6(Ipv6Addr::new(0xfe80, 0, 0, 0, 0, 0, 0, 0)), 10);
            let multicast = (IpAddr::V6(Ipv6Addr::new(0xff02, 0, 0, 0, 0, 0, 0, 0)), 16);
            for network in [link_local, multicast] {
                rules.push(spec(
                    "local IPv6 control",
                    layer,
                    12,
                    Action::Permit,
                    vec![Cond::Protocol(58), Cond::RemoteNet(network)],
                ));
            }
        }
        rules.push(spec(
            "block direct connections",
            layer,
            10,
            Action::Block,
            Vec::new(),
        ));
    }
    for layer in [Layer::ForwardV4, Layer::ForwardV6] {
        rules.push(spec(
            "block forwarded traffic",
            layer,
            10,
            Action::Block,
            Vec::new(),
        ));
    }
    rules
}

pub fn bubble(apps: &[PathBuf], tun_luid: u64, private: &[Net]) -> Vec<FilterSpec> {
    bubble_plan(apps, tun_luid, Some(private))
}

pub fn tunnel_only(apps: &[PathBuf], tun_luid: u64) -> Vec<FilterSpec> {
    bubble_plan(apps, tun_luid, None)
}

fn bubble_plan(apps: &[PathBuf], tun_luid: u64, local: Option<&[Net]>) -> Vec<FilterSpec> {
    let mut specs = Vec::new();
    for layer in Layer::BUBBLE {
        for app in apps {
            // Write one filter per alternative so every condition is a required match.
            let mut add = |name, weight, action, extra: Option<Cond>| {
                let mut conditions = vec![Cond::App(app.clone())];
                conditions.extend(extra);
                specs.push(spec(name, layer, weight, action, conditions));
            };
            if tun_luid != 0 {
                add(
                    "tunnel",
                    15,
                    Action::Permit,
                    Some(Cond::LocalInterface(tun_luid)),
                );
            }
            if let Some(private) = local {
                add("loopback", 14, Action::Permit, Some(Cond::Loopback));
                for port in DNS_PORTS {
                    add(
                        "dns outside tunnel",
                        13,
                        Action::Block,
                        Some(Cond::RemotePort(port)),
                    );
                }
                for &network in private
                    .iter()
                    .filter(|(ip, _)| ip.is_ipv6() == layer.is_v6())
                {
                    add(
                        "private networks",
                        12,
                        Action::Permit,
                        Some(Cond::RemoteNet(network)),
                    );
                }
            }
            add("everything else", 10, Action::Block, None);
        }
    }
    specs
}

pub fn lockdown(apps: &[PathBuf]) -> Vec<FilterSpec> {
    let mut specs = Vec::new();
    for layer in Layer::BUBBLE {
        for app in apps {
            let app = Cond::App(app.clone());
            specs.extend([
                spec(
                    "quarantine loopback",
                    layer,
                    14,
                    Action::Permit,
                    vec![app.clone(), Cond::Loopback],
                ),
                spec("quarantine", layer, 10, Action::Block, vec![app]),
            ]);
        }
    }
    specs
}

pub fn portal(apps: &[PathBuf], tun_luid: u64, private: &[Net]) -> Vec<FilterSpec> {
    bubble(apps, tun_luid, private)
        .into_iter()
        .filter(|f| f.weight != 13)
        .collect()
}

fn spec(
    name: &'static str,
    layer: Layer,
    weight: u8,
    action: Action,
    conds: Vec<Cond>,
) -> FilterSpec {
    FilterSpec {
        name,
        layer,
        weight,
        action,
        conds,
    }
}

pub fn v4_mask(prefix: u8) -> u32 {
    match prefix {
        0 => 0,
        p => u32::MAX << (32 - u32::from(p.min(32))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn claude() -> Vec<PathBuf> {
        vec![PathBuf::from(r"C:\Program Files\Claude\Claude.exe")]
    }

    #[test]
    fn empty_bubble_never_blocks_the_whole_pc() {
        assert!(bubble(&[], 7, &PRIVATE_ALL).is_empty());
    }

    #[test]
    fn every_filter_is_bound_to_the_apps() {
        let plan = bubble(&claude(), 7, &PRIVATE_ALL);
        assert!(plan
            .iter()
            .all(|f| f.conds.iter().any(|c| matches!(c, Cond::App(_)))));
    }

    #[test]
    fn table_from_architecture_md_on_each_bubble_layer() {
        let plan = bubble(&claude(), 7, &[]);
        assert_eq!(plan.len(), 5 * Layer::BUBBLE.len());
        for layer in Layer::BUBBLE {
            let w: Vec<(u8, Action)> = plan
                .iter()
                .filter(|f| f.layer == layer)
                .map(|f| (f.weight, f.action))
                .collect();
            assert_eq!(
                w,
                [
                    (15, Action::Permit),
                    (14, Action::Permit),
                    (13, Action::Block),
                    (13, Action::Block),
                    (10, Action::Block)
                ]
            );
        }
    }

    #[test]
    fn tunnel_permit_uses_the_luid_and_dns_is_blocked_on_53_and_853() {
        let plan = bubble(&claude(), 42, &[]);
        let tunnel = plan.iter().find(|f| f.weight == 15).unwrap();
        assert!(tunnel.conds.contains(&Cond::LocalInterface(42)));
        for layer in Layer::BUBBLE {
            for port in DNS_PORTS {
                assert!(plan.iter().any(|rule| {
                    rule.layer == layer
                        && rule.action == Action::Block
                        && rule.conds == [Cond::App(claude().remove(0)), Cond::RemotePort(port)]
                }));
            }
        }
    }

    #[test]
    fn each_app_gets_its_own_policy_in_every_layer() {
        let apps = [PathBuf::from("editor.exe"), PathBuf::from("viewer.exe")];
        for plan in [
            bubble(&apps, 42, &PRIVATE_ALL),
            tunnel_only(&apps, 42),
            lockdown(&apps),
        ] {
            for layer in Layer::BUBBLE {
                for app in &apps {
                    assert!(plan.iter().any(|rule| {
                        rule.layer == layer
                            && rule.action == Action::Block
                            && rule.conds == [Cond::App(app.clone())]
                    }));
                }
            }
            assert!(plan.iter().all(|rule| {
                let mut fields = rule.conds.iter().map(std::mem::discriminant);
                fields.all(|field| {
                    rule.conds
                        .iter()
                        .filter(|c| std::mem::discriminant(*c) == field)
                        .count()
                        == 1
                })
            }));
        }
    }

    #[test]
    fn a_missing_tunnel_never_adds_an_interface_exception() {
        let apps = [PathBuf::from("C:\\Test\\App.exe")];
        for plan in [bubble(&apps, 0, &[]), portal(&apps, 0, &[])] {
            assert!(plan.iter().all(|rule| !rule
                .conds
                .iter()
                .any(|cond| matches!(cond, Cond::LocalInterface(_)))));
            for layer in Layer::BUBBLE {
                assert!(plan.iter().any(|rule| rule.layer == layer
                    && rule.action == Action::Block
                    && rule.name == "everything else"));
            }
        }
    }

    #[test]
    fn private_permit_is_skipped_when_none_and_split_by_family() {
        assert!(bubble(&claude(), 1, &[]).iter().all(|f| f.weight != 12));
        let plan = bubble(&claude(), 1, &PRIVATE_ALL);
        for f in plan.iter().filter(|f| f.weight == 12) {
            for c in &f.conds {
                if let Cond::RemoteNet((ip, _)) = c {
                    assert_eq!(ip.is_ipv6(), f.layer.is_v6());
                }
            }
        }
    }

    #[test]
    fn lockdown_blocks_the_tunnel_too_and_portal_drops_only_dns() {
        let q = lockdown(&claude());
        assert!(q.iter().all(|f| f
            .conds
            .iter()
            .all(|c| !matches!(c, Cond::LocalInterface(_)))));
        assert!(lockdown(&[]).is_empty());
        let p = portal(&claude(), 1, &[]);
        assert!(p.iter().all(|f| f.weight != 13));
        assert!(p.iter().any(|f| f.weight == 15) && p.iter().any(|f| f.weight == 10));
    }

    #[test]
    fn whole_pc_blocks_both_address_families_and_forwarding() {
        let plan = whole_pc(42, &[], false);
        for layer in Layer::ALL {
            assert!(plan.iter().any(|rule| rule.layer == layer
                && rule.action == Action::Block
                && rule.conds.is_empty()));
        }
        for layer in Layer::BUBBLE {
            assert!(plan
                .iter()
                .any(|rule| rule.layer == layer && rule.conds == [Cond::LocalInterface(42)]));
        }
        assert!(plan
            .iter()
            .filter(|rule| !Layer::BUBBLE.contains(&rule.layer))
            .all(|rule| rule.action == Action::Block));
    }

    #[test]
    fn disconnected_pc_only_keeps_the_configured_vpn_transport() {
        let vpn = VpnTransport {
            app: PathBuf::from(r"C:\VPN\client.exe"),
            address: "2001:db8::8".parse().unwrap(),
            port: 443,
            protocol: 6,
        };
        let plan = whole_pc(0, std::slice::from_ref(&vpn), false);
        assert!(plan.iter().all(|rule| !rule
            .conds
            .iter()
            .any(|condition| matches!(condition, Cond::LocalInterface(_)))));
        let transport = plan
            .iter()
            .filter(|rule| rule.name == "VPN transport")
            .collect::<Vec<_>>();
        assert_eq!(transport.len(), 2);
        for rule in transport {
            assert!(rule.layer.is_v6());
            assert_eq!(
                rule.conds,
                [
                    Cond::App(vpn.app.clone()),
                    Cond::RemoteNet((vpn.address, 128)),
                    Cond::RemotePort(443),
                    Cond::Protocol(6)
                ]
            );
        }
        let quarantine = whole_pc(42, &[vpn], true);
        assert!(quarantine
            .iter()
            .all(|rule| rule.name != "VPN transport" && rule.name != "tunnel"));
    }

    #[test]
    fn masks() {
        assert_eq!(v4_mask(0), 0);
        assert_eq!(v4_mask(8), 0xFF00_0000);
        assert_eq!(v4_mask(32), u32::MAX);
    }
}
