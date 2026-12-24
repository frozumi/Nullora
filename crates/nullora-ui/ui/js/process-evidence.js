// Read-only projection of a bounded service sample. A membership is an
// observation in a bubble, not an app-to-child link or a traffic measurement.
import { exactCoverageContext, FRESH_CHECK_S } from './coverage-evidence.js';

export const PROCESS_EVIDENCE_MAX_ROWS = 256;
export const PROCESS_EVIDENCE_FRESH_MS = 5000;
const privateModel = new WeakMap();
const privateComparison = new WeakMap();
const freeze = Object.freeze;
const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const owns = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const integer = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(v) && v >= min && v <= max;
const control = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u;
const bytes = new TextEncoder();
const boundedText = (v, limit) => typeof v === 'string' && v.length > 0 && v.length <= limit && !control.test(v) && bytes.encode(v).length <= limit;
const validPin = pin => pin == null || (plain(pin) && pin.proto === 'tcp' && boundedText(pin.programPath,1040) && boundedText(pin.address,128) && integer(pin.port,1,65535));
const bubbleId = id => typeof id === 'string' && /^[a-z0-9-]{1,40}$/.test(id);
const sessionId = id => typeof id === 'string' && /^[!-~]{1,128}$/.test(id);
const validStart = s => typeof s === 'string' && /^[1-9]\d{0,19}$/.test(s) && (s.length < 20 || s <= '18446744073709551615');
function pathShape(path) {
  if (!boundedText(path,1024)) return false;
  let p = path.replaceAll('/','\\');
  // Win32 long-path drive/UNC forms name ordinary files; device namespaces,
  // relative components, alternate streams and patterns do not identify one here.
  if (/^\\\\\?\\UNC\\/i.test(p)) p='\\\\'+p.slice(8);
  else if (/^\\\\\?\\[a-z]:\\/i.test(p)) p=p.slice(4);
  let parts;
  if (/^[a-z]:\\/i.test(p)) parts=p.slice(3).split('\\');
  else if (p.startsWith('\\\\')) {
    parts=p.slice(2).split('\\');
    if (parts.length<3) return false;
  } else return false;
  return parts.every(v=>v.length>0 && v!=='.' && v!=='..' && !/[<>:"|?*]/.test(v));
}
const roles = new Set(['configured','descendant']);
const sharedKinds = new Set(['none','browser','interpreterOrSystem']);
const rules = new Set(['verifiedPath','notInPlan','unknown']);
const outcomes = new Set(['unavailable','sampled','retained']);
const countKeys = ['observed','configured','descendant','shared','verifiedPath','notInPlan','unknown'];

function policyContext(policy, selected) {
  if (!bubbleId(selected) || !plain(policy) || !['whole','bubble'].includes(policy.mode) ||
      !Array.isArray(policy.bubbles) || policy.bubbles.length > 32) return null;
  const byId = new Map();
  for (const b of policy.bubbles) {
    if (!plain(b) || !bubbleId(b.id) || typeof b.enabled !== 'boolean' || !validPin(b.vpnServer) || byId.has(b.id) ||
        !Array.isArray(b.apps) || b.apps.length > 50 || !b.apps.every(a => plain(a) && boundedText(a.path,1040))) return null;
    byId.set(b.id,b);
  }
  if (!byId.has(selected)) return null;
  return {byId, selected:byId.get(selected)};
}

const emptyRows = freeze([]);
function blank(state, configuredCount = null) {
  return freeze({state,configuredCount,rows:emptyRows,counts:null,canCompare:false,canReport:false,
    session:null,policyRevision:null,generation:null,ageMs:null,partial:false,truncated:false});
}

function normalize(sidecar, groups) {
  if (!plain(sidecar) || sidecar.version !== 1 || !sessionId(sidecar.session) ||
      !integer(sidecar.policyRevision,1) || !integer(sidecar.generation) || !outcomes.has(sidecar.outcome) ||
      typeof sidecar.partial !== 'boolean' || typeof sidecar.truncated !== 'boolean' ||
      !Array.isArray(sidecar.rows) || sidecar.rows.length > PROCESS_EVIDENCE_MAX_ROWS) return null;
  if (sidecar.outcome === 'unavailable') {
    return sidecar.generation === 0 && sidecar.ageMs === null && sidecar.rows.length === 0 ? {unavailable:true} : null;
  }
  if (!integer(sidecar.generation,1) || !integer(sidecar.ageMs)) return null;
  const identities = new Map();
  const memberships = [];
  for (const r of sidecar.rows) {
    if (!plain(r) || !bubbleId(r.bubbleId) || !integer(r.pid,5,0xffffffff) || !validStart(r.start) ||
        !roles.has(r.role) || !sharedKinds.has(r.sharedKind) || !rules.has(r.rule) || !boundedText(r.name,1024) ||
        (r.path !== null && !pathShape(r.path)) || (r.path === null && r.rule !== 'unknown')) return null;
    const bubble = groups.get(r.bubbleId);
    if (!bubble?.enabled || !bubble.apps.length) return null;
    // A single OS sample cannot contain two incarnations for the same PID.
    // Shared processes may have different roles in different bubbles.
    let identity = identities.get(r.pid);
    if (!identity) {
      identity = {start:r.start,name:r.name,path:r.path,kind:r.sharedKind,rule:r.rule,bubbles:new Set()};
      identities.set(r.pid,identity);
    }
    if (identity.start !== r.start || identity.name !== r.name || identity.path !== r.path ||
        identity.kind !== r.sharedKind || (identity.rule !== 'unknown' && r.rule !== 'unknown' && identity.rule !== r.rule) || identity.bubbles.has(r.bubbleId)) return null;
    if (r.rule !== 'unknown') identity.rule = r.rule;
    identity.bubbles.add(r.bubbleId);
    memberships.push(r);
  }
  return {identities,memberships};
}

function count(rows) {
  const values = Object.fromEntries(countKeys.map(k => [k,0]));
  values.observed = rows.length;
  for (const row of rows) {
    values[row.role]++;
    values[row.rule]++;
    if (row.shared) values.shared++;
  }
  return freeze(values);
}

// The policy revision is authoritative to the native producer. The bounded
// frontend ownership signature also prevents comparisons while the local policy
// has independently changed but a previously cached status is still displayed.
function ownershipSignature(groups) {
  return JSON.stringify([...groups.values()].map(b => [b.id,b.enabled,b.apps.map(a => a.path),b.vpnServer?.proto??null,
    b.vpnServer?.programPath??null,b.vpnServer?.address??null,b.vpnServer?.port??null]));
}

export function inspectProcessEvidence(snapshot, selection, {elapsedMs=0} = {}) {
  const {status,policy,pipe} = snapshot ?? {};
  const ctx = policyContext(policy,selection?.bubbleId);
  const configuredCount = ctx?.selected.apps.length ?? null;
  if (snapshot?.offline || snapshot?.forbidden || !status) return blank('offline',configuredCount);
  if (snapshot?.policyPending || status.busy) return blank('busy',configuredCount);
  if (!ctx || snapshot?.policyFresh !== true || !boundedText(pipe,256) || status.mode !== policy.mode)
    return blank('mismatch',configuredCount);
  if (policy.mode === 'whole') return blank('whole',configuredCount);
  if (!ctx.selected.enabled) return blank('disabled',configuredCount);
  if (status.dryRun === true) return blank('test',configuredCount);
  if (status.dryRun !== false || !integer(elapsedMs)) return blank('invalid',configuredCount);
  const sidecar = status.processEvidence;
  if (sidecar == null || (plain(sidecar) && integer(sidecar.version,2))) return blank('unavailable',configuredCount);
  const data = normalize(sidecar,ctx.byId);
  if (!data) return blank('invalid',configuredCount);
  if (data.unavailable) return blank('unavailable',configuredCount);
  const ageMs = Math.min(Number.MAX_SAFE_INTEGER,sidecar.ageMs+elapsedMs);
  const state = sidecar.outcome === 'retained' ? 'retained' : ageMs > PROCESS_EVIDENCE_FRESH_MS ? 'stale' :
    sidecar.partial || sidecar.truncated ? 'partial' : 'ready';
  const bindingReported = ctx.selected.vpnServer == null || (plain(status.bubbleServers) &&
    owns(status.bubbleServers,ctx.selected.id) && status.bubbleServers[ctx.selected.id] === true);
  // Even when memberships themselves are fresh, global status can make rule
  // facts unusable. Never derive them from selector matches or learned paths.
  const allowRule = state === 'ready' && bindingReported && exactCoverageContext(snapshot) &&
    status.lastCheck.agoS + elapsedMs/1000 <= FRESH_CHECK_S;
  const selected = data.memberships.filter(r => r.bubbleId === ctx.selected.id);
  const rows = freeze(selected.map(r => freeze({pid:r.pid,start:r.start,name:r.name,path:r.path,role:r.role,
    sharedKind:r.sharedKind,shared:data.identities.get(r.pid).bubbles.size > 1,rule:allowRule ? r.rule : 'unknown'})));
  const model = freeze({state,configuredCount,rows,counts:count(rows),ageMs,partial:sidecar.partial,truncated:sidecar.truncated,
    session:sidecar.session,policyRevision:sidecar.policyRevision,generation:sidecar.generation,canCompare:state==='ready',canReport:true});
  privateModel.set(model,{pipe,scope:ctx.selected.id,signature:ownershipSignature(ctx.byId)});
  return model;
}

// Added/removed counts describe the selected membership sample, not actual
// starts/exits. A reused PID is a new identity; 64-bit birth stamps stay strings.
export function compareProcessEvidence(previous, current) {
  const unavailable = () => freeze({state:'unavailable',added:null,removed:null,unchanged:null});
  const a = privateModel.get(previous), b = privateModel.get(current);
  if (!a || !b || !previous.canCompare || !current.canCompare || a.pipe !== b.pipe || a.scope !== b.scope ||
      a.signature !== b.signature || previous.session !== current.session || previous.policyRevision !== current.policyRevision ||
      previous.generation > current.generation) return unavailable();
  const key = r => r.pid+':'+r.start;
  const left = new Set(previous.rows.map(key)), right = new Set(current.rows.map(key));
  let common = 0;
  for (const id of left) if (right.has(id)) common++;
  if (previous.generation === current.generation) {
    if (common !== left.size || common !== right.size) return unavailable();
    const previousFacts = new Map(previous.rows.map(r => [key(r),r]));
    for (const r of current.rows) {
      const o=previousFacts.get(key(r));
      if (o.name!==r.name || o.path!==r.path || o.role!==r.role || o.shared!==r.shared || o.sharedKind!==r.sharedKind) return unavailable();
    }
    const result = freeze({state:'same',added:null,removed:null,unchanged:null});
    privateComparison.set(result,current);
    return result;
  }
  const result = freeze({state:'compared',added:right.size-common,removed:left.size-common,unchanged:common});
  privateComparison.set(result,current);
  return result;
}

// Construct a new count-only export from a branded, immutable projection.
// Neither row objects, raw event text, sample IDs nor timestamps cross this seam.
export function processEvidenceReport(model, comparison) {
  if (!privateModel.has(model) || !model.canReport) return null;
  // The controller reprojects elapsed display age on every tick. A genuine
  // comparison remains eligible on the identical, still-fresh selected sample,
  // but never on a new scope, generation, conflicting membership or stale read.
  const target = privateComparison.get(comparison);
  const valid = target === model || (target && compareProcessEvidence(target,model).state === 'same');
  const diff = valid && comparison.state === 'compared';
  return freeze({format:1,state:model.state,partial:model.partial,truncated:model.truncated,
    configuredSelectors:model.configuredCount,observed:model.counts.observed,configured:model.counts.configured,
    descendant:model.counts.descendant,shared:model.counts.shared,verifiedPath:model.counts.verifiedPath,
    notInPlan:model.counts.notInPlan,unknown:model.counts.unknown,comparison:valid?comparison.state:'unavailable',
    added:diff?comparison.added:null,removed:diff?comparison.removed:null,unchanged:diff?comparison.unchanged:null});
}
