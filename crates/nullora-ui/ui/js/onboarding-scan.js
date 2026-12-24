// Onboarding scan states describe the metadata received, not live protection.
// An empty successful scan means only that no known running client was recognized.
const VPN_COMPAT = new Set(['confirmed', 'likely', 'unconfirmed']);
const LEVELS = new Set(['good', 'info', 'warn', 'bad']);
const string = value => typeof value === 'string';
const integer = value => Number.isSafeInteger(value) && value >= 0;
const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
const optionalText = value => value == null || string(value);
const state = (status, data = null) => Object.freeze({ status, data });

export function normalizeScanReply(value) {
  if (!record(value) || 'error' in value || !record(value.windows)
    || !string(value.windows.product) || !optionalText(value.windows.version)
    || !integer(value.windows.build) || !integer(value.processCount)
    || !Array.isArray(value.vpn) || !Array.isArray(value.adapters) || !Array.isArray(value.findings)
    || (value.dryRun != null && typeof value.dryRun !== 'boolean')
    || !value.vpn.every(v => record(v) && string(v.name) && v.name.trim() && VPN_COMPAT.has(v.compat))
    || !value.adapters.every(a => record(a) && string(a.alias) && string(a.description)
      && typeof a.tunnel === 'boolean' && typeof a.virtual_switch === 'boolean')
    || !value.findings.every(f => record(f) && string(f.id) && LEVELS.has(f.level) && optionalText(f.detail))) {
    return state('error');
  }
  return state(value.vpn.length ? 'success' : 'empty', value);
}

export function vpnScanStatus(scan) {
  if (scan?.status === 'error') return { status: 'error', client: null };
  if (scan?.status === 'empty') return { status: 'none', client: null };
  if (scan?.status === 'success' && scan.data?.vpn?.length) {
    return { status: scan.data.vpn[0].compat, client: scan.data.vpn[0] };
  }
  return { status: 'unknown', client: null };
}

export function createOnboardingScan({ check, timeoutMs = 15000 }) {
  let current = state('idle');
  let generation = 0;

  async function run(onChange = () => {}) {
    const token = ++generation;
    current = state('loading');
    onChange(current);
    let timer;
    let next;
    try {
      const value = await Promise.race([
        Promise.resolve().then(() => token === generation ? check() : null),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('scan timed out')), timeoutMs);
        }),
      ]);
      next = normalizeScanReply(value);
    } catch {
      next = state('error');
    } finally {
      clearTimeout(timer);
    }
    if (token !== generation) return false;
    current = next;
    onChange(current);
    return true;
  }

  return {
    get: () => current,
    run,
    // Tauri may finish the read-only request later. Invalidate its generation;
    // a skipped/closed/re-entered step must never publish that old response.
    abandon() {
      generation++;
      if (current.status === 'loading') current = state('idle');
    },
  };
}