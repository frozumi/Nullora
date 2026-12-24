// Validate only the user's new form input. This performs no DNS or network request
// and is not a claim that the syntactically valid host is reachable via VPN.
function validPort(part) {
  return /^\d+$/.test(part) && Number(part) >= 1 && Number(part) <= 65535;
}

function validHostname(value) {
  const host = value.replace(/\.$/, '').toLowerCase();
  if (host.length > 253 || !host.includes('.') ||
      ['.local', '.localhost', '.internal', '.home.arpa'].some((suffix) => host.endsWith(suffix))) return false;
  if (/^[\d.]+$/.test(host)) {
    const octets = host.split('.');
    return octets.length === 4 && octets.every((n) => /^(0|[1-9]\d{0,2})$/.test(n) && Number(n) <= 255);
  }
  return host.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

function validProbeUrl(value) {
  if (!value.startsWith('https://') || /[?#\\\x00-\x1f\x7f-\x9f]/.test(value) ||
      new TextEncoder().encode(value).length > 260) return false;
  const authority = value.slice('https://'.length).split('/')[0];
  if (authority.startsWith('[')) {
    const match = /^\[([a-fA-F0-9:.]+)\](?::(\d+))?$/.exec(authority);
    if (!match || !match[1].includes(':') || (match[2] !== undefined && !validPort(match[2]))) return false;
    try {
      // The URL constructor validates IPv6 literals; it does not resolve them.
      return Boolean(new URL('https://[' + match[1] + ']/').hostname);
    } catch { return false; }
  }
  const match = /^([a-zA-Z0-9.-]+)(?::(\d+))?$/.exec(authority);
  return Boolean(match && validHostname(match[1]) && (match[2] === undefined || validPort(match[2])));
}

export function parseProbeTargets(text) {
  if (typeof text !== 'string') return { ok: false, code: 'INVALID_URL', index: 1 };
  const targets = text.trim().split(/\s+/).filter(Boolean);
  if (targets.length > 5) return { ok: false, code: 'TOO_MANY' };
  const invalid = targets.findIndex((value) => !validProbeUrl(value));
  return invalid < 0 ? { ok: true, targets } : { ok: false, code: 'INVALID_URL', index: invalid + 1 };
}
