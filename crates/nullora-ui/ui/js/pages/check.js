import { localTunnels, scanSystem, svc } from '../api.js';
import { Stage } from '../stage.js';
import { processes, programs, t } from '../i18n.js';
import { icon } from '../icons.js';
import { on, refresh, store } from '../store.js';
import { el, esc } from '../ui.js';
import { go, legalFooter } from '../main.js';

const GROUPS = [
  ['windows', ['windows', 'bfe', 'service', 'rights']],
  ['network', ['vpnClients', 'systemProxy', 'tunnel', 'localTunnel', 'route', 'internet']],
  ['protection', ['scope', 'rules', 'integrity', 'bubbles', 'coverage', 'vpnServers', 'state']],
];
let lastResult = null;
let lastContext = null;
let lastResultAt = 0;
let lastInvalidated = false;

// Reuse a result only while the protection evidence it described is still current.
function evidenceContext() {
  const s = store.status;
  return JSON.stringify([
    store.offline, store.forbidden, store.pipe, s?.version, s?.state, s?.mode, s?.dryRun,
    s?.tunnel?.alias, s?.tunnel?.luid, s?.lastCheck?.ok, s?.lastCheck?.viaTunnel,
    s?.rules?.set, s?.rules?.filters, s?.rules?.verified, s?.rules?.coveredApps,
    s?.canary?.leaked, Boolean(s?.lastFailure), s?.bubbleServers,
    store.policy?.mode, store.policy?.bubbles, store.policyPending,
  ]);
}

function invalidateCached() {
  if (!lastResult || lastContext === evidenceContext()) return false;
  lastResult = null;
  lastContext = null;
  lastInvalidated = true;
  return true;
}

function recoveryStep(status, offline, forbidden, afterRelease) {
  if (forbidden) return ['access', 'check.action.access', 'safety'];
  if (offline && afterRelease) return ['afterRelease', 'check.action.help', 'help', { category: 'drop' }];
  if (offline) return ['service', 'check.action.recovery', 'home', { recovery: true }];
  if (!status || status.dryRun) return null;
  if (status.state === 'LOCKDOWN') return ['quarantine', 'check.action.home', 'home'];
  if (status.state === 'PAUSED' || status.state === 'PORTAL') return ['pause', 'check.action.home', 'home'];
  if (status.canary?.leaked || status.lastFailure) return ['rules', 'check.action.history', 'history', { filter: 'issues' }];
  if (Object.values(status.bubbleServers || {}).includes(false) && status.tunnel) {
    return ['vpnServer', 'nav.bubbles', 'bubbles'];
  }
  if (!status.tunnel || status.lastCheck?.ok === false) {
    if (status.mode === 'whole') return ['whole', 'check.action.whole', 'home', { wholePc: true }];
    return ['tunnel', 'check.action.help', 'help', { category: 'drop' }];
  }
  if (status.rules?.set === 'off') return ['setup', 'check.action.home', 'home'];
  return null;
}

function systemItems(data) {
  if (!data?.windows) return [];
  const { windows, bfe, vpn, systemProxy } = data;
  const clients = vpn?.map((client) => client.name) || [];
  return [
    { id: 'windows', ok: windows.build ? windows.build >= 17763 : null, value: `${windows.product || 'Windows'} ${windows.version || ''}`.trim() },
    { id: 'bfe', ok: bfe === 'running' ? true : bfe === 'stopped' ? false : null },
    { id: 'vpnClients', ok: clients.length ? true : null, value: clients.join(', ') },
    ...(systemProxy ? [{ id: 'systemProxy', ok: localTunnels(data)?.length === 1 ? true : false }] : []),
  ];
}

function tunnelItem(system) {
  const tunnels = localTunnels(system);
  if (!tunnels) return null;
  return { id: 'localTunnel', ok: tunnels.length === 1 ? true : tunnels.length ? null : false, value: tunnels.map((adapter) => adapter.alias).join(', ') };
}

const CHECK_REASONS = ['dns', 'route', 'tunnel', 'connection', 'response', 'timeout', 'target'];

function describe(item) {
  const id = item.id;
  const v = item.value;
  const kind = item.ok === true ? 'ok' : item.ok === null ? 'warn' : 'bad';
  let text;
  if (id === 'service' && item.ok === true) text = t(item.dryRun ? 'ck.service.dry' : 'ck.service.ok', { v });
  else if (id === 'service' && item.denied) text = t('ck.service.denied');
  else if (id === 'bubbles' && kind === 'ok') text = t('ck.bubbles.ok', { programs: programs(v.programs), processes: processes(v.processes) });
  else if (id === 'state') text = kind === 'ok' ? t('ck.state.ok') : t('ck.state.bad', { v: t(`state.${v}.title`) });
  else if ((id === 'route' || id === 'internet') && kind === 'warn') text = t('ev.check.disabled');
  else if (id === 'route' && kind === 'bad' && ['tunnel', 'dns', 'target', 'timeout'].includes(item.reason)) {
    text = t(`check.cause.${item.reason}`);
  } else if (id === 'internet' && kind === 'bad' && CHECK_REASONS.includes(item.reason)) {
    text = t(`check.cause.${item.reason}`);
  } else {
    const listed = Array.isArray(v)
      ? v.join(', ') + (item.total > v.length ? t('check.moreApps', { n: item.total - v.length }) : '')
      : v;
    text = t(`ck.${id}.${kind}`, { v: listed });
  }
  if (text.startsWith('ck.')) text = '';
  const fix = kind === 'bad' && t(`ck.${id}.fix`) !== `ck.${id}.fix` ? t(`ck.${id}.fix`) : '';
  const value = id === 'internet' && kind === 'ok' ? `${v} ${t('unit.ms')}` : id === 'tunnel' && v ? v : '';
  return { kind, text, fix, value };
}

function itemNode(item, i) {
  const d = describe(item);
  const node = el(`<div class="check-item ${d.kind}" style="animation-delay:${i * 70}ms">
    <span class="mark">${icon(d.kind === 'ok' ? 'ok' : d.kind === 'warn' ? 'warn' : 'bad')}</span>
    <span class="title">${esc(t(`ck.${item.id}`))}</span><span class="value">${esc(d.value)}</span>
    <span class="desc">${esc(d.text)}</span>${d.fix ? `<span class="fix">${esc(t('check.fix', { text: d.fix }))}</span>` : ''}</div>`);
  return node;
}

export function mount(root, params = {}) {
  root.innerHTML = `<div class="page-inner check-page">
    <header class="page-head"><div><h1>${esc(t('nav.check'))}</h1><p>${esc(t('check.full.lead'))}</p></div></header>
    <div class="verdict"><div class="orb"></div><div class="verdict-copy" aria-live="polite"><h2></h2><p></p></div><button class="btn big solid">${icon('check')}<span>${esc(t('check.full.run'))}</span></button></div>
    <section class="check-next" aria-labelledby="check-next-title" hidden><div><h3 id="check-next-title">${esc(t('check.next'))}</h3><p></p></div><button class="btn" type="button"></button></section>
    <div class="checks" hidden></div>
    <div class="page-footer"></div></div>`;
  root.querySelector('.page-footer').append(legalFooter());
  const orb = new Stage(root.querySelector('.verdict .orb'), { variant: 'mini' });
  const title = root.querySelector('.verdict h2');
  const lead = root.querySelector('.verdict p');
  const button = root.querySelector('.verdict .btn');
  const list = root.querySelector('.checks');
  const guidance = root.querySelector('.check-next');
  const nextText = guidance.querySelector('p');
  const nextButton = guidance.querySelector('button');
  let next;
  let running = false;
  invalidateCached();
  let hasResult = Boolean(lastResult);
  const updateGuidance = () => {
    next = hasResult && recoveryStep(store.status, store.offline, store.forbidden, params.afterRelease);
    guidance.hidden = !next;
    if (!next) return;
    nextText.textContent = t(`check.next.${next[0]}`);
    nextButton.textContent = t(next[1]);
  };
  nextButton.addEventListener('click', () => { if (next) go(next[2], next[3]); });
  updateGuidance();
  const idle = (stale = false) => {
    hasResult = false;
    list.hidden = true;
    list.replaceChildren();
    title.textContent = t('check.idle');
    lead.textContent = t(stale ? 'check.stale' : 'check.full.ready');
    orb.set({ id: 'setup' });
    button.innerHTML = icon('check') + '<span>' + esc(t('check.full.run')) + '</span>';
    updateGuidance();
  };

  const off = on((what) => {
    if (what !== 'status' && what !== 'policy') return;
    if (invalidateCached() && !running) idle(true);
    else updateGuidance();
  });

  const show = (items, local = false, checkedAt = Date.now()) => {
    const groups = GROUPS.map(([key, ids]) => ({ key, items: ids.map((id) => items.find((item) => item.id === id)).filter(Boolean) }));
    const kinds = groups.flatMap((group) => group.items.map((item) => describe(item).kind));
    const bad = kinds.filter((k) => k === 'bad').length;
    const warn = kinds.filter((k) => k === 'warn').length;
    title.textContent = t(local ? 'check.localTitle' : bad ? 'check.problems' : warn ? 'check.notes' : 'check.allGood');
    const resultText = local ? t('check.localLead') : t('check.full.result', { count: kinds.length, needs: bad + warn });
    const when = new Date(checkedAt).toLocaleString(store.prefs.lang === 'ru' ? 'ru-RU' : 'en-US', { dateStyle: 'short', timeStyle: 'short' });
    lead.textContent = resultText + ' · ' + t('check.testTime', { when });
    orb.set({ id: local ? 'partial' : bad ? 'error' : warn ? 'partial' : 'active' });
    list.hidden = false;
    list.replaceChildren(...groups.filter((group) => group.items.length).map(({ key, items }) => {
      const section = el(`<section class="check-group"><h2>${esc(t(`check.group.${key}`))}</h2><div class="rows"></div></section>`);
      section.querySelector('.rows').append(...items.map(itemNode));
      return section;
    }));
    button.innerHTML = `${icon('check')}<span>${esc(t('check.again'))}</span>`;
    hasResult = true;
    updateGuidance();
  };

  const runAll = async () => {
    if (running) return;
    running = true;
    const startingContext = evidenceContext();
    hasResult = false;
    button.disabled = true;
    guidance.hidden = true;
    title.textContent = t('check.running');
    lead.textContent = '';
    orb.set({ id: 'diagnosing' });
    list.hidden = false;
    list.replaceChildren(el('<div class="empty"><div class="spinner" style="margin:0 auto"></div></div>'));
    const [diagnosis, system] = await Promise.all([
      svc({ cmd: 'diagnose' })
        .then((reply) => ({ items: reply?.data?.items }))
        .catch((error) => ({ error: String(error?.message ?? error) })),
      scanSystem().catch(() => null),
    ]);
    if (!title.isConnected) return;
    running = false;
    if (Array.isArray(diagnosis.items) && startingContext !== evidenceContext()) {
      lastResult = null;
      lastContext = null;
      lastInvalidated = true;
      idle(true);
    } else if (Array.isArray(diagnosis.items)) {
      const local = tunnelItem(system);
      lastResult = [...systemItems(system), ...diagnosis.items,
        ...(local?.ok === null ? [local] : [])];
      lastContext = evidenceContext();
      lastResultAt = Date.now();
      lastInvalidated = false;
      show(lastResult, false, lastResultAt);
    } else if (diagnosis.error === 'busy:checks') {
      if (lastResult) show(lastResult, false, lastResultAt);
      else list.hidden = true;
      title.textContent = t('check.full.busy');
      lead.textContent = t('check.full.retry');
      orb.set({ id: 'checking' });
    } else {
      lastResult = null;
      lastContext = null;
      lastInvalidated = false;
      const tunnel = tunnelItem(system);
      const denied = diagnosis.error === 'access denied: Windows account';
      show([...systemItems(system), { id: 'service', ok: false, denied }, ...(tunnel ? [tunnel] : [])], true);
    }
    button.disabled = false;
    refresh();
  };

  button.addEventListener('click', runAll);
  if (params.autorun) runAll();
  else if (lastResult) show(lastResult, false, lastResultAt);
  else idle(lastInvalidated);
  return () => {
    off();
    orb.destroy();
  };
}
