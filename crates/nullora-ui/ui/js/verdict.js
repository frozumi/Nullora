import { sceneFor } from './stage-states.js';

export { sceneFor, VERDICT_IDS } from './stage-states.js';

export const FRESH_CHECK_S = 90;

export function compatOf(text) {
  const t = String(text || '').toLowerCase();
  if (/happ|xray/.test(t)) return 'confirmed';
  if (/sing-?box|v2ray|nekoray|nekobox|clash|hiddify/.test(t)) return 'likely';
  return t ? 'unconfirmed' : 'unknown';
}

function evidence(status, enabledApps) {
  const check = status.lastCheck;
  const filters = status.rules?.filters ?? 0;
  const applied = status.rules?.set && status.rules.set !== 'off' && filters > 0;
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
      state: status.checksEnabled === false || !check ? 'unknown' : !check.ok || !check.viaTunnel ? 'bad' : (check.agoS ?? 0) > FRESH_CHECK_S ? 'warn' : 'ok',
      value: check ? { ms: check.ms, ago: check.agoS ?? 0 } : null,
      note: status.checksEnabled === false ? 'disabled' : '',
    },
    {
      id: 'rules',
      state: status.dryRun ? 'warn' : applied ? 'ok' : 'bad',
      value: { filters, apps: enabledApps, whole: status.mode === 'whole' },
      note: status.dryRun ? 'dry' : '',
    },
  ];
}

export function verdict({ status, offline = false, policy = null }) {
  if (offline || !status) return build('unknown', [], {});
  const st = status.state;
  const enabledApps = (policy?.bubbles || []).filter((b) => b.enabled).reduce((n, b) => n + b.apps.length, 0);
  const rows = evidence(status, enabledApps);
  const check = status.lastCheck;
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
    const recovering = status.checksEnabled !== false && check?.ok && check.viaTunnel && status.tunnel;
    return build(recovering ? 'recovering' : 'down', rows, extra);
  }
  if (st === 'OK') {
    if (status.dryRun) return build('dry', rows, extra);
    const problems = rows.filter((r) => r.state !== 'ok');
    const noApps = !whole && !enabledApps;
    if (problems.length || noApps || waitingServers) {
      return build('partial', rows, { ...extra, problems: problems.map((r) => r.id), noApps });
    }
    if (compat !== 'confirmed') return build('compat', rows, extra);
    return build('active', rows, extra);
  }
  return build('unknown', rows, extra);
}

function build(id, evidenceRows, extra) {
  const scene = sceneFor(id);
  return { id, ...scene, evidence: evidenceRows, ...extra };
}

export const isAlarm = (v) => v.tone === 'alarm';
export const isProtected = (v) => v.id === 'active' || v.id === 'compat';
