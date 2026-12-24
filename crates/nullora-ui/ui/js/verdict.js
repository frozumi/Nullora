import { sceneFor } from './stage-states.js';

export { sceneFor, VERDICT_IDS } from './stage-states.js';

export const FRESH_CHECK_S = 90;

export function compatOf(text) {
  const t = String(text || '').trim().toLowerCase();
  if (/(?:^|[^a-z0-9])(?:happ|xray)(?:$|[^a-z0-9])/.test(t)) return 'confirmed';
  if (/sing-?box|v2ray|nekoray|nekobox|clash|hiddify/.test(t)) return 'likely';
  return t ? 'unconfirmed' : 'unknown';
}

// A non-zero filter count describes intent, not verified scope or integrity.
export function ruleEvidence(status) {
  const rules = status?.rules;
  if (status?.dryRun) return { state: 'warn', note: 'dry' };
  if (status?.canary?.leaked || status?.lastFailure) return { state: 'bad', note: 'unverified' };
  if (!rules || !['normal', 'lockdown', 'portal', 'off'].includes(rules.set))
    return { state: 'unknown', note: 'unverified' };
  if (rules.set === 'off' || rules.filters === 0) return { state: 'bad', note: 'off' };
  if (!Number.isSafeInteger(rules.filters) || rules.filters < 1 || rules.verified !== true ||
      (status.state === 'OK' && rules.set !== 'normal'))
    return { state: rules.verified === false ? 'bad' : 'unknown', note: 'unverified' };
  return { state: 'ok', note: '' };
}

function evidence(status, enabledApps) {
  const check = status.lastCheck;
  const filters = status.rules?.filters ?? 0;
  const validAge = Number.isFinite(check?.agoS) && check.agoS >= 0;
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
      state: status.checksEnabled === false || !check || !validAge ? 'unknown' : check.ok !== true || check.viaTunnel !== true ? 'bad' : check.agoS > FRESH_CHECK_S ? 'warn' : 'ok',
      value: check && validAge ? { ms: check.ms, ago: check.agoS } : null,
      note: status.checksEnabled === false ? 'disabled' : '',
    },
    {
      id: 'rules',
      ...ruleEvidence(status),
      value: { filters, apps: enabledApps, whole: status.mode === 'whole' },
    },
  ];
}

// A service OK can refer to the prior policy while a new scope is being applied.
// Missing or inconsistent scope is not confirmation of the selected settings.
export function scopeUnconfirmed({ status, policy, policyPending = false }) {
  return policyPending === true || status?.busy === true || !policy ||
    !['bubble', 'whole'].includes(status?.mode) ||
    policy.mode !== status.mode;
}

export function verdict({ status, offline = false, policy = null, policyPending = false }) {
  if (offline || !status) return build('unknown', [], {});
  const st = status.state;
  const bubbles = (policy?.bubbles || []).filter((b) => b.enabled);
  const enabledApps = bubbles.reduce((n, b) => n + b.apps.length, 0);
  const rows = evidence(status, enabledApps);
  const scopePending = scopeUnconfirmed({ status, policy, policyPending });
  const compat = compatOf(`${status.tunnel?.alias || ''} ${status.tunnel?.description || ''}`);
  const whole = status.mode === 'whole';
  const waitingServers = !scopePending && !whole && (Object.values(status.bubbleServers || {}).includes(false) ||
    bubbles.some((b) => b.vpnServer && status.bubbleServers?.[b.id] !== true));
  const unconfirmedApps = !whole && bubbles.some((bubble) =>
    bubble.apps.some((app) => !status.rules?.coveredApps?.[bubble.id]?.includes(app.path)));
  const enabledIds = new Set(bubbles.map((b) => b.id));
  const observed = status.bubble?.processes;
  const tracked = (observed || []).filter((p) => enabledIds.has(p.bubble));
  const covered = new Set(status.bubble?.coveredProcesses || []);
  const unconfirmedProcesses = !whole && (!Array.isArray(observed) || tracked.some((p) => !covered.has(p.pid)));
  if ((unconfirmedApps || unconfirmedProcesses) && rows[3].state === 'ok') {
    rows[3].state = 'warn';
    rows[3].note = 'coverage';
  }
  if (scopePending && rows[3].state === 'ok') {
    rows[3].state = 'warn';
    rows[3].note = 'unverified';
  }
  const extra = { compat, failure: status.lastFailure || null, enabledApps, whole, waitingServers, scopePending };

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
    const recovering = rows.find((row) => row.id === 'check')?.state === 'ok' && status.tunnel;
    return build(recovering ? 'recovering' : 'down', rows, extra);
  }
  if (st === 'OK') {
    if (status.dryRun) return build('dry', rows, extra);
    const problems = rows.filter((r) => r.state !== 'ok').map((r) => r.id);
    const noApps = !scopePending && !whole && !enabledApps;
    if (scopePending || problems.length || noApps || waitingServers || status.lastFailure) {
      return build('partial', rows, { ...extra, problems, noApps });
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
