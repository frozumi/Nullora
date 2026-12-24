use std::io;
use std::mem::{offset_of, size_of};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::ptr::{null_mut, read_unaligned};
use windows_sys::Win32::Foundation::ERROR_INSUFFICIENT_BUFFER;
use windows_sys::Win32::NetworkManagement::IpHelper::{
    FreeMibTable, GetBestInterfaceEx, GetExtendedTcpTable, GetIfTable2, GetUnicastIpAddressEntry,
    InitializeUnicastIpAddressEntry, MIB_IF_TABLE2, MIB_TCP6ROW_OWNER_PID, MIB_TCP6TABLE_OWNER_PID,
    MIB_TCPROW_OWNER_PID, MIB_TCPTABLE_OWNER_PID, MIB_TCP_STATE_ESTAB, MIB_UNICASTIPADDRESS_ROW,
    TCP_TABLE_OWNER_PID_CONNECTIONS,
};
use windows_sys::Win32::Networking::WinSock::{
    AF_INET, AF_INET6, IN6_ADDR, IN6_ADDR_0, IN_ADDR, IN_ADDR_0, SOCKADDR, SOCKADDR_IN,
    SOCKADDR_IN6, SOCKADDR_INET,
};

use crate::procs::from_wide;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Iface {
    pub luid: u64,
    pub index: u32,
    pub alias: String,
    pub description: String,
    pub up: bool,
    pub if_type: u32,
}

impl Iface {
    pub fn looks_like_tun(&self) -> bool {
        let name = format!("{} {}", self.alias, self.description).to_lowercase();
        [
            "wintun",
            "wireguard",
            "openvpn",
            "ovpn-dco",
            "tap-windows",
            "happ tunnel",
            "happ-xray",
            "incy-tun",
            "incy tunnel",
            "incytun",
            "xray",
            "sing-box",
            "v2ray",
        ]
        .iter()
        .any(|key| name.contains(key))
    }
}

pub fn pick_tunnel(list: Vec<Iface>) -> Option<Iface> {
    let mut candidates = list
        .into_iter()
        .filter(|i| i.up && i.luid != 0 && i.index != 0 && i.looks_like_tun());
    let first = candidates.next()?;
    candidates.next().is_none().then_some(first)
}

pub fn interfaces() -> std::io::Result<Vec<Iface>> {
    const IF_OPER_STATUS_UP: i32 = 1;
    const FILTER_INTERFACE: u8 = 0b10;
    unsafe {
        let mut t: *mut MIB_IF_TABLE2 = null_mut();
        let code = GetIfTable2(&mut t);
        if code != 0 {
            return Err(std::io::Error::from_raw_os_error(code as i32));
        }
        let rows = std::slice::from_raw_parts((*t).Table.as_ptr(), (*t).NumEntries as usize);
        let out = rows
            .iter()
            .filter(|r| r.InterfaceAndOperStatusFlags._bitfield & FILTER_INTERFACE == 0)
            .map(|r| Iface {
                luid: r.InterfaceLuid.Value,
                index: r.InterfaceIndex,
                alias: from_wide(&r.Alias),
                description: from_wide(&r.Description),
                up: r.OperStatus == IF_OPER_STATUS_UP,
                if_type: r.Type,
            })
            .collect();
        FreeMibTable(t as *const _);
        Ok(out)
    }
}

pub fn tunnel() -> Option<Iface> {
    interfaces().ok().and_then(pick_tunnel)
}

fn tcp_rows<T: Copy>(family: u16, row_offset: usize) -> io::Result<Vec<T>> {
    let read = |ptr, len: &mut u32| unsafe {
        GetExtendedTcpTable(
            ptr,
            len,
            0,
            u32::from(family),
            TCP_TABLE_OWNER_PID_CONNECTIONS,
            0,
        )
    };
    let mut bytes = 0;
    let code = read(null_mut(), &mut bytes);
    if code == 0 {
        return Ok(Vec::new());
    }
    if code != ERROR_INSUFFICIENT_BUFFER {
        return Err(io::Error::from_raw_os_error(code as i32));
    }
    for _ in 0..3 {
        let mut buffer = vec![0u32; (bytes as usize).div_ceil(size_of::<u32>())];
        let code = read(buffer.as_mut_ptr().cast(), &mut bytes);
        if code == ERROR_INSUFFICIENT_BUFFER {
            continue;
        }
        if code != 0 {
            return Err(io::Error::from_raw_os_error(code as i32));
        }
        let count = buffer.first().copied().unwrap_or_default() as usize;
        let capacity = buffer.len() * size_of::<u32>();
        if count == 0 {
            return Ok(Vec::new());
        }
        if count > capacity.saturating_sub(row_offset) / size_of::<T>() {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "short TCP table",
            ));
        }
        let rows = unsafe { buffer.as_ptr().cast::<u8>().add(row_offset) };
        // The callers use the documented C table rows, which contain only integers and byte arrays.
        return Ok((0..count)
            .map(|index| unsafe { read_unaligned(rows.cast::<T>().add(index)) })
            .collect());
    }
    Err(io::Error::from_raw_os_error(
        ERROR_INSUFFICIENT_BUFFER as i32,
    ))
}

pub fn established_tcp_peers() -> io::Result<Vec<(u32, SocketAddr)>> {
    let v4 = tcp_rows::<MIB_TCPROW_OWNER_PID>(AF_INET, offset_of!(MIB_TCPTABLE_OWNER_PID, table));
    let v6 =
        tcp_rows::<MIB_TCP6ROW_OWNER_PID>(AF_INET6, offset_of!(MIB_TCP6TABLE_OWNER_PID, table));
    if let (Err(error), Err(_)) = (&v4, &v6) {
        return Err(io::Error::other(error.to_string()));
    }
    let mut peers = Vec::new();
    for row in v4
        .unwrap_or_default()
        .into_iter()
        .filter(|row| row.dwState == MIB_TCP_STATE_ESTAB as u32)
    {
        let ip = IpAddr::V4(Ipv4Addr::from(row.dwRemoteAddr.to_ne_bytes()));
        peers.push((
            row.dwOwningPid,
            SocketAddr::new(ip, u16::from_be(row.dwRemotePort as u16)),
        ));
    }
    for row in v6
        .unwrap_or_default()
        .into_iter()
        .filter(|row| row.dwState == MIB_TCP_STATE_ESTAB as u32)
    {
        let ip = IpAddr::V6(Ipv6Addr::from(row.ucRemoteAddr)).to_canonical();
        peers.push((
            row.dwOwningPid,
            SocketAddr::new(ip, u16::from_be(row.dwRemotePort as u16)),
        ));
    }
    Ok(peers)
}

pub fn best_interface(ip: IpAddr) -> std::io::Result<u32> {
    let sockaddr = socket_address(ip);
    let mut index = 0u32;
    // SAFETY: the discriminated IPv4/IPv6 address lives through this synchronous call.
    let code =
        unsafe { GetBestInterfaceEx(std::ptr::from_ref(&sockaddr).cast::<SOCKADDR>(), &mut index) };
    match code {
        0 => Ok(index),
        c => Err(std::io::Error::from_raw_os_error(c as i32)),
    }
}

fn socket_address(ip: IpAddr) -> SOCKADDR_INET {
    match ip {
        IpAddr::V4(v4) => SOCKADDR_INET {
            Ipv4: SOCKADDR_IN {
                sin_family: AF_INET,
                sin_addr: IN_ADDR {
                    S_un: IN_ADDR_0 {
                        S_addr: u32::from_ne_bytes(v4.octets()),
                    },
                },
                ..Default::default()
            },
        },
        IpAddr::V6(v6) => SOCKADDR_INET {
            Ipv6: SOCKADDR_IN6 {
                sin6_family: AF_INET6,
                sin6_addr: IN6_ADDR {
                    u: IN6_ADDR_0 { Byte: v6.octets() },
                },
                ..Default::default()
            },
        },
    }
}

pub fn has_source_address(luid: u64, index: u32, address: IpAddr) -> bool {
    if luid == 0 || index == 0 {
        return false;
    }
    let mut row = MIB_UNICASTIPADDRESS_ROW::default();
    // SAFETY: the row is initialized, and the same output buffer is valid for both calls.
    unsafe {
        InitializeUnicastIpAddressEntry(&mut row);
        row.InterfaceLuid.Value = luid;
        row.Address = socket_address(address);
        GetUnicastIpAddressEntry(&mut row) == 0 && row.InterfaceIndex == index
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn iface(alias: &str, description: &str, if_type: u32) -> Iface {
        Iface {
            luid: 1,
            index: 1,
            alias: alias.into(),
            description: description.into(),
            up: true,
            if_type,
        }
    }

    #[test]
    fn tunnel_heuristic() {
        assert!(iface("happ-xray", "Happ Tunnel", 6).looks_like_tun());
        assert!(iface("incy-tun", "Virtual Adapter", 6).looks_like_tun());
        assert!(iface("v2raytun", "Virtual Adapter", 6).looks_like_tun());
        assert!(iface("x", "WireGuard Tunnel", 53).looks_like_tun());
        assert!(!iface(
            "Teredo Tunneling Pseudo-Interface",
            "Microsoft Teredo Tunneling Adapter",
            131
        )
        .looks_like_tun());
        assert!(!iface("Ethernet", "Realtek PCIe GbE", 6).looks_like_tun());
    }

    #[test]
    fn unrelated_virtual_interfaces_cannot_replace_the_vpn() {
        let mut other = iface("Radmin VPN", "Famatech Radmin VPN Ethernet Adapter", 53);
        other.luid = 7;
        let mut happ = iface("happ-xray", "Happ Tunnel", 53);
        happ.luid = 9;
        let mut down = iface("xray-old", "Xray", 6);
        down.up = false;
        let picked = pick_tunnel(vec![down, other.clone(), happ.clone()]).unwrap();
        assert_eq!(picked.luid, 9);
        assert!(pick_tunnel(vec![other]).is_none());
        assert!(pick_tunnel(vec![happ, iface("wg", "WireGuard Tunnel", 53)]).is_none());
        assert!(pick_tunnel(vec![iface("Ethernet", "Realtek", 6)]).is_none());
    }

    #[test]
    fn loopback_route_is_answered() {
        assert!(best_interface("127.0.0.1".parse().unwrap()).is_ok());
        assert!(!interfaces().unwrap().is_empty());
    }

    #[test]
    fn reads_ports_and_addresses_from_the_windows_tcp_table() {
        use std::net::{TcpListener, TcpStream};

        for address in ["127.0.0.1:0", "[::1]:0"] {
            let listener = TcpListener::bind(address).unwrap();
            let local = listener.local_addr().unwrap();
            let _client = TcpStream::connect(local).unwrap();
            let _server = listener.accept().unwrap();
            let peers = established_tcp_peers().unwrap();
            assert!(
                peers.contains(&(std::process::id(), local)),
                "missing {local}"
            );
        }
    }
}
