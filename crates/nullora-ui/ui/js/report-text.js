import { verdict } from './verdict.js';
import { getLang, t } from './i18n.js';
import { reportContextLines } from './report-context.js';

const SHORT_PERIOD_MS = 15 * 60 * 1000;
const SHORT_ENTRY_LIMIT = 25;
const STATE_NAMES = new Set(['OK', 'DOWN', 'OFF', 'PAUSED', 'PORTAL', 'CHECKING', 'SETUP', 'STALE', 'BREACH', 'LOCKDOWN', 'NOCTRL']);
const EVENT_KINDS = new Map([
  ['start', 'service'], ['stop', 'service'], ['rules', 'rules'], ['canary', 'rules'],
  ['state', 'state'], ['policy', 'settings'], ['command', 'settings'], ['check', 'vpn'],
  ['tunnel', 'vpn'], ['happ', 'vpn'], ['diagnose', 'vpn'], ['bubble', 'apps'],
  ['paths', 'apps'], ['learned', 'apps'], ['emergency', 'recovery'],
]);

function stateName(state) {
  return STATE_NAMES.has(state) ? t(`state.${state}.title`) : t('report.unavailable');
}

function eventMessage(entry) {
  const kind = EVENT_KINDS.get(entry.code.split('.')[0]) || 'other';
  if (kind === 'state') {
    const changedTo = entry.text.match(/^\w+ → (\w+)$/)?.[1]?.toUpperCase();
    if (changedTo !== 'OK' && STATE_NAMES.has(changedTo)) return stateName(changedTo);
  }
  return t(`report.event.${kind}`);
}

export function historyText(entries, now = Date.now(), short = false) {
  const format = new Intl.DateTimeFormat(getLang(), { dateStyle: 'short', timeStyle: 'medium' });
  const events = (Array.isArray(entries) ? entries : []).filter((entry) => entry && Number.isFinite(entry.t) && entry.t > 0 && entry.t <= now &&
    typeof entry.code === 'string' && typeof entry.text === 'string' && entry.code !== 'machine' &&
    (!short || entry.t >= now - SHORT_PERIOD_MS));
  return (short ? events.slice(-SHORT_ENTRY_LIMIT) : events).map((entry) => {
    const level = ['warn', 'notice'].includes(entry.level) ? 'warn' : entry.level === 'alarm' ? 'alarm' : 'info';
    return `${format.format(entry.t)}  ·  ${t(`history.level.${level}`)}  ·  ${eventMessage(entry)}`;
  }).join('\n');
}

export function reportText(full, { status, offline, forbidden, policy, policyPending, policyFresh, log }, now = Date.now(), context = {}) {
  const timeFormatter = new Intl.DateTimeFormat(getLang(), { dateStyle: 'short', timeStyle: 'medium' });
  const lines = [t(full ? 'report.full' : 'report.short'), timeFormatter.format(now)];
  const selected = reportContextLines(context,now,full);
  if (selected.selectedContext) lines.push('', t('report.currentSnapshot'));
  const field = (label, value) => lines.push(`${t(label)}  ${value}`);
  const current = offline || forbidden ? null : status;
  const version = /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(current?.version) ? current.version : t('report.unavailable');
  field('about.buildVersion', version);
  const result = verdict({ status: current, policy, policyPending, policyFresh });
  field('security.status', t(`v.${result.id}.title`));
  field('facts.tunnel', current ? t(current.tunnel ? 'report.detected' : 'facts.noTunnel') : t('report.unavailable'));
  const rules = result.evidence.find((item) => item.id === 'rules');
  if (rules) {
    const key = rules.state === 'ok' ? 'ev.rules.ok' : rules.note === 'dry' ? 'ev.rules.dry'
      : rules.note === 'coverage' ? 'v.partial.rules' : rules.note === 'off' ? 'security.rulesOff' : 'ev.rules.unverified';
    field('facts.rules', t(key));
  }
  if (full && current) {
    field('set.scope', t(result.scopePending ? 'report.unavailable' : current.mode === 'whole' ? 'set.scopeWhole' : 'set.scopeApps'));
    const check = result.evidence.find((item) => item.id === 'check');
    const key = check?.note === 'disabled' ? 'ev.check.disabled' : ({ ok: 'report.checkOk', bad: 'report.checkFailed',
      warn: 'report.checkStale', unknown: 'report.unavailable' })[check?.state] || 'report.unavailable';
    field('facts.check', t(key));
  }

  lines.push(...selected.lines);
  if (!selected.selectedIncident) lines.push('', t(full ? 'report.allEvents' : 'report.recent'), historyText(log, now, !full) || t('report.empty'));
  return lines.join('\n');
}
