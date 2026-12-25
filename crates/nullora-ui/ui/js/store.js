import { historyText } from './report-text.js';
import { holdDuration } from './hold.js';
import { svc } from './api.js';
import { policyReview, samePolicy } from './policy-review.js';
import { showPolicyReview } from './policy-review-dialog.js';
import { t } from './i18n.js';
import { copyText, dialog, toast } from './ui.js';

const PREFS_KEY = 'nullora.prefs';
const DEFAULT_PREFS = { lang: 'en', theme: 'system', font: 'inter', level: 'basic', fxMode: 'adaptive', size: 'compact', onboarded: false, scrollMemory: true };

export function customColor(value) {
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value : '';
}

function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    if (!saved.fxMode && saved.anim === false) saved.fxMode = 'static';
    delete saved.anim;
    return { ...DEFAULT_PREFS, ...saved };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export const store = {
  status: null,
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

export function setPrefs(changes) {
  const next = { ...store.prefs, ...changes };
  localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  store.prefs = next;
  emit('prefs');
}

export const state = () => (store.offline || !store.status ? 'NOCTRL' : store.status.state);

export function resetPrefs() {
  store.prefs = { ...DEFAULT_PREFS };
  localStorage.setItem(PREFS_KEY, JSON.stringify(store.prefs));
  emit('prefs');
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

function stalePolicy() {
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
  stalePolicy();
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
  if (reply.data.busy) {
    policyEpoch++;
    reloadPolicy = true;
    stalePolicy();
  }
  store.status = reply.data;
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
    store.log = [...store.log, ...r.data].slice(-500);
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
  if (savingPolicy || store.policyPending || store.status?.busy || store.forbidden) return store.policy;
  const epoch = ++policyEpoch;
  const connection = connectionEpoch;
  const serial = ++requestSerial;
  const current = () => epoch === policyEpoch && connection === connectionEpoch && !savingPolicy
    && !store.policyPending && !store.forbidden;
  try {
    const reply = await withTimeout(svc({ cmd: 'policyGet' }), STATUS_TIMEOUT_MS);
    if (!current()) return store.policy;
    if (differentPipe(reply) || !policyData(reply?.data)) {
      stalePolicy();
      reloadPolicy = true;
      return store.policy;
    }
    store.policy = reply.data;
    store.policyFresh = !store.offline && !store.status?.busy && samePolicy(reply.data,reply.data);
    policyPipe = reply.pipe ?? store.pipe ?? policyPipe;
    reloadPolicy = false;
    emit('policy');
  } catch (error) {
    if (current()) {
      // A routine failed read does not destroy the last confirmed settings.
      // An authoritative access denial clears all protected state.
      if (denied(error)) connectionFailed(error, serial);
      else { stalePolicy(); reloadPolicy = true; }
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

export async function savePolicy(next, { quiet = false, confirmed = false } = {}) {
  if (savingPolicy || store.policyPending) {
    toast(t('err.busy'), 'alarm');
    return false;
  }
  if (store.offline || store.forbidden || !policyData(next)) {
    toast(t(store.forbidden ? 'security.accessText' : 'err.offline'), 'alarm');
    return false;
  }

  const baseline = store.policy == null ? null : structuredClone(store.policy);
  next = structuredClone(next);
  savingPolicy = true;
  reloadPolicy = true;
  stalePolicy();
  policyEpoch++;
  const connection = connectionEpoch;
  const unchangedConnection = () => connection === connectionEpoch && !store.offline && !store.forbidden;
  let reloadAfter = false;
  let applied = false;
  let stamp;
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
    const send = async (confirm) => {
      if (!unchangedConnection()) throw new Error('policy session changed');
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
      reply = await send(confirmed);
    } catch (e) {
      const wholePc = String(e).includes('whole PC protection needs confirmation');
      if (!wholePc && !String(e).includes('weakens protection')) {
        reloadAfter = String(e).includes('bubble:close-confirmation-required') || String(e).includes('policy session changed');
        toast(explain(e), 'alarm');
        return false;
      }
      // The service itself refused the unconfirmed mutation. Show a review of
      // exactly this immutable draft; never infer or grant confirmation here.
      const currentBaseline = () => unchangedConnection() && samePolicy(baseline, store.policy);
      const stale = () => {
        reloadAfter = true;
        toast(t('review.stale'), 'warn');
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
      // This explicit read is intentionally not loadPolicy(): a dialog is
      // holding one immutable baseline, and must not silently replace it.
      // Older services have no compare-and-set revision; a concurrent change
      // observed before retry requires another review, not an automatic retry.
      const serial = ++requestSerial;
      try {
        const fresh = await withTimeout(svc({ cmd: 'policyGet' }), STATUS_TIMEOUT_MS);
        if (!currentBaseline() || differentPipe(fresh) || !samePolicy(baseline, fresh?.data)) return stale();
      } catch (error) {
        if (unchangedConnection() && denied(error)) connectionFailed(error, serial);
        return stale();
      }
      try {
        reply = await send(true);
      } catch (e2) {
        toast(explain(e2), 'alarm');
        return false;
      }
    }
    if (!unchangedConnection() || differentPipe(reply) || (reply?.data !== true && !policyData(reply?.data))) {
      if (unchangedConnection()) reloadAfter = true;
      return false;
    }

    store.policyPending = Boolean(reply.data.busy);
    store.policy = next;
    policyPipe = reply.pipe ?? store.pipe ?? policyPipe;
    policyEpoch++;
    // Use this acknowledgement only if a newer status request did not supersede it.
    if (reply.data.state) acceptStatus(reply, stamp);
    statusEpoch++;
    reloadPolicy = !store.policyPending;
    emit('policy');
    if (!quiet) toast(t(store.policyPending ? 'set.scopeApplying' : 'bubbles.saved'), 'ok');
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

export function visibleProcesses() {
  const all = store.status?.bubble?.processes;
  return Array.isArray(all) ? all.filter(p => p && Number.isSafeInteger(p.pid) && p.pid > 0 &&
    typeof p.bubble === 'string' && typeof p.name === 'string' && p.name &&
    (p.path == null || typeof p.path === 'string')) : [];
}

export function bubbleProcesses(id) {
  return visibleProcesses().filter((p) => p.bubble === id);
}

export function knownPath(exe) {
  const name = String(exe || '').toLowerCase();
  const all = [
    ...visibleProcesses().map((p) => p.path).filter(Boolean),
    ...(Array.isArray(store.status?.rules?.paths) ? store.status.rules.paths.filter(p => typeof p === 'string') : []),
  ];
  return all.find((p) => p.toLowerCase().endsWith(`\\${name}`)) || (/[\\/]/.test(exe) ? exe : null);
}
