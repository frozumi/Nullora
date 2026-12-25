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
  if (status?.dryRun === true) return { state: 'warn', note: 'dry' };
  if (status?.dryRun !== false) return { state: 'unknown', note: 'unverified' };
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
      state: status.dryRun === true ? 'warn' : status.dryRun === false ? 'ok' : 'unknown',
      note: status.dryRun === true ? 'dry' : '',
    },
    {
      id: 'tunnel',
      state: text(status.tunnel?.alias) ? 'ok' : 'bad',
      value: status.tunnel?.alias || '',
    },
    {
      id: 'check',
      state: status.checksEnabled !== true || !check || !validAge ? 'unknown' : check.ok !== true || check.viaTunnel !== true ? 'bad' : check.agoS > FRESH_CHECK_S ? 'warn' : 'ok',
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

const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = v => typeof v === 'string' && v.trim().length > 0;
const pid = v => Number.isSafeInteger(v) && v > 0;
const validSelectors = v => Array.isArray(v) && v.every(text);
const own = (o,k) => record(o) && Object.hasOwn(o,k);
export const hasSelector = (map,id,path) => own(map,id) && validSelectors(map[id]) && map[id].includes(path);

export function validPolicy(p) {
  return Array.isArray(p?.bubbles) && p.bubbles.every(b => record(b) && text(b.id) &&
    typeof b.enabled === 'boolean' && Array.isArray(b.apps) && b.apps.every(a => record(a) && text(a.path))) &&
    new Set(p.bubbles.map(b => b.id)).size === p.bubbles.length;
}

// The native service emits an array of exact selectors for each reserved group;
// an invalid string must never be interpreted using String.includes().
export function validMembership(s,p) {
  if (!s || !validPolicy(p)) return false;
  const groups = new Map(p.bubbles.map(b => [b.id,b]));
  const r = s?.rules;
  for (const [map,enabledOnly] of [[r?.coveredApps,true],[r?.reservedApps,false]]) {
    if (!record(map)) return false;
    for (const [id,paths] of Object.entries(map)) {
      const b = groups.get(id);
      if (!b || (enabledOnly && !b.enabled) || !validSelectors(paths)) return false;
      const selected = new Set(b.apps.map(a => a.path));
      if (paths.some(path => !selected.has(path))) return false;
    }
  }
  if (!p.bubbles.every(b => own(r.reservedApps,b.id) &&
      !r.reservedApps[b.id].some(path => hasSelector(r.coveredApps,b.id,path)))) return false;
  const procs=s.bubble?.processes, covered=s.bubble?.coveredProcesses;
  if (!Array.isArray(procs) || !Array.isArray(covered) || !covered.every(pid)) return false;
  const owner = new Map();
  for (const proc of procs) {
    if (!record(proc) || !pid(proc.pid) || !groups.get(proc.bubble)?.enabled ||
      (owner.has(proc.pid) && owner.get(proc.pid)!==proc.bubble)) return false;
    owner.set(proc.pid,proc.bubble);
  }
  return covered.every(id => owner.has(id));
}

export function scopeUnconfirmed({ status, policy, policyPending = false, policyFresh, forbidden = false, offline = false }) {
  return offline || forbidden || policyPending || policyFresh !== true || status?.busy !== null || !validPolicy(policy) ||
    !['bubble', 'whole'].includes(status?.mode) || policy.mode !== status.mode;
}

export function verdict({ status, offline = false, forbidden = false, policy = null, policyPending = false, policyFresh }) {
  if (offline || forbidden || !status) return build('unknown', [], {});
  const st = status.state;
  const bubbles = validPolicy(policy) ? policy.bubbles.filter(b => b.enabled) : [];
  const enabledApps = bubbles.reduce((n, b) => n + b.apps.length, 0);
  const rows = evidence(status, enabledApps);
  const scopePending = scopeUnconfirmed({ status, policy, policyPending, policyFresh, forbidden, offline });
  const compat = compatOf(`${status.tunnel?.alias || ''} ${status.tunnel?.description || ''}`);
  const whole = status.mode === 'whole';
  const waitingServers = !scopePending && !whole && (Object.values(status.bubbleServers || {}).includes(false) ||
    bubbles.some(b => b.vpnServer && status.bubbleServers?.[b.id] !== true));
  const complete = !whole && validMembership(status,policy);
  const unconfirmedApps = !whole && (!complete || bubbles.some(b => b.apps.some(a =>
    !hasSelector(status.rules.coveredApps,b.id,a.path) || hasSelector(status.rules.reservedApps,b.id,a.path))));
  const unconfirmedProcesses = !whole && (!complete || (() => {
    const covered = new Set(status.bubble.coveredProcesses);
    return status.bubble.processes.some(p => !covered.has(p.pid));
  })());
  if ((unconfirmedApps || unconfirmedProcesses) && rows[3].state === 'ok') {
    rows[3].state = 'warn';
    rows[3].note = 'coverage';
  }
  if (scopePending && ['ok','warn'].includes(rows[3].state) && rows[3].note !== 'dry') {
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
    if (status.dryRun === true) return build('dry', rows, extra);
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

// Changing check freshness/adapter can change Whole PC row badges without changing service state.
export const wholeCoverageKey = snapshot => snapshot.status?.mode === 'whole' ? verdict(snapshot).id : null;
