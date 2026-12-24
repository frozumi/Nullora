use nullora_svc::api::{self, Request};
use nullora_win::net::{self, Iface};
use nullora_win::procs;
use nullora_win::registry::{self, Root};
use nullora_win::sysinfo::{self, ServiceState, WindowsInfo};
use serde::Serialize;
use serde_json::{json, Value};

const MIN_BUILD: u32 = 17763;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Compat {
    Confirmed,
    Likely,
    Unconfirmed,
}

struct Known {
    exe: &'static str,
    name: &'static str,
    compat: Compat,
}

const VPN_CLIENTS: &[Known] = &[
    Known {
        exe: "happ.exe",
        name: "Happ",
        compat: Compat::Confirmed,
    },
    Known {
        exe: "incy.exe",
        name: "INCY",
        compat: Compat::Unconfirmed,
    },
    Known {
        exe: "incy-desktop.exe",
        name: "INCY",
        compat: Compat::Unconfirmed,
    },
    Known {
        exe: "v2raytun.exe",
        name: "v2RayTun",
        compat: Compat::Unconfirmed,
    },
    Known {
        exe: "xray.exe",
        name: "Xray",
        compat: Compat::Confirmed,
    },
    Known {
        exe: "sing-box.exe",
        name: "sing-box",
        compat: Compat::Likely,
    },
    Known {
        exe: "v2rayn.exe",
        name: "v2rayN",
        compat: Compat::Likely,
    },
    Known {
        exe: "v2ray.exe",
        name: "V2Ray",
        compat: Compat::Likely,
    },
    Known {
        exe: "nekoray.exe",
        name: "NekoRay",
        compat: Compat::Likely,
    },
    Known {
        exe: "nekobox.exe",
        name: "NekoBox",
        compat: Compat::Likely,
    },
    Known {
        exe: "clash-verge.exe",
        name: "Clash Verge",
        compat: Compat::Likely,
    },
    Known {
        exe: "clash.exe",
        name: "Clash",
        compat: Compat::Likely,
    },
    Known {
        exe: "hiddify.exe",
        name: "Hiddify",
        compat: Compat::Likely,
    },
    Known {
        exe: "amneziavpn.exe",
        name: "AmneziaVPN",
        compat: Compat::Unconfirmed,
    },
    Known {
        exe: "wireguard.exe",
        name: "WireGuard",
        compat: Compat::Unconfirmed,
    },
    Known {
        exe: "openvpn.exe",
        name: "OpenVPN",
        compat: Compat::Unconfirmed,
    },
    Known {
        exe: "openvpn-gui.exe",
        name: "OpenVPN",
        compat: Compat::Unconfirmed,
    },
    Known {
        exe: "mullvad-vpn.exe",
        name: "Mullvad",
        compat: Compat::Unconfirmed,
    },
    Known {
        exe: "protonvpn.exe",
        name: "Proton VPN",
        compat: Compat::Unconfirmed,
    },
    Known {
        exe: "nordvpn.exe",
        name: "NordVPN",
        compat: Compat::Unconfirmed,
    },
    Known {
        exe: "expressvpn.exe",
        name: "ExpressVPN",
        compat: Compat::Unconfirmed,
    },
    Known {
        exe: "windscribe.exe",
        name: "Windscribe",
        compat: Compat::Unconfirmed,
    },
    Known {
        exe: "tailscale.exe",
        name: "Tailscale",
        compat: Compat::Unconfirmed,
    },
    Known {
        exe: "tailscale-ipn.exe",
        name: "Tailscale",
        compat: Compat::Unconfirmed,
    },
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct VpnClient {
    pub name: &'static str,
    pub exe: &'static str,
    pub compat: Compat,
}

pub fn vpn_clients(running: &[String]) -> Vec<VpnClient> {
    let mut found: Vec<VpnClient> = Vec::new();
    for k in VPN_CLIENTS {
        let up = running.iter().any(|r| r.eq_ignore_ascii_case(k.exe));
        if up && !found.iter().any(|f| f.name == k.name) {
            found.push(VpnClient {
                name: k.name,
                exe: k.exe,
                compat: k.compat,
            });
        }
    }
    found
}

#[derive(Debug, Clone, Serialize)]
pub struct Adapter {
    pub alias: String,
    pub description: String,
    pub luid: u64,
    pub tunnel: bool,
    pub virtual_switch: bool,
}

pub fn is_virtual_switch(i: &Iface) -> bool {
    let text = format!("{} {}", i.alias, i.description).to_lowercase();
    ["vethernet", "vswitch", "hyper-v", "wsl"]
        .iter()
        .any(|k| text.contains(k))
}

fn is_plumbing(i: &Iface) -> bool {
    let text = format!("{} {}", i.alias, i.description).to_lowercase();
    i.if_type == 24 || text.contains("wan miniport") || text.contains("bluetooth")
}

pub fn adapters(all: &[Iface]) -> Vec<Adapter> {
    all.iter()
        .filter(|i| i.up && !is_plumbing(i) && !i.alias.starts_with("Loopback"))
        .map(|i| Adapter {
            alias: i.alias.clone(),
            description: i.description.clone(),
            luid: i.luid,
            tunnel: i.looks_like_tun(),
            virtual_switch: is_virtual_switch(i),
        })
        .collect()
}

pub fn active_tunnels() -> std::io::Result<Vec<String>> {
    let interfaces = net::interfaces()?;
    Ok(adapters(&interfaces)
        .into_iter()
        .filter(|adapter| adapter.tunnel && !adapter.virtual_switch)
        .map(|adapter| adapter.alias)
        .collect())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Level {
    Good,
    Info,
    Warn,
    Bad,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Finding {
    pub id: &'static str,
    pub level: Level,
    pub detail: Option<String>,
}

pub struct Facts<'a> {
    pub windows: &'a WindowsInfo,
    pub admin: bool,
    pub bfe: ServiceState,
    pub service: ServiceState,
    pub dry_run: bool,
    pub adapters: &'a [Adapter],
    pub vpn: &'a [VpnClient],
    pub system_proxy: bool,
}

fn finding(id: &'static str, level: Level) -> Finding {
    Finding {
        id,
        level,
        detail: None,
    }
}

pub fn findings(f: &Facts) -> Vec<Finding> {
    let mut out = Vec::new();
    if f.windows.build < MIN_BUILD {
        out.push(Finding {
            detail: Some(f.windows.build.to_string()),
            ..finding("windowsOld", Level::Warn)
        });
    } else {
        out.push(finding("windowsOk", Level::Good));
    }
    match f.bfe {
        ServiceState::Running => out.push(finding("bfeOk", Level::Good)),
        _ => out.push(finding("bfeDown", Level::Bad)),
    }
    match (f.service, f.dry_run) {
        (_, true) => out.push(finding("serviceDry", Level::Info)),
        (ServiceState::Running, false) => out.push(finding("serviceOk", Level::Good)),
        (ServiceState::Missing, false) => out.push(finding("serviceMissing", Level::Warn)),
        (_, false) => out.push(finding("serviceStopped", Level::Bad)),
    }
    if !f.admin && f.service == ServiceState::Missing && !f.dry_run {
        out.push(finding("needAdmin", Level::Info));
    }
    let tunnels: Vec<_> = f
        .adapters
        .iter()
        .filter(|a| a.tunnel && !a.virtual_switch)
        .collect();
    match (f.vpn.is_empty(), tunnels.as_slice()) {
        (_, []) if f.system_proxy => out.push(finding("systemProxy", Level::Warn)),
        (true, []) => out.push(finding("noVpn", Level::Warn)),
        (false, []) => out.push(finding("vpnNoTun", Level::Warn)),
        (_, [tunnel]) => out.push(Finding {
            detail: Some(tunnel.alias.clone()),
            ..finding("tunOk", Level::Good)
        }),
        (_, tunnels) => out.push(Finding {
            detail: Some(
                tunnels
                    .iter()
                    .map(|adapter| adapter.alias.as_str())
                    .collect::<Vec<_>>()
                    .join(", "),
            ),
            ..finding("multiVpn", Level::Warn)
        }),
    }
    if let Some(v) = f.vpn.iter().find(|v| v.compat != Compat::Confirmed) {
        let id = if v.compat == Compat::Likely {
            "vpnLikely"
        } else {
            "vpnUnconfirmed"
        };
        out.push(Finding {
            detail: Some(v.name.to_string()),
            ..finding(id, Level::Info)
        });
    }
    if f.adapters.iter().any(|a| a.virtual_switch) {
        out.push(finding("virtualSwitch", Level::Info));
    }
    out
}

fn service_label(s: ServiceState) -> &'static str {
    match s {
        ServiceState::Missing => "missing",
        ServiceState::Stopped => "stopped",
        ServiceState::Starting => "starting",
        ServiceState::Running => "running",
        ServiceState::Stopping => "stopping",
        ServiceState::Other => "other",
    }
}

pub fn scan() -> Value {
    let windows = sysinfo::windows();
    let admin = sysinfo::is_admin();
    let bfe = sysinfo::service_state("BFE").unwrap_or(ServiceState::Other);
    let service = sysinfo::service_state("Nullora").unwrap_or(ServiceState::Other);
    // Enumeration errors are not evidence of an empty process or adapter list.
    let Ok(processes) = procs::processes() else {
        return json!({ "error": "scan failed" });
    };
    let running: Vec<String> = processes.into_iter().map(|p| p.name).collect();
    let vpn = vpn_clients(&running);
    let Ok(ifaces) = net::interfaces() else {
        return json!({ "error": "scan failed" });
    };
    let list = adapters(&ifaces);
    let reply = api::call(&Request::Status).ok();
    let dry_run = reply
        .as_ref()
        .is_some_and(|(pipe, _)| *pipe == api::DRY_PIPE);
    let settings = r"Software\Microsoft\Windows\CurrentVersion\Internet Settings";
    let configured =
        |key| registry::string(Root::User, settings, key).is_some_and(|v| !v.trim().is_empty());
    let system_proxy = configured("AutoConfigURL")
        || (registry::dword(Root::User, settings, "ProxyEnable") == Some(1)
            && configured("ProxyServer"));
    let facts = Facts {
        windows: &windows,
        admin,
        bfe,
        service,
        dry_run,
        adapters: &list,
        vpn: &vpn,
        system_proxy,
    };
    let found = findings(&facts);
    json!({
        "windows": {
            "product": windows.product,
            "version": windows.display_version,
            "build": windows.build,
        },
        "admin": admin,
        "bfe": service_label(bfe),
        "service": service_label(service),
        "reachable": reply.is_some(),
        "dryRun": dry_run,
        "protection": reply.as_ref().map(|(_, d)| json!({
            "state": d["state"],
            "filters": d["rules"]["filters"],
            "rules": d["rules"]["set"],
        })),
        "adapters": list,
        "vpn": vpn,
        "systemProxy": system_proxy,
        "findings": found,
        "processCount": running.len(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detected_vpn_clients_are_reserved_outside_bubbles() {
        assert!(VPN_CLIENTS
            .iter()
            .all(|client| nullora_policy::is_vpn_exe(client.exe)));
    }

    fn win(build: u32) -> WindowsInfo {
        WindowsInfo {
            product: "Windows 11 Pro".into(),
            display_version: None,
            build,
        }
    }

    fn adapter(alias: &str, tunnel: bool, vswitch: bool) -> Adapter {
        Adapter {
            alias: alias.into(),
            description: String::new(),
            luid: 1,
            tunnel,
            virtual_switch: vswitch,
        }
    }

    fn ids(list: &[Finding]) -> Vec<&'static str> {
        list.iter().map(|f| f.id).collect()
    }

    #[test]
    fn vpn_clients_are_recognised_once_and_graded() {
        let running = [
            "Happ.exe",
            "xray.exe",
            "openvpn.exe",
            "openvpn-gui.exe",
            "chrome.exe",
        ]
        .map(String::from);
        let v = vpn_clients(&running);
        let names: Vec<&str> = v.iter().map(|c| c.name).collect();
        assert_eq!(names, ["Happ", "Xray", "OpenVPN"]);
        assert_eq!(v[0].compat, Compat::Confirmed);
        assert_eq!(v[2].compat, Compat::Unconfirmed);
        assert!(vpn_clients(&["notepad.exe".to_string()]).is_empty());
    }

    #[test]
    fn a_healthy_machine_has_no_warnings() {
        let w = win(26100);
        let a = [adapter("happ-xray", true, false)];
        let v = vpn_clients(&["happ.exe".to_string()]);
        let f = findings(&Facts {
            windows: &w,
            admin: true,
            bfe: ServiceState::Running,
            service: ServiceState::Running,
            dry_run: false,
            adapters: &a,
            vpn: &v,
            system_proxy: false,
        });
        assert_eq!(ids(&f), ["windowsOk", "bfeOk", "serviceOk", "tunOk"]);
        assert!(f.iter().all(|x| x.level == Level::Good));
    }

    #[test]
    fn a_proxy_without_a_tunnel_is_not_reported_as_a_vpn() {
        let w = win(26100);
        let vpn = vpn_clients(&["incy.exe".into(), "v2raytun.exe".into()]);
        assert_eq!(vpn.len(), 2);
        assert!(vpn
            .iter()
            .all(|client| client.compat == Compat::Unconfirmed));
        let f = findings(&Facts {
            windows: &w,
            admin: true,
            bfe: ServiceState::Running,
            service: ServiceState::Running,
            dry_run: false,
            adapters: &[],
            vpn: &vpn,
            system_proxy: true,
        });
        let ids = ids(&f);
        assert!(ids.contains(&"systemProxy"));
        assert!(!ids.contains(&"tunOk"));
        assert!(!ids.contains(&"multiVpn"));
    }

    #[test]
    fn problems_are_named_plainly() {
        let w = win(10240);
        let a = [adapter("vEthernet (WSL)", false, true)];
        let v = vpn_clients(&["wireguard.exe".to_string(), "happ.exe".to_string()]);
        let f = findings(&Facts {
            windows: &w,
            admin: false,
            bfe: ServiceState::Stopped,
            service: ServiceState::Missing,
            dry_run: false,
            adapters: &a,
            vpn: &v,
            system_proxy: false,
        });
        let got = ids(&f);
        for id in [
            "windowsOld",
            "bfeDown",
            "serviceMissing",
            "needAdmin",
            "vpnNoTun",
            "vpnUnconfirmed",
            "virtualSwitch",
        ] {
            assert!(got.contains(&id), "missing {id}: {got:?}");
        }
        assert!(f.iter().any(|x| x.id == "bfeDown" && x.level == Level::Bad));
    }

    #[test]
    fn dry_run_is_reported_instead_of_a_running_service() {
        let w = win(26100);
        let f = findings(&Facts {
            windows: &w,
            admin: false,
            bfe: ServiceState::Running,
            service: ServiceState::Missing,
            dry_run: true,
            adapters: &[],
            vpn: &[],
            system_proxy: false,
        });
        let got = ids(&f);
        assert!(
            got.contains(&"serviceDry")
                && !got.contains(&"serviceOk")
                && !got.contains(&"needAdmin")
        );
        assert!(got.contains(&"noVpn"));
    }

    #[test]
    fn plumbing_adapters_are_hidden_and_switches_flagged() {
        let mk = |alias: &str, desc: &str, ty: u32, up: bool| Iface {
            luid: 1,
            index: 1,
            alias: alias.into(),
            description: desc.into(),
            up,
            if_type: ty,
        };
        let all = [
            mk("Ethernet", "Realtek", 6, true),
            mk("Подключение 6", "WAN Miniport (IP)", 131, true),
            mk("Loopback Pseudo-Interface 1", "Software Loopback", 24, true),
            mk(
                "vEthernet (WSL)",
                "Hyper-V Virtual Ethernet Adapter",
                6,
                true,
            ),
            mk("Wi-Fi", "Intel", 71, false),
        ];
        let list = adapters(&all);
        assert_eq!(list.len(), 2);
        assert!(list[1].virtual_switch && !list[0].virtual_switch);
    }
}
