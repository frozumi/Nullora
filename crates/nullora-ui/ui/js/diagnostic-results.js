// Diagnostic data describes bounded observations, not a proof of all application traffic.
import { ruleEvidence } from './verdict.js';

const REQUIRED = ['service', 'rights', 'tunnel', 'route', 'internet', 'rules', 'integrity', 'state'];
const SERVICE_IDS = new Set([...REQUIRED, 'happ', 'scope', 'bubbles', 'coverage', 'vpnServers']);
const STATES = new Set(['OK', 'DOWN', 'OFF', 'PAUSED', 'PORTAL', 'CHECKING', 'SETUP', 'STALE', 'BREACH', 'LOCKDOWN', 'NOCTRL']);
const RULE_SETS = new Set(['normal', 'lockdown', 'portal', 'off']);
const REASONS = new Set(['dns', 'route', 'tunnel', 'connection', 'response', 'timeout', 'target']);

const record = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const count = value => Number.isSafeInteger(value) && value >= 0;
const text = value => typeof value === 'string' && value.trim().length > 0;
const validList = value => Array.isArray(value) && value.every(text);
const explicit = value => value === true || value === false || value === null;
const unknown = (id, reason = 'unknown') => ({ id, ok: null, reason });

function normalizeService(item) {
  const { id, ok, value } = item;
  if (!explicit(ok)) return unknown(id, 'invalid');
  // A null is deliberately unconfirmed; never turn it into a boolean success.
  if (ok === null) return unknown(id);
  let valid = true;
  switch (id) {
    case 'service':
      valid = ok === true && text(value) && typeof item.dryRun === 'boolean';
      break;
    case 'happ':
      valid = ok === true;
      break;
    case 'tunnel':
      valid = ok ? text(value) : value == null;
      break;
    case 'route':
      valid = typeof value === 'string' && (!ok || text(value));
      break;
    case 'internet':
      valid = count(value);
      break;
    case 'rules':
      valid = count(value) && RULE_SETS.has(item.set) && ok === (item.set !== 'off' && value > 0);
      break;
    case 'state':
      valid = STATES.has(value) && ok === (value === 'OK');
      break;
    case 'scope':
      valid = value === 'whole';
      break;
    case 'bubbles':
      valid = record(value) && ['bubbles', 'programs', 'processes'].every(key => count(value[key]))
        && (ok ? value.bubbles > 0 && value.processes > 0 : value.bubbles === 0);
      break;
    case 'coverage':
      valid = validList(value) && count(item.total) && item.total >= value.length
        && ok === (item.total === 0);
      break;
    case 'vpnServers':
      valid = validList(value) && ok === (value.length === 0);
      break;
  }
  if (!valid) return unknown(id, 'invalid');
  return {
    id, ok, value, ...(id === 'service' ? {dryRun:item.dryRun} : {}),
    ...(id === 'rules' ? {set:item.set} : {}),
    ...(id === 'coverage' ? {total:item.total} : {}),
    ...(REASONS.has(item.reason) ? {reason:item.reason} : {}),
  };
}

function localItems(system) {
  const w = system?.windows;
  const windows = record(w) && count(w.build) && w.build > 0
    ? { id:'windows', ok:w.build >= 17763, value:[text(w.product) ? w.product : 'Windows', text(w.version) ? w.version : ''].filter(Boolean).join(' ') }
    : unknown('windows', 'missing');
  const bfe = system?.bfe;
  const networkService = ['running', 'stopped'].includes(bfe) ? {id:'bfe',ok:bfe==='running'} : unknown('bfe', 'missing');
  const clients = system?.vpn;
  const clientRows = Array.isArray(clients) && clients.every(c => record(c) && text(c.name))
    ? {id:'vpnClients',ok:clients.length ? true : null,value:clients.map(c=>c.name).join(', ')}
    : unknown('vpnClients', 'missing');
  const adapters = system?.adapters;
  const adapterList = Array.isArray(adapters) && adapters.every(a => record(a)
    && typeof a.tunnel === 'boolean' && typeof a.virtual_switch === 'boolean' && (!a.tunnel || text(a.alias)));
  const tunnels = adapterList ? adapters.filter(a=>a.tunnel && !a.virtual_switch) : null;
  const localTunnel = !tunnels ? unknown('localTunnel', 'missing')
    : tunnels.length === 0 ? unknown('localTunnel','noneLocalTunnel')
      : {id:'localTunnel',ok:tunnels.length===1 ? true : null,value:tunnels.map(a=>a.alias).join(', ')};
  const items = [windows, networkService, clientRows, localTunnel];
  if (system?.systemProxy === true) {
    items.push(tunnels ? {id:'systemProxy',ok:tunnels.length===1}
      : unknown('systemProxy','missing'));
  } else if (system?.systemProxy !== false) items.push(unknown('systemProxy','missing'));
  return items;
}

function enabledBubbles(policy) {
  return Array.isArray(policy?.bubbles) && policy.bubbles.every(b => record(b)
    && text(b.id) && typeof b.enabled === 'boolean' && Array.isArray(b.apps))
    ? policy.bubbles.filter(b=>b.enabled) : null;
}

function runningCoverage(status, enabled) {
  const processes = status?.bubble?.processes;
  const covered = status?.bubble?.coveredProcesses;
  if (!enabled || !Array.isArray(processes) || !Array.isArray(covered)
    || !processes.every(p=>record(p) && count(p.pid) && p.pid>0 && text(p.bubble))
    || !covered.every(pid=>count(pid) && pid>0)) return {id:'processCoverage',ok:null};
  const ids = new Set(enabled.map(b=>b.id));
  const tracked = [...new Set(processes.filter(p=>ids.has(p.bubble)).map(p=>p.pid))];
  if (!tracked.length) return {id:'processCoverage',ok:null};
  const confirmed = new Set(covered);
  const hits = tracked.filter(pid=>confirmed.has(pid)).length;
  return {id:'processCoverage',ok:hits===tracked.length,value:{covered:hits,total:tracked.length}};
}

// Snapshot validity and row meaning are independent. Unexpected data must be
// visible as incomplete, and only known observations can become a green item.
export function diagnosticReport({ items, system, snapshot = {}, error }) {
  const status = snapshot.status;
  const policy = snapshot.policy;
  const local = localItems(record(system) && !system.error ? system : null);
  const isLocal = typeof error === 'string';
  if (isLocal) {
    const denied = error === 'access denied: Windows account';
    return finish([...local, {id:'service',ok:denied || /not running|no connection/i.test(error) ? false : null,denied}],
      {local:true,incomplete:true,invalid:0,dry:false});
  }
  let invalid = 0;
  let extraUnknown = 0;
  let incomplete = !Array.isArray(items) || local.some(item=>item.reason==='missing') || !status || snapshot.offline === true || snapshot.forbidden === true || snapshot.policyPending === true || snapshot.policyFresh === false || Boolean(status?.busy && status.busy !== 'check');
  const byId = new Map();
  const incoming = Array.isArray(items) ? items : [];
  if (incoming.length > 64) { invalid++; extraUnknown++; incomplete=true; }
  for (const raw of incoming.slice(0,64)) {
    if (!record(raw) || !SERVICE_IDS.has(raw.id)) {
      invalid++; extraUnknown++; incomplete=true; continue;
    }
    const row = byId.has(raw.id) ? unknown(raw.id, 'invalid') : normalizeService(raw);
    if (row.reason === 'invalid') { invalid++; incomplete=true; }
    byId.set(raw.id, row);
  }
  const service = byId.get('service');
  const dry = status?.dryRun === true || service?.dryRun === true || snapshot.pipe === 'nullora-dry';
  if (typeof status?.dryRun === 'boolean' && typeof service?.dryRun === 'boolean' && status.dryRun !== service.dryRun) incomplete=true;
  const knownMode = value => value === 'bubble' || value === 'whole';
  const mode = knownMode(status?.mode) ? status.mode : knownMode(policy?.mode) ? policy.mode
    : byId.has('scope') ? 'whole' : byId.has('bubbles') ? 'bubble' : null;
  if (!knownMode(status?.mode) || !knownMode(policy?.mode) || status.mode !== policy.mode) incomplete=true;
  const required = new Set(REQUIRED);
  const enabled = enabledBubbles(policy);
  const programs = mode === 'bubble'
    ? enabled ? enabled.reduce((sum,b)=>sum+b.apps.length,0) : byId.get('bubbles')?.value?.programs
    : 0;
  if (mode === 'whole') {
    required.add('scope');
    if (byId.has('bubbles') || byId.has('coverage') || byId.has('vpnServers')) {
      for (const id of ['bubbles','coverage','vpnServers']) if (byId.delete(id)) { invalid++; extraUnknown++; }
      incomplete=true;
    }
  } else if (mode === 'bubble') {
    required.add('bubbles');
    if (!dry && count(programs) && programs>0) required.add('coverage');
    if (enabled?.some(b=>b.vpnServer) || (record(status?.bubbleServers) && Object.keys(status.bubbleServers).length)) required.add('vpnServers');
    if (byId.delete('scope')) { invalid++; extraUnknown++; incomplete=true; }
    if (!enabled) incomplete=true;
  } else incomplete=true;

  for (const id of required) {
    if (!byId.has(id)) { byId.set(id, unknown(id,'missing')); incomplete=true; }
  }

  // Bubbles may legitimately be configured/empty or not running: preserve its
  // counters when the backend explicitly reports null for "not running".
  const bubbleRaw = incoming.slice(0,64).find(row=>row?.id==='bubbles');
  const b = byId.get('bubbles');
  if (b && b.reason !== 'invalid' && bubbleRaw?.ok === null) {
    const value = bubbleRaw.value;
    if (record(value) && ['bubbles','programs','processes'].every(key=>count(value[key]))
      && value.bubbles>0 && value.processes===0) {
      byId.set('bubbles',{id:'bubbles',ok:null,value,...(value.programs===0?{reason:'emptyBubbles'}:{})});
    } else { byId.set('bubbles', unknown('bubbles','invalid')); invalid++; incomplete=true; }
  }
  // The service's returned scope/counts must still match the known status snapshot.
  // A contradictory response is unconfirmed, not evidence that traffic is leaking.
  const contradiction = id => { byId.set(id,unknown(id,'invalid')); invalid++; incomplete=true; };
  if (service?.ok===true && text(status?.version) && service.value!==status.version) contradiction('service');
  const stateRow=byId.get('state');
  if (STATES.has(stateRow?.value) && STATES.has(status?.state) && stateRow.value!==status.state) contradiction('state');
  const tunnelRow=byId.get('tunnel');
  if (typeof status?.tunnel?.alias==='string' && tunnelRow?.ok===true && tunnelRow.value!==status.tunnel.alias) contradiction('tunnel');
  const ruleRow=byId.get('rules');
  if (count(ruleRow?.value) && count(status?.rules?.filters) &&
    (ruleRow.value!==status.rules.filters || ruleRow.set!==status.rules.set)) contradiction('rules');
  const bubbleRow=byId.get('bubbles');
  if (record(bubbleRow?.value) && enabled &&
    (bubbleRow.value.bubbles!==enabled.length || bubbleRow.value.programs!==programs ||
      (Array.isArray(status?.bubble?.processes) && bubbleRow.value.processes!==status.bubble.processes.length))) contradiction('bubbles');
  if (byId.get('bubbles')?.ok === true && programs === 0) byId.set('bubbles',unknown('bubbles','emptyBubbles'));
  if (!dry && mode==='bubble' && byId.get('coverage')?.ok===true && enabled &&
    enabled.some(b=>b.apps.some(a=>!Array.isArray(status?.rules?.coveredApps?.[b.id]) || !status.rules.coveredApps[b.id].includes(a?.path))))
    contradiction('coverage');
  if (byId.get('vpnServers')?.ok===true && enabled?.some(b=>b.vpnServer && status?.bubbleServers?.[b.id]!==true))
    contradiction('vpnServers');

  const targets = Array.isArray(policy?.checkTargets) ? policy.checkTargets : null;
  const disabled = status?.checksEnabled === false || targets?.length === 0;
  for (const id of ['route','internet']) {
    const row = byId.get(id);
    if (row.reason === 'invalid' || row.reason === 'missing') continue;
    if (disabled) {
      if (row.ok === null) byId.set(id,unknown(id,'disabled'));
      else { byId.set(id, unknown(id,'invalid')); invalid++; incomplete=true; }
    }
  }
  const internet = byId.get('internet');
  if (internet.ok === true && byId.get('route').ok !== true) byId.set('internet', {...internet,ok:null,reason:'routeUnconfirmed'});

  if (dry) {
    for (const id of ['rights','rules','integrity','scope','coverage','state']) {
      const row = byId.get(id);
      if (row && !['missing','invalid'].includes(row.reason)) byId.set(id,unknown(id,'dry'));
    }
  } else {
    const rules = byId.get('rules');
    if (rules.ok === true && ruleEvidence(status).state !== 'ok') byId.set('rules',{...rules,ok:null,reason:'rulesUnverified'});
    if (mode === 'bubble' && count(programs) && programs>0) byId.set('processCoverage',runningCoverage(status,enabled));
  }

  return finish([...local,...byId.values()], {local:false,incomplete,invalid,extraUnknown,dry});
}

function finish(items, options) {
  const counts = {ok:0,bad:0,unknown:options.extraUnknown || 0};
  for (const row of items) {
    if (row.ok===true) counts.ok++;
    else if (row.ok===false) counts.bad++;
    else counts.unknown++;
  }
  const kind = options.local ? 'local' : options.incomplete ? 'incomplete' : options.dry ? 'dry'
    : counts.bad ? 'problems' : counts.unknown ? 'notes' : 'good';
  return {items,counts,kind,incomplete:options.incomplete,dry:options.dry,invalid:options.invalid};
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!record(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
}
const sortSet = values => Array.isArray(values) ? values.map(canonical).sort((a,b)=>{
  const left=JSON.stringify(a) || '', right=JSON.stringify(b) || '';
  return left===right ? 0 : left<right ? -1 : 1;
}) : null;
const canonicalSets = map => record(map) ? Object.fromEntries(Object.keys(map).sort().map(key=>[key,sortSet(map[key])])) : null;

// Exclude heartbeat/probe latency/timestamps; compare meaningful changes in the
// policy, probe configuration, scope, tracked process identities and rules.
export function diagnosticContext({status:s,policy,offline,forbidden,pipe,policyPending,policyFresh}) {
  return JSON.stringify(canonical({
    offline, forbidden, pipe, policyPending, policyFresh, policy,
    version:s?.version, changingRules:Boolean(s?.busy && s.busy !== 'check'), state:s?.state, mode:s?.mode, dryRun:s?.dryRun, checksEnabled:s?.checksEnabled,
    tunnel:[s?.tunnel?.alias,s?.tunnel?.description,s?.tunnel?.luid,s?.tunnel?.index],
    checked:[s?.lastCheck?.ok,s?.lastCheck?.viaTunnel,s?.lastCheck?.target,s?.lastCheck?.reason],
    rules:[s?.rules?.set,s?.rules?.filters,s?.rules?.verified,sortSet(s?.rules?.paths),canonicalSets(s?.rules?.coveredApps),canonicalSets(s?.rules?.reservedApps)],
    processes:sortSet(Array.isArray(s?.bubble?.processes) ? s.bubble.processes.map(p=>[p?.pid,p?.bubble,p?.name,p?.path,p?.frozen]) : null),
    coveredProcesses:sortSet(s?.bubble?.coveredProcesses),
    bubbleServers:s?.bubbleServers, happRunning:s?.happRunning,
    canary:s?.canary?.leaked, failure:Boolean(s?.lastFailure),
  }));
}
