import { normalize } from '../catalog.js';
import { getLang, t } from '../i18n.js';
import { groupJournal, inPeriod } from '../journal-filters.js';
import { buildIncidents } from '../incident-timeline.js';
import { motion } from '../motion-lab.js';
import { icon } from '../icons.js';
import { copyHistory, on, store } from '../store.js';
import { copyIcon, debounce, dialog, el, esc } from '../ui.js';
import { go, legalFooter } from '../main.js';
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

// Incident view never groups a filtered event list: doing so could erase the
// recorded start or end. Filters select whole immutable episode snapshots.
function incidentEventLabel(event) {
  let label;
  if (event.kind==='transition') label=t('incident.transition',{from:event.from,to:event.to});
  else if (event.kind==='boundary') label=t(`incident.boundary.${event.reason}`);
  else if (event.kind==='rulesUpdated') label=t('incident.event.rulesUpdated',{set:t(`incident.rules.${event.set}`),filters:event.filters,programs:event.programs});
  else label=t(`incident.event.${event.kind}`,event);
  return event.dry===true ? t('incident.testEvent',{text:label}) : label;
}
function incidentMatches(incident,filter) {
  if (filter==='all' || filter==='issues' || filter==='protection') return true;
  const vpn=['checkFailed','checkRequested','diagnoseRequested','tunnelGone','tunnelChanged','happExited'];
  const apps=['freeze','thaw','thawFailed','close','closeFailed'];
  return incident.events.some(event=>(filter==='vpn'?vpn:apps).includes(event.kind));
}
const timeText=(value,format)=>value===null ? t('incident.unknown') : format.format(new Date(value));
const intervalText=(value,locale)=>value===null ? t('incident.unknown') : t('ago.s',{n:new Intl.NumberFormat(locale,{maximumFractionDigits:3}).format(value/1000)});

async function showIncident(incident,root,format,locale) {
  // Clicking freezes the selected incident. Polling, filtering or clearing the
  // journal can rebuild cards, but cannot alter this dialog or its report.
  const snapshot=structuredClone(incident);
  const time=value=>timeText(value,format);
  const notes=[!snapshot.startRecorded?'incident.missingStart':'',!snapshot.endRecorded?'incident.unknownEnd':'',
    snapshot.endReason && snapshot.endReason!=='ok'?'incident.boundaryNote':'',snapshot.clockUncertain?'incident.clockUnknown':''].filter(Boolean);
  const endLabel=snapshot.endReason && snapshot.endReason!=='ok' && snapshot.endRecorded ? 'incident.interruptedAt' : 'incident.end';
  const body=el(`<div class="incident-detail" data-incident-id="${esc(snapshot.key)}" data-incident-status="${esc(snapshot.status)}">
    <dl class="incident-facts">
      <div><dt>${esc(t('incident.start'))}</dt><dd data-fact="start">${esc(time(snapshot.startAt))}</dd></div>
      <div><dt>${esc(t(endLabel))}</dt><dd data-fact="end">${esc(time(snapshot.endAt))}</dd></div>
      <div><dt>${esc(t('incident.duration'))}</dt><dd data-fact="duration">${esc(intervalText(snapshot.durationMs,locale))}</dd></div>
    </dl>
    ${notes.map(key=>`<p class="hint">${esc(t(key))}</p>`).join('')}
    <h3>${esc(t('incident.timeline'))}</h3>
    <ol class="incident-chronology">${snapshot.events.map(event=>`<li class="incident-entry" data-kind="${esc(event.kind)}">
      ${event.t===null?`<span class="incident-time">${esc(t('incident.unknown'))}</span>`:`<time datetime="${new Date(event.t).toISOString()}">${esc(time(event.t))}</time>`}
      <span>${esc(incidentEventLabel(event))}</span></li>`).join('')}</ol>
    </div>`);
  const choice=await dialog({title:t(`incident.kind.${snapshot.kind}`),lead:t(`incident.status.${snapshot.status}`),body,wide:true,
    actions:[{label:t('btn.done'),value:'done',initialFocus:true},{label:t('incident.openCheck'),value:'check'},{label:t('incident.openReport'),value:'report',kind:'solid'}]});
  if (choice==='check') { go('check');return; }
  if (choice==='report') await openReport({incident:snapshot});
  if (root.dataset.page==='history') {
    const card=[...root.querySelectorAll('.incident-card')].find(item=>item.dataset.incidentId===snapshot.key);
    (card?.querySelector('.incident-open') || root.querySelector('[data-history-mode="incidents"]'))?.focus({preventScroll:true});
  }
}

export function mount(root, params = {}) {
  root.innerHTML = `<div class="page-inner history-page">
    <header class="page-head"><div><h1>${esc(t('nav.history'))}</h1></div></header>
    <div class="chips history-mode" role="group" aria-label="${esc(t('incident.modeLabel'))}">${['events','incidents'].map(mode=>`<button type="button" class="chip" data-history-mode="${mode}" aria-pressed="false">${esc(t(`incident.mode.${mode}`))}</button>`).join('')}</div>
    <p class="history-lead">${esc(t('history.lead'))}</p>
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
  const modeButtons = [...root.querySelectorAll('[data-history-mode]')];
  const lead = root.querySelector('.history-lead');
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
  const incidentDate = new Intl.DateTimeFormat(locale,{dateStyle:'short',timeStyle:'medium'});
  let mode=params.mode==='incidents'?'incidents':'events';
  let filter = FILTERS.includes(params.filter) ? params.filter : 'all';
  periodSelect.value = PERIODS.includes(params.period) ? params.period : 'all';
  let limit = PAGE_SIZE;
  let visible = [];
  let shownIncidentStatuses=new Map();
  let seenLogIds=new Set(store.log.map(entry=>entry?.id).filter(Number.isSafeInteger));
  let appendDecorations=new Set();
  const expanded = new Set();
  box.addEventListener('toggle', (e) => {
    const entry = e.target;
    if (!entry.matches('.event details') || !box.contains(entry)) return;
    const id = Number(entry.dataset.eventId);
    if (entry.open) expanded.add(id);
    else expanded.delete(id);
  }, true);

  function resetFilters() {
    input.value='';periodSelect.value='all';select('all');input.focus();
  }
  function renderIncidents(words,now) {
    const incidents=buildIncidents(store.log,{clearedAt:store.status?.logClearedAt}).toReversed().filter(incident=>{
      if (!incidentMatches(incident,filter)) return false;
      if (periodSelect.value!=='all' && !incident.events.some(event=>inPeriod(event.t,periodSelect.value,now))) return false;
      const search=normalize([t(`incident.kind.${incident.kind}`),t(`incident.status.${incident.status}`),...incident.events.map(incidentEventLabel)].join(' '));
      return words.every(word=>search.includes(word));
    });
    const page=incidents.slice(0,limit);
    visible=[];
    count.textContent=t('incident.count',{shown:page.length,total:incidents.length});
    more.hidden=limit>=incidents.length;
    const active=box.contains(document.activeElement) ? document.activeElement.closest('.incident-card')?.dataset.incidentId : null;
    if (!page.length) {
      const filtered=words.length || filter!=='all' || periodSelect.value!=='all';
      const empty=el(`<div class="empty"><p>${esc(t(filtered?'incident.noMatches':'incident.empty'))}</p></div>`);
      if (filtered) { const reset=el(`<button class="btn" type="button">${esc(t('history.reset'))}</button>`);reset.addEventListener('click',resetFilters);empty.append(reset); }
      box.replaceChildren(empty);
      if (active) root.querySelector('[data-history-mode=incidents]')?.focus({preventScroll:true});
      return;
    }
    box.replaceChildren(...page.map(incident=>{
      const period=t('incident.observed',{first:timeText(incident.rangeStartAt,incidentDate),last:timeText(incident.rangeEndAt,incidentDate)});
      const duration=intervalText(incident.durationMs,locale);
      const node=el(`<article class="incident-card" data-incident-id="${esc(incident.key)}" data-incident-kind="${esc(incident.kind)}" data-incident-status="${esc(incident.status)}">
        <button class="incident-open" type="button" aria-haspopup="dialog">
          <span class="incident-heading">${esc(t(`incident.kind.${incident.kind}`))}${icon('chevron')}</span>
          <span class="incident-period">${esc(period)}</span>
          <span class="incident-meta"><span class="incident-status">${esc(t(`incident.status.${incident.status}`))}</span><span>${esc(t('incident.duration'))}: ${esc(duration)}</span></span>
        </button></article>`);
      node.querySelector('.incident-open').addEventListener('click',()=>showIncident(incident,root,incidentDate,locale));
      return node;
    }));
    if (active) {
      const restored=[...box.children].find(item=>item.dataset.incidentId===active)?.querySelector('.incident-open');
      (restored || root.querySelector('[data-history-mode=incidents]'))?.focus({preventScroll:true});
    }
    if(appendDecorations.size){
      const addition=page.find(i=>appendDecorations.has(i.events[0]?.id)&&!shownIncidentStatuses.has(i.key));
      const revised=page.find(i=>shownIncidentStatuses.has(i.key)&&shownIncidentStatuses.get(i.key)!==i.status&&i.events.some(event=>appendDecorations.has(event.id)));
      try{
        if(addition)motion.play([...box.children].find(node=>node.dataset.incidentId===addition.key),'card-enter',{scope:'history'});
        if(revised)motion.play([...box.children].find(node=>node.dataset.incidentId===revised.key)?.querySelector('.incident-status'),'notice-change',{scope:'history'});
      }catch{}
    }
    shownIncidentStatuses=new Map(page.map(i=>[i.key,i.status]));
  }
  const render = () => {
    const words = normalize(input.value).split(/\s+/).filter(Boolean);
    const now = Date.now();
    const incidentsMode=mode==='incidents';
    box.classList.toggle('incident-list',incidentsMode);
    lead.textContent=t(incidentsMode?'incident.lead':'history.lead');
    copy.hidden=incidentsMode;
    offline.hidden=!store.offline;
    for (const button of modeButtons) button.setAttribute('aria-pressed',String(button.dataset.historyMode===mode));
    if (incidentsMode) {copy.disabled=true;renderIncidents(words,now);return;}
    const events = [];
    for (const event of store.log.toReversed()) {
      if (!event || typeof event.code!=='string' || typeof event.text!=='string' || event.code === 'machine' || !matchesFilter(event, filter) ||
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
    if(appendDecorations.size){
      const latest=page.find(entries=>entries.some(({event})=>appendDecorations.has(event.id)));
      if(latest){const key=String(latest.at(-1).event.id);const node=[...box.querySelectorAll('details[data-event-id]')].find(el=>el.dataset.eventId===key);try{motion.play(node?.querySelector('summary'),'row-add',{scope:'history'});}catch{}}
    }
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
  for (const button of modeButtons) button.addEventListener('click',()=>{mode=button.dataset.historyMode;limit=PAGE_SIZE;render();});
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
  copy.addEventListener('click', () => {if(mode==='events') copyHistory(visible.map(({ event }) => event), copy);});
  root.querySelector('[data-report]').addEventListener('click', openReport);
  render();
  const off=on((what) => {
    if (what === 'log') {
      const next=new Set(store.log.map(entry=>entry?.id).filter(Number.isSafeInteger));
      // A clear/reconnect or eviction may shrink/replace the journal. Only
      // genuinely appended IDs above the previous observed high water mark
      // are eligible, and never an animation for the whole replayed list.
      const max=seenLogIds.size?Math.max(...seenLogIds):Infinity;
      appendDecorations=new Set([...next].filter(id=>id>max&&!seenLogIds.has(id)));
      seenLogIds=next;render();appendDecorations.clear();
    }
    if (what === 'status') offline.hidden = !store.offline;
  });
  return ()=>{off();try{motion.cancelScope('history');}catch{}};
}
