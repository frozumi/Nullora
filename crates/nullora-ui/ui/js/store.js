import { historyText } from './report-text.js';
import { holdDuration } from './hold.js';
import { svc } from './api.js';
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

export async function refresh() {
  let reply;
  try {
    reply = await withTimeout(svc({ cmd: 'status' }), STATUS_TIMEOUT_MS);
    if (!reply?.data?.state) throw new Error('empty status');
  } catch (error) {
    const forbidden = String(error).includes('access denied:');
    if (!store.offline || store.forbidden !== forbidden) {
      store.offline = true;
      store.forbidden = forbidden;
      if (forbidden) {
        store.status = null;
        store.policy = null;
        resetLog();
        emit('policy');
      }
      emit('status');
    }
    return;
  }
  store.status = reply.data;
  store.pipe = reply.pipe;
  store.offline = false;
  store.forbidden = false;
  emit('status');
  const clearedAt = reply.data.logClearedAt ?? 0;
  if (clearedAt !== logClearedAt || reply.data.lastLogId < store.lastLogId) resetLog(clearedAt);
  if (reply.data.lastLogId > store.lastLogId) pullLog(reply.data.lastLogId);
  if (store.policyPending && !reply.data.busy) {
    store.policyPending = false;
    await loadPolicy();
  }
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
  try {
    store.policy = (await svc({ cmd: 'policyGet' })).data;
    emit('policy');
  } catch {
    store.policy = null;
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

export async function command(req) {
  try {
    const r = await svc(req);
    if (r.data && r.data.state) {
      store.status = r.data;
      emit('status');
    }
    return r.data;
  } catch (e) {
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
  const enableClosing = next.bubbleAction === 'kill' && store.policy?.bubbleAction !== 'kill';
  if (enableClosing) {
    const accepted = await dialog({
      title: t('set.action.confirmTitle'),
      lead: t('set.action.confirmLead'),
      actions: [
        { label: t('home.recovery.cancel'), value: false },
        { label: t('set.action.confirmHold'), value: true, kind: 'solid', hold: holdDuration(store.policy?.holdMs) },
      ],
    });
    if (!accepted) return false;
  }
  const send = (confirm) => svc({
    cmd: 'policySet', policy: next, confirm, ...(enableClosing ? { confirmClose: true } : {}),
  });
  let reply;
  try {
    reply = await send(confirmed);
  } catch (e) {
    const wholePc = String(e).includes('whole PC protection needs confirmation');
    if (!wholePc && !String(e).includes('weakens protection')) {
      if (String(e).includes('bubble:close-confirmation-required')) await loadPolicy();
      toast(explain(e), 'alarm');
      return false;
    }
    const ok = await dialog({
      title: t(wholePc ? 'set.scopeWhole' : 'bubbles.weakTitle'),
      lead: t(wholePc ? 'set.scopeWarning' : 'bubbles.weakText'),
      actions: [
        { label: t('ob.back'), value: false },
        { label: t('set.save'), value: true, kind: 'solid' },
      ],
    });
    if (!ok) return false;
    try {
      reply = await send(true);
    } catch (e2) {
      toast(explain(e2), 'alarm');
      return false;
    }
  }
  store.policyPending = Boolean(reply?.data?.busy);
  store.policy = next;
  emit('policy');
  if (!quiet) toast(t(store.policyPending ? 'set.scopeApplying' : 'bubbles.saved'), 'ok');
  await refresh();
  return true;
}

export function bubbleProcesses(id) {
  return (store.status?.bubble?.processes || []).filter((p) => p.bubble === id);
}

export function knownPath(exe) {
  const name = String(exe || '').toLowerCase();
  const all = [
    ...(store.status?.bubble?.processes || []).map((p) => p.path).filter(Boolean),
    ...(store.status?.rules?.paths || []),
  ];
  return all.find((p) => p.toLowerCase().endsWith(`\\${name}`)) || (/[\\/]/.test(exe) ? exe : null);
}
