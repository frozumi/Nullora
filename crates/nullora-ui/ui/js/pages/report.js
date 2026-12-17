import { getLang, t } from '../i18n.js';
import { store } from '../store.js';
import { dialog, el, esc, toast } from '../ui.js';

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
    if (STATE_NAMES.has(changedTo)) return stateName(changedTo);
  }
  return t(`report.event.${kind}`);
}

export function reportText(full, { status, offline, log }, now = Date.now()) {
  const timeFormatter = new Intl.DateTimeFormat(getLang(), { dateStyle: 'short', timeStyle: 'medium' });
  const lines = [t(full ? 'report.full' : 'report.short'), timeFormatter.format(now)];
  const field = (label, value) => lines.push(`${t(label)}  ${value}`);
  const current = offline ? null : status;
  const version = /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(current?.version) ? current.version : t('report.unavailable');
  field('about.buildVersion', version);
  field('security.status', stateName(current?.state));
  field('facts.tunnel', current ? t(current.tunnel ? 'report.detected' : 'facts.noTunnel') : t('report.unavailable'));
  if (current?.rules && Number.isSafeInteger(current.rules.filters)) {
    const rules = current.rules.set === 'off' ? 'security.rulesOff' : current.dryRun ? 'security.dry' : current.rules.filters ? 'security.rulesOn' : 'security.unknown';
    field('facts.rules', t(rules));
  }
  if (full && current) {
    field('set.scope', t(current.mode === 'whole' ? 'set.scopeWhole' : 'set.scopeApps'));
    field('facts.check', t(current.checksEnabled === false ? 'ev.check.disabled' : current.lastCheck ? current.lastCheck.ok ? 'report.checkOk' : 'report.checkFailed' : 'facts.never'));
  }

  const events = log.filter((entry) => Number.isFinite(entry.t) && entry.t > 0 && entry.t <= now &&
    typeof entry.code === 'string' && typeof entry.text === 'string' && entry.code !== 'machine' &&
    (full || entry.t >= now - SHORT_PERIOD_MS));
  const selected = full ? events : events.slice(-SHORT_ENTRY_LIMIT);
  lines.push('', t(full ? 'report.allEvents' : 'report.recent'));
  for (const entry of selected) {
    const level = ['warn', 'notice'].includes(entry.level) ? 'warn' : entry.level === 'alarm' ? 'alarm' : 'info';
    lines.push(`${timeFormatter.format(entry.t)}  ·  ${t(`history.level.${level}`)}  ·  ${eventMessage(entry)}`);
  }
  if (!selected.length) lines.push(t('report.empty'));
  return lines.join('\n');
}

export async function openReport() {
  const body = el(`<div class="support-report">
    <div class="chips" role="group" aria-label="${esc(t('report.heading'))}">
      <button class="chip" type="button" aria-pressed="true">${esc(t('report.shortChoice'))}</button>
      <button class="chip" type="button" aria-pressed="false">${esc(t('report.fullChoice'))}</button>
    </div>
    <textarea class="field report-preview" readonly rows="11" aria-label="${esc(t('report.preview'))}"></textarea>
  </div>`);
  const preview = body.querySelector('textarea');
  const choices = [...body.querySelectorAll('button')];
  const snapshot = { status: store.status, offline: store.offline, log: store.log };
  const now = Date.now();
  function show(full) {
    preview.value = reportText(full, snapshot, now);
    choices.forEach((choice, index) => choice.setAttribute('aria-pressed', String(index === Number(full))));
  }
  choices[0].addEventListener('click', () => show(false));
  choices[1].addEventListener('click', () => show(true));
  show(false);
  const copy = await dialog({
    title: t('report.heading'),
    lead: t('report.lead'),
    wide: true,
    body,
    actions: [
      { label: t('btn.done'), value: false },
      { label: t('set.copy'), value: true, kind: 'solid' },
    ],
  });
  if (!copy) return;
  try {
    await navigator.clipboard.writeText(preview.value);
    toast(t('set.copied'), 'ok');
  } catch {
    toast(t('report.copyError'), 'warn');
  }
}
