import { sceneFor } from './stage-states.js';

export { sceneFor, VERDICT_IDS } from './stage-states.js';

export const FRESH_CHECK_S = 90;

export function compatOf(text) {
  const t = String(text || '').trim().toLowerCase();
  if (/(?:^|[^a-z0-9])(?:happ|xray)(?:$|[^a-z0-9])/.test(t)) return 'confirmed';
  if (/sing-?box|v2ray|nekoray|nekobox|clash|hiddify/.test(t)) return 'likely';
  return t ? 'unconfirmed' : 'unknown';
}

function evidence(status, enabledApps) {
  const check = status.lastCheck;
  const filters = status.rules?.filters ?? 0;
  const validAge = Number.isFinite(check?.agoS) && check.agoS >= 0;
  const off = status.rules?.set === 'off' || filters === 0;
  // The 1.3 service reports its intended rule set and a count, but not a
  // verification result for the applied filter conditions or policy scope.
  // Do not infer coverage from the count, provider name or a single probe.
  return [
    {
      id: 'service',
      state: status.dryRun ? 'warn' : 'ok',
      note: status.dryRun ? 'dry' : '',
    },
    {
      id: 'tunnel',
      state: status.tunnel ? 'ok' : 'bad',
      value: status.tunnel?.alias || '',
    },
    {
      id: 'check',
      state: status.checksEnabled !== true || !validAge ? 'unknown' : check.ok !== true || check.viaTunnel !== true ? 'bad' : check.agoS > FRESH_CHECK_S ? 'warn' : 'ok',
      value: validAge ? { ms: check.ms, ago: check.agoS } : null,
      note: status.checksEnabled === false ? 'disabled' : '',
    },
    {
      id: 'rules',
      state: status.dryRun ? 'warn' : off ? 'bad' : 'unknown',
      value: { filters, apps: enabledApps, whole: status.mode === 'whole' },
      note: status.dryRun ? 'dry' : '',
    },
  ];
}

export function verdict({ status, offline = false, policy = null }) {
  if (offline || !status) return build('unknown', [], {});
  const st = status.state;
  const enabledApps = (Array.isArray(policy?.bubbles) ? policy.bubbles : []).reduce((n, b) => n + (b?.enabled === true && Array.isArray(b.apps) ? b.apps.length : 0), 0);
  const rows = evidence(status, enabledApps);
  const compat = compatOf(`${status.tunnel?.alias || ''} ${status.tunnel?.description || ''}`);
  const whole = status.mode === 'whole';
  const waitingServers = !whole && Object.values(status.bubbleServers || {}).includes(false);
  const extra = { compat, failure: status.lastFailure || null, enabledApps, whole, waitingServers };

  if (st === 'BREACH') return build('breach', rows, extra);
  if (st === 'LOCKDOWN') return build('lockdown', rows, extra);
  if (st === 'SETUP') {
    if (status.setupReason === 'released') return build('released', rows, extra);
    if (status.setupReason === 'noAdmin' || status.lastFailure) return build('error', rows, extra);
    return build('setup', rows, extra);
  }
  if (st === 'NOCTRL') return build('unknown', rows, extra);
  if (st === 'PAUSED' || st === 'PORTAL') return build('paused', rows, extra);
  if (st === 'CHECKING') return build('checking', rows, extra);
  if (st === 'STALE') return build('recovering', rows, extra);
  if (st === 'DOWN' || st === 'OFF') {
    const recovering = rows[2].state === 'ok' && status.tunnel;
    return build(recovering ? 'recovering' : 'down', rows, extra);
  }
  if (st === 'OK') {
    if (status.dryRun) return build('dry', rows, extra);
    const problems = rows.filter((r) => r.state !== 'ok');
    const noApps = !whole && !enabledApps;
    return build('partial', rows, { ...extra, problems: problems.map((r) => r.id), noApps });
  }
  return build('unknown', rows, extra);
}

function build(id, evidenceRows, extra) {
  const scene = sceneFor(id);
  return { id, ...scene, evidence: evidenceRows, ...extra };
}

export const isAlarm = (v) => v.tone === 'alarm';
export const isProtected = (v) => v.id === 'active' || v.id === 'compat';
