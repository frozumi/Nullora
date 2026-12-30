import { reviewedOutage, recoveryReceipts } from '../recovery-receipt.js';
import { ago, duration, programs, t } from '../i18n.js';
import { emergencyRelease, quickVpnCheck, reopenOutageApps } from '../api.js';
import { allowsMotion } from '../fx.js';
import { motion } from '../motion-lab.js';
const labStateActive=()=>{try{return motion.isActive('state');}catch{return false;}};
import { icon } from '../icons.js';
import { alarmRuleNote } from '../home-feedback.js';
import { feed } from '../scene.js';
import { createGlassMascot, mascotNote } from '../glass-mascot.js';
import { homeObservation } from '../mascot-state.js';
import { Stage } from '../stage.js';
import { command, loadPolicy, on, refresh, savePolicy, store } from '../store.js';
import { isProtected, ruleEvidence, scopeUnconfirmed, verdict } from '../verdict.js';
import { resolveCoverageTarget } from '../coverage-evidence.js';
import { dialog, el, esc, menu, toast } from '../ui.js';
import { startOnboarding } from './onboarding.js';
import { confirmRecovery } from './recovery.js';
import { configureWholePc, wholePcCanStart } from './wholepc.js';
import { changeWindowSize, go } from '../main.js';

const PAUSES = [5, 15, 30, null];

const RECOVERY_ERRORS = {
  'emergency:apps-running': 'home.recovery.apps',
  'emergency:policy-unavailable': 'home.recovery.policy',
  'emergency:cancelled': 'home.recovery.cancelled',
  'emergency:outcome-unknown': 'home.recovery.unknown',
  'busy:emergency': 'home.recovery.busy',
};

async function releaseAfterConfirmation() {
  try {
    return await emergencyRelease();
  } catch (error) {
    const code = String(error?.message ?? error);
    const appsRunning = code === 'emergency:apps-running';
    if (!appsRunning && code !== 'emergency:needs-admin') throw error;
    const retry = await dialog({
      title: t(appsRunning ? 'home.recovery.appsTitle' : 'home.recovery.retryAsAdmin'),
      lead: t(appsRunning ? 'home.recovery.appsHelp' : 'home.recovery.adminHelp'),
      actions: [
        { label: t('btn.done'), value: false },
        { label: t('home.recovery.retryAsAdmin'), value: true, kind: 'solid' },
      ],
    });
    return retry ? emergencyRelease(true) : null;
  }
}

function wholePcStatus(status) {
  if (store.policyPending) return 'home.whole.applying';
  if (!status || store.forbidden) return 'home.whole.unavailable';
  if (scopeUnconfirmed({ ...store, status })) return 'home.whole.unconfirmed';
  if (status.mode !== 'whole') return 'home.whole.configure';
  if (status.dryRun) return 'home.whole.test';
  if (status.state === 'PAUSED' || status.state === 'PORTAL') return 'home.whole.paused';
  if (status.lastFailure || status.canary?.leaked) return 'home.whole.unconfirmed';
  const rules = ruleEvidence(status);
  if (rules.state !== 'ok') return rules.note === 'off' ? 'home.whole.off' : 'home.whole.unconfirmed';
  if (status.state === 'LOCKDOWN' && status.rules.set === 'lockdown') return 'home.whole.quarantine';
  return isProtected(verdict({...store,status})) ? 'home.whole.on' : 'home.whole.unconfirmed';
}

async function openWholePc(button) {
  if (store.policyPending) return;
  button.disabled = true;
  try {
    if (!store.policy && !store.offline) await loadPolicy();
    if (!button.isConnected) return;
    if (store.offline || !store.policy) {
      toast(t(store.forbidden ? 'security.accessText' : 'err.offline'), 'alarm');
      return;
    }

    const configure = () => configureWholePc({ start: true, isOpen: () => button.isConnected });
    if (store.policy.mode !== 'whole') {
      await configure();
      return;
    }
    const canStart = wholePcCanStart(store.status);
    const result = await dialog({
      title: t('set.scopeWhole'),
      lead: t('set.scopeWarning'),
      actions: [
        { label: t('home.recovery.cancel'), value: 'cancel' },
        { label: t('home.whole.bubbles'), value: 'bubbles' },
        { label: t('home.whole.edit'), value: 'edit', kind: canStart ? '' : 'solid' },
        ...(canStart ? [{ label: t('home.whole.enable'), value: 'enable', kind: 'solid' }] : []),
      ],
    });
    if (!button.isConnected || store.offline || !store.policy || store.policyPending) return;
    if (result === 'edit') await configure();
    if (result === 'bubbles') await savePolicy({ ...store.policy, mode: 'bubble' });
    if (result === 'enable' && store.status?.mode === 'whole' && wholePcCanStart(store.status)) {
      await command({ cmd: 'setupDone' });
      await refresh();
    }
  } finally {
    button.disabled = false;
    if (button.isConnected && document.activeElement === document.body) button.focus({ preventScroll: true });
  }
}

async function openRecovery(button) {
  button.disabled = true;
  try {
    const confirmed = await confirmRecovery();
    if (!confirmed) return;
    button.setAttribute('aria-busy', 'true');
    button.querySelector('.home-recovery-label').textContent = t('home.recovery.busy');
    try {
      const result = await releaseAfterConfirmation();
      if (!result) return;
      const message = result?.dryRun ? 'dry' : result?.admin ? 'admin' : 'done';
      await refresh();
      if (!button.isConnected) return;
      const names = Object.entries(result?.closedApps || {});
      const body = names.length ? el(`<ul class="closed-apps">${names.map(([name, count]) =>
        `<li><span>${esc(name)}</span><span>${count > 1 ? `×${esc(count)}` : ''}</span></li>`).join('')}</ul>`) :
        el(`<p class="lead">${esc(t(result?.closed === 0 ? 'home.recovery.summaryEmpty' : 'home.recovery.summaryUnavailable'))}</p>`);
      const check = await dialog({
        title: t('home.recovery.summary'),
        lead: t(`home.recovery.${message}`),
        body,
        actions: [
          { label: t('btn.done'), value: false },
          { label: t('home.recovery.checkVpn'), value: true, kind: 'solid' },
        ],
      });
      if (check) go('check', { autorun: true, afterRelease: true });
      return;
    } catch (error) {
      const code = String(error?.message ?? error);
      toast(t(RECOVERY_ERRORS[code] || 'home.recovery.failed'), code === 'emergency:cancelled' ? 'info' : 'alarm');
    }
    await refresh();
  } finally {
    button.removeAttribute('aria-busy');
    button.querySelector('.home-recovery-label').textContent = t('home.recovery');
    button.disabled = false;
    if (button.isConnected && document.activeElement === document.body) button.focus({ preventScroll: true });
  }
}

function titleOf(v,reading=null,s=null) {
  if(reading==='missing'&&(v.id==='down'||v.id==='setup'&&s?.setupReason==='noTun'))return t('home.vpnMissing');
  return t(`v.${v.id}.title`);
}

function textOf(v, s) {
  const blockNote = alarmRuleNote(v.id, s, v.scopePending);
  if (blockNote) return t(blockNote);
  const params = {
    tunnel: s?.tunnel?.alias || 'VPN',
    left: duration(s?.pauseLeftS ?? s?.portalLeftS ?? 0),
  };
  if (v.whole && ['active', 'compat', 'down', 'lockdown'].includes(v.id)) {
    if (s?.dryRun) return t('ck.scope.warn');
    if (!v.evidence.some((row) => row.id === 'rules' && row.state === 'ok')) return t('v.whole.unconfirmed');
    return t(`v.whole.${v.id}`, params);
  }
  if (v.id === 'paused') {
    if (s?.state === 'PORTAL') return t('v.portal.text', params);
    return s?.pauseLeftS ? t('v.paused.text', params) : t('v.paused.reboot', params);
  }
  if (v.id === 'partial') {
    const reasons = v.noApps ? ['noApps'] : (v.problems || []).filter((p) => p !== 'service');
    return [t('v.partial.text'), ...reasons.map((r) => t(`v.partial.${r}`)),
      ...(v.waitingServers ? [t('home.brief.waitingServers')] : [])].join(' ');
  }
  if (v.id === 'error' && !v.failure) return t('v.error.noAdmin');
  return t(`v.${v.id}.text`, params);
}

async function showClosedPrograms() {
  const status = store.offline ? null : store.status;
  const scope = status?.recoveryScope;
  // Freeze the reviewed identities at opening, not at the later click.
  const apps = Array.isArray(status?.outageApps) ? status.outageApps.filter(a=>a && typeof a.name==="string" && typeof a.path==="string").map(a=>({...a})) : [];
  if (!apps.length) return;
  const available = status.state === 'OK' && ruleEvidence(status).state === 'ok'
    ? apps.filter((app) => reviewedOutage(app, scope)) : [];
  const ready = available.length > 0;
  const body = el('<ul class="closed-apps outage-apps"></ul>');
  for (const app of apps) {
    const index = available.indexOf(app);
    body.append(el(index < 0
      ? `<li><span>${esc(app.name)}</span><span>${esc(t('home.outage.unavailable'))}</span></li>`
      : `<li><label><input type="checkbox" value="${index}"><span>${esc(app.name)}<small class="outage-exact-path">${esc(app.path)}</small></span></label></li>`));
  }
  const selected = () => [...body.querySelectorAll('input:checked')].map((input) => available[Number(input.value)]);
  const result = await dialog({
    title: t('home.outage.title'),
    lead: t(ready ? 'home.outage.ready' : 'home.outage.wait'),
    body,
    actions: [
      { label: t('btn.done'), value: null },
      ...(available.length ? [
        { label: t('home.outage.openSelected'), value: 'selected', validate: () => {
          if (selected().length) return true;
          toast(t('home.outage.choose'));
          return false;
        } },
        { label: t('home.outage.openAll'), value: 'all', kind: 'solid' },
      ] : []),
    ],
  });
  if (!result) return;
  const chosen = result === 'all' ? available : selected();
  const entries = chosen.map(app => reviewedOutage(app,scope));
  let reply = null;
  try { reply = await reopenOutageApps(entries); } catch { /* An IPC failure cannot prove nothing was started. */ }
  const receipts = recoveryReceipts(reply, chosen.length);
  const summary=el('<ul class="closed-apps outage-apps"></ul>');
  receipts.forEach((row,i)=>{
    const a=chosen[i];
    summary.append(el(`<li><span>${esc(a.name)}<small class="outage-exact-path">${esc(a.path)}</small></span><span>${esc(t(`home.outage.result.${row.outcome}`))}${row.unconfirmed?' '+esc(t('home.outage.result.unconfirmed')):''}</span></li>`));
  });
  await refresh();
  await dialog({title:t('home.outage.result.title'),body:summary,actions:[{label:t('btn.done'),value:null}]});

}

function actionsFor(v) {
  const wizard = { id: 'wizard', label: t('act.wizard'), icon: 'spark' };
  switch (v.id) {
    case 'active':
    case 'compat':
    case 'partial':
      return [{ id: 'pause', label: t('act.pause'), icon: 'pause', more: true }, { id: 'lockdown', label: t('act.quarantine'), icon: 'lock' }];
    case 'checking':
    case 'recovering':
    case 'down':
      return [{ id: 'lockdown', label: t('act.quarantine'), icon: 'lock' }];
    case 'paused':
      return [{ id: 'resume', label: t('act.resume'), icon: 'play' }];
    case 'lockdown':
      return [{ id: 'unlock', label: t('act.unlock'), icon: 'unlock' }];
    case 'setup':
      return [{ id: 'setup', label: t('act.setup'), icon: 'shield' }];
    case 'released':
      return [{ id: 'setupDone', label: t('act.resume'), icon: 'play' }];
    case 'error':
      return [{ id: 'setupDone', label: t('act.retry'), icon: 'check' }];
    case 'dry':
      return [wizard];
    case 'breach':
      return [];
    default:
      return [{ id: 'retry', label: t('act.retry'), icon: 'check' }];
  }
}

async function run(id, button) {
  if (id === 'outage') return showClosedPrograms();
  if (id === 'retry') return refresh();
  if (id === 'wizard' || id === 'setup') {
    if (store.prefs.size === 'mini') changeWindowSize('compact');
    return startOnboarding();
  }
  if (id === 'pause') {
    return menu(button, PAUSES.map((m) => ({ label: m ? t(`pause.${m}`) : t('pause.reboot'), run: async () => {
      const ok = await dialog({
        title: t('act.pause'),
        lead: t(store.status?.mode === 'whole' ? 'set.scopePause' : 'security.pauseConfirm'),
        actions: [{ label: t('ob.back'), value: false }, { label: t('act.pause'), value: true, kind: 'solid' }],
      });
      if (ok) command({ cmd: 'pause', minutes: m });
    } })));
  }
  if (id === 'lockdown') {
    const ok = await dialog({
      title: t('confirm.quarantine'),
      lead: t(store.status?.mode === 'whole' ? 'set.scopeQuarantine' : 'confirm.quarantineText'),
      actions: [{ label: t('ob.back'), value: false }, { label: t('act.quarantine'), value: true, kind: 'solid danger' }],
    });
    if (ok) command({ cmd: 'lockdown' });
    return;
  }
  return command({ cmd: id });
}

function proofLabel(r) {
  switch (r.id) {
    case 'service':
      if (r.state === 'unknown') return t('report.unavailable');
      return t(r.state === 'ok' ? 'ev.service.ok' : 'ev.service.dry');
    case 'tunnel':
      return r.state === 'ok' ? t('ev.tunnel.ok', { v: r.value }) : t('ev.tunnel.bad');
    case 'check':
      if (r.note === 'disabled') return t('ev.check.disabled');
      if (r.state === 'unknown') return t('ev.check.unknown');
      if (r.state === 'bad') return t('ev.check.bad');
      return t(r.state === 'ok' ? 'ev.check.ok' : 'ev.check.old', { ms: r.value.ms });
    case 'rules':
      if (r.state === 'ok') return t('ev.rules.ok');
      if (r.note === 'dry') return t('ev.rules.dry');
      if (r.note === 'coverage') return t('v.partial.rules');
      if (r.note === 'unverified') return t('ev.rules.unverified');
      return t('ev.rules.bad');
    default:
      return '';
  }
}

function proofWhen(r) {
  if (r.id === 'check' && r.value) return t('ago.fmt', { v: ago(r.value.ago) });
  if (r.id === 'rules' && r.state === 'ok') return r.value.whole ? t('set.scopeWhole') : programs(r.value.apps);
  return '';
}

const GLYPH = { ok: 'ok', bad: 'bad', warn: 'warn', unknown: '' };

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function safeCoverageName(value) {
  const name = typeof value==='string' ? value.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,'').trim() : '';
  if (!name || /[\\/]|[\w]+:\/\/|\b(?:\d{1,3}\.){3}\d{1,3}\b|(?:[\da-f]*:){2,}[\da-f]*/i.test(name)) return '';
  return [...name].slice(0,60).join('');
}
const coverageParams = target => ({
  bubble:safeCoverageName(target.bubbleName) || t('coverage.unnamedBubble'),
  app:safeCoverageName(target.appName) || safeCoverageName(target.appPath?.split(/[\\/]/).at(-1)) || t('coverage.unnamedApp'),
});
function openCoverage(requested) {
  // The destination rechecks the exact issue; never silently redirect to a new
  // issue or use a basename to recover a missing target.
  if (store.prefs.size === 'mini') changeWindowSize('compact');
  go('bubbles', requested ? {coverageTarget:requested} : {});
}

async function showDetails() {
  const observation=homeObservation(store,performance.now()),status=observation.status;
  const v = verdict({...store,status});
  const target = v.coverageTarget;
  const historicalAlarm=Boolean(observation.lastAlarm);
  const body = el(`<div class="proof">${v.evidence.map((row) => `<div class="proof-row ${row.state}">
    <span class="glyph" aria-hidden="true">${GLYPH[row.state] ? icon(GLYPH[row.state]) : ''}</span>
    <span class="label">${esc(proofLabel(row))}</span><span class="when">${esc(proofWhen(row))}</span></div>`).join('')}</div>`);
  if (v.compat && v.compat !== 'confirmed' && status?.tunnel) {
    body.append(el(`<p class="proof-note">${esc(t(`compat.${v.compat}`, { name: status.tunnel.alias }))}</p>`));
  }
  if (target) {
    const note = el('<p class="coverage-detail"></p>');
    note.textContent = t(`coverage.reason.${target.reason}`, coverageParams(target));
    body.append(note);
  }
  const choice = await dialog({
    title:store.prefs.lookStyle!=='classic'&&v.id==='down'?t('home.vpnUnavailable'):titleOf(v),
    lead:store.forbidden?t('security.accessText'):historicalAlarm?t('home.cachedAlarm'):textOf(v,status),body,
    actions: [{ label: t('btn.done'), value: 'done' },
      ...(target ? [{label:t('coverage.open'),value:'coverage',kind:'solid'}] : [])],
  });
  if (choice==='coverage') openCoverage(target);
}

export function mount(root, params = {}) {
  const glass = store.prefs.lookStyle !== 'classic';
  const hero = glass ? `<div class="home glass-home"><div class="glass-hero">
    <div class="glass-visual" aria-hidden="true"></div><section class="glass-verdict">` : `<div class="home">
    <div class="home-main">
      <div class="hero-visual"><div class="hero-stage"></div></div>
      <p class="hero-caption"><span></span></p>
      <section class="story">`;
  root.innerHTML = `${hero}
        <h1 class="state-title" aria-live="polite"></h1>
        <p class="state-text"></p>
        <button type="button" class="btn quiet home-details" aria-haspopup="dialog">${icon('info')}<span class="home-details-default">${esc(t('home.details'))}</span><span class="home-details-coverage-label"></span></button>
        <p class="home-quick-result" role="status" aria-live="polite"></p>
      </section>
    </div>
    <div class="${glass ? 'glass-controls' : 'home-dock'}">
      <div class="home-actions">
        <button type="button" class="btn solid home-check" data-phase="idle">
          <span class="home-check-icon" aria-hidden="true">
            ${icon('check', 'check-idle')}<span class="check-spinner"></span>
            ${icon('ok', 'check-found')}${icon('warn', 'check-notice')}
          </span>
          <span>${esc(t('home.quick.action'))}</span>
        </button>
        <div class="actions-main"></div>
        <button type="button" class="btn home-bubbles" data-go>${icon('bubble')}<span class="home-bubbles-label">${esc(t('home.bubbles'))}</span><span class="home-bubble-count" hidden><span class="count-value"></span><span class="count-outgoing" aria-hidden="true"></span></span></button>
      </div>
      <div class="home-shortcuts">
        <button type="button" class="btn home-shortcut home-whole" aria-haspopup="dialog">
          ${icon('shield')}<span>${esc(t('set.scopeWhole'))}</span>${icon('chevron')}
        </button>
        <button type="button" class="btn home-shortcut home-recovery" aria-haspopup="dialog">
          ${icon('warn')}<span class="home-recovery-label">${esc(t('home.recovery'))}</span>${icon('chevron')}
        </button>
      </div>
    </div>
  </div>`;
  // The real Check command is the primary Home action, not a second mock
  // button. Move the existing element before binding so Classic stays intact.
  if (glass) {
    const row = el('<div class="glass-verdict-actions"></div>');
    const details = root.querySelector('.home-details');
    details.before(row);
    row.append(root.querySelector('.home-check'), details);
  }
  const bubblesButton = root.querySelector('[data-go]');
  const bubbleCount = bubblesButton.querySelector('.home-bubble-count');
  const countValue = bubbleCount.firstElementChild;
  const countOutgoing = bubbleCount.lastElementChild;
  const bubblesLabel = bubblesButton.querySelector('.home-bubbles-label');
  let shownCoverage = null;
  bubblesButton.addEventListener('click', () => openCoverage(shownCoverage));
  const detailsButton = root.querySelector('.home-details');
  const compactDetail = detailsButton.querySelector('.home-details-coverage-label');
  const defaultDetail=detailsButton.querySelector('.home-details-default');
  detailsButton.addEventListener('click', showDetails);
  const whole = root.querySelector('.home-whole');
  whole.addEventListener('click', () => openWholePc(whole));
  const recovery = root.querySelector('.home-recovery');
  recovery.addEventListener('click', () => openRecovery(recovery));
  if (params.recovery) queueMicrotask(() => { if (recovery.isConnected) recovery.click(); });
  if (params.outage) refresh().then(() => { if (recovery.isConnected) showClosedPrograms(); });
  if (params.wholePc) queueMicrotask(() => { if (whole.isConnected) whole.click(); });
  const stageHost = root.querySelector(glass ? '.glass-visual' : '.hero-stage');
  const stage = glass ? null : new Stage(stageHost, { variant: 'hero', intro: !store.introPlayed });
  const shield = glass ? createGlassMascot(stageHost,{intro:!store.introPlayed}) : null;
  const visualStage=shield?.stage||stage;
  let expireTimer;
  // The visual orbit is an optional pointer shortcut; the equivalent
  // named Bubbles button above remains independently keyboard reachable.
  if (visualStage) { stageHost.addEventListener('stage:icon', () => go('bubbles')); store.introPlayed = true; }
  const title = root.querySelector('.state-title');
  const text = root.querySelector('.state-text');
  const caption = root.querySelector('.hero-caption span');
  const actions = root.querySelector('.actions-main');
  const quick = root.querySelector('.home-check');
  const quickResult = root.querySelector('.home-quick-result');
  let actionSig = '';
  let prevAgo = Infinity;
  let pauseTotal = 0;
  let lastId = '';
  let lastCount = 0;
  let hasCount = false;
  let lastTotal = 0;
  let rollTimer;

  const clearRoll = () => {
    delete bubbleCount.dataset.roll;
    countOutgoing.textContent = '';
  };

  function showBubbleCount(active, total) {
    if (active === lastCount && total === lastTotal) return;
    const previous = countValue.textContent;
    const hadCount = lastTotal > 0;
    const changedAfterMount=hasCount;hasCount=true;
    const descending = active < lastCount || (active === lastCount && total < lastTotal);
    lastCount = active;
    lastTotal = total;
    bubbleCount.hidden = !total;
    countValue.textContent = `${active}/${total}`;
    clearTimeout(rollTimer);
    clearRoll();
    if(changedAfterMount&&total){try{motion.play(bubbleCount,'badge-count',{direction:descending?-1:1,scope:'home'});}catch{}}
    if (labStateActive() || !hadCount || !total || !allowsMotion() || !bubbleCount.offsetWidth) return;
    countOutgoing.textContent = previous;
    bubbleCount.dataset.roll = descending ? 'back' : 'forward';
    rollTimer = setTimeout(clearRoll, 320);
  }

  quick.addEventListener('click', async () => {
    quick.disabled = true;
    quick.setAttribute('aria-busy', 'true');
    quick.dataset.phase = 'pending';
    quickResult.dataset.tone = 'pending';
    setText(quickResult, t('home.quick.running'));
    try{motion.play(quickResult,'loading-start',{scope:'home-quick'});}catch{}
    try {
      const tunnels = await quickVpnCheck().catch(() => null);
      if (!quick.isConnected) return;
      const key = !tunnels ? 'unavailable' : tunnels.length === 0 ? 'missing' : tunnels.length > 1 ? 'multiple' : 'found';
      const rules = store.offline ? null : store.status?.rules;
      const note = key === 'found' && rules?.set === 'off' ? 'rulesOff' : key;
      quickResult.dataset.tone = note === 'found' ? 'ok' : 'notice';
      quick.dataset.phase = quickResult.dataset.tone;
      setText(quickResult, t(`home.quick.${note}`));
      quickResult.title = tunnels?.join(', ') || '';
      visualStage?.pulse(note === 'found');
      try{motion.cancelScope('home-quick');motion.play(quickResult,note==='found'?'notice-change':note==='unavailable'?'loading-failure':'notice-change',{scope:'home-quick'});}catch{}
    } finally {
      quick.disabled = false;
      quick.removeAttribute('aria-busy');
    }
  });

  const update = () => {
    // The same bounded observation drives both looks and the chrome; no
    // live/protected verdict survives an expired accepted check by layout.
    const observation=homeObservation(store,performance.now());
    const s=observation.status;
    clearTimeout(expireTimer);
    if(observation.nextMs!=null)expireTimer=setTimeout(update,Math.max(1,Math.ceil(observation.nextMs)));
    const v = verdict({...store,status:s});
    const list = store.policy?.bubbles || [];
    const left = s?.pauseLeftS ?? s?.portalLeftS ?? null;
    pauseTotal = left == null ? 0 : Math.max(pauseTotal, left);
    const enabled = list.filter((bubble) => bubble.enabled);
    const progress=left != null && pauseTotal ? left / pauseTotal : null;
    const reading = shield?.update(v,observation,store.pipe,store.prefs,progress);
    const cachedAlarm=Boolean(observation.lastAlarm);
    const visualNote=cachedAlarm?t('home.cachedAlarm'):(reading?mascotNote(reading,store.prefs.lang):'');
    const headline=titleOf(v,reading,s);
    if (shield) {
      stageHost.title=visualNote || headline;
      if (visualNote) title.setAttribute('aria-description',visualNote); else title.removeAttribute('aria-description');
    }else if(cachedAlarm)title.setAttribute('aria-description',visualNote);
    else title.removeAttribute('aria-description');
    if (visualStage) feed(visualStage, enabled);
    if(stage&&(cachedAlarm?stage.forced!==0:stage.forced===0))stage.setTier(cachedAlarm?0:null);
    stage?.set({ id: v.id, progress });
    const ago0 = s?.lastCheck?.agoS;
    if (ago0 != null && ago0 < prevAgo && prevAgo !== Infinity) visualStage?.pulse(!!s.lastCheck.ok);
    prevAgo = ago0 ?? Infinity;

    const oldVerdict=lastId;
    const verdictChanged=v.id!==lastId;
    lastId=v.id;
    // Never hide/blur the real protection headline. The optional cue belongs
    // to the noninteractive status visual after its actual state changes.
    title.classList.remove('swap');
    setText(title,headline);
    if(oldVerdict&&verdictChanged&&v.tone!=='alarm'&&!['down','error','lockdown','breach'].includes(v.id)) {
      const positive=['active','compat'].includes(v.id);
      const fromFailure=['down','error','lockdown','breach','recovering'].includes(oldVerdict);
      try{motion.play(stageHost,positive?(fromFailure?'status-recovery':'shield-halo'):'status-quiet',{scope:'home'});}catch{}
    }
    const brief = store.forbidden ? 'access'
      : v.id === 'active' && v.whole ? 'whole'
        : v.id === 'partial' && v.waitingServers ? 'waitingServers' : v.id;
    shownCoverage = v.coverageTarget && resolveCoverageTarget(store,v.coverageTarget);
    const detailParams = shownCoverage && coverageParams(shownCoverage);
    const blockNote = alarmRuleNote(v.id, s, v.scopePending);
    const redundant = glass && (shownCoverage || ['partial', 'checking', 'recovering', 'diagnosing', 'unknown', 'error'].includes(brief));
    const briefText = cachedAlarm ? t('home.cachedAlarm') : blockNote ? t(blockNote) : redundant ? '' : shownCoverage
      ? t(`coverage.home.${shownCoverage.reason}`, detailParams) : t(`home.brief.${brief}`);
    setText(text,briefText);
    text.classList.toggle('coverage-home-text',Boolean(shownCoverage));
    text.title = !glass && shownCoverage ? t(`coverage.reason.${shownCoverage.reason}`,detailParams) : '';
    detailsButton.toggleAttribute('data-coverage-target',Boolean(shownCoverage));
    setText(compactDetail, !glass && shownCoverage ? t('coverage.detailsCompact',{name:shownCoverage.kind==='app'?detailParams.app:detailParams.bubble}) : '');
    setText(defaultDetail,glass&&cachedAlarm?t('home.priorAlarm'):t('home.details'));
    if(glass&&cachedAlarm){
      detailsButton.title=t('home.cachedAlarm');
      detailsButton.setAttribute('aria-label',t('home.details')+': '+t('home.cachedAlarm'));
    }else{
      detailsButton.removeAttribute('title');
      if(!glass&&shownCoverage)detailsButton.setAttribute('aria-label',`${t('home.details')}: ${text.title}`);
      else detailsButton.removeAttribute('aria-label');
    }
    bubblesButton.toggleAttribute('data-coverage-target', Boolean(shownCoverage));
    setText(bubblesLabel, t(shownCoverage ? 'coverage.openCompact' : 'home.bubbles'));
    const seal = t(`cap.${v.id}`);
    if (caption) setText(caption, seal.charAt(0).toUpperCase() + seal.slice(1));
    const wholeStatus = wholePcStatus(s);
    whole.classList.toggle('is-on', wholeStatus === 'home.whole.on');
    whole.setAttribute('aria-busy', String(store.policyPending));
    whole.title = t(wholeStatus);
    showBubbleCount(enabled.length, list.length);
    const countTitle = t('home.bubbleCount', { enabled: enabled.length, total: list.length });
    const targetTitle = shownCoverage ? t(`coverage.open.${shownCoverage.reason}`) + ': ' + (shownCoverage.kind==='app' ? `${detailParams.app} (${detailParams.bubble})` : detailParams.bubble) : '';
    bubblesButton.title = targetTitle || countTitle;
    if (shownCoverage) bubblesButton.setAttribute('aria-label', targetTitle);
    else bubblesButton.removeAttribute('aria-label');

    const closedCount = s?.outageApps?.length || 0;
    const nextActions = `${v.id}|${store.prefs.lang}|${closedCount}`;
    if (nextActions !== actionSig) {
      actionSig = nextActions;
      const items = actionsFor(v);
      if (closedCount) items.unshift({ id: 'outage', label: t('home.outage.menu'), icon: 'history' });
      actions.hidden = !items.length;
      if (items.length) {
        const [item] = items;
        const combined = items.length > 1;
        const label = combined ? t('home.actions') : item.label;
        const trailing = closedCount && combined ? '<span class="home-outage-dot" aria-hidden="true"></span>' : combined || item.more ? icon('down') : '';
        const button = el(`<button type="button" class="btn">${icon(combined ? 'more' : item.icon)}${esc(label)}${trailing}</button>`);
        if (closedCount && combined) button.title = t('home.outage.menu');
        button.addEventListener('click', () => combined
          ? menu(button, items.map((action) => ({ label: action.label, icon: action.icon, run: () => run(action.id, button) })))
          : run(item.id, button));
        actions.replaceChildren(button);
      } else actions.replaceChildren();
    }
  };
  update();
  hasCount=true;
  const off = on((what) => {
    if (['status', 'policy', 'prefs'].includes(what)) update();
  });
  return () => {
    off();
    clearTimeout(rollTimer);
    clearTimeout(expireTimer);
    try{motion.cancelScope('home');motion.cancelScope('home-quick');}catch{}
    stage?.destroy();
    shield?.destroy();
  };
}
