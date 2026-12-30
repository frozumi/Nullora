import { scanSystem, svc } from '../api.js';
import { diagnosticContext, diagnosticReport } from '../diagnostic-results.js';
import { diagnosticAttempt, diagnosticGuide, compareDiagnosticAttempts } from '../diagnostic-guide.js';
import { renderDiagnosticGuide } from '../diagnostic-guide-view.js';
import { coverageReport, resolveCoverageTarget } from '../coverage-evidence.js';
import { openReport } from './report.js';
import { createSecondaryStage } from '../glass-mascot.js';
import { motion } from '../motion-lab.js';
import { processes, programs, t } from '../i18n.js';
import { icon } from '../icons.js';
import { on, refresh, store } from '../store.js';
import { el, esc } from '../ui.js';
import { go, legalFooter } from '../main.js';

const GROUPS = [
  ['windows', ['windows', 'bfe', 'service', 'rights']],
  ['network', ['vpnClients', 'happ', 'systemProxy', 'tunnel', 'localTunnel', 'route', 'internet']],
  ['protection', ['scope', 'rules', 'integrity', 'bubbles', 'coverage', 'processCoverage', 'vpnServers', 'state']],
];
// A diagnostic is a timestamped observation, never live proof. Keep only the
// last two completed attempts in memory; a late/busy/interrupted run must not
// erase the last known issues or make a prior success current again.
const MAX_CURRENT_MS = 90_000;
let latest = null;
let previous = null;
let attemptState = 'idle';

const evidenceContext = () => diagnosticContext(store);
function snapshot() {
  const { status, policy, offline, forbidden, pipe, policyPending, policyFresh } = store;
  return structuredClone({ status, policy, offline, forbidden, pipe, policyPending, policyFresh });
}

function archiveLatest() {
  if (!latest) return;
  latest.historical = true;
  latest.report = null; // No raw diagnostic row values retained in history.
}

function ageOf(record) {
  // A wall-clock correction must not extend an observation's fresh lifetime.
  return Math.max(0, Date.now() - record.attempt.checkedAt, performance.now() - record.observedAt);
}

function invalidateCached() {
  if (!latest || latest.historical) return false;
  if (latest.context === evidenceContext() && ageOf(latest) < MAX_CURRENT_MS) return false;
  archiveLatest();
  attemptState = 'stale';
  return true;
}

function safeAttempt(record, current = false) {
  if (!record) return null;
  // Do not hand over raw diagnostic values, policy keys, selectors, URLs,
  // local names or process identities to the support report.
  return {...record.attempt, current};
}

const SAFE_PAGES = new Set(['home', 'safety', 'bubbles', 'history', 'help', 'settings']);
const HELP_CATEGORIES = new Set(['basics','drop','buttons','apps','privacy','settings','trouble']);

// Guide actions navigate only. In particular no Home recovery/whole-PC
// parameter may pre-open a destructive or configuration workflow.
function exactGuideTarget(guide, record) {
  const id = guide.primary?.id;
  if (!guide.current || guide.disagreement || guide.primary?.kind !== 'bad' ||
      guide.action?.page !== 'bubbles' ||
      !record.attempt.rows.some(row => row.id === id && row.outcome === 'bad')) return null;
  const kind = {coverage:'app', processCoverage:'process', vpnServers:'peer'}[id];
  if (!kind) return null;
  // Only an independent exact 1.7 coverage observation for the same failed
  // row can identify a target. Never resolve a raw name from the diagnose API.
  return coverageReport(store).targets.find(target => target.kind === kind) || null;
}

function navigation(action, requestedTarget = null) {
  if (action?.kind !== 'navigate' || !SAFE_PAGES.has(action.page)) return null;
  const { page, params } = action;
  if (page === 'bubbles' && requestedTarget) {
    const target = resolveCoverageTarget(store, requestedTarget);
    return target ? [page, { coverageTarget:target }] : null;
  }
  if (page === 'settings') {
    const allowed = ['connection','security','access','diag','service','apps'];
    return [page, allowed.includes(params?.section) ? {section:params.section} : {}];
  }
  if (page === 'help') return [page, HELP_CATEGORIES.has(params?.category) ? {category:params.category} : {}];
  if (page === 'history') return [page, params?.filter === 'issues' ? {filter:'issues'} : {}];
  return [page, {}];
}

const CHECK_REASONS = ['dns', 'route', 'tunnel', 'connection', 'response', 'timeout', 'target'];

function describe(item) {
  const id = item.id;
  const v = item.value;
  const kind = item.ok === true ? 'ok' : item.ok === false ? 'bad' : 'warn';
  const reasons = {
    missing:'ck.missing', invalid:'ck.invalid', dry:'ck.dry', disabled:'ev.check.disabled',
    rulesUnverified:'ck.rules.unverified', routeUnconfirmed:'ck.internet.routeUnconfirmed',
    noneLocalTunnel:'ck.localTunnel.none', emptyBubbles:'ck.bubbles.empty',
  };
  let text;
  if (reasons[item.reason]) text = t(reasons[item.reason], { v });
  else if (id === 'service' && item.denied) text = t('ck.service.denied');
  else if (id === 'service' && item.ok === true) text = t(item.dryRun ? 'ck.service.dry' : 'ck.service.ok', { v: /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(v) ? v : t('report.unavailable') });
  else if (id === 'windows' && kind !== 'warn') text = t(`ck.windows.${kind}`, {v:'Windows'});
  else if (id === 'tunnel' && kind === 'ok') text = t('guide.detail.tunnelDetected');
  else if (id === 'localTunnel' && kind === 'ok') text = t('guide.detail.localTunnelDetected');
  else if (id === 'vpnClients' && kind === 'ok') text = t('guide.detail.vpnClientsDetected');
  else if (id === 'coverage' && kind === 'bad') text = t('guide.detail.coverageMissing',{n:item.total});
  else if (id === 'vpnServers' && kind === 'bad') text = t('guide.detail.vpnServersWaiting',{n:v.length});
  else if (id === 'bubbles' && kind === 'ok') text = t('ck.bubbles.ok', { programs: programs(v.programs), processes: processes(v.processes) });
  else if (id === 'processCoverage' && kind !== 'warn') text = t(`ck.processCoverage.${kind}`, { covered:v.covered,total:v.total });
  else if (id === 'state' && kind === 'ok') text = t('ck.state.ok');
  else if (id === 'state' && kind === 'bad') text = t('ck.state.bad', { v: t(`state.${v}.title`) });
  else if ((id === 'route' || id === 'internet') && kind === 'bad' && CHECK_REASONS.includes(item.reason)) text = t(`check.cause.${item.reason}`);
  else if (kind === 'warn' && ['rights','route','internet','rules','state','service'].includes(id)) text = t('ck.unknown');
  else {
    const safeValue = typeof v === 'number' || typeof v === 'boolean' || v === 'whole' ? v : '';
    text = t(`ck.${id}.${kind}`, { v: safeValue });
  }
  if (text.startsWith('ck.')) text = t('ck.unknown');
  const fixKey = 'ck.' + id + '.fix';
  const fix = kind === 'bad' && !reasons[item.reason] && t(fixKey) !== fixKey ? t(fixKey) : '';
  const value = id === 'internet' && kind === 'ok' ? `${v} ${t('unit.ms')}` : '';
  return { kind, text, fix, value };
}
function itemNode(item, i) {
  const d = describe(item);
  const node = el(`<div class="check-item ${d.kind}" style="animation:none">
    <span class="mark">${icon(d.kind === 'ok' ? 'ok' : d.kind === 'warn' ? 'warn' : 'bad')}</span>
    <span class="title">${esc(t(`ck.${item.id}`))}</span><span class="value">${esc(d.value)}</span>
    <span class="desc">${esc(d.text)}</span>${d.fix ? `<span class="fix">${esc(t('check.fix', { text: d.fix }))}</span>` : ''}</div>`);
  return node;
}

export function mount(root, params = {}) {
  root.innerHTML = `<div class="page-inner check-page">
    <header class="page-head"><div><h1>${esc(t('nav.check'))}</h1><p>${esc(t('check.full.lead'))}</p></div></header>
    <div class="verdict"><div class="orb"></div><div class="verdict-copy" aria-live="polite"><h2></h2><p></p></div><button class="btn big solid">${icon('check')}<span>${esc(t('check.full.run'))}</span></button></div>
    <section class="check-next" hidden></section>
    <div class="checks" hidden></div>
    <div class="page-footer"></div></div>`;
  root.querySelector('.page-footer').append(legalFooter());
  const summary = root.querySelector('.verdict');
  const orb = createSecondaryStage(summary.querySelector('.orb'), { variant: 'mini' });
  const title = root.querySelector('.verdict h2');
  const lead = root.querySelector('.verdict p');
  const button = root.querySelector('.verdict .btn');
  const list = root.querySelector('.checks');
  const guidance = root.querySelector('.check-next');
  let disposed = false;
  let running = false;
  let runContext = null;
  let contextChangedDuringRun = false;
  let expiryTimer = 0;
  let guideSignature = '';
  invalidateCached();

  function isCurrent() {
    return Boolean(latest && !latest.historical && !running && attemptState === 'complete');
  }

  function actionCurrent(record, action, requestedTarget) {
    if (disposed || running || record !== latest) return;
    if (action?.kind === 'recheck') { button.focus({preventScroll:true}); return runAll(); }
    if (invalidateCached() || !isCurrent()) return idle(true);
    // Recompute the same guide and precise target at click time. Never swap
    // in a different bubble/app if its evidence changed after rendering.
    const expected = diagnosticGuide(latest.attempt, store, {current:true}).action;
    const destination = JSON.stringify(expected) === JSON.stringify(action) && navigation(expected, requestedTarget);
    if (!destination) {
      archiveLatest();
      attemptState = 'stale';
      return idle(true);
    }
    go(...destination);
  }

  function updateSummary(record, guide) {
    if (!record?.report) return;
    const observed = record.report.kind;
    // The full probe can pass while the ongoing service evidence is failed or
    // unconfirmed. Keep its rows/counts, but never paint a positive summary.
    const uncertainGood = observed === 'good' && (guide.kind !== 'confirmed' || !guide.current);
    const kind = uncertainGood ? (guide.kind === 'blocked' ? 'problems' : 'incomplete') : observed;
    const titles = {local:'check.localTitle', incomplete:'check.incompleteTitle', dry:'check.dryTitle', problems:'check.problems', notes:'check.notes', good:'check.allGood'};
    const scenes = {local:'partial', incomplete:'partial', dry:'dry', problems:'error', notes:'partial', good:'active'};
    const headline = t(uncertainGood && guide.kind !== 'blocked' ? 'guide.unknownTitle' : titles[kind]);
    if (summary.dataset.diagnosticState !== kind || title.textContent !== headline) {
      summary.dataset.diagnosticState = kind;
      title.textContent = headline;
      orb.set({id:scenes[kind]});
    }
  }

  function updateGuidance() {
    if (disposed) return;
    if (!latest) {
      guidance.hidden = true;
      guidance.replaceChildren();
      guideSignature = '';
      return;
    }
    const current = isCurrent();
    const shown = latest;
    const guide = diagnosticGuide(shown.attempt, store, {current});
    if (current) updateSummary(shown, guide);
    const previousGuide = previous ? diagnosticGuide(previous.attempt, store, {current:false}) : null;
    const comparison = previous ? compareDiagnosticAttempts(previous.attempt, shown.attempt, store, {current}) : null;
    const model = {
      guide, comparison, previousGuide,
      latestAt: shown.attempt.checkedAt, previousAt: previous?.attempt.checkedAt ?? null,
      attemptState,
    };
    // Keep an exact target only in the click closure. The UI model and the
    // support report never receive its private selectors or names.
    const target = current ? exactGuideTarget(guide, shown) : null;
    const signature = JSON.stringify([model, target]);
    guidance.hidden = false;
    if (signature === guideSignature) return;
    guideSignature = signature;
    renderDiagnosticGuide(guidance, model, {
      onAction: action => actionCurrent(shown, action, target),
      onRecheck: () => { if (!disposed && !running) { button.focus({preventScroll:true}); runAll(); } },
      onHistory: () => { if (!disposed && shown === latest) go('history', {mode:'incidents'}); },
      onReport: () => {
        if (disposed || shown !== latest) return;
        if (invalidateCached()) idle(true);
        // Explicit click opens a local preview; the user must separately copy.
        const reportCurrent = diagnosticGuide(shown.attempt, store, {current:isCurrent()}).current;
        const compare = previous ? compareDiagnosticAttempts(previous.attempt, shown.attempt, store, {current:reportCurrent}) : null;
        return openReport({
          diagnostic: safeAttempt(shown, reportCurrent),
          previousDiagnostic: safeAttempt(previous),
          diagnosticAt: shown.attempt.checkedAt,
          comparison: compare?.kind === 'comparable' ? compare : null,
        });
      },
    });
  }

  function idle(stale = false) {
    clearTimeout(expiryTimer);
    list.hidden = true;
    list.replaceChildren();
    summary.dataset.diagnosticState = stale ? 'stale' : 'idle';
    title.textContent = t('check.idle');
    lead.textContent = t(stale ? 'check.stale' : 'check.full.ready');
    orb.set({ id: 'setup' });
    button.innerHTML = icon('check') + '<span>' + esc(t(latest ? 'check.again' : 'check.full.run')) + '</span>';
    updateGuidance();
  }

  function busy() {
    list.hidden = true;
    list.replaceChildren();
    summary.dataset.diagnosticState = 'busy';
    title.textContent = t('check.full.busy');
    lead.textContent = t('check.full.retry');
    orb.set({ id:'checking' });
    button.innerHTML = icon('check') + '<span>' + esc(t('check.again')) + '</span>';
    updateGuidance();
  }

  function show(record) {
    const {report, attempt} = record;
    const groups = GROUPS.map(([key, ids]) => ({ key, items: ids.map(id=>report.items.find(item=>item.id===id)).filter(Boolean) }));
    const leads = { local:'check.localLead', incomplete:'check.incompleteLead', dry:'check.dryLead' };
    const resultText = t(leads[report.kind] || 'check.snapshotLead') + ' ' + t('check.summary', report.counts);
    const when = new Date(attempt.checkedAt).toLocaleString(store.prefs.lang === 'ru' ? 'ru-RU' : 'en-US', { dateStyle:'short', timeStyle:'short' });
    lead.textContent = resultText + ' · ' + t('check.testTime', {when});
    updateSummary(record, diagnosticGuide(attempt, store, {current:true}));
    list.hidden = false;
    list.replaceChildren(...groups.filter(group=>group.items.length).map(({key,items})=>{
      const section = el(`<section class="check-group"><h2>${esc(t(`check.group.${key}`))}</h2><div class="rows"></div></section>`);
      section.querySelector('.rows').append(...items.map(itemNode));
      return section;
    }));
    button.innerHTML = `${icon('check')}<span>${esc(t('check.again'))}</span>`;
    updateGuidance();
    clearTimeout(expiryTimer);
    expiryTimer = setTimeout(() => {
      if (!disposed && !running && invalidateCached()) idle(true);
    }, Math.max(0, MAX_CURRENT_MS - ageOf(record)));
  }

  async function runAll({decorate=true}={}) {
    if (running || disposed) return;
    running = true;
    clearTimeout(expiryTimer);
    archiveLatest();
    attemptState = 'checking';
    const focused = document.activeElement === button;
    const initial = snapshot();
    runContext = diagnosticContext(initial);
    contextChangedDuringRun = false;
    summary.dataset.diagnosticState = 'checking';
    button.disabled = true;
    title.textContent = t('check.running');
    lead.textContent = '';
    orb.set({id:'diagnosing'});
    list.hidden = false;
    list.replaceChildren(el('<div class="empty"><div class="spinner" style="margin:0 auto"></div></div>'));
    updateGuidance();
    if(decorate)try{motion.play(summary.querySelector('.orb'),'loading-start',{scope:'check-run'});}catch{}
    // Two independent real observations can settle in either order. The
    // first actual response gets a neutral optional cue while the other is
    // pending; neither response is described as progress/success until the
    // complete result has been validated against the original context.
    let completedParts=0;
    const observe=promise=>promise.then(value=>{
      completedParts++;
      if(decorate&&completedParts===1&&running&&!disposed&&title.isConnected){
        try{motion.play(summary.querySelector('.orb'),'loading-step',{scope:'check-run'});}catch{}
      }
      return value;
    });
    const [diagnosis, system] = await Promise.all([
      observe(svc({cmd:'diagnose'})
        .then(reply => ({items:reply?.data?.items, pipe:reply?.pipe}))
        .catch(error => ({error:String(error?.message ?? error)}))),
      observe(scanSystem().catch(()=>null)),
    ]);
    if (disposed || !title.isConnected) return;
    running = false;
    // The local scan and service report may finish independently. A change
    // observed even temporarily during the run, or a reply from another pipe,
    // makes these observations non-comparable with the reviewed snapshot.
    const mismatchedPipe = !diagnosis.error && initial.pipe != null && diagnosis.pipe !== initial.pipe;
    if (contextChangedDuringRun || runContext !== evidenceContext() || mismatchedPipe) {
      attemptState = 'stale';
      idle(true);
    } else if (diagnosis.error === 'busy:checks') {
      attemptState = 'busy';
      busy();
    } else {
      const completedAt = Date.now();
      const report = diagnosticReport({items:diagnosis.items, system, snapshot:initial, error:diagnosis.error});
      const attempt = diagnosticAttempt(report, initial, completedAt);
      previous = latest;
      latest = {report, attempt, context:runContext, observedAt:performance.now(), historical:false};
      attemptState = 'complete';
      show(latest);
    }
    button.disabled = false;
    if (focused && document.activeElement === document.body) button.focus({preventScroll:true});
    if(decorate){
      try{motion.cancelScope('check-run');const state=summary.dataset.diagnosticState;
        motion.play(summary.querySelector('.orb'),state==='good'?'loading-success':state==='problems'?'loading-failure':state==='stale'?'loading-cancel':'notice-change',{scope:'check-run'});
      }catch{}
    }
    refresh();
  }

  const off = on(what => {
    if (what !== 'status' && what !== 'policy') return;
    if (running && runContext !== evidenceContext()) contextChangedDuringRun = true;
    if (!running && invalidateCached()) idle(true);
    else updateGuidance();
  });

  button.addEventListener('click',runAll);
  if (params.autorun) runAll({decorate:false});
  else if (isCurrent()) show(latest);
  else if (attemptState === 'busy') busy();
  else idle(Boolean(latest || attemptState === 'stale'));
  return () => {
    disposed = true;
    try{motion.cancelScope('check-run');}catch{}
    clearTimeout(expiryTimer);
    archiveLatest();
    // The view did not observe context changes while away; returning requires
    // an explicit new check rather than reusing a formerly current action.
    attemptState = latest ? 'stale' : 'idle';
    off();
    orb.destroy();
  };
}
