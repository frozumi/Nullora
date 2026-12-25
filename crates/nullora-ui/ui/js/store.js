import { historyText } from './report-text.js';
import { holdDuration } from './hold.js';
import { defaultMotionLab, isMotionLabConfig, normalizeMotionLab } from './motion-policy.js';
import { defaultTypography, normalizeTypography, normalizeLegacyFont, sameTypographyConfig, prepareTypographyActivation, validateTypographyActivation } from './typography-policy.js';
import { svc } from './api.js';
import { policyReview, samePolicy } from './policy-review.js';
import { classifySelector, selectorRelation } from './selector-plan.js';
import { showPolicyReview } from './policy-review-dialog.js';
import { t } from './i18n.js';
import { copyText, dialog, toast } from './ui.js';

const PREFS_KEY = 'nullora.prefs';
const DEFAULT_PREFS = { lookStyle: 'glass', lang: 'en', theme: 'system', font: 'inter', level: 'basic', fxMode: 'adaptive', size: 'compact', onboarded: false, scrollMemory: true };
const defaultPrefs = () => ({ ...DEFAULT_PREFS, motionLab: defaultMotionLab(), typography: defaultTypography() });
const validFxMode = mode => ['adaptive','max','balanced','minimal','static'].includes(mode);
function sealPrefs(value) {
  const lab=normalizeMotionLab(value.motionLab);
  for(const family of Object.values(lab.families)) Object.freeze(family);
  Object.freeze(lab.families);
  Object.freeze(lab);
  const typography=normalizeTypography(value.typography);
  for(const role of Object.values(typography.roles)) Object.freeze(role);
  Object.freeze(typography.roles);
  Object.freeze(typography);
  // Committed Lab preferences are read-only; editors use mutable drafts.
  return Object.defineProperties({...value,lookStyle:value.lookStyle==='classic'?'classic':'glass',font:normalizeLegacyFont(value.font)},{
    motionLab:{value:lab,enumerable:true,writable:false,configurable:false},
    typography:{value:typography,enumerable:true,writable:false,configurable:false},
  });
}

export function customColor(value) {
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value : '';
}

function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return sealPrefs(defaultPrefs());
    if (!saved.fxMode && saved.anim === false) saved.fxMode = 'static';
    delete saved.anim;
    const next = { ...defaultPrefs(), ...saved, motionLab: normalizeMotionLab(saved.motionLab) };
    if (!validFxMode(next.fxMode)) next.fxMode = 'adaptive';
    return sealPrefs(next);
  } catch {
    return sealPrefs(defaultPrefs());
  }
}

export const store = {
  status: null,
  statusReceivedAt: null, // Monotonic receipt time for aging cached observations.
  policy: null,
  policyFresh: false,
  policyPending: false,
  pipe: null,
  offline: false,
  forbidden: false,
  log: [],
  lastLogId: 0,
  prefs: loadPrefs(),
};

const subs = new Set();
let pullingLog = false;
let logRevision = 0;
let logClearedAt = 0;
let retentionEpoch = null;

function resetLog(clearedAt = 0) {
  logRevision++;
  logClearedAt = clearedAt;
  store.log = [];
  store.lastLogId = 0;
  emit('log');
}

export function on(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}

export function emit(what) {
  subs.forEach((fn) => {
    try {
      fn(what);
    } catch (e) {
      console.error('[store] subscriber failed', e);
    }
  });
}

export function setPref(key, value) {
  setPrefs({ [key]: value });
}

function persistPrefs(next) {
  const sealed=sealPrefs(next);
  localStorage.setItem(PREFS_KEY, JSON.stringify(sealed));
  store.prefs = sealed;
  emit('prefs');
}

export function setPrefs(changes) {
  // Appearance/profile imports and generic preference patches cannot modify
  // either Lab. Legacy font preferences remain independent and allowlisted.
  const next = { ...store.prefs, ...changes, motionLab:store.prefs.motionLab, typography:store.prefs.typography };
  if (!validFxMode(next.fxMode)) next.fxMode = 'adaptive';
  next.font=normalizeLegacyFont(next.font);
  if(next.font!==store.prefs.font)cancelTypographyApply();
  persistPrefs(next);
}

export function setMotionLab(config, {returnAuto=false} = {}) {
  if (!isMotionLabConfig(config)) return false;
  const motionLab=normalizeMotionLab(config,{allowEnabled:returnAuto!==true});
  try {
    persistPrefs({ ...store.prefs, motionLab, ...(returnAuto===true?{fxMode:'adaptive'}:{}) });
    return true;
  } catch { return false; }
}

let typographyGeneration=0;
let pendingTypography=null;
// The explicit Apply token captures the exact draft, approved catalog metadata,
// and current legacy/config baseline. A preview, import, cache download, or
// outdated FontFace completion cannot write this local preference.
export function beginTypographyApply(config,catalog) {
  const result=prepareTypographyActivation(config,catalog,++typographyGeneration);
  pendingTypography=result.ok?{request:result.request,baseline:store.prefs.typography,legacyFont:store.prefs.font}:null;
  return result;
}

export function cancelTypographyApply(request) {
  if(!pendingTypography||(request!==undefined&&pendingTypography.request!==request))return false;
  pendingTypography=null;
  typographyGeneration++;
  return true;
}

export function commitTypographyApply(request,proof) {
  const pending=pendingTypography;
  if(!pending||pending.request!==request)return {ok:false,code:'STALE'};
  if(!sameTypographyConfig(store.prefs.typography,pending.baseline)||store.prefs.font!==pending.legacyFont){
    cancelTypographyApply(request);return {ok:false,code:'STALE'};
  }
  const validated=validateTypographyActivation(request,proof);
  // A failed proof must not later become an accepted delayed completion.
  cancelTypographyApply(request);
  if(!validated.ok)return validated;
  try {
    persistPrefs({...store.prefs,typography:request.config});
    return {ok:true,config:store.prefs.typography};
  } catch {return {ok:false,code:'STORAGE'};}
}

export function resetTypography() {
  cancelTypographyApply();
  try {persistPrefs({...store.prefs,typography:defaultTypography()});return true;}
  catch {return false;}
}

export const state = () => (store.offline || !store.status ? 'NOCTRL' : store.status.state);

export function resetPrefs() {
  cancelTypographyApply();
  persistPrefs(defaultPrefs());
}

const STATUS_TIMEOUT_MS = 5000;

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

// A local request epoch works with older services that expose no monotonic
// revision. Newer status reads/commands, connection changes, and writes fence
// results that were started before them. Do not compare journal IDs as state IDs.
let statusEpoch = 0;
let policyEpoch = 0;
let connectionEpoch = 0;
let requestSerial = 0;
let connectionEvidence = 0;
let savingPolicy = false;
let reloadPolicy = false;
let policyPipe = null;

function markPolicyStale() {
  if (!store.policyFresh) return;
  store.policyFresh = false;
  emit('policy');
}

const denied = error => String(error).includes('access denied:');
const startStatus = () => ({ epoch: ++statusEpoch, connection: connectionEpoch, serial: ++requestSerial });
const currentStatus = stamp => stamp.epoch === statusEpoch && stamp.connection === connectionEpoch
  && stamp.serial >= connectionEvidence;
const differentPipe = reply => Boolean((store.pipe || policyPipe) && reply?.pipe && (store.pipe || policyPipe) !== reply.pipe);
const policyData = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));

function connectionFailed(error, serial) {
  if (serial < connectionEvidence) return;
  connectionEvidence = serial;
  const forbidden = denied(error);
  const changed = !store.offline || store.forbidden !== forbidden;
  statusEpoch++;
  policyEpoch++;
  connectionEpoch++;
  logRevision++;
  reloadPolicy = true;
  store.offline = true;
  store.forbidden = forbidden;
  if (forbidden && changed) {
    policyPipe = null;
    store.status = null;
    store.policy = null;
    store.policyFresh = false;
    store.policyPending = false;
    resetLog();
    emit('policy');
  }
  markPolicyStale();
  if (changed) emit('status');
}

function acceptStatus(reply, stamp) {
  if (!currentStatus(stamp)) return false;
  connectionEvidence = stamp.serial;
  let policyChanged = false;
  if (differentPipe(reply)) {
    // Switching between the dry and native service invalidates all data from
    // the previous pipe, including any outstanding read/confirmation.
    statusEpoch++;
    policyEpoch++;
    connectionEpoch++;
    reloadPolicy = true;
    policyPipe = null;
    store.policy = null;
    store.policyFresh = false;
    store.policyPending = false;
    resetLog(reply.data.logClearedAt ?? 0);
    policyChanged = true;
  }
  // A purge may remove rows without incrementing lastLogId. Throw away any
  // stale in-flight log reply before it can repopulate the local journal.
  const ret=reply.data.historyRetention;
  const epoch=ret?.version===1&&typeof ret.revision==='string'&&/^\d{1,20}$/.test(ret.revision)?
    [reply.pipe,ret.revision,ret.state,ret.enforced===true?ret.days:null].join(':'):null;
  if(retentionEpoch!==epoch){resetLog(reply.data.logClearedAt??0);retentionEpoch=epoch;}
  const cutoff=ret?.version===1&&ret.enforced===true&&Number.isInteger(ret.days)&&ret.days>=7&&ret.days<=90?Date.now()-ret.days*86400000:null;
  if(cutoff!==null&&store.log.some(e=>!Number.isFinite(e.t)||e.t<cutoff)){
    logRevision++;store.log=store.log.filter(e=>Number.isFinite(e.t)&&e.t>=cutoff);emit('log');
  }
  store.status = reply.data;
  store.statusReceivedAt = performance.now();
  if (reply.pipe != null) store.pipe = reply.pipe;
  store.offline = false;
  store.forbidden = false;
  if (store.policyPending && !reply.data.busy && !savingPolicy) {
    store.policyPending = false;
    policyEpoch++;
    reloadPolicy = true;
    policyChanged = true;
  }
  emit('status');
  if (policyChanged) emit('policy');
  const clearedAt = reply.data.logClearedAt ?? 0;
  if (clearedAt !== logClearedAt || reply.data.lastLogId < store.lastLogId) resetLog(clearedAt);
  if (reply.data.lastLogId > store.lastLogId) pullLog(reply.data.lastLogId);
  return true;
}

export async function refresh() {
  const stamp = startStatus();
  let reply;
  try {
    reply = await withTimeout(svc({ cmd: 'status' }), STATUS_TIMEOUT_MS);
    if (!reply?.data?.state) throw new Error('empty status');
  } catch (error) {
    if (currentStatus(stamp)) connectionFailed(error, stamp.serial);
    return;
  }
  if (!acceptStatus(reply, stamp)) return;
  if (reloadPolicy && !savingPolicy && !store.policyPending) await loadPolicy();
}

async function pullLog(latest) {
  if (pullingLog) return;
  pullingLog = true;
  const revision = logRevision;
  try {
    const r = await svc({ cmd: 'log', since: store.lastLogId });
    if (revision !== logRevision) return;
    store.lastLogId = Math.max(latest, ...r.data.map((e) => e.id));
    if (!r.data.length) return;
    const ret=store.status?.historyRetention;
    const cutoff=ret?.version===1&&ret.enforced===true&&Number.isInteger(ret.days)&&ret.days>=7&&ret.days<=90?Date.now()-ret.days*86400000:null;
    const rows=cutoff===null?r.data:r.data.filter(e=>Number.isFinite(e?.t)&&e.t>=cutoff);
    store.log = [...store.log, ...rows].slice(-500);
    emit('log');
  } catch {
    // The status request owns connectivity. Retry history on the next poll.
  } finally {
    pullingLog = false;
  }
}

export async function loadPolicy() {
  // A staged candidate must not be replaced by an old policyGet. The first
  // accepted idle status after the pending command triggers a new read instead.
  if (savingPolicy || store.policyPending || store.forbidden) return store.policy;
  const epoch = ++policyEpoch;
  const connection = connectionEpoch;
  const serial = ++requestSerial;
  const current = () => epoch === policyEpoch && connection === connectionEpoch && !savingPolicy
    && !store.policyPending && !store.forbidden;
  try {
    const reply = await withTimeout(svc({ cmd: 'policyGet' }), STATUS_TIMEOUT_MS);
    if (!current()) return store.policy;
    if (differentPipe(reply) || !policyData(reply?.data)) {
      markPolicyStale();
      reloadPolicy = true;
      return store.policy;
    }
    store.policy = reply.data;
    store.policyFresh = !store.offline && samePolicy(reply.data, reply.data);
    policyPipe = reply.pipe ?? store.pipe ?? policyPipe;
    reloadPolicy = false;
    emit('policy');
  } catch (error) {
    if (current()) {
      // A routine failed read does not destroy the last confirmed settings.
      // An authoritative access denial clears all protected state.
      if (denied(error)) connectionFailed(error, serial);
      else {
        markPolicyStale();
        reloadPolicy = true;
      }
    }
  }
  return store.policy;
}

function explain(error) {
  const text = String(error?.message ?? error);
  if (text.startsWith('invalid policy: policy would use ') && text.includes(' bytes on disk; limit is ')) return t('err.policyTooLarge');
  if (text.startsWith('busy:')) return t('err.busy');
  if (text.startsWith('notNow:')) return t('err.notNow');
  if (text.includes('access denied:')) return t('security.accessText');
  if (text.includes('checks disabled')) return t('ev.check.disabled');
  if (text.includes('not running')) return t('err.offline');
  if (text.includes('wholePc.peers')) return t('set.scopeBadPeer');
  if (text === 'bubble:close-confirmation-required') return t('set.action.confirmRetry');
  if (text === 'bubble:connection-app') return t('bubbles.connectionApp');
  if (text === 'bubble:action-save-failed') return t('set.action.saveError');
  if (text === 'rules:unconfirmed') return t('err.rulesUnconfirmed');
  if (text === 'emergency:rules') return t('home.recovery.failed');
  return text;
}

const STATUS_COMMANDS = new Set([
  'status', 'pause', 'resume', 'protectNow', 'check', 'lockdown', 'unlock',
  'release', 'emergencyRelease', 'setupDone', 'portal', 'portalEnd',
]);

export async function command(req) {
  const stamp = STATUS_COMMANDS.has(req.cmd) ? startStatus() : null;
  const serial = stamp?.serial ?? ++requestSerial;
  const connection = connectionEpoch;
  try {
    const r = await svc(req);
    if (stamp && r.data?.state && acceptStatus(r, stamp)) {
      if (reloadPolicy && !savingPolicy && !store.policyPending) await loadPolicy();
    } else if (stamp && connection === connectionEpoch && !store.forbidden) {
      // A later poll may have run before the command finished. Re-read; never
      // let this superseded acknowledgement overwrite its status snapshot.
      await refresh();
    }
    return r.data;
  } catch (e) {
    if (connection === connectionEpoch && denied(e)) connectionFailed(e, serial);
    toast(explain(e), 'alarm');
    return null;
  }
}

export async function clearHistory() {
  const ok = await command({ cmd: 'clearLog' });
  if (!ok) return false;
  resetLog();
  await refresh();
  return true;
}

export async function copyHistory(entries, button) {
  try {
    const text = historyText(entries) || t('report.empty');
    await copyText(text, button);
    toast(t('set.copied'), 'ok');
  } catch {
    toast(t('history.copyError'), 'warn');
  }
}

// Import observes policy freshness before write and requires authoritative
// reconciliation afterwards. This is not a CAS: the service still owns its
// confirmation gate and the protocol has no atomic compare-and-set revision.
function profileGuardState(baseline, isCurrent) {
  if (store.offline || store.forbidden) return 'offline';
  if (store.policyPending || store.status?.busy) return 'busy';
  return samePolicy(baseline, store.policy) && isCurrent() ? 'applied' : 'stale';
}

async function readProfileBaseline(baseline, isCurrent, connection) {
  const prior = profileGuardState(baseline, isCurrent);
  if (prior !== 'applied') return prior;
  const pipe = policyPipe ?? store.pipe;
  const serial = ++requestSerial;
  try {
    const fresh = await withTimeout(svc({ cmd: 'policyGet' }), STATUS_TIMEOUT_MS);
    if (connection !== connectionEpoch || differentPipe(fresh) ||
        (pipe != null && fresh?.pipe !== pipe)) return 'stale';
    const current = profileGuardState(baseline, isCurrent);
    if (current !== 'applied') return current;
    if (!samePolicy(fresh?.data, fresh?.data)) return 'unknown';
    return samePolicy(baseline, fresh.data) ? 'applied' : 'stale';
  } catch (error) {
    if (connection === connectionEpoch && denied(error)) connectionFailed(error, serial);
    return 'unknown';
  }
}

// Selected policy categories can be a no-op (e.g. Keep existing duplicates).
// Still verify the baseline before allowing any accompanying local preferences.
export async function verifyProfileBaseline(baseline, isCurrent) {
  if (savingPolicy || store.policyPending || store.status?.busy) return 'busy';
  savingPolicy = true;
  policyEpoch++;
  try {
    const result = await readProfileBaseline(baseline, isCurrent, connectionEpoch);
    if (result !== 'applied') {
      markPolicyStale();
      reloadPolicy = true;
    }
    return result;
  } finally {
    savingPolicy = false;
  }
}

export async function saveProfilePolicy(next, { baseline, isCurrent, verifyCandidate = null }) {
  const guard = { baseline: structuredClone(baseline), isCurrent, verifyCandidate, outcome: 'notApplied' };
  const draft = structuredClone(next);
  const accepted = await savePolicy(draft, { quiet: true, profileImport: guard });
  if (guard.outcome !== 'notApplied') return guard.outcome;
  if (!accepted) return guard.acknowledged ? 'unknown' : 'notApplied';
  // A staged candidate can be returned by savePolicy even if a subsequent
  // refresh rolls it back. Only a fresh, exact authoritative snapshot counts.
  if (savingPolicy || store.policyPending || store.status?.busy) return 'pending';
  if (store.offline || store.forbidden || !store.policyFresh ||
      !samePolicy(draft, store.policy)) return 'unknown';
  return isCurrent() ? 'applied' : 'unknown';
}

export async function savePolicy(next, { quiet = false, confirmed = false, profileImport = null } = {}) {
  const notice = (message, kind) => { if (!profileImport) toast(message, kind); };
  const outcome = value => { if (profileImport) profileImport.outcome = value; };
  const importError = error => {
    if (!profileImport || profileImport.outcome !== 'notApplied') return;
    const message = String(error?.message ?? error);
    if (message.startsWith('busy:')) outcome('busy');
    else if (!message.startsWith('invalid policy:') && !message.startsWith('notNow:') &&
        !message.includes('access denied:') && !message.includes('close-confirmation-required')) outcome('unknown');
  };
  if (savingPolicy || store.policyPending || (profileImport && store.status?.busy)) {
    outcome('busy');
    notice(t('err.busy'), 'alarm');
    return false;
  }
  if (store.offline || store.forbidden || !policyData(next)) {
    outcome('offline');
    notice(t(store.forbidden ? 'security.accessText' : 'err.offline'), 'alarm');
    return false;
  }

  const baseline = store.policy == null ? null : structuredClone(store.policy);
  next = structuredClone(next);
  savingPolicy = true;
  policyEpoch++;
  reloadPolicy = true;
  markPolicyStale();
  const connection = connectionEpoch;
  const unchangedConnection = () => connection === connectionEpoch && !store.offline && !store.forbidden;
  let reloadAfter = false;
  let applied = false;
  let stamp;
  const importCurrent = () => !profileImport ||
    profileGuardState(profileImport.baseline, profileImport.isCurrent) === 'applied';
  // Optional repair preflight: validate only the explicitly selected candidate.
  // A file check is advisory (not a CAS or a guarantee of application identity).
  // Run it before the fresh policy read so a delayed check cannot bypass the
  // original baseline review. Run it again after a service-requested confirm.
  const candidateCurrent = async () => {
    if (!profileImport?.verifyCandidate) return true;
    if (!unchangedConnection() || !importCurrent()) {
      outcome('stale');
      return false;
    }
    let present = false;
    try {
      present = await withTimeout(Promise.resolve().then(() => profileImport.verifyCandidate()), STATUS_TIMEOUT_MS) === true;
    } catch { /* a failed or timed out check is not positive evidence */ }
    if (!unchangedConnection() || !importCurrent()) {
      outcome('stale');
      return false;
    }
    if (!present) outcome('candidateChanged');
    return present;
  };
  try {
    const enableClosing = next.bubbleAction === 'kill' && baseline?.bubbleAction !== 'kill';
    if (enableClosing) {
      const accepted = await dialog({
        title: t('set.action.confirmTitle'),
        lead: t('set.action.confirmLead'),
        actions: [
          { label: t('home.recovery.cancel'), value: false },
          { label: t('set.action.confirmHold'), value: true, kind: 'solid', hold: holdDuration(baseline?.holdMs) },
        ],
      });
      if (!accepted) return false;
    }
    if (profileImport) {
      if (profileImport?.verifyCandidate && !await candidateCurrent()) return false;
      const preflight = await readProfileBaseline(profileImport.baseline, profileImport.isCurrent, connection);
      if (preflight !== 'applied') {
        outcome(preflight);
        return false;
      }
    }
    const send = async (confirm) => {
      if (!unchangedConnection() || !importCurrent()) {
        outcome('stale');
        throw new Error('policy session changed');
      }
      stamp = startStatus();
      try {
        return await svc({
          cmd: 'policySet', policy: next, confirm, ...(enableClosing ? { confirmClose: true } : {}),
        });
      } catch (error) {
        if (unchangedConnection() && denied(error)) connectionFailed(error, stamp.serial);
        throw error;
      }
    };
    let reply;
    try {
      reply = await send(profileImport ? false : confirmed);
    } catch (e) {
      const wholePc = String(e).includes('whole PC protection needs confirmation');
      if (!wholePc && !String(e).includes('weakens protection')) {
        reloadAfter = String(e).includes('bubble:close-confirmation-required') || String(e).includes('policy session changed');
        importError(e);
        notice(explain(e), 'alarm');
        return false;
      }
      // The service itself refused the unconfirmed mutation. Show a review of
      // exactly this immutable draft; never infer or grant confirmation here.
      const currentBaseline = () => unchangedConnection() && samePolicy(baseline, store.policy) && importCurrent();
      const stale = () => {
        reloadAfter = true;
        outcome('stale');
        notice(t('review.stale'), 'warn');
        return false;
      };
      if (!currentBaseline()) return stale();
      const review = policyReview(baseline, next);
      const ok = review ? await showPolicyReview(review) : await dialog({
        title: t(wholePc ? 'set.scopeWhole' : 'bubbles.weakTitle'),
        lead: t(wholePc ? 'set.scopeWarning' : 'bubbles.weakText'),
        actions: [
          { label: t('ob.back'), value: false, initialFocus: true },
          { label: t('set.save'), value: true, kind: 'solid' },
        ],
      });
      if (!ok) return false;
      if (!currentBaseline()) return stale();
      if (profileImport?.verifyCandidate && !await candidateCurrent()) return false;
      if (!currentBaseline()) return stale();
      // This explicit read is intentionally not loadPolicy(): a dialog is
      // holding one immutable baseline, and must not silently replace it.
      // Older services have no compare-and-set revision; a concurrent change
      // observed before retry requires another review, not an automatic retry.
      const serial = ++requestSerial;
      try {
        const fresh = await withTimeout(svc({ cmd: 'policyGet' }), STATUS_TIMEOUT_MS);
        if (!currentBaseline() || differentPipe(fresh) || !samePolicy(baseline, fresh?.data) ||
            (profileImport && (policyPipe ?? store.pipe) != null && fresh?.pipe !== (policyPipe ?? store.pipe))) return stale();
      } catch (error) {
        if (unchangedConnection() && denied(error)) connectionFailed(error, serial);
        return stale();
      }
      try {
        reply = await send(true);
      } catch (e2) {
        importError(e2);
        notice(explain(e2), 'alarm');
        return false;
      }
    }
    if (!unchangedConnection() || differentPipe(reply) || (reply?.data !== true && !policyData(reply?.data))) {
      outcome('unknown');
      if (unchangedConnection()) reloadAfter = true;
      return false;
    }

    if (profileImport) profileImport.acknowledged = true;
    store.policyPending = Boolean(reply.data.busy);
    if (store.policyPending) outcome('pending');
    store.policyFresh = false;
    store.policy = next;
    policyPipe = reply.pipe ?? store.pipe ?? policyPipe;
    policyEpoch++;
    // Use this acknowledgement only if a newer status request did not supersede it.
    if (reply.data.state) acceptStatus(reply, stamp);
    statusEpoch++;
    reloadPolicy = !store.policyPending;
    emit('policy');
    if (!quiet) notice(t(store.policyPending ? 'set.scopeApplying' : 'bubbles.saved'), 'ok');
    applied = true;
  } finally {
    savingPolicy = false;
    if (reloadAfter) {
      reloadPolicy = true;
      await refresh();
    }
  }
  if (!applied) return false;
  await refresh();
  return connection === connectionEpoch && !store.forbidden;
}

export function bubbleProcesses(id) {
  return (store.status?.bubble?.processes || []).filter((p) => p.bubble === id);
}

// Decorative path hints must not select the first installation of a broad
// name. They neither establish identity nor alter any configured selector.
export function knownPath(exe) {
  const selector = classifySelector(exe);
  if (!selector.ok || selector.kind === 'env') return null;
  if (selector.kind === 'exact') return selector.path;
  const processes = store.status?.bubble?.processes;
  const rulePaths = store.status?.rules?.paths;
  const all = [
    ...(Array.isArray(processes) ? processes.map(p => p?.path) : []),
    ...(Array.isArray(rulePaths) ? rulePaths : []),
  ];
  const matches = new Map();
  for (const raw of all) {
    const path = classifySelector(raw);
    if (!path.ok || path.kind !== 'exact' || selectorRelation(selector.path, path.path) !== 'overlap') continue;
    if (!matches.has(path.key)) matches.set(path.key, path.path);
  }
  return matches.size === 1 ? matches.values().next().value : null;
}
