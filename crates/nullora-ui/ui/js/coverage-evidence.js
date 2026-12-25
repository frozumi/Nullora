// Coverage is a bounded service snapshot. A known missing path/PID is distinct
// from an absent or malformed evidence map. Never match applications by name.
export const FRESH_CHECK_S = 90;
const obj = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.trim().length > 0;
const pid = value => Number.isSafeInteger(value) && value > 0;
const own = (map, key) => obj(map) && Object.hasOwn(map, key);
const list = (map, key) => own(map, key) && Array.isArray(map[key]) && map[key].every(text) ? map[key] : null;

export function exactPathEvidence(rules, bubbleId, appPath) {
  const reserved = list(rules?.reservedApps, bubbleId);
  if (!reserved) return 'unknown';
  if (reserved.includes(appPath)) return 'reserved';
  const covered = list(rules?.coveredApps, bubbleId);
  return !covered ? 'unknown' : covered.includes(appPath) ? 'covered' : 'missing';
}

const validBubbles = policy => Array.isArray(policy?.bubbles) && policy.bubbles.every(b => obj(b) && text(b.id)
  && typeof b.enabled === 'boolean' && Array.isArray(b.apps) && b.apps.every(a => obj(a) && text(a.path))
  && new Set(b.apps.map(a=>a.path)).size === b.apps.length)
  && new Set(policy.bubbles.map(b=>b.id)).size === policy.bubbles.length;
const validPeer = peer => obj(peer) && text(peer.address) && Number.isInteger(peer.port) && peer.port>0 && peer.port<=65535 && text(peer.programPath);

// Native lists use selectors from the exact policy snapshot. An extra raw
// selector/group or a reserved+covered contradiction is evidence of mismatch,
// not evidence that the present configuration lacks rules. Missing keys alone
// remain unknown and do not manufacture a target.
function selectorContradiction(rules, policy) {
  const groups = new Map(policy.bubbles.map(b=>[b.id,b]));
  // The service emits a reservation bucket for every configured bubble, including
  // disabled or empty ones. Missing/malformed evidence must never mean "not reserved".
  const reserved = rules?.reservedApps;
  if (!obj(reserved) || Object.keys(reserved).length !== groups.size
      || policy.bubbles.some(b => !list(reserved,b.id))) return true;
  for (const [map,enabledOnly] of [[rules?.coveredApps,true],[rules?.reservedApps,false]]) {
    if (!obj(map)) continue;
    for (const [id,values] of Object.entries(map)) {
      if (!Array.isArray(values) || !values.every(text)) continue;
      const group = groups.get(id);
      if (!group || enabledOnly && !group.enabled) return true;
      const selected = new Set(group.apps.map(a=>a.path));
      if (values.some(path=>!selected.has(path))) return true;
    }
  }
  return policy.bubbles.some(b=>list(rules?.reservedApps,b.id)?.some(path=>list(rules?.coveredApps,b.id)?.includes(path)));
}


export function exactCoverageContext({status:s,policy,offline,forbidden,policyPending,policyFresh}) {
  return offline !== true && forbidden !== true && policyPending !== true && policyFresh === true
    && s?.state === 'OK' && s.dryRun === false && !s.busy && !s.lastFailure && !s.canary?.leaked
    && s.mode === 'bubble' && policy?.mode === 'bubble' && validBubbles(policy) && !selectorContradiction(s.rules,policy)
    && obj(s.tunnel) && text(s.tunnel.alias) && s.checksEnabled === true
    && !(Array.isArray(policy.checkTargets) && policy.checkTargets.length===0)
    && s.lastCheck?.ok === true && s.lastCheck.viaTunnel === true
    && Number.isFinite(s.lastCheck.agoS) && s.lastCheck.agoS >= 0 && s.lastCheck.agoS <= FRESH_CHECK_S
    && s.rules?.set === 'normal' && s.rules.verified === true && Number.isSafeInteger(s.rules.filters) && s.rules.filters > 0;
}

export function runtimeCoverage(status, enabledIds) {
  const observed = status?.bubble?.processes;
  const covered = status?.bubble?.coveredProcesses;
  if (!Array.isArray(observed) || !observed.every(p => obj(p) && pid(p.pid) && text(p.bubble))
    || !Array.isArray(covered) || !covered.every(pid)) return null;
  // PID is a process identity, not proof of the originating configured app.
  const matches = new Map();
  for (const p of observed) {
    if (matches.has(p.pid) && matches.get(p.pid) !== p.bubble) return null;
    matches.set(p.pid,p.bubble);
  }
  const confirmed = new Set(covered);
  const pending = new Set();
  for (const [id,bubble] of matches) if (enabledIds.has(bubble) && !confirmed.has(id)) pending.add(bubble);
  return pending;
}

export function coverageReport(snapshot) {
  const {status:s,policy} = snapshot;
  if (s?.mode === 'whole') return {target:null,targets:[],incomplete:false,attention:false,waitingServers:false};
  if (!validBubbles(policy) || selectorContradiction(s?.rules,policy)) return {target:null,targets:[],incomplete:true,attention:false,waitingServers:false};
  const exact = exactCoverageContext(snapshot);
  const enabled = policy.bubbles.filter(b=>b.enabled);
  const reserved=[],waiting=[],apps=[],process=[];
  let incomplete = false;
  let waitingServers = false;
  let attention = false;
  const appTarget = (bubble,app,reason) => ({kind:'app',reason,bubbleId:bubble.id,bubbleName:bubble.name || bubble.id,
    appPath:app.path,appName:app.name || app.path.split(/[\\/]/).at(-1)});
  const bubbleTarget = (bubble,kind,reason) => ({kind,reason,bubbleId:bubble.id,bubbleName:bubble.name || bubble.id});
  const pending = runtimeCoverage(s,new Set(enabled.map(b=>b.id)));
  if (!pending) incomplete=true;
  for (const b of enabled) {
    const binding = own(s?.bubbleServers,b.id) ? s.bubbleServers[b.id] : undefined;
    const bindingUnconfirmed = b.vpnServer && binding!==true;
    waitingServers ||= binding === false || Boolean(bindingUnconfirmed);
    if (bindingUnconfirmed && binding!==false) incomplete=true;
    if (binding===false && !validPeer(b.vpnServer)) incomplete=true;
    if (binding===false && validPeer(b.vpnServer)) {
      attention = true;
      if (exact) waiting.push(bubbleTarget(b,'peer','waiting'));
    }
    for (const a of b.apps) {
      const state=exactPathEvidence(s?.rules,b.id,a.path);
      if (state==='reserved') {
        attention=true;
        if (exact) reserved.push(appTarget(b,a,'reserved'));
      } else if (state==='unknown') incomplete=true;
      else if (state==='missing') {
        attention=true;
        // If this bubble's selected server is unconfirmed, don't imply an
        // independent app-rule problem when it is a subordinate observation.
        if (exact && !bindingUnconfirmed && binding!==false) apps.push(appTarget(b,a,'app'));
      }
    }
    if (pending?.has(b.id)) {
      attention=true;
      if (exact && !bindingUnconfirmed && binding!==false) process.push(bubbleTarget(b,'process','process'));
    }
  }
  // Deterministic action order, with all current choices retained for click-time
  // revalidation instead of silently substituting whichever is now first.
  const targets=[...reserved,...waiting,...apps,...process];
  return {target:targets[0] || null,targets,incomplete,attention,waitingServers};
}

export function resolveCoverageTarget(snapshot, requested) {
  if (!requested) return null;
  return coverageReport(snapshot).targets.find(t => t.kind===requested.kind && t.reason===requested.reason
    && t.bubbleId===requested.bubbleId && t.appPath===requested.appPath) || null;
}
