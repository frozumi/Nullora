import { GROUPS, PRESETS, slug } from '../catalog.js';
import { processes, programs, t } from '../i18n.js';
import { icon } from '../icons.js';
import { appAvatar, duplicateAppBasenames } from '../app-avatar.js';
import { Stage } from '../stage.js';
import { motion } from '../motion-lab.js';
import { isProtected, ruleEvidence, scopeUnconfirmed, verdict, wholeBadgeRenderKey } from '../verdict.js';
import { exactCoverageContext, exactPathEvidence, resolveCoverageTarget, runtimeCoverage } from '../coverage-evidence.js';
import { on, savePolicy, saveProfilePolicy, store } from '../store.js';
import { configuredOverlap } from '../selector-plan.js';
import { samePolicy } from '../policy-review.js';
import { animateSwitch, dialog, el, esc, keepFocus, menu, switchEl, toast } from '../ui.js';
import { openPicker } from './picker.js';
import { openAppRepair } from './app-repair.js';
import { openBubbleOrganizer, bubbleActionsReady, organizerReady, organizerModeCurrent } from '../bubble-organizer.js';
import { bindingSummary } from '../binding-plan.js';
import { openBubbleBinding } from '../bubble-binding.js';
import { openProcessEvidence } from '../process-evidence-view.js';
import { go, legalFooter } from '../main.js';

let orbs = [];

// A preset is solely its declared name selectors. No eager machine-wide search
// and no guessing that the first discovered helper path is the main executable.
export function presetBubble(preset,taken) {
  return {id:slug(preset.id,taken),name:preset.name,enabled:true,preset:preset.id,
    apps:preset.exes.map((exe,i)=>({name:i===0?preset.name:exe.replace(/\.exe$/i,''),path:exe}))};
}

let saving = false;

function available() { return bubbleActionsReady(); }

async function update(transform) {
  if (!available() || saving) { toast(t(saving || store.policyPending ? 'err.busy' : 'err.offline'), 'warn'); return false; }
  saving = true;
  try {
    const next = transform(store.policy.bubbles);
    return await savePolicy({ ...store.policy, bubbles: next });
  } finally { saving = false; }
}

// A rendered row carries its exact ordinal and full baseline. The service
// may request its existing protection review; never pre-confirm a removal.
async function removeOrdinal(bubbleId,rowIndex,original,baseline,context) {
  const valid=()=>context.isActive()&&organizerReady()&&samePolicy(store.policy,baseline);
  if(!valid()||saving){toast(t(saving?'org.busy':'org.stale'),'warn');return;}
  const next=structuredClone(baseline),bubble=next.bubbles.find(b=>b.id===bubbleId),row=bubble?.apps?.[rowIndex];
  if(!row||row.name!==original.name||row.path!==original.path){toast(t('org.stale'),'warn');return;}
  bubble.apps.splice(rowIndex,1);
  saving=true;
  try {
    const result=await saveProfilePolicy(next,{baseline,isCurrent:()=>context.isActive()&&organizerModeCurrent()});
    const key=result==='applied'?'org.removed':({busy:'org.busy',stale:'org.stale',offline:'org.offline',pending:'org.pending',unknown:'org.unknown',notApplied:'org.notApplied'})[result]||'org.unknown';
    toast(t(key),result==='applied'?'ok':'warn');
  } finally {saving=false;context.restoreCardFocus(bubbleId,'more');}
}

function commonCoverage(bubble) {
  const status = store.offline ? null : store.status;
  if (!status || store.forbidden || status.lastFailure || status.canary?.leaked) return ['unknown', 'bubbles.coverageUnknown'];
  if (status.dryRun) return ['unknown', 'bubbles.coverageTest'];
  if (status.rules?.set === 'off') return ['off', 'bubbles.coverageOff'];
  if (scopeUnconfirmed({ ...store, status })) return ['unknown', 'bubbles.coverageUnknown'];
  if (status.mode !== 'whole' && !bubble.enabled) return ['off', 'bubbles.coverageDisabled'];
  if (ruleEvidence(status).state !== 'ok') return ['unknown', 'bubbles.coverageUnknown'];
  if (status.mode === 'whole') {
    if (status.state === 'LOCKDOWN' && status.rules.set === 'lockdown') return ['on', 'bubbles.coverageLockdown'];
    return isProtected(verdict({...store,status})) ? ['on', 'bubbles.coverageWhole'] : ['unknown', 'bubbles.coverageUnknown'];
  }
  if (status.state === 'OK' && !exactCoverageContext(store)) return ['unknown', 'bubbles.coverageUnknown'];
  if (status.rules?.set === 'normal') {
    if (status.bubbleServers?.[bubble.id] === false) return ['unknown', 'bubbles.vpnWaiting'];
    if (bubble.vpnServer && status.bubbleServers?.[bubble.id] !== true) return ['unknown', 'bubbles.coverageUnknown'];
  }
  return null;
}

function confirmedCoverage(confirmed) {
  const { rules } = store.status;
  return confirmed && rules.filters > 0
    ? ['on', rules.set === 'lockdown' ? 'bubbles.coverageLockdown' : 'bubbles.coverageOn']
    : ['unknown', 'bubbles.coveragePending'];
}

function coverage(bubble, app) {
  const status = store.offline ? null : store.status;
  const exact = exactPathEvidence(status?.rules,bubble.id,app.path);
  if (bubble.enabled && exactCoverageContext(store) && exact==='reserved') return ['unknown','bubbles.coverageReserved'];
  const general = commonCoverage(bubble);
  if (general) return general;
  if (exact==='unknown' || exact==='reserved') return ['unknown','bubbles.coverageUnknown'];
  return confirmedCoverage(exact==='covered');
}

function sharedAppNote(bubble, app) {
  const overlap = configuredOverlap(store.policy, bubble.id, app.path);
  if (overlap?.same) return t('repair.sharedSame');
  if (overlap?.overlap) return t('repair.sharedOverlap');
  if (overlap?.possible) return t('repair.sharedPossible');
  return '';
}

function processDetails(bubble, running, expanded) {
  const general = commonCoverage(bubble);
  const covered = store.status?.bubble?.coveredProcesses;
  const hasRuntimeEvidence = runtimeCoverage(store.status,new Set([bubble.id])) !== null;
  const confirmed = new Set(hasRuntimeEvidence ? covered : []);
  let pending = 0;
  const groups = new Map();
  for (const process of running) {
    const [tone, label] = general || (hasRuntimeEvidence
      ? confirmedCoverage(confirmed.has(process.pid)) : ['unknown', 'bubbles.coverageUnknown']);
    if (!general && label === 'bubbles.coveragePending') pending++;
    const key = `${process.name.toLowerCase()}\0${label}`;
    const entry = groups.get(key) || { name: process.name, tone, label, count: 0 };
    entry.count++;
    groups.set(key, entry);
  }
  const rows = [...groups.values()].map(({ name, tone, label, count }) => `<li>
    <span>${esc(name)}${count > 1 ? ` ×${count}` : ''}</span><span class="app-coverage ${tone}">${esc(t(label))}</span></li>`);
  const details = el(`<details class="bubble-processes" ${expanded.has(bubble.id) ? 'open' : ''}>
    <summary><span>${esc(t('bubbles.processList', { count: running.length }))}</span>${pending ? `<span class="process-warning">${icon('warn')}${esc(t('bubbles.processAttention', { count: pending }))}</span>` : ''}</summary>
    <ul>${rows.join('')}</ul></details>`);
  details.querySelector('summary').dataset.focusKey = 'coverage-process';
  details.addEventListener('toggle', () => {
    if (!details.isConnected) return;
    if (details.open) expanded.add(bubble.id);
    else expanded.delete(bubble.id);
  });
  return details;
}

function cardFor(b, expanded, changed, duplicateBasename, repairContext, baseline) {
  const observed = store.status?.bubble?.processes;
  const procs = Array.isArray(observed) ? observed.filter(p=>p?.bubble===b.id && typeof p.name==='string' && Number.isSafeInteger(p.pid)) : [];
  const learned = store.status?.rules?.learned?.[b.id] || 0;
  const card = el(`<article class="bubble-card ${b.enabled ? '' : 'off'}">
    <div class="top"><div class="orb"></div>
      <div class="text"><h3>${esc(b.name)}</h3><div class="sub">${esc(programs(b.apps.length))}${
        procs.length ? `, ${esc(t('nav.now').toLowerCase())} ${esc(processes(procs.length))}` : ''
      }</div></div>
      <button class="icon-btn" data-act="more" type="button" aria-label="${esc(t('bubbles.actions'))}" aria-haspopup="menu" aria-expanded="false">${icon('more')}</button>
      ${switchEl(b.enabled, b.name)}
    </div>
    <div class="apps"></div></article>`);
  card.dataset.focusKey = b.id;
  const apps = card.querySelector('.apps');
  const bindingState=bindingSummary(b,store);
  const configKey=({auto:'binding.config.auto',pinned:'binding.config.pinned',unknown:'binding.config.unknown'})[bindingState.configured]||'binding.config.unknown';
  const observedKey=({tunnel:'binding.observed.tunnel',reported:'binding.observed.reported',waiting:'binding.observed.waiting',notReported:'binding.observed.notReported',unknown:'binding.observed.unknown',disabled:'binding.observed.disabled',whole:'binding.observed.whole',test:'binding.observed.test'})[bindingState.observed]||'binding.observed.unknown';
  const binding=el(`<button class="btn quiet bubble-vpn" type="button">${icon('globe')}<span class="binding-chip" data-binding-config="${esc(bindingState.configured)}">${esc(t(configKey))}</span><span class="binding-observation" data-binding-observed="${esc(bindingState.observed)}">${esc(t(observedKey))}</span></button>`);
  binding.dataset.focusKey='vpn';
  const inspectBinding=async()=>{await openBubbleBinding(b.id,{isActive:repairContext.isActive});repairContext.restoreCardFocus(b.id,'vpn');};
  binding.addEventListener('click',inspectBinding);apps.append(binding);
  if (!b.apps.length) apps.append(el(`<p class="learn-note">${esc(t('bubbles.empty'))}</p>`));
  for (const [rowIndex, a] of b.apps.entries()) {
    const [tone, label] = coverage(b, a);
    const sharedText = sharedAppNote(b, a);
    const shared = sharedText ? `<span class="app-share-note">${esc(sharedText)}</span>` : '';
    const row = el(`<div class="app-row${duplicateBasename(a.path) ? ' duplicate-app-basename' : ''}"><span class="text"><div class="name">${esc(a.name)}</div><div class="path" title="${esc(a.path)}">${esc(a.path)}</div>${shared}</span>
      <span class="app-coverage ${tone}">${esc(t(label))}</span>
      <button class="icon-btn" data-app-remove aria-label="${esc(t('bubbles.remove'))}" title="${esc(t('bubbles.remove'))}">${icon('trash')}</button></div>`);
    row.prepend(appAvatar(a.name, a.path));
    row.dataset.appIndex = String(rowIndex);
    row.dataset.focusKey = 'coverage-app:' + a.path;
    row.tabIndex = -1;
    row.setAttribute('role','group');
    row.setAttribute('aria-label',`${a.name}: ${t(label)}`);
    const checkFile = el(`<button class="btn quiet app-file-action" type="button" data-app-file-check>${esc(t('repair.open'))}</button>`);
    checkFile.dataset.focusKey = 'file-check:' + rowIndex + ':' + a.path;
    checkFile.disabled = store.policyFresh !== true || store.forbidden || Boolean(store.status?.busy);
    checkFile.addEventListener('click', async () => {
      const result = await openAppRepair(b.id, rowIndex, a, { isActive: repairContext.isActive });
      repairContext.restoreFocus(b.id, rowIndex, result.path || a.path, a.path);
    });
    row.querySelector('.text').append(checkFile);
    const remove = row.querySelector('[data-app-remove]');
    remove.dataset.focusKey = 'remove:' + rowIndex + ':' + a.path;
    remove.disabled=!organizerReady();
    remove.addEventListener('click', () => removeOrdinal(b.id,rowIndex,{name:a.name,path:a.path},baseline,repairContext));
    apps.append(row);
  }
  const evidence = el(`<button class="btn quiet evidence-launcher" type="button" data-evidence-open>${icon('search')}<span>${esc(t('evidence.open'))}</span></button>`);
  evidence.dataset.focusKey='process-evidence';
  evidence.addEventListener('click',async()=>{
    if(!repairContext.isActive()) return;
    const outcome=await openProcessEvidence(b.id,repairContext);
    if(!repairContext.isActive()) return;
    if(outcome==='check') go('check');
    else repairContext.restoreEvidenceFocus(b.id);
  });
  apps.append(evidence);
  if (procs.length) apps.append(processDetails(b, procs, expanded));
  apps.append(el(`<p class="learn-note">${esc(learned ? t('bubbles.learned', { n: learned }) : t('bubbles.learnHint'))}</p>`));
  const add = el(`<button class="btn quiet">${icon('plus')}${esc(t('bubbles.add'))}</button>`);
  add.dataset.focusKey = 'add';
  add.addEventListener('click', () => { if (available()) openPicker(b.id,{isActive:repairContext.isActive}); });
  apps.append(add);
  const toggle = card.querySelector('.switch');
  if (changed) animateSwitch(toggle);
  toggle.dataset.focusKey = 'switch';
  toggle.addEventListener('click', () =>
    update((bubbles) => bubbles.map((x) => (x.id === b.id ? { ...x, enabled: !x.enabled } : x))),
  );
  card.querySelector('[data-act="more"]').dataset.focusKey = 'more';
  card.querySelector('[data-act="more"]').addEventListener('click', (e) =>
    menu(e.currentTarget, [
      { label: t('bubbles.rename'), icon: 'type', run: () => rename(b) },
      ...(organizerReady()?[{ label: t('org.title'), icon: 'copy', run: () => openBubbleOrganizer(b.id,{isActive:repairContext.isActive,baseline,restoreFocus:id=>repairContext.restoreCardFocus(id,'more')}) }]:[]),
      { label: t('bubbles.vpnConnection'), icon: 'globe', run: inspectBinding },
      { label: t('bubbles.delete'), icon: 'trash', run: () => update((bubbles) => bubbles.filter((x) => x.id !== b.id)) },
    ]),
  );
  if (!available()) card.querySelectorAll('button:not(.bubble-vpn):not([data-evidence-open])').forEach((button) => { button.disabled = true; });
  const orb = new Stage(card.querySelector('.orb'), { variant: 'mini' });
  orbs.push(orb);
  const global = verdict(store);
  orb.set({ id: b.enabled ? global.id : 'released' });
  return card;
}

async function askName(title, value) {
  const input = el(`<input class="field" maxlength="60" style="width:100%;margin-top:14px">`);
  input.value = value;
  const ok = await dialog({
    title,
    body: input,
    actions: [
      { label: t('ob.back'), value: false },
      { label: t('set.save'), value: true, kind: 'solid' },
    ],
  });
  const name = input.value.trim();
  return ok && name ? name : null;
}

async function rename(b) {
  const name = await askName(t('bubbles.rename'), b.name);
  if (name) update((bubbles) => bubbles.map((x) => (x.id === b.id ? { ...x, name } : x)));
}

async function create() {
  const name = await askName(t('bubbles.nameTitle'), t('bubbles.newName'));
  if (!name || !available()) return;
  const id = slug(name, store.policy.bubbles.map((b) => b.id));
  if (await update((bubbles) => [...bubbles, { id, name, enabled: true, preset: null, apps: [] }])) openPicker(id);
}

function presetTile(p,isActive) {
  const added=store.policy?.bubbles?.some(b=>b.preset===p.id);
  const tile=el(`<button class="preset ${added?'added':''}"><span class="text"><div class="name">${esc(p.name)}</div>
    <div class="sub">${esc(added?t('bubbles.added'):t('pick.broad')+': '+p.exes.join(', '))}</div></span>${added?icon('ok'):icon('plus')}</button>`);
  tile.prepend(appAvatar(p.name,p.exes[0]));
  tile.querySelector(':scope > svg')?.style.setProperty('width','16px');
  tile.disabled=Boolean(added)||!available();
  tile.addEventListener('click',async()=>{
    const ready=()=>isActive()&&!store.offline&&!store.forbidden&&!store.policyPending&&!store.status?.busy&&store.policyFresh===true;
    if(!ready()){toast(t('pick.unconfirmedDraft'),'warn');return;}
    if(store.policy?.bubbles?.some(b=>b.preset===p.id))return;
    const baseline=structuredClone(store.policy),bubble=presetBubble(p,baseline.bubbles.map(b=>b.id));
    const overlaps=bubble.apps.filter(a=>((counts)=>counts.same+counts.overlap+counts.possible>0)(configuredOverlap(baseline,bubble.id,a.path))).length;
    const body=el(`<div class="picker-review"><p class="lead">${esc(t('pick.presetReviewLead',{name:p.name}))}</p><p class="notice">${esc(t('pick.broadWarning'))}</p>
      ${overlaps?`<p class="picker-overlap notice">${esc(t('pick.otherBubbleOverlap',{count:overlaps}))}</p>`:''}
      <ul class="picker-review-list">${bubble.apps.map(a=>`<li><strong>${esc(a.name)}</strong><span class="path">${esc(a.path)}</span><span class="pick-scope">${esc(t('pick.broad'))}</span></li>`).join('')}</ul></div>`);
    const choice=await dialog({title:t('pick.presetReviewTitle'),body,actions:[{label:t('home.recovery.cancel'),value:false,initialFocus:true},{label:t('set.save'),value:true,kind:'solid'}]});
    if(!choice)return;
    if(!ready()||!samePolicy(store.policy,baseline)){toast(t('pick.staleDraft'),'warn');return;}
    const next={...baseline,bubbles:[...baseline.bubbles,bubble]};
    const outcome=await saveProfilePolicy(next,{baseline,isCurrent:isActive});
    toast(outcome==='applied'?t('pick.applied',{count:bubble.apps.length}):t(({pending:'pick.pending',stale:'pick.staleDraft',busy:'pick.busyDraft',offline:'err.offline',unknown:'pick.unknownOutcome',notApplied:'pick.notApplied'})[outcome]||'pick.unknownOutcome'),outcome==='applied'?'ok':'warn');
  });
  return tile;
}

export function mount(root, params = {}) {
  root.innerHTML = `<div class="page-inner">
    <header class="page-head"><div><h1>${esc(t('nav.bubbles'))}</h1><p>${esc(t('bubbles.lead'))}</p></div>
      <div class="actions"><button class="btn solid" data-act="create">${icon('plus')}${esc(t('bubbles.create'))}</button></div></header>
    <section class="group"><h2 data-bubbles-heading tabindex="-1">${esc(t('bubbles.yours'))}</h2><p class="coverage-target-note hint" role="status" tabindex="-1" hidden></p><div class="bubbles"></div></section>
    <section class="group"><h2>${esc(t('bubbles.ready'))}</h2><p class="hint">${esc(t('bubbles.readyHint'))}</p><div class="ready"></div>
      <p class="hint" style="margin-top:14px">${esc(t('bubbles.webNote'))}</p></section>
    <div class="page-footer"></div></div>`;
  root.querySelector('.page-footer').append(legalFooter());
  root.querySelector('[data-act="create"]').addEventListener('click', create);
  let sig = '';
  let disposed = false;
  let enabled = new Map();
  let renderedApps = new Map();
  let hasRendered = false;
  const expanded = new Set();
  const pageLifetime=new AbortController();
  const repairContext = {
    signal:pageLifetime.signal,
    restoreEvidenceFocus(id){
      if(disposed||root.dataset.page!=='bubbles')return;
      const active=document.activeElement;
      if(active && active!==root && active!==document.body && active.isConnected && !active.matches('[data-evidence-open]'))return;
      const opener=[...root.querySelectorAll('.bubble-card')].find(card=>card.dataset.focusKey===id)?.querySelector('[data-evidence-open]');
      (opener||root.querySelector('[data-bubbles-heading]'))?.focus({preventScroll:true});
    },
    isActive: () => !disposed && root.dataset.page === 'bubbles',
    restoreCardFocus(bubbleId,key) {
      if(disposed||root.dataset.page!=='bubbles')return;
      const active=document.activeElement;
      if(active&&active!==document.body&&active!==root)return;
      const card=[...root.querySelectorAll('.bubble-card')].find(c=>c.dataset.focusKey===bubbleId);
      [...(card?.querySelectorAll('[data-focus-key]')||[])].find(el=>el.dataset.focusKey===key&&!el.disabled)?.focus({preventScroll:true});
    },
    restoreFocus(bubbleId, rowIndex, path, originalPath) {
      if (disposed || root.dataset.page !== 'bubbles') return;
      const active = document.activeElement;
      if (active && active !== document.body && active !== root) {
        const activeRow = active.closest('.app-row');
        if (!active.matches('[data-app-file-check]') || activeRow?.closest('.bubble-card')?.dataset.focusKey !== bubbleId ||
            ![path, originalPath].some((candidate) => activeRow?.dataset.focusKey === 'coverage-app:' + candidate)) return;
      }
      const card = [...root.querySelectorAll('.bubble-card')].find((c) => c.dataset.focusKey === bubbleId);
      const row = card && [...card.querySelectorAll('.app-row')].find((r) =>
        r.dataset.appIndex === String(rowIndex) && r.dataset.focusKey === 'coverage-app:' + path);
      row?.querySelector('[data-app-file-check]')?.focus({ preventScroll: true });
    },
  };
  const requested = params.coverageTarget || null;
  const notice = root.querySelector('.coverage-target-note');
  let initialFocus = Boolean(requested);
  let marked = null;
  let targetExpired = false;
  function highlight(box) {
    const target = targetExpired ? null : resolveCoverageTarget(store,requested);
    const card = target && [...box.children].find(c=>c.dataset.focusKey===target.bubbleId);
    const key = target?.kind==='app' ? 'coverage-app:'+target.appPath
      : target?.kind==='process' ? 'coverage-process' : 'vpn';
    const node = card && [...card.querySelectorAll('[data-focus-key]')].find(el=>el.dataset.focusKey===key);
    marked = node || null;
    if (requested && !marked) targetExpired = true;
    if (marked) {
      marked.setAttribute('data-coverage-focus','');
      if (target.kind==='process') { marked.parentElement.open=true; expanded.add(target.bubbleId); }
    }
    notice.hidden = !requested || Boolean(marked);
    notice.textContent = notice.hidden ? '' : t('coverage.targetGone');
  }
  function focusRequested() {
    // main.go restores page scroll and focuses its root after mount. Defer our
    // one explicit target focus until that is done, without re-scrolling polls.
    if (!initialFocus) return;
    initialFocus = false;
    queueMicrotask(() => {
      if (disposed || root.dataset.page!=='bubbles') return;
      if (!resolveCoverageTarget(store,requested) && marked) {
        marked.removeAttribute('data-coverage-focus'); marked=null; targetExpired=true;
        notice.hidden=false; notice.textContent=t('coverage.targetGone');
      }
      const target = marked?.isConnected ? marked : notice;
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'auto'});
    });
  }
  const render = () => {
    if (disposed || root.dataset.page !== 'bubbles') return;
    const list = store.policy?.bubbles || [];
    const status = store.status;
    const rules = status?.rules;
    const coverageState = [store.offline, store.forbidden, store.policyFresh, store.policyPending, Boolean(store.policy), store.policy?.mode, status?.busy, status?.dryRun, status?.mode, status?.canary?.leaked, Boolean(status?.lastFailure), rules?.set, rules?.filters, rules?.verified, rules?.coveredApps, rules?.reservedApps, status?.bubbleServers, exactCoverageContext(store), wholeBadgeRenderKey(store)];
    const running = Array.isArray(status?.bubble?.processes) ? status.bubble.processes.map(p=>[p?.bubble,p?.pid,p?.name,p?.path]) : null;
    // Full stored policy matters for frozen row/menu baselines, even when
    // an unrelated field changed. The safe binding summary captures a real
    // observation transition without treating endpoint metadata as proof.
    const bindingStates=list.map(b=>bindingSummary(b,store));
    const next = JSON.stringify([store.policy, running, status?.bubble?.coveredProcesses, rules?.learned, status?.state, coverageState,bindingStates]);
    if (next === sig) return;
    sig = next;
    root.querySelector('[data-act="create"]').disabled = !available();
    orbs.forEach((orb) => orb.destroy());
    orbs = [];
    const box = root.querySelector('.bubbles');
    const focusedMark = marked && document.activeElement===marked;
    const priorFocusKey = focusedMark && marked.dataset.focusKey;
    const duplicateBasename = duplicateAppBasenames(list);
    const baseline=store.policy?structuredClone(store.policy):null;
    keepFocus(box, () => box.replaceChildren(...list.map((bubble) => {
      const previous = enabled.get(bubble.id);
      return cardFor(bubble, expanded, previous !== undefined && previous !== bubble.enabled, duplicateBasename, repairContext, baseline);
    })));
    highlight(box);
    if(hasRendered) {
      let newCard=null,newRow=null;
      for(const bubble of list){
        const card=[...box.children].find(node=>node.dataset.focusKey===bubble.id);
        if(!renderedApps.has(bubble.id)){if(!newCard)newCard=card;continue;}
        const previous=renderedApps.get(bubble.id),counts=new Map();
        for(const app of bubble.apps){
          const count=(counts.get(app.path)||0)+1;counts.set(app.path,count);
          if(count>(previous.get(app.path)||0)&&!newRow){
            // A newly configured exact selector is decoration only, not a
            // declaration of confirmed runtime coverage or successful save.
            const matches=[...(card?.querySelectorAll('.app-row')||[])].filter(node=>node.dataset.focusKey==='coverage-app:'+app.path);
            newRow=matches[count-1]||matches.at(-1);
          }
        }
      }
      try{if(newCard)motion.play(newCard,'card-enter',{scope:'bubbles'});if(newRow)motion.play(newRow,'row-add',{scope:'bubbles'});}catch{}
    }
    renderedApps=new Map(list.map(b=>[b.id,b.apps.reduce((map,app)=>{map.set(app.path,(map.get(app.path)||0)+1);return map;},new Map())]));
    hasRendered=true;
    if (focusedMark && !marked && document.activeElement?.dataset.focusKey !== priorFocusKey) {
      notice.focus({preventScroll:true});
      notice.scrollIntoView({block:'nearest',inline:'nearest',behavior:'auto'});
    }
    focusRequested();
    enabled = new Map(list.map((bubble) => [bubble.id, bubble.enabled]));
    const ready = root.querySelector('.ready');
    ready.replaceChildren(
      ...GROUPS.map((g) => {
        const box = el(`<div class="preset-group"><h3>${esc(t(`group.${g}`))}</h3><div class="presets"></div></div>`);
        box.querySelector('.presets').append(...PRESETS.filter((p) => p.group === g).map(p=>presetTile(p,repairContext.isActive)));
        return box;
      }),
    );
  };
  render();
  const off = on((what) => {
    if (what === 'status' || what === 'policy') render();
  });
  return () => {
    disposed = true;pageLifetime.abort();
    try{motion.cancelScope('bubbles');}catch{}
    off();
    orbs.forEach((orb) => orb.destroy());
    orbs = [];
  };
}
