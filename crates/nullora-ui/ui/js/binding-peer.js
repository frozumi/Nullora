import { classifySelector } from './selector-plan.js';

export const MAX_BINDING_HINTS = 12;
const plain = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const lower = value => String(value).replace(/[A-Z]/g,c=>c.toLowerCase());
const vpn = new Set([
  'happ.exe','happd.exe','incy.exe','incy-desktop.exe','v2raytun.exe','xray.exe','sing-box.exe','v2rayn.exe','v2ray.exe',
  'nekoray.exe','nekobox.exe','clash-verge.exe','clash.exe','hiddify.exe','amneziavpn.exe','wireguard.exe','openvpn.exe',
  'openvpn-gui.exe','openvpnserv.exe','mullvad-vpn.exe','protonvpn.exe','nordvpn.exe','expressvpn.exe','windscribe.exe',
  'tailscale.exe','tailscale-ipn.exe','hysteria.exe','mihomo.exe',
]);
const reserved = new Set([...vpn, 'winlogon.exe','csrss.exe','lsass.exe','services.exe','svchost.exe','wininit.exe','smss.exe',
  'explorer.exe','dwm.exe','system','registry','fontdrvhost.exe','sihost.exe','taskhostw.exe','ctfmon.exe','lsm.exe',
  'nullora.exe','nullora-svc.exe','nullorasetup.exe','nlr.exe']);
export function recognizedVpnExe(name) { return typeof name === 'string' && vpn.has(lower(name)); }
export function reservedTransportExe(name) { return typeof name === 'string' && reserved.has(lower(name)); }

function v4(value) {
  const parts = value.split('.');
  if (parts.length !== 4 || !parts.every(part => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)) return null;
  const octets = parts.map(Number);
  if (octets.every(n=>n===0) || octets.every(n=>n===255) || octets[0]===127 ||
      (octets[0]>=224 && octets[0]<=239)) return null;
  return octets.join('.');
}

// Rust server_key compares IP.to_canonical(): mapped IPv6 and ordinary IPv4
// are the same observed endpoint. URL is a local parser only, never a request.
export function canonicalBindingAddress(value) {
  if (typeof value !== 'string' || value.length > 64 || value !== value.trim()) return null;
  if (!value.includes(':')) return v4(value);
  if (!/^[a-fA-F0-9:.]+$/.test(value)) return null;
  let normalized;
  try {
    const host = new URL(`http://[${value}]/`).hostname;
    if (!host.startsWith('[') || !host.endsWith(']')) return null;
    normalized = host.slice(1,-1).toLowerCase();
  } catch { return null; }
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(normalized);
  if (mapped) {
    const hi = parseInt(mapped[1],16), lo = parseInt(mapped[2],16);
    return v4([hi>>8,hi&255,lo>>8,lo&255].join('.'));
  }
  if (normalized === '::' || normalized === '::1' ||
      parseInt(normalized.split(':')[0] || '0',16) >= 0xff00) return null;
  return normalized;
}

export function normalizeBindingPeer(raw, { observed = false, allowUdp = false } = {}) {
  if (!plain(raw) || Object.keys(raw).length !== 4 ||
      !['programPath','address','port','proto'].every(k=>Object.hasOwn(raw,k)) ||
      (raw.proto !== 'tcp' && !(allowUdp && !observed && raw.proto === 'udp')) || !Number.isInteger(raw.port) || raw.port<1 || raw.port>65535) return null;
  const selector = classifySelector(raw.programPath);
  if (!selector.ok || selector.kind !== 'exact' || selector.path.includes('%') ||
      (observed && !recognizedVpnExe(selector.basename))) return null;
  const address = canonicalBindingAddress(raw.address);
  if (address === null) return null;
  const peer = Object.freeze({programPath:selector.path,address,port:raw.port,proto:raw.proto});
  // Native normal_path() lowercases Unicode and normalizes separators. This
  // is a configured key, not file identity, process trust, or routing proof.
  const key = JSON.stringify([selector.path.toLowerCase(),address,raw.port,raw.proto]);
  return Object.freeze({peer,key,basename:selector.basename});
}
export function configuredPeerKey(peer, options = {}) {
  return normalizeBindingPeer(peer,options)?.key ?? null;
}

export function normalizeBindingHints(reply, expectedPipe) {
  if (!plain(reply) || typeof expectedPipe !== 'string' || !expectedPipe ||
      reply.pipe !== expectedPipe || !Array.isArray(reply.data))
    return {kind:'error',peers:[],truncated:false,invalid:0};
  const input = reply.data;
  // Existing service endpoint only returns up to 12 observations. Exactly
  // 12 is potentially truncated; >12 violates its envelope and is partial.
  const truncated = input.length >= MAX_BINDING_HINTS;
  let invalid = Math.max(0,input.length-MAX_BINDING_HINTS);
  const unique = new Map();
  for (const raw of input.slice(0,MAX_BINDING_HINTS)) {
    const entry = normalizeBindingPeer(raw,{observed:true});
    if (!entry) { invalid++; continue; }
    if (!unique.has(entry.key)) unique.set(entry.key,entry);
  }
  const peers = [...unique.values()];
  return {kind:invalid?'partial':peers.length?'results':'empty',peers,truncated,invalid};
}
