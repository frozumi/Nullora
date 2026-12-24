// Organize configured rows, never discovered executables or observed rules.
// A session captures one full baseline; filtering and Back only edit local draft.
import { appAvatar } from './app-avatar.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { captureOrganizer, planOrganizer } from './organizer-plan.js';
import { samePolicy } from './policy-review.js';
import { classifySelector, selectorLabel } from './selector-plan.js';
import { on, saveProfilePolicy, store } from './store.js';
import { dialog, el, esc, toast } from './ui.js';

let activeSession=null;
const NEW='__new__';
export const bubbleActionsReady=()=>Boolean(store.policy)&&store.policyFresh===true&&!store.offline&&!store.forbidden&&!store.policyPending&&!store.status?.busy;
export const organizerModeCurrent=()=>['bubble','whole'].includes(store.policy?.mode)&&store.status?.mode===store.policy.mode;
export const organizerReady=()=>bubbleActionsReady()&&organizerModeCurrent();
const routeCurrent=s=>activeSession===s&&s.isActive()&&s.page===document.getElementById('page')&&s.page?.dataset.page==='bubbles';
const current=s=>routeCurrent(s)&&!s.stale&&organizerReady()&&samePolicy(store.policy,s.capture.baseline);
const statusKey=enabled=>enabled?'org.enabled':'org.disabled';
const bindingKey=pinned=>pinned?'org.pinned':'org.auto';
const stateText=b=>`${t(statusKey(b.enabled))} · ${t(bindingKey(b.pinned))}`;
const modeKey=mode=>mode==='move'?'org.move':'org.copy';
const kindKey=kind=>({exact:'pick.exact',broad:'pick.broad',env:'org.kindEnv'})[kind]||'org.kindUnknown';
const outcomeKey=action=>({copy:'org.copied',move:'org.moved',skipDuplicate:'org.skipped',keepSource:'org.keepDuplicate'})[action]||'org.kept';
const outcomeCode=action=>({copy:'copied',move:'moved',skipDuplicate:'skipped',keepSource:'kept'})[action]||'kept';
const stopKey=code=>({STALE:'org.stale',LIMIT:'org.limit',SIZE:'org.size',PIN_CONFLICT:'org.pinConflict',RESERVED:'org.reserved',AMBIGUOUS:'org.invalid',INVALID_NAME:'org.newNameInvalid'})[code]||'org.invalid';
const note=(key,params={})=>`<p class="organizer-notice">${esc(t(key,params))}</p>`;
const stateChips=b=>`<span class="organizer-statuses"><span class="organizer-chip">${esc(t(statusKey(b.enabled)))}</span><span class="organizer-chip">${esc(t(bindingKey(b.pinned)))}</span></span>`;

// Local details preserve the stored bytes. Labels avoid exposing a path as a
// title, toast, report, selector ID or aria-label. SVG icons remain bundled art.
function rowLabel(row) {
  const a=row.original;
  const hint=selectorLabel(a.path,row.ordinal);
  const name=typeof a.name==='string'&&!/[\\/:\x00-\x1f\x7f-\x9f]/.test(a.name)?a.name:hint.basename||t('org.row',{n:row.ordinal});
  return {name,hint,kind:classifySelector(a.path).kind||'unknown'};
}
function rowText(row) {
  const {name,hint,kind}=rowLabel(row);
  return `<span class="organizer-row-body"><strong>${esc(name)}</strong><span class="organizer-row-meta">${esc([t('org.row',{n:row.ordinal}),hint.basename,hint.folderHint].filter(Boolean).join(' · '))}</span><span class="organizer-scope">${esc(t(kindKey(kind)))}</span></span>`;
}
function localDetails(row) {
  return `<details class="organizer-local-details"><summary>${esc(t('org.localPath'))}</summary><code>${esc(row.original.path)}</code></details>`;
}
function groupDisplay(capture,bubble) {
  const groups=capture.baseline.bubbles;
  const ordinal=groups.findIndex(b=>b.id===bubble.id)+1;
  // Duplicate display names are allowed in legacy configs. Local positional
  // label distinguishes them without exposing internal IDs or guessing.
  return ordinal>0&&groups.filter(b=>b.name.toLowerCase()===bubble.name.toLowerCase()).length>1 ? {...bubble,name:`${bubble.name} #${ordinal}`} : bubble;
}
function contextMarkup(title,bubble) {
  return `<div class="organizer-context"><span class="learn-note">${esc(t(title))}</span><strong>${esc(bubble.name)}</strong>${stateChips(bubble)}</div>`;
}
function request(s) {
  return {rowIndices:[...s.selected].sort((a,b)=>a-b),mode:s.mode,
    target:s.target===NEW?{kind:'new',name:s.newName.trim(),enabled:s.newEnabled}:{kind:'existing',id:s.target},duplicates:'keep'};
}
function plan(s,req=request(s)) { return planOrganizer(store.policy,s.capture,req); }
function targetInfo(s){
  return s.target===NEW?{name:s.newName.trim()||t('org.newTarget'),enabled:s.newEnabled,pinned:false}:(()=>{const b=s.capture.targets.find(b=>b.id===s.target);return b?groupDisplay(s.capture,b):null;})();
}

async function draftDialog(s) {
  const {capture}=s;
  const body=el(`<div class="organizer-draft">
    <div class="organizer-config">
    ${contextMarkup('org.source',groupDisplay(capture,capture.source))}
    <fieldset class="organizer-operation"><legend>${esc(t('org.operation'))}</legend>
      <label><input type="radio" name="organizer-operation" value="copy" data-organizer-operation="copy">${esc(t('org.copy'))}</label>
      <label><input type="radio" name="organizer-operation" value="move" data-organizer-operation="move">${esc(t('org.move'))}</label>
    </fieldset>
    <div class="organizer-destination">
      <label><span>${esc(t('org.target'))}</span><select data-organizer-target><option value="">${esc(t('org.chooseTarget'))}</option>${capture.targets.map(b=>`<option value="${esc(b.id)}">${esc(`${groupDisplay(capture,b).name} · ${stateText(b)} (${b.rowCount})`)}</option>`).join('')}<option value="${NEW}">${esc(t('org.newTarget'))}</option></select></label>
      <div class="organizer-new" hidden><label><span>${esc(t('org.name'))}</span><input class="field" data-organizer-name type="text" maxlength="60" placeholder="${esc(t('org.newNameHint'))}"></label><label class="organizer-enable"><input type="checkbox" data-organizer-enable>${esc(t('org.enabled'))}</label></div>
      <div data-organizer-target-details></div>
    </div>
    </div><div class="organizer-picker">
    <p class="organizer-selection" role="status" aria-live="polite"></p>
    <label class="search">${icon('search')}<input class="organizer-search" type="search" placeholder="${esc(t('org.search'))}" aria-label="${esc(t('org.search'))}"></label>
    <div class="organizer-selection-actions"><button class="btn quiet" type="button" data-organizer-all>${esc(t('org.all'))}</button><button class="btn quiet" type="button" data-organizer-none>${esc(t('org.none'))}</button></div>
    <div class="organizer-rows"></div>
    </div>
    <p class="organizer-stale" role="status" hidden></p>
    <p class="organizer-notice" data-organizer-validation role="status"></p>
    ${note('org.storedOnly')}${capture.baseline.mode==='whole'?note('org.whole'):''}
  </div>`);
  const input=body.querySelector('.organizer-search'),list=body.querySelector('.organizer-rows'),count=body.querySelector('.organizer-selection');
  const dest=body.querySelector('[data-organizer-target]'),name=body.querySelector('[data-organizer-name]'),enabled=body.querySelector('[data-organizer-enable]');
  const newFields=body.querySelector('.organizer-new'),targetDetails=body.querySelector('[data-organizer-target-details]');
  const warning=body.querySelector('.organizer-stale'),validation=body.querySelector('[data-organizer-validation]');
  const all=body.querySelector('[data-organizer-all]'),none=body.querySelector('[data-organizer-none]');
  let visible=[];
  input.value=s.query;dest.value=s.target;name.value=s.newName;enabled.checked=s.newEnabled;
  body.querySelector(`[data-organizer-operation=${s.mode}]`).checked=true;
  const mayReview=()=>current(s)&&s.target!==''&&s.selected.size>0&&plan(s).ok;
  function update() {
    if(!current(s))s.stale=true;
    warning.hidden=!s.stale;warning.textContent=s.stale?t('org.stale'):'';
    count.textContent=t('org.selection',{count:s.selected.size,total:capture.rows.length});
    const info=targetInfo(s);
    newFields.hidden=s.target!==NEW;
    targetDetails.replaceChildren();
    if(info){targetDetails.append(el(contextMarkup('org.target',info)));if(s.target===NEW)targetDetails.append(el(note('org.noPeerCopy')));}
    for(const checkbox of list.querySelectorAll('[data-organizer-index]')){
      checkbox.checked=s.selected.has(Number(checkbox.dataset.organizerIndex));checkbox.disabled=s.stale;
    }
    all.disabled=s.stale||!visible.some(row=>!s.selected.has(row.rowIndex));none.disabled=s.stale||!s.selected.size;
    input.disabled=s.stale;dest.disabled=s.stale;name.disabled=s.stale;enabled.disabled=s.stale;
    body.querySelectorAll('[data-organizer-operation]').forEach(x=>{x.disabled=s.stale;});
    const result=!s.stale&&s.selected.size&&s.target?plan(s):null;
    validation.textContent=s.stale?'':!s.selected.size?t('org.noRowsSelected'):!s.target?t('org.targetEmpty'):
      result&&!result.ok?t(s.target===NEW&&!s.newName.trim()?'org.newNameInvalid':stopKey(result.code)):'';
    validation.hidden=!validation.textContent;
    // dialog's enabled callbacks subscribe to input/change; refresh after
    // programmatic selection (select visible / clear / policy event) too.
    body.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function renderRows() {
    const q=s.query.trim().toLowerCase();
    visible=capture.rows.filter(row=>[row.original.name,row.original.path,String(row.ordinal)].some(x=>String(x).toLowerCase().includes(q)));
    const nodes=visible.map(row=>{
      const node=el(`<div class="organizer-row" data-organizer-row="${row.rowIndex}"><label><input type="checkbox" data-organizer-index="${row.rowIndex}">${rowText(row)}</label>${localDetails(row)}</div>`);
      const field=node.querySelector('input');field.after(appAvatar(row.original.name,row.original.path));field.checked=s.selected.has(row.rowIndex);
      field.addEventListener('change',()=>{
        if(!current(s))return update();
        if(field.checked)s.selected.add(row.rowIndex);else s.selected.delete(row.rowIndex);
        update();
      });
      return node;
    });
    if(!nodes.length)nodes.push(el(`<p class="learn-note">${esc(t('org.empty'))}</p>`));
    list.replaceChildren(...nodes);update();
  }
  input.addEventListener('input',()=>{s.query=input.value;renderRows();});
  dest.addEventListener('change',()=>{s.target=dest.value;update();});
  name.addEventListener('input',()=>{s.newName=name.value;update();});
  enabled.addEventListener('change',()=>{s.newEnabled=enabled.checked;update();});
  body.querySelectorAll('[data-organizer-operation]').forEach(field=>field.addEventListener('change',()=>{if(field.checked){s.mode=field.value;update();}}));
  all.addEventListener('click',()=>{if(current(s)){visible.forEach(row=>s.selected.add(row.rowIndex));update();}});
  none.addEventListener('click',()=>{if(current(s)){s.selected.clear();update();}});
  const off=on(what=>{if((what==='policy'||what==='status')&&!s.stale&&!current(s))update();});
  try {
    const closed=dialog({title:t('org.title'),body,wide:true,actions:[
      {label:t('home.recovery.cancel'),value:'cancel',initialFocus:true},
      {label:t('org.review'),value:'review',kind:'solid',enabled:mayReview},
    ]});
    renderRows();return await closed;
  } finally {off();}
}

async function reviewDialog(s,prepared) {
  const summary=prepared.summary, target=targetInfo(s);
  const totals=[['org.moved',summary.moved],['org.copied',summary.copied],['org.skippedCount',summary.skipped],['org.kept',summary.kept]];
  const body=el(`<div class="organizer-review">
    <p class="lead">${esc(t(modeKey(summary.mode)))} · ${esc(t('org.selection',{count:summary.selected,total:s.capture.rows.length}))}</p>
    <div class="organizer-counts">
      <div><strong>${esc(t('org.sourceCount',{name:groupDisplay(s.capture,s.capture.source).name}))}</strong>${stateChips(s.capture.source)}<p>${esc(t('org.beforeAfter',{before:summary.sourceBefore,after:summary.sourceAfter}))}</p></div>
      <div><strong>${esc(t('org.targetCount',{name:target.name}))}</strong>${stateChips(target)}<p>${esc(t('org.beforeAfter',{before:summary.targetBefore,after:summary.targetAfter}))}</p></div>
    </div>
    <div class="organizer-statuses">${totals.map(([key,n])=>`<span class="organizer-chip">${esc(t(key))}: ${n}</span>`).join('')}</div>
    ${summary.sourceEmpty?note('org.sourceEmpty'):''}
    ${summary.createdTarget?note('org.noPeerCopy'):''}
    ${summary.bindingChanged?note('org.bindingChanged'):''}
    ${summary.enabledChanged?note('org.scopeChange'):''}
    ${summary.overlapCount?note('org.conflicts',{count:summary.overlapCount}):''}
    ${summary.possibleCount?note('org.possible',{count:summary.possibleCount}):''}
    ${summary.reservedPossibleCount?note('org.reservedPossible',{count:summary.reservedPossibleCount}):''}
    ${summary.wholeMode?note('org.whole'):''}
    ${note('org.storedOnly')}
    ${!prepared.nextPolicy?note('org.noChanges'):''}
    <div class="organizer-outcomes"></div><p class="organizer-stale" role="status" hidden></p>
  </div>`);
  const list=body.querySelector('.organizer-outcomes');
  for(const decision of summary.decisions){
    const row=s.capture.rows.find(r=>r.rowIndex===decision.rowIndex);
    if(!row)continue;
    const node=el(`<div class="organizer-row" data-organizer-row="${row.rowIndex}" data-organizer-outcome="${outcomeCode(decision.action)}"><div class="organizer-outcome-row">${rowText(row)}<span class="organizer-outcome-label">${esc(t(outcomeKey(decision.action)))}</span></div>${localDetails(row)}</div>`);
    node.querySelector('.organizer-outcome-row').prepend(appAvatar(row.original.name,row.original.path));list.append(node);
  }
  const enabled=()=>current(s)&&Boolean(prepared.nextPolicy);
  const warning=body.querySelector('.organizer-stale');
  const check=()=>{if(!current(s))s.stale=true;warning.hidden=!s.stale;warning.textContent=s.stale?t('org.stale'):'';body.dispatchEvent(new Event('change',{bubbles:true}));};
  const off=on(what=>{if((what==='policy'||what==='status')&&!s.stale&&!current(s))check();});
  try {
    const closed=dialog({title:t('org.reviewTitle'),body,wide:true,actions:[
      {label:t('home.recovery.cancel'),value:'cancel',initialFocus:true},{label:t('ob.back'),value:'back'},
      {label:t('set.save'),value:'save',kind:'solid',enabled},
    ]});
    check();return await closed;
  } finally {off();}
}

function announce(outcome,success='org.applied') {
  const key=outcome==='applied'?success:({stale:'org.stale',busy:'org.busy',offline:'org.offline',pending:'org.pending',unknown:'org.unknown',notApplied:'org.notApplied',candidateChanged:'org.stale'})[outcome]||'org.unknown';
  toast(t(key),outcome==='applied'?'ok':'warn');
}

export async function openBubbleOrganizer(sourceId,{isActive=()=>true,baseline=null,restoreFocus=()=>{}}={}) {
  if(activeSession)return;
  const page=document.getElementById('page');
  if(page?.dataset.page!=='bubbles'||!isActive()||!organizerReady()||(baseline&&!samePolicy(store.policy,baseline))){announce('stale');return;}
  const result=captureOrganizer(store.policy,sourceId);
  if(!result.ok){toast(t(stopKey(result.code)),'warn');return;}
  if(!result.capture.rows.length){toast(t('org.noRows'),'info');return;}
  const s={page,isActive,capture:result.capture,selected:new Set(),mode:'copy',query:'',target:'',newName:'',newEnabled:false,stale:false};
  activeSession=s;
  try {
    for(;;){
      if(await draftDialog(s)!=='review')return;
      if(!current(s)){announce('stale');return;}
      // Freeze the reviewed row ordinals, exact target and plan. Back resumes
      // only the local draft; no policy transaction has been attempted.
      const req=structuredClone(request(s)),prepared=plan(s,req);
      if(!prepared.ok){toast(t(stopKey(prepared.code)),'warn');return;}
      const choice=await reviewDialog(s,prepared.plan);
      if(choice==='back'&&current(s))continue;
      if(choice!=='save')return;
      if(!current(s)){announce('stale');return;}
      // Existing guard restarts only on an explicit service challenge. No
      // application path probe: these are already configured selectors. Replan
      // exact rows against the frozen baseline before each guarded attempt.
      const recheck=()=>{const p=plan(s,req);return p.ok&&samePolicy(p.plan.nextPolicy,prepared.plan.nextPolicy);};
      if(!recheck()){announce('stale');return;}
      const outcome=await saveProfilePolicy(prepared.plan.nextPolicy,{baseline:s.capture.baseline,
        isCurrent:()=>routeCurrent(s)&&!s.stale&&organizerModeCurrent(),verifyCandidate:recheck});
      announce(outcome);return;
    }
  } finally {if(activeSession===s)activeSession=null;if(isActive())restoreFocus(sourceId);}
}
