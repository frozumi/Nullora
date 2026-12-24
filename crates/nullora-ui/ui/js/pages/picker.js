import { repairCandidates, checkAppPath, checkAppPaths } from '../api.js';
import { matchPresets, normalize, swapLayout } from '../catalog.js';
import { t } from '../i18n.js';
import { icon } from '../icons.js';
import { appAvatar } from '../app-avatar.js';
import { motion } from '../motion-lab.js';
import { loadPolicy, on, saveProfilePolicy, store } from '../store.js';
import { samePolicy } from '../policy-review.js';
import { classifySelector, normalizeCandidate, planDraftAdditions, planAddSelectors, MAX_BUBBLE_APPS } from '../selector-plan.js';
import { createPickerSearch } from '../picker-search.js';
import { debounce, dialog, el, esc, toast } from '../ui.js';

let activeSession=null;
const rootPage=()=>document.getElementById('page');
const routeCurrent=session=>activeSession===session && session.isActive() && session.page===rootPage() && session.page?.dataset.page==='bubbles';
const policyReady=()=>!store.offline&&!store.forbidden&&!store.policyPending&&!store.status?.busy&&store.policyFresh===true;
const sameBaseline=session=>samePolicy(session.baseline,store.policy);
const scopeLabel=item=>t(item.kind==='exact'?'pick.exact':'pick.broad');
const sourceLabel=item=>t(({running:'pick.running',installed:'pick.installed',manual:'pick.sourceManual',catalog:'pick.sourcePreset'})[item.source] || 'pick.sourceUnknown');
const stem=name=>[...name.replace(/\.exe$/i,'')].slice(0,80).join('') || 'Executable';
const displayName=(name,fallback)=>typeof name==='string'&&name.trim()?[...name.replace(/[\x00-\x1f\x7f-\x9f]/g,'').trim()].slice(0,80).join('')||fallback:fallback;
const manualSelector=(selector,source='manual',name)=>({name:displayName(name,stem(selector.basename)),path:selector.path,key:selector.key,kind:selector.kind,source});
const pathStatusKey=status=>({missing:'pick.pathMissing',denied:'pick.pathDenied',unsupported:'pick.pathUnsupported'})[status] || 'pick.pathUnknown';
const exactInput=value=>{let text=value.trim();if(text.startsWith('"')&&text.endsWith('"')&&text.length>2)text=text.slice(1,-1);return classifySelector(text);};

function plan(session) {
  return planAddSelectors(store.policy,session.baseline,session.bubble.id,[...session.draft.values()]);
}
function currentBeforeWrite(session) {
  return routeCurrent(session)&&!session.stale&&policyReady()&&sameBaseline(session);
}
function stopText(code) {
  if (code==='LIMIT') return t('pick.limit',{max:MAX_BUBBLE_APPS});
  if (code==='SIZE') return t('err.policyTooLarge');
  if (code==='STALE') return t('pick.staleDraft');
  return t('pick.notApplied');
}

// Search rows, selected rows, and review all display the exact configured
// selector. Visual/source metadata is explicitly not executable identity.
function pickRow(item,session,onToggle) {
  const existing=session.existing.has(item.key);
  const row=el(`<button class="pick" type="button" aria-pressed="false"><span class="text"><span class="name">${esc(item.name)}</span><span class="path" title="${esc(item.path)}">${esc(item.path)}</span><span class="pick-scope">${esc(scopeLabel(item))}</span>${item.publisher?`<span class="learn-note">${esc(item.publisher)}</span>`:''}</span><span class="tag"></span></button>`);
  row.dataset.selectorKey=item.key;
  row.dataset.selectorKind=item.kind;
  row.prepend(appAvatar(item.name,item.path));
  if (existing) {row.dataset.inBubble='';row.disabled=true;}
  if (item.system===true) {row.disabled=true;row.dataset.unavailable='';}
  const paint=()=>{
    const selected=session.draft.has(item.key);
    row.classList.toggle('chosen',selected||existing);
    row.setAttribute('aria-pressed',String(selected));
    row.querySelector('.tag').textContent=existing?t('pick.inBubble'):item.system===true?t('pick.candidateUnavailable'):selected?t('pick.staged'):sourceLabel(item);
  };
  row.addEventListener('click',()=>onToggle(item,row));
  paint();
  return {row,paint};
}
function unavailableRow(raw) {
  const name=displayName(raw?.name || raw?.exe,t('pick.candidateUnavailable'));
  // No selectable basename is manufactured from an absent/overlong/ambiguous path.
  const row=el(`<div class="pick picker-unavailable"><span class="text"><span class="name">${esc(name)}</span><span class="path">${esc(t('pick.candidateUnavailable'))}</span></span></div>`);
  row.prepend(appAvatar(name,null));return row;
}
function candidatesFor(reply) {
  const exact=[],seen=new Set();let invalid=0;
  for (const raw of reply.items) {
    const normalized=normalizeCandidate(raw);
    if (!normalized.ok || normalized.candidate.presence==='missing' || normalized.candidate.presence==='denied' || normalized.candidate.presence==='unsupported') {
      exact.push({invalid:true,raw});invalid++;continue;
    }
    const item={...normalized.candidate,kind:'exact'};
    if (seen.has(item.key)) continue;
    seen.add(item.key);exact.push(item);
  }
  return {exact,invalid};
}
function catalogFor(query) {
  const rows=[],seen=new Set();
  for (const preset of matchPresets(query)) for (const exe of preset.exes) {
    const selector=classifySelector(exe);
    if (!selector.ok || selector.kind!=='broad' || seen.has(selector.key)) continue;
    seen.add(selector.key);
    rows.push({...manualSelector(selector,'catalog',`${preset.name}: ${selector.basename}`),preset:preset.id});
  }
  return rows;
}

async function selectDialog(session) {
  const body=el(`<div class="picker-draft">
    <div class="search">${icon('search')}<input type="search" placeholder="${esc(t('pick.placeholder'))}" aria-label="${esc(t('pick.title'))}"></div>
    <p class="picker-count" role="status" aria-live="polite"></p>
    <p class="picker-stale notice" role="status" hidden></p>
    <details class="picker-selected"><summary>${esc(t('pick.selectionTitle'))}</summary><div class="picker-selected-list"></div></details>
    <p class="picker-search-state" role="status" aria-live="polite"></p>
    <div class="picker-results" role="group" aria-label="${esc(t('pick.title'))}" aria-busy="false"></div>
    <div class="alt-ways">
      <button class="btn" type="button" data-way="exact">${icon('file')}${esc(t('pick.exactPaste'))}</button>
      <button class="btn" type="button" data-way="name">${icon('type')}${esc(t('pick.name'))}</button>
      <button class="btn" type="button" data-way="ai">${icon('spark')}${esc(t('pick.ai'))}</button>
    </div>
    <div class="picker-manual ai-box" hidden></div>
    <p class="learn-note">${esc(t('pick.metadataHint'))}</p>
  </div>`);
  const input=body.querySelector('input[type=search]');input.value=session.query;
  const list=body.querySelector('.picker-results'),state=body.querySelector('.picker-search-state');
  const selected=body.querySelector('.picker-selected-list'),count=body.querySelector('.picker-count');
  const staleNotice=body.querySelector('.picker-stale'),manual=body.querySelector('.picker-manual');
  let disposed=false,rows=[],manualEpoch=0,lastCount=session.draft.size,lastSearchStatus='idle';
  const live=()=>!disposed&&body.isConnected&&routeCurrent(session);
  const mayReview=()=>session.draft.size>0&&currentBeforeWrite(session)&&plan(session).ok;
  function updateDraft() {
    const changed=session.draft.size!==lastCount;lastCount=session.draft.size;
    count.textContent=t('pick.stagedCount',{count:session.draft.size,total:session.bubble.apps.length+session.draft.size});
    if(changed)try{motion.play(count,'badge-count',{scope:body});}catch{}
    const focus=selected.contains(document.activeElement)?document.activeElement.dataset.removeSelector:null;
    selected.replaceChildren(...[...session.draft.values()].map(item=>{
      const node=el(`<div class="picker-selected-row"><span class="text"><span class="name">${esc(item.name)}</span><span class="path" title="${esc(item.path)}">${esc(item.path)}</span><span class="pick-scope">${esc(scopeLabel(item))}</span></span><button type="button" class="icon-btn" aria-label="${esc(t('pick.removeDraft'))}">${icon('trash')}</button></div>`);
      const remove=node.querySelector('button');remove.dataset.removeSelector=item.key;
      remove.addEventListener('click',()=>{session.draft.delete(item.key);updateDraft();});return node;
    }));
    if (!session.draft.size) selected.append(el(`<p class="learn-note">${esc(t('pick.noneSelected'))}</p>`));
    if (focus) ([...selected.querySelectorAll('button')].find(b=>b.dataset.removeSelector===focus)||body.querySelector('.picker-selected summary'))?.focus({preventScroll:true});
    for (const {paint} of rows) paint();
    body.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function addAll(items) {
    if (!live() || session.stale) return false;
    const next=new Map(session.draft);
    for (const item of items) if (!session.existing.has(item.key)&&!next.has(item.key)) next.set(item.key,item);
    if (next.size+session.bubble.apps.length>MAX_BUBBLE_APPS) {toast(t('pick.limit',{max:MAX_BUBBLE_APPS}),'warn');return false;}
    const checked=planDraftAdditions(session.bubble.apps,[...next.values()]);
    if (!checked.ok) {toast(stopText(checked.code),'warn');return false;}
    session.draft=next;updateDraft();return true;
  }
  function toggle(item,row) {
    if (!live() || session.stale || item.system || session.existing.has(item.key)) return;
    let changed=false;
    if (session.draft.delete(item.key)) {updateDraft();changed=true;}
    else changed=addAll([item]);
    if(changed)try{motion.play(row,'segment-select',{direction:session.draft.has(item.key)?1:-1,scope:body});}catch{}
  }
  function readiness() {
    if (!routeCurrent(session)||!policyReady()||!sameBaseline(session)) session.stale=true;
    staleNotice.hidden=!session.stale;
    if (session.stale) staleNotice.textContent=t('pick.staleDraft');
    body.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function render(reply) {
    if (!live()) return;
    list.setAttribute('aria-busy',String(reply.status==='loading'));
    rows=[];
    const nodes=[];
    const messages=[];
    if (reply.status==='idle') messages.push(t('pick.searchHint'));
    else if (reply.status==='loading') messages.push(t('pick.searching'));
    else if (reply.status==='invalid') messages.push(t('pick.searchInvalid'));
    else {
      const {exact,invalid}=candidatesFor(reply);
      if (reply.status==='error') messages.push(t('pick.searchFailed'));
      else {
        if (reply.truncated) messages.push(t('pick.searchTruncated'));
        if (reply.incomplete||invalid) messages.push(t('pick.searchIncomplete'));
        if (!reply.items.length&&!reply.incomplete&&!reply.truncated) messages.push(t('pick.nothing'));
      }
      if (reply.alternate) messages.push(t('pick.layoutFallback'));
      const appendGroup=(label,items)=>{
        if (!items.length) return;
        nodes.push(el(`<p class="learn-note">${esc(t(label))}</p>`));
        for (const item of items) {
          if (item.invalid) nodes.push(unavailableRow(item.raw));
          else {const view=pickRow(item,session,toggle);rows.push(view);nodes.push(view.row);}
        }
      };
      appendGroup('pick.recent',exact.filter(item=>!item.invalid&&item.source==='running'));
      appendGroup('pick.group.installed',exact.filter(item=>!item.invalid&&item.source==='installed'));
      appendGroup('pick.sourceUnknown',exact.filter(item=>item.invalid||!['installed','running'].includes(item.source)));
      // Catalog entries are independent name-only selectors. They never hide
      // discovered matching full paths or silently substitute a helper path.
      appendGroup('pick.group.catalog',catalogFor(reply.query));
    }
    state.textContent=messages.join(' ');
    list.replaceChildren(...nodes);
    updateDraft();
    if(lastSearchStatus==='loading'&&['ok','error','invalid'].includes(reply.status)){
      try{motion.cancelScope('picker-search');const found=reply.status==='ok'&&!reply.incomplete&&!reply.truncated&&reply.items.length;motion.play(found?list:state,reply.status==='error'?'loading-failure':found?'loading-success':'notice-change',{scope:'picker-search'});}catch{}
    }
    lastSearchStatus=reply.status;
  }
  const controller=createPickerSearch({request:q=>{try{motion.cancelScope('picker-search');motion.play(input,'loading-start',{scope:'picker-search'});}catch{}return repairCandidates(q);},publish:render,
    alternate:q=>/[\u0430-\u044f\u0451]/i.test(q)?swapLayout(normalize(q)):null});
  const delayed=debounce(()=>{if(live()) controller.search(input.value);},160);
  input.addEventListener('input',()=>{session.query=input.value;controller.invalidate(input.value);delayed();});
  input.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();list.querySelector('.pick:not(:disabled)')?.focus();}});
  list.addEventListener('keydown',e=>{
    if(!['ArrowDown','ArrowUp'].includes(e.key))return;e.preventDefault();
    const items=[...list.querySelectorAll('button.pick:not(:disabled)')],i=items.indexOf(document.activeElement);
    if(e.key==='ArrowDown')items[i+1]?.focus();else (i>0?items[i-1]:input)?.focus();
  });
  function manualForm(kind) {
    manualEpoch++;
    manual.hidden=false;
    manual.innerHTML=`<h3>${esc(t(kind==='exact'?'pick.exactPaste':'pick.nameTitle'))}</h3><p class="learn-note">${esc(t(kind==='exact'?'pick.exactHint':'pick.broadWarning'))}</p>
      <label class="picker-manual-field"><span>${esc(t(kind==='exact'?'pick.exact':'pick.broad'))}</span><input class="field" type="text" placeholder="${esc(kind==='exact'?'C:\\Folder\\App.exe':'App.exe')}" spellcheck="false"></label>
      <p class="picker-manual-state" role="status"></p><button class="btn solid" type="button" data-stage>${esc(t('pick.stage'))}</button>`;
    const field=manual.querySelector('input'),status=manual.querySelector('.picker-manual-state'),button=manual.querySelector('[data-stage]');
    let checking=false;
    field.addEventListener('input',()=>{manualEpoch++;status.textContent='';checking=false;button.disabled=false;});
    async function stage() {
      if(!live()||session.stale||checking)return;
      const parsed=kind==='exact'?exactInput(field.value):classifySelector(field.value.trim());
      if(!parsed.ok||parsed.kind!==kind){status.textContent=t(kind==='exact'?'pick.exactInvalid':'pick.badName');return;}
      if(kind==='exact'){
        const my=++manualEpoch;checking=true;button.disabled=true;status.textContent=t('pick.pathChecking');
        let result;try{result=await checkAppPath(parsed.path);}catch{result=null;}
        if(!live()||!field.isConnected||my!==manualEpoch)return;
        checking=false;button.disabled=false;
        if(result?.status!=='found'){status.textContent=t(pathStatusKey(result?.status));return;}
      }
      if(addAll([manualSelector(parsed)])){field.value='';status.textContent=t('pick.staged');}
    }
    button.addEventListener('click',stage);
    field.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();stage();}});
    field.focus({preventScroll:true});
  }
  function aiForm() {
    manualEpoch++;
    manual.hidden=false;
    const prompt=t('pick.aiPromptNames',{app:session.query.trim()||session.bubble.name});
    manual.innerHTML=`<h3>${esc(t('pick.aiTitle'))}</h3><p class="learn-note">${esc(t('pick.aiNamesHint'))}</p><pre>${esc(prompt)}</pre>
      <button class="btn" type="button" data-copy>${icon('copy')}${esc(t('pick.copy'))}</button>
      <textarea aria-label="${esc(t('pick.aiPaste'))}" placeholder="${esc(t('pick.aiPaste'))}"></textarea><p class="picker-manual-state" role="status"></p><button class="btn solid" type="button" data-stage>${esc(t('pick.stage'))}</button>`;
    manual.querySelector('[data-copy]').addEventListener('click',()=>navigator.clipboard.writeText(prompt).then(()=>toast(t('pick.copied'),'ok'),()=>toast(t('pick.copyError'),'warn')));
    const field=manual.querySelector('textarea'),status=manual.querySelector('.picker-manual-state');
    manual.querySelector('[data-stage]').addEventListener('click',()=>{
      if(!live()||session.stale)return;
      const lines=field.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
      const parsed=lines.map(classifySelector);
      // Explicit broad-name entry only. Reject the entire paste if it contains
      // paths, unsupported selectors or prose instead of manufacturing names.
      if(!parsed.length||parsed.length>MAX_BUBBLE_APPS||parsed.some(s=>!s.ok||s.kind!=='broad')){status.textContent=t('pick.batchInvalid');return;}
      if(addAll(parsed.map(s=>manualSelector(s)))){field.value='';status.textContent=t('pick.staged');}
    });
    field.focus({preventScroll:true});
  }
  body.querySelector('[data-way=exact]').addEventListener('click',()=>manualForm('exact'));
  body.querySelector('[data-way=name]').addEventListener('click',()=>manualForm('broad'));
  body.querySelector('[data-way=ai]').addEventListener('click',aiForm);
  const off=on(what=>{if(['status','policy'].includes(what))readiness();});
  const closed=dialog({title:t('pick.title'),lead:t('pick.into',{name:session.bubble.name}),body,wide:true,
    actions:[{label:t('home.recovery.cancel'),value:'cancel'},{label:t('pick.review'),value:'review',kind:'solid',enabled:mayReview}]});
  readiness();updateDraft();controller.search(input.value);
  const choice=await closed;disposed=true;manualEpoch++;controller.dispose();off();
  try{motion.cancelScope(body);motion.cancelScope('picker-search');}catch{}
  return choice;
}

async function reviewDialog(session,prepared) {
  const selected=[...session.draft.values()];
  const body=el(`<div class="picker-review"><p class="lead">${esc(t('pick.reviewLead',{count:selected.length,name:session.bubble.name}))}</p>
    ${selected.some(item=>item.kind==='broad')?`<p class="picker-overlap notice">${esc(t('pick.broadWarning'))}</p>`:''}
    ${prepared.summary.overlapCount?`<p class="picker-overlap notice">${esc(t('pick.overlapWarning',{count:prepared.summary.overlapCount}))}</p>`:''}
    ${prepared.summary.otherBubbleOverlapCount?`<p class="picker-overlap notice">${esc(t('pick.otherBubbleOverlap',{count:prepared.summary.otherBubbleOverlapCount}))}</p>`:''}
    <p class="picker-stale notice" role="status" hidden></p>
    <ul class="picker-review-list">${selected.map(item=>`<li><strong>${esc(item.name)}</strong><span class="path">${esc(item.path)}</span><span class="pick-scope">${esc(scopeLabel(item))} · ${esc(sourceLabel(item))}</span></li>`).join('')}</ul></div>`);
  const notice=body.querySelector('.picker-stale');
  const enabled=()=>currentBeforeWrite(session);
  const check=()=>{
    if(!enabled())session.stale=true;
    notice.hidden=!session.stale;if(session.stale)notice.textContent=t('pick.staleDraft');
    body.dispatchEvent(new Event('change',{bubbles:true}));
  };
  const off=on(what=>{if(['status','policy'].includes(what))check();});
  const closed=dialog({title:t('pick.reviewTitle'),body,wide:true,
    actions:[{label:t('home.recovery.cancel'),value:'cancel',initialFocus:true},{label:t('ob.back'),value:'back'},
      {label:t('set.save'),value:'save',kind:'solid',enabled}]});
  check();const choice=await closed;off();return choice;
}

// Verify only explicit exact selections, not every rendered candidate. No file
// content/identity inference; a bounded positive presence result is required.
async function verifySelected(session,selected) {
  const paths=selected.filter(item=>item.kind==='exact').map(item=>item.path);
  if (!paths.length) return true;
  if (!routeCurrent(session)||store.offline||store.forbidden) return false;
  let response;try { response=await checkAppPaths(paths); } catch { return false; }
  return routeCurrent(session)&&!store.offline&&!store.forbidden&&response?.status==='ok'
    && Array.isArray(response.results)&&response.results.length===paths.length&&response.results.every(x=>x?.status==='found');
}

function outcomeMessage(outcome,count) {
  if(outcome==='applied')toast(t('pick.applied',{count}),'ok');
  else toast(t(({pending:'pick.pending',stale:'pick.staleDraft',busy:'pick.busyDraft',offline:'err.offline',unknown:'pick.unknownOutcome',candidateChanged:'pick.candidateChanged',notApplied:'pick.notApplied'})[outcome]||'pick.unknownOutcome'),'warn');
}

export async function openPicker(bubbleId,{isActive=()=>true}={}) {
  if (activeSession) return;
  const page=rootPage();if(page?.dataset.page!=='bubbles')return;
  const session={page,isActive,query:'',draft:new Map(),stale:false};activeSession=session;
  try {
    if (!store.offline&&!store.forbidden&&!store.policyPending&&!store.status?.busy&&store.policyFresh!==true) await loadPolicy();
    if (!routeCurrent(session)||!policyReady()) {toast(t('pick.unconfirmedDraft'),'warn');return;}
    session.baseline=structuredClone(store.policy);
    session.bubble=Array.isArray(session.baseline?.bubbles)?session.baseline.bubbles.find(b=>b.id===bubbleId):null;
    if(!session.bubble||!Array.isArray(session.bubble.apps)){toast(t('pick.staleDraft'),'warn');return;}
    session.existing=new Set(session.bubble.apps.map(a=>classifySelector(a.path)).filter(s=>s.ok).map(s=>s.key));
    for (;;) {
      const choice=await selectDialog(session);
      if(choice!=='review')return;
      if(!currentBeforeWrite(session)){toast(t('pick.staleDraft'),'warn');return;}
      const result=plan(session);
      if(!result.ok||!result.plan.nextPolicy){toast(stopText(result.code||'INVALID'),'warn');return;}
      const prepared=result.plan;
      const answer=await reviewDialog(session,prepared);
      if(answer==='back'&&currentBeforeWrite(session))continue;
      if(answer!=='save')return;
      if(!currentBeforeWrite(session)){toast(t('pick.staleDraft'),'warn');return;}
      // Single deliberate transaction; no confirmation flag is handed in. The
      // existing service challenge gate owns any necessary confirmed retry.
      const selected=structuredClone([...session.draft.values()]);
      const outcome=await saveProfilePolicy(prepared.nextPolicy,{baseline:session.baseline,
        isCurrent:()=>routeCurrent(session)&&!session.stale,
        ...(selected.some(i=>i.kind==='exact')?{verifyCandidate:()=>verifySelected(session,selected)}:{})});
      outcomeMessage(outcome,prepared.summary.added);return;
    }
  } finally { if(activeSession===session)activeSession=null; }
}
