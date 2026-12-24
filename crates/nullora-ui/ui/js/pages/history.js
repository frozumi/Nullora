import { normalize } from '../catalog.js';
import { getLang, t } from '../i18n.js';
import { groupJournal, inPeriod } from '../journal-filters.js';
import { icon } from '../icons.js';
import { copyHistory, on, store } from '../store.js';
import { copyIcon, debounce, el, esc } from '../ui.js';
import { legalFooter } from '../main.js';
import { openReport } from './report.js';

const STATE_NAMES = {
  Ok: 'OK',
  Down: 'DOWN',
  Off: 'OFF',
  Paused: 'PAUSED',
  Portal: 'PORTAL',
  Checking: 'CHECKING',
  Setup: 'SETUP',
  Stale: 'STALE',
  Breach: 'BREACH',
  Lockdown: 'LOCKDOWN',
  NoCtrl: 'NOCTRL',
};

const COMMANDS = [
  [/^Pause \{ minutes: Some\((\d+)\) \}/, (m) => `Пауза на ${m[1]} мин`],
  [/^Pause \{ minutes: None \}/, () => 'Пауза до перезагрузки'],
  [/^Resume/, () => 'Пауза снята вручную'],
  [/^Lockdown/, () => 'Включён карантин'],
  [/^Unlock/, () => 'Карантин снят'],
  [/^Release/, () => 'Правила сняты вручную'],
  [/^SetupResolved/, () => 'Защита включена после настройки'],
  [/^ProtectNow/, () => 'Защита включена принудительно'],
  [/^Portal\b/, () => 'Открыт вход в Wi-Fi'],
  [/^PortalEnd/, () => 'Вход в Wi-Fi завершён'],
];

const FILTERS = ['all', 'issues', 'protection', 'vpn', 'apps'];
const PAGE_SIZE = 50;
const PERIODS = ['all', 'today', 'yesterday', '7d', '30d'];

function eventLevel(event) {
  if (event.level === 'alarm') return 'alarm';
  return ['warn', 'notice'].includes(event.level) ? 'warn' : 'info';
}

function matchesFilter(event, filter) {
  switch (filter) {
    case 'issues': return eventLevel(event) !== 'info';
    case 'protection': return /^(rules|state|policy|command|canary|emergency|notice)(\.|$)/.test(event.code);
    case 'vpn': return /^(check|diagnose|tunnel|happ)(\.|$)/.test(event.code);
    case 'apps': return /^(bubble|paths|learned)(\.|$)/.test(event.code);
    default: return true;
  }
}

const EVENT_LABELS = {
  'check': 'checkError',
  'check.manual': 'manualCheck',
  'diagnose': 'diagnose',
  'emergency.apps': 'appsOpen',
  'emergency.release': 'release',
  'learned.excluded': 'connectionExcluded',
};

function eventLabel(event) {
  if (EVENT_LABELS[event.code]) return EVENT_LABELS[event.code];
  if (event.code === 'tunnel' && event.text.startsWith('tunnel adapter ')) {
    return event.text.endsWith(' is gone') ? 'tunnelGone' : 'tunnelChanged';
  }
  if (event.code === 'paths') return 'tooManyApps';
  if (event.code === 'learned') return 'appListError';
  if (event.code === 'rules') {
    if (/^rules \w+: \d+ filters for \d+ programs/.test(event.text)) {
      return event.text.startsWith('rules Off:') ? 'rulesOff' : 'rulesUpdated';
    }
    if (event.text.startsWith('updating rules')) return 'rulesUpdating';
    if (eventLevel(event) === 'alarm') return 'rulesError';
  }
  if (event.code === 'start') return event.text.includes('DRY-RUN') ? 'testStarted' : 'started';
  if (event.code === 'stop') return 'stopped';
  if (event.code === 'policy' && event.text.includes('received')) return 'settings';
  return null;
}

function stateChange(text) {
  const match = text.match(/^(\w+) → (\w+)$/);
  if (!match) return null;
  const from = STATE_NAMES[match[1]];
  const to = STATE_NAMES[match[2]];
  return from && to ? { from, to } : null;
}

function eventDetail(event) {
  if (event.code === 'state') {
    const change = stateChange(event.text);
    return {
      text: t(`history.detail.${change?.to || 'state'}`),
      transition: change && t('history.detail.transition', {
        from: t(`state.${change.from}.title`), to: t(`state.${change.to}.title`),
      }),
    };
  }
  const label = eventLabel(event);
  if (label === 'rulesOff' || label === 'rulesUpdated') {
    const key = event.text.includes('(dry-run: nothing applied)') ? 'testRules' : label;
    return { text: t(`history.detail.${key}`) };
  }
  if (label) return { text: t(`history.detail.${label}`) };
  if (event.text.includes('(dry-run: nothing applied)')) return { text: t('history.detail.testRules') };
  const froze = event.code === 'bubble.freeze' && event.text.match(/^froze (\d+) of (\d+) programs/);
  if (froze) return { text: t('history.detail.freezeCount', { count: froze[1], total: froze[2] }) };
  if (['bubble.freeze', 'bubble.thaw', 'bubble.thaw-failed', 'bubble.kill', 'bubble.kill-failed', 'happ'].includes(event.code)) {
    return { text: t(`history.detail.${event.code}`) };
  }
  if (matchesFilter(event, 'vpn')) return { text: t('history.detail.vpn') };
  if (matchesFilter(event, 'apps')) return { text: t('history.detail.apps') };
  if (matchesFilter(event, 'protection')) return { text: t('history.detail.protection') };
  return { text: t('history.detail.general') };
}

export function humanize(e) {
  const dry = / \(dry-run: nothing applied\)/;
  const test = dry.test(e.text) ? ` (${t('history.event.test')})` : '';
  const text = e.text.replace(dry, '');
  const label = eventLabel(e);
  if (label) return `${t(`history.event.${label}`)}${test}`;
  if (e.code === 'state') {
    const change = stateChange(text);
    if (change) return t(`state.${change.to}.title`);
  }
  if (e.code === 'bubble.kill-failed') return t('history.event.bubble.kill-failed');
  if (getLang() === 'en') return e.text;
  if (e.code === 'bubble.freeze') {
    const m = text.match(/froze (\d+) of (\d+)/);
    if (m) return `Заморожено программ: ${m[1]}${test}`;
  }
  if (e.code === 'bubble.thaw') {
    const m = text.match(/thawed (\d+)/);
    if (m) return `Разморожено программ: ${m[1]}${test}`;
  }
  if (e.code === 'bubble.kill') return `Программы из пузырей закрыты${test}`;
  if (e.code === 'command') {
    for (const [re, fn] of COMMANDS) {
      const m = text.match(re);
      if (m) return fn(m);
    }
  }
  if (e.code === 'happ') return 'Процесс Happ завершился';
  if (e.code === 'tunnel') return text.replace('tunnel adapter', 'Туннель').replace('is gone', 'пропал');
  if (e.code.startsWith('notice.')) return text;
  return text;
}

export function mount(root, params = {}) {
  root.innerHTML = `<div class="page-inner history-page">
    <header class="page-head"><div><h1>${esc(t('nav.history'))}</h1><p>${esc(t('history.lead'))}</p></div></header>
    <div class="history-tools">
      <label class="search">${icon('search')}<input type="search" placeholder="${esc(t('history.search'))}" aria-label="${esc(t('history.search'))}"></label>
      <div class="history-filter-row">
        <div class="chips" role="group" aria-label="${esc(t('history.filter'))}"></div>
        <label class="history-period-label">${esc(t('history.period'))}
          <select class="field history-period">
            ${PERIODS.map((choice) => `<option value="${choice}">${esc(t(`history.period.${choice}`))}</option>`).join('')}
          </select>
        </label>
      </div>
    </div>
    <div class="history-summary"><p role="status"></p><div class="history-actions">
      <button class="btn" type="button" data-copy>${copyIcon()}${esc(t('history.copy'))}</button>
      <button class="btn" type="button" data-report>${icon('file')}${esc(t('report.heading'))}</button>
    </div></div>
    <p class="history-offline" hidden>${esc(t('history.offline'))}</p>
    <div class="timeline"></div>
    <div class="history-more"><button type="button" class="btn">${esc(t('history.more'))}</button></div>
    <div class="page-footer"></div></div>`;
  root.querySelector('.page-footer').append(legalFooter());
  const input = root.querySelector('[type=search]');
  const filters = root.querySelector('.history-tools .chips');
  const periodSelect = root.querySelector('.history-period');
  const count = root.querySelector('.history-summary p');
  const offline = root.querySelector('.history-offline');
  const box = root.querySelector('.timeline');
  const copy = root.querySelector('[data-copy]');
  const more = root.querySelector('.history-more button');
  const locale = getLang() === 'en' ? 'en-GB' : 'ru-RU';
  const clock = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' });
  let filter = FILTERS.includes(params.filter) ? params.filter : 'all';
  periodSelect.value = PERIODS.includes(params.period) ? params.period : 'all';
  let limit = PAGE_SIZE;
  let visible = [];
  const expanded = new Set();
  box.addEventListener('toggle', (e) => {
    const entry = e.target;
    if (!entry.matches('.event details') || !box.contains(entry)) return;
    const id = Number(entry.dataset.eventId);
    if (entry.open) expanded.add(id);
    else expanded.delete(id);
  }, true);

  const render = () => {
    const words = normalize(input.value).split(/\s+/).filter(Boolean);
    const now = Date.now();
    const events = [];
    for (const event of store.log.toReversed()) {
      if (event.code === 'machine' || !matchesFilter(event, filter) ||
          !inPeriod(event.t, periodSelect.value, now)) continue;
      const label = humanize(event);
      const search = normalize(`${label} ${event.text} ${t(`history.level.${eventLevel(event)}`)}`);
      if (words.every((word) => search.includes(word))) events.push({ event, label });
    }
    const grouped = groupJournal(events);
    const page = grouped.slice(0, limit);
    visible = page.flat();
    count.textContent = t('history.count', { shown: visible.length, total: events.length });
    more.hidden = limit >= grouped.length;
    copy.disabled = visible.length === 0;
    offline.hidden = !store.offline;
    if (!visible.length) {
      const message = words.length || filter !== 'all' || periodSelect.value !== 'all' ? 'history.noMatches' : 'history.empty';
      box.replaceChildren(el(`<div class="empty"><p>${esc(t(message))}</p></div>`));
      if (message === 'history.noMatches') {
        const reset = el(`<button class="btn" type="button">${esc(t('history.reset'))}</button>`);
        reset.addEventListener('click', () => {
          input.value = '';
          periodSelect.value = 'all';
          select('all');
          input.focus();
        });
        box.firstElementChild.append(reset);
      }
      return;
    }

    const activeEntry = box.contains(document.activeElement)
      ? document.activeElement.closest('.event details')?.dataset.eventId
      : null;
    const today = new Date(now);
    const yesterday = new Date(now);
    yesterday.setDate(today.getDate() - 1);
    const groups = [];
    let rows;
    let day;
    for (const entries of page) {
      const { event, label } = entries[0];
      const last = entries.at(-1).event;
      const when = new Date(event.t);
      if (!Number.isFinite(when.getTime())) continue;
      const dayKey = when.toDateString();
      if (dayKey !== day) {
        day = dayKey;
        const heading = day === today.toDateString() ? t('history.today') :
          day === yesterday.toDateString() ? t('history.yesterday') : date.format(when);
        const group = el(`<section class="event-group"><h2 class="day">${esc(heading)}</h2><ul></ul></section>`);
        groups.push(group);
        rows = group.querySelector('ul');
      }
      const level = entries.some(({ event }) => eventLevel(event) === 'alarm') ? 'alarm' :
        entries.some(({ event }) => eventLevel(event) === 'warn') ? 'warn' : 'info';
      const repeated = entries.length > 1;
      const title = repeated ? (
        entries.every((entry) => entry.label === label)
          ? t('history.repeat', { label, count: entries.length })
          : t('history.vpnGroup', { count: entries.length })
      ) : label;
      // Use the oldest ID for the grouping key, so a newer repetition does not close the disclosure.
      const id = last.id;
      const time = repeated
        ? `<span class="history-repeat-range"><time datetime="${new Date(last.t).toISOString()}">${esc(clock.format(new Date(last.t)))}</time><span aria-hidden="true">–</span><time datetime="${when.toISOString()}">${esc(clock.format(when))}</time></span>`
        : `<time datetime="${when.toISOString()}">${esc(clock.format(when))}</time>`;
      const details = entries.map(({ event: child, label: childLabel }) => {
        const detail = eventDetail(child);
        const description = `<p>${esc(detail.text)}</p>${detail.transition ? `<p>${esc(detail.transition)}</p>` : ''}`;
        if (!repeated) return description;
        const at = new Date(child.t);
        return `<div class="history-repeat-entry"><p class="history-repeat-heading"><time datetime="${at.toISOString()}">${esc(clock.format(at))}</time> · ${esc(childLabel)} · ${esc(t(`history.level.${eventLevel(child)}`))}</p>${description}</div>`;
      }).join('');
      rows.append(el(`<li class="event ${level}"><details data-event-id="${esc(id)}"${expanded.has(id) ? ' open' : ''}>
        <summary class="event-summary">
          ${time}
          <span class="what">${esc(title)}</span>
          <span class="event-level"><span class="dot" aria-hidden="true"></span>${esc(t(`history.level.${level}`))}</span>
          <span class="event-disclosure" aria-hidden="true">${icon('down')}</span>
        </summary>
        <div class="event-detail">${details}</div>
      </details></li>`));
    }
    box.replaceChildren(...groups);
    if (activeEntry) {
      box.querySelector(`details[data-event-id="${CSS.escape(activeEntry)}"] summary`)?.focus({ preventScroll: true });
    }
  };
  const select = (choice) => {
    filter = choice;
    limit = PAGE_SIZE;
    for (const button of filters.children) button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
    render();
  };
  for (const choice of FILTERS) {
    const button = el(`<button type="button" class="chip" data-filter="${choice}" aria-pressed="${choice === filter}">${esc(t(`history.${choice}`))}</button>`);
    button.addEventListener('click', () => select(choice));
    filters.append(button);
  }
  input.addEventListener('input', debounce(() => {
    limit = PAGE_SIZE;
    render();
  }, 100));
  periodSelect.addEventListener('change', () => {
    limit = PAGE_SIZE;
    render();
  });
  more.addEventListener('click', () => {
    limit += PAGE_SIZE;
    render();
  });
  copy.addEventListener('click', () => copyHistory(visible.map(({ event }) => event), copy));
  root.querySelector('[data-report]').addEventListener('click', openReport);
  render();
  return on((what) => {
    if (what === 'log') render();
    if (what === 'status') offline.hidden = !store.offline;
  });
}
