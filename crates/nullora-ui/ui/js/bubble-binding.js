import { svc } from './api.js';
import { bindingPlan, bindingReadOnly, bindingSummary, normalizeBindingHints, normalizeBindingPeer } from './binding-plan.js';
import { samePolicy } from './policy-review.js';
import { on, saveProfilePolicy, store } from './store.js';
import { t } from './i18n.js';
import { dialog, toast } from './ui.js';

const HINT_TIMEOUT_MS = 5000;
const OUTCOMES = new Set(['applied','pending','stale','busy','offline','unknown','notApplied','candidateChanged']);
const node = (tag, cls = '', text = '') => {
  const element=document.createElement(tag);
  if (cls) element.className=cls;
  element.textContent=text;
  return element;
};
function genericOutcome(outcome) {
  if (!OUTCOMES.has(outcome)) outcome='unknown';
  toast(t(`binding.outcome.${outcome}`),outcome==='applied'?'ok':'warn');
  return {outcome};
}
function endpoint(peer) {
  const address=peer.address.includes(':')?`[${peer.address}]`:peer.address;
  return `${address}:${peer.port} TCP`;
}
function detailRows(normalized) {
  const box=node('div','binding-details-content');
  if (normalized) {
    box.append(node('p','binding-detail-label',t('binding.program')),
      node('p','binding-local-value',normalized.peer.programPath),
      node('p','binding-detail-label',t('binding.endpoint')),
      node('p','binding-local-value',endpoint(normalized.peer)));
  }
  return box;
}
function radio(value,label,detail='') {
  const row=node('label','binding-choice');
  const input=node('input');
  input.type='radio';input.name='binding-choice';input.value=value;
  const copy=node('span','binding-choice-copy');
  copy.append(node('strong','',label));
  if (detail) copy.append(node('span','binding-note',detail));
  row.append(input,copy);
  return {row,input};
}

// Only an explicit Refresh or the store's exact selected-candidate recheck
// reaches this function. The existing IPC is a passive bounded TCP observation,
// never a route change, protected probe, client launch, or network switch.
async function readHints(pipe) {
  let timer;
  try {
    const reply=await Promise.race([
      svc({cmd:'vpnConnectionHints'}),
      new Promise(resolve=>{timer=setTimeout(()=>resolve(null),HINT_TIMEOUT_MS);}),
    ]);
    return normalizeBindingHints(reply,pipe);
  } catch {
    return normalizeBindingHints(null,pipe);
  } finally { clearTimeout(timer); }
}
function findUnique(id) {
  const matches=Array.isArray(store.policy?.bubbles)?store.policy.bubbles.filter(b=>b?.id===id):[];
  return matches.length===1?matches[0]:null;
}
function planNote(plan) {
  if (!plan?.ok) {
    const key=({conflict:'binding.conflict',reserved:'binding.reserved',size:'binding.size',stale:'binding.stale',
      readonly:'binding.stale',invalid:'binding.invalid'})[plan?.code]||'binding.invalid';
    return t(key,{n:plan?.count||0});
  }
  if (!plan.nextPolicy) return t('binding.noChange');
  const notices=[];
  if (plan.warnings?.uncertain) notices.push(t('binding.uncertain',{n:plan.warnings.uncertain}));
  if (plan.warnings?.reserved) notices.push(t('binding.reservedWarning',{n:plan.warnings.reserved}));
  return notices.join(' ');
}

export async function openBubbleBinding(bubbleId,{isActive=()=>true}={}) {
  if (!isActive()) return {outcome:'stale'};
  const target=findUnique(bubbleId);
  if (!target || !store.policy) return genericOutcome('stale');
  const baseline=structuredClone(store.policy);
  const original=baseline.bubbles.find(b=>b.id===bubbleId);
  const pipe=store.pipe;
  const overview=bindingSummary(original,store);
  const body=node('div','bubble-binding');
  const snapshot=node('section','binding-snapshot');
  const configured=node('strong','binding-config',t(`binding.config.${overview.configured}`));
  configured.setAttribute('data-binding-config',overview.configured);
  const configuredGroup=node('div','binding-configured');
  configuredGroup.append(node('h3','',t('binding.configuredTitle')),configured);
  const observation=node('p','binding-observed',t(`binding.observed.${overview.observed}`));
  observation.setAttribute('data-binding-observed',overview.observed);
  const observationGroup=node('div','binding-observation');
  observationGroup.append(node('h3','',t('binding.observedTitle')),observation);
  snapshot.append(configuredGroup,observationGroup);
  if (overview.configured!=='unknown') snapshot.append(node('p','binding-note',
    t(overview.configured==='auto'?'binding.autoHint':'binding.pinnedHint')));
  const currentPin=normalizeBindingPeer(original.vpnServer);
  if (currentPin) {
    const details=node('details','binding-details');
    details.setAttribute('data-binding-current-details','');
    details.append(node('summary','',t('binding.details')),detailRows(currentPin));
    snapshot.append(details);
  }
  body.append(snapshot);

  // The dialog always renders the configured snapshot separately from the
  // service's generic status. It never silently substitutes a newly saved pin.
  const baselineCurrent=()=>isActive() && store.pipe===pipe && samePolicy(baseline,store.policy);
  const sessionCurrent=()=>Boolean(isActive() && store.pipe===pipe &&
    bindingReadOnly(findUnique(bubbleId),store,{requireFresh:false})===null);
  const updateObservation=()=>{
    const seen=baselineCurrent()?bindingSummary(findUnique(bubbleId),store).observed:'unknown';
    observation.textContent=t(`binding.observed.${seen}`);
    observation.dataset.bindingObserved=seen;
  };

  if (overview.readOnly) {
    const readonly=node('p','binding-readonly',t(`binding.readonly.${overview.readOnly}`));
    readonly.setAttribute('data-binding-readonly',overview.readOnly);
    body.append(readonly);
    const off=on(what=>{if(body.isConnected&&isActive()&&(what==='status'||what==='policy')) updateObservation();});
    try {
      await dialog({title:t('binding.title'),lead:t('binding.lead'),body,wide:true,
        actions:[{label:t('binding.done'),value:false,initialFocus:true}]});
    } finally { off(); }
    return {outcome:'readonly'};
  }

  const choices=node('fieldset','binding-choices');
  choices.append(node('legend','',t('binding.configuredTitle')));
  const keep=radio('keep',t('binding.keep'));
  const auto=radio('auto',t('binding.autoChoice'),overview.configured==='auto'?'':t('binding.autoHint'));
  keep.input.checked=true;
  choices.append(keep.row,auto.row);
  body.append(choices);

  const observedSection=node('section','binding-hints');
  observedSection.append(node('h3','',t('binding.candidatesTitle')),node('p','binding-note',t('binding.chooseHint')));
  const refresh=node('button','btn binding-refresh',t('binding.refresh'));
  refresh.type='button';refresh.setAttribute('data-binding-refresh','');
  const scanStatus=node('p','binding-scan-status',t('binding.scan.idle'));
  scanStatus.setAttribute('role','status');scanStatus.dataset.bindingScanStatus='idle';scanStatus.dataset.bindingTruncated='false';
  const candidates=node('div','binding-candidates');
  observedSection.append(refresh,scanStatus,candidates);
  body.append(observedSection);

  const selected=node('section','binding-selected');
  selected.setAttribute('data-binding-selected','');selected.hidden=true;
  body.append(selected);
  const note=node('p','binding-note');
  note.setAttribute('role','status');note.setAttribute('data-binding-note','');
  body.append(note);

  let closed=false,invalidated=false,sequence=0;
  let choice={kind:'keep'}, planned=null, candidateState='idle', finalChoice=null;
  const visible=()=>!closed && body.isConnected && !body.closest('[inert]') && isActive();
  const ready=()=>!invalidated && baselineCurrent() &&
    bindingReadOnly(findUnique(bubbleId),store)===null;
  const sync=()=>body.dispatchEvent(new Event('change',{bubbles:true}));
  const canSave=()=>Boolean(ready() && planned?.ok && planned.nextPolicy);

  function renderSelection() {
    selected.replaceChildren();
    selected.hidden=choice.kind!=='observed';
    if (choice.kind==='observed') {
      const normalized=normalizeBindingPeer(choice.peer,{observed:true});
      if (normalized) selected.append(node('h3','',t('binding.selected')),detailRows(normalized),
        node('p','binding-note',t('binding.onlyBinding')));
    }
    planned=ready()?bindingPlan(baseline,bubbleId,choice):null;
    note.textContent=ready()?planNote(planned):t('binding.stale');
    sync();
  }
  function selectKeep() {
    choice={kind:'keep'};
    keep.input.checked=true;
    renderSelection();
  }
  keep.input.addEventListener('change',()=>{if(keep.input.checked){choice={kind:'keep'};renderSelection();}});
  auto.input.addEventListener('change',()=>{if(auto.input.checked&&ready()){choice={kind:'auto'};renderSelection();}});

  function scanState(kind,n=0,truncated=false) {
    scanStatus.dataset.bindingScanStatus=kind;
    scanStatus.dataset.bindingTruncated=String(truncated);
    scanStatus.textContent=t(`binding.scan.${kind}`,{n})+(truncated?' '+t('binding.scan.truncated'):'');
  }
  function candidateRow(entry,index,partial) {
    const option=radio(`candidate:${index+1}`,t('binding.candidate',{n:index+1,name:entry.basename}));
    option.input.setAttribute('data-binding-candidate','');
    option.input.disabled=partial || !ready();
    option.input.addEventListener('change',()=>{
      if (!option.input.checked || !visible() || !ready() || candidateState!=='results') return;
      choice={kind:'observed',peer:{...entry.peer}};
      renderSelection();
    });
    return option.row;
  }
  async function find() {
    if (!visible() || !ready()) return;
    const my=++sequence;
    candidateState='loading';
    // Refresh invalidates any observed selection. Deliberate Auto remains
    // selected: it does not depend on either a scan or an observed peer.
    if (choice.kind==='observed') selectKeep();
    candidates.replaceChildren();
    scanState('loading');
    sync();
    const response=await readHints(pipe);
    if (!visible() || my!==sequence) return;
    if (!ready()) {
      candidateState='error';scanState('error');sync();return;
    }
    candidateState=response.kind;
    scanState(response.kind,response.peers.length,response.truncated);
    candidates.replaceChildren(...response.peers.map((entry,index)=>candidateRow(entry,index,response.kind!=='results')));
    sync();
  }
  refresh.addEventListener('click',()=>void find());

  const off=on(what=>{
    if (closed || !body.isConnected || (what!=='status'&&what!=='policy')) return;
    updateObservation();
    const reason=bindingReadOnly(findUnique(bubbleId),store);
    // Frozen editor: a real policy/connection change, a lost baseline, mode
    // change or disposal requires reopening. A transient busy state simply
    // disables the controls; it cannot start a scan or a write.
    if (!baselineCurrent() || (reason && reason!=='busy') || store.policyPending) {
      invalidated=true;sequence++;candidateState='idle';
      planned=null;choice={kind:'keep'};keep.input.checked=true;
      refresh.disabled=true;keep.input.disabled=true;auto.input.disabled=true;
      candidates.replaceChildren();selected.replaceChildren();selected.hidden=true;
      scanStatus.dataset.bindingScanStatus='stale';scanStatus.dataset.bindingTruncated='false';
      scanStatus.textContent=t('binding.stale');
      note.textContent=t('binding.stale');
      sync();
      return;
    }
    const writable=ready();
    refresh.disabled=!writable;
    keep.input.disabled=!writable;auto.input.disabled=!writable;
    for(const input of candidates.querySelectorAll('input')) input.disabled=!writable||candidateState!=='results';
    if (writable) renderSelection();
    else {note.textContent=t('binding.readonly.busy');sync();}
  });

  let accepted;
  try {
    accepted=await dialog({title:t('binding.title'),lead:t('binding.lead'),body,wide:true,
      actions:[
        {label:t('binding.cancel'),value:false,initialFocus:true},
        {label:t('binding.save'),value:true,kind:'solid',enabled:canSave,validate:()=>{
          if (!canSave()) return false;
          const checked=bindingPlan(store.policy,bubbleId,choice);
          if (!checked.ok||!checked.nextPolicy) {planned=checked;note.textContent=planNote(checked);sync();return false;}
          finalChoice=structuredClone(choice);
          return true;
        }},
      ],
    });
  } finally {
    closed=true;sequence++;off();
  }
  if (accepted!==true || !finalChoice) return {outcome:'cancelled'};
  if (!ready()) return genericOutcome('stale');
  const proposal=bindingPlan(store.policy,bubbleId,finalChoice);
  if (!proposal.ok||!proposal.nextPolicy) return genericOutcome('notApplied');

  let outcome;
  try {
    outcome=await saveProfilePolicy(proposal.nextPolicy,{
      baseline,
      // saveProfilePolicy revalidates the frozen full baseline and connection.
      // It deliberately marks policyFresh false during a write. Guard only the
      // current route/eligible bubble/context (not the optimistic draft value).
      isCurrent:sessionCurrent,
      verifyCandidate:finalChoice.kind==='observed'?async()=>{
        if (!sessionCurrent()) return false;
        const response=await readHints(pipe);
        return sessionCurrent() && response.kind==='results' &&
          response.peers.some(entry=>entry.key===proposal.peerKey);
      }:null,
    });
  } catch { outcome='unknown'; }
  return genericOutcome(outcome);
}
