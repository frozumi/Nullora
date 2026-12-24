import { t } from './i18n.js';
import { compareProcessEvidence, inspectProcessEvidence, processEvidenceReport } from './process-evidence.js';
import { samePolicy } from './policy-review.js';
import { on, refresh, store } from './store.js';
import { copyText, dialog, toast } from './ui.js';

const tr=(key,values)=>t(`evidence.${key}`,values);
const node=(tag,css='',value='')=>{
  const n=document.createElement(tag); if(css)n.className=css;
  if(value!=='')n.textContent=value;
  return n;
};
const button=(key,mark)=>{
  const b=node('button','btn quiet',tr(key)); b.type='button';
  b.setAttribute('data-evidence-'+mark,'');return b;
};
const STATS=['observed','configured','descendant','shared','verifiedPath','notInPlan','unknown'];
const STATES=new Set(['ready','partial','stale','retained','unavailable','disabled','whole','mismatch','offline','busy','test','invalid']);
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const stateOf=value=>STATES.has(value)?value:'invalid';
const chunk=24;
const rowKey=row=>row.pid+':'+row.start;
const sameEpoch=(a,b)=>!!a&&!!b&&a.session===b.session&&a.policyRevision===b.policyRevision;
const exactSample=(a,b)=>sameEpoch(a,b)&&a.generation===b.generation&&compareProcessEvidence(a,b).state==='same';

// This is deliberately separate from the full diagnostic export. Only
// allowlisted states and bounded aggregate counts can reach the clipboard.
function summaryText(model,comparison){
  const report=processEvidenceReport(model,comparison);
  const lines=[tr('reportIntro'),tr('reportFormat'),tr('state.'+stateOf(report?.state??model.state))];
  if(report){
    if(report.partial)lines.push(tr('partial'));
    if(report.truncated)lines.push(tr('truncated'));
    for(const key of ['configuredSelectors',...STATS]){
      if(integer(report[key]))lines.push(tr('stat.'+key)+': '+report[key]);
    }
    if(report.comparison==='compared'&&[report.added,report.removed,report.unchanged].every(integer)){
      lines.push(tr('reportCompared',{added:report.added,removed:report.removed,unchanged:report.unchanged}));
    }else lines.push(tr(report.comparison==='same'?'same':'reportNotCompared'));
  }
  lines.push(tr('reportOmitted'));
  return lines.join('\n');
}

function selectedBubble(policy,id){
  const options=Array.isArray(policy?.bubbles)?policy.bubbles.filter(b=>b?.id===id):[];
  return options.length===1?options[0]:null;
}
function makeConfigured(bubble){
  const d=node('details','evidence-configured');d.setAttribute('data-evidence-configured','');
  d.append(node('summary','',tr('configuredList')),node('p','evidence-note',tr('scopeHint')));
  const items=node('ol'),more=button('loadMore','configured-more');d.append(items,more);
  let limit=chunk;
  function show(){
    const apps=Array.isArray(bubble?.apps)?bubble.apps:[];
    items.replaceChildren();
    if(d.open)for(const app of apps.slice(0,limit)){
      const li=node('li');
      li.append(node('strong','',typeof app?.name==='string'?app.name:''),node('span','evidence-local-value',typeof app?.path==='string'?app.path:tr('pathUnavailable')));
      items.append(li);
    }
    more.hidden=!d.open||limit>=apps.length;
    more.textContent=tr('loadMore',{n:Math.min(chunk,Math.max(0,apps.length-limit))});
  }
  d.addEventListener('toggle',show);
  more.addEventListener('click',()=>{limit+=chunk;show();if(more.hidden)d.querySelector('summary').focus({preventScroll:true});});
  more.hidden=true;
  return d;
}
function processRow(row){
  const item=node('li','evidence-row');item.setAttribute('data-evidence-row','');
  item.dataset.evidenceRole=row.role;
  const title=node('div','evidence-row-copy');
  title.append(node('strong','',row.name),node('span','evidence-note',tr('role.'+row.role)));
  if(row.shared)title.append(node('span','evidence-note',tr('multiBubble')));
  if(row.sharedKind==='browser'||row.sharedKind==='interpreterOrSystem')title.append(node('span','evidence-note',tr('family.'+row.sharedKind)));
  const rule=node('span','evidence-rule',tr('rule.'+row.rule));rule.dataset.evidenceRule=row.rule;
  const local=node('details','evidence-local'),summary=node('summary','',tr('localDetails')),fields=node('dl');
  summary.setAttribute('data-evidence-local','');
  local.append(summary,fields);
  const sync=()=>{
    fields.replaceChildren();
    if(!local.open)return;
    for(const [label,value] of [['pid',String(row.pid)],['path',row.path??tr('pathUnavailable')]]){
      fields.append(node('dt','',tr(label)),node('dd','evidence-local-value',value));
    }
  };
  local.addEventListener('toggle',sync);
  item.append(title,rule,local);
  return {item,local,summary,sync};
}

export async function openProcessEvidence(id,{isActive=()=>true,signal}={}){
  if(!isActive()||signal?.aborted)return null;
  const pipe=store.pipe, baseline=store.policy?structuredClone(store.policy):null;
  const bubble=selectedBubble(baseline,id);
  if(!bubble){toast(tr('closedTarget'),'warn');return null;}
  const body=node('div','process-evidence');body.setAttribute('data-process-evidence','');
  const scope=node('section','evidence-summary');
  scope.setAttribute('data-evidence-scope','');
  const scopeName=node('h3','evidence-scope',tr('scope',{name:bubble.name}));
  const configured=node('p','evidence-note');
  scope.append(scopeName,configured);
  const config=makeConfigured(bubble);
  const sample=node('section','evidence-summary');
  sample.setAttribute('data-evidence-sample','');
  const stateLabel=node('strong'),age=node('span','evidence-note'),limits=node('p','evidence-note'),read=button('refresh','refresh');
  stateLabel.setAttribute('role','status');
  sample.append(node('h3','',tr('observation')),stateLabel,age,limits,read);
  const stats=node('dl','evidence-stats');
  const metrics={};
  for(const key of STATS){
    const wrapper=node('div','evidence-stat'),v=node('dd');
    wrapper.append(node('dt','',tr('stat.'+key)),v);stats.append(wrapper);metrics[key]=v;
  }
  const filters=node('label','evidence-filter'),filter=node('select');
  filter.setAttribute('data-evidence-filter','');filters.append(node('span','',tr('filter')),filter);
  for(const key of ['all','configured','descendant','shared']){
    const option=node('option','',tr('filter.'+key));option.value=key;filter.append(option);
  }
  const rows=node('ul','evidence-list'),empty=node('p','evidence-note');
  empty.tabIndex=-1;
  const more=button('loadMore','more'),comparisonBlock=node('section','evidence-comparison'),comparisonLine=node('p');
  comparisonLine.setAttribute('data-evidence-comparison','');comparisonLine.setAttribute('role','status');
  comparisonBlock.append(node('h3','',tr('comparison')),comparisonLine);
  const actions=node('div','evidence-actions'),check=button('check','check'),report=button('report','report');
  actions.append(check,report);
  body.append(scope,sample,config,stats,node('h3','',tr('ruleTitle')),node('p','evidence-note',tr('ruleHint')),filters,rows,empty,more,comparisonBlock,actions);
  let current=null,checkpoint=null,comparison=null,comparisonFor=null,disposed=false,loading=false,expired=false,pending=0;
  let rowSignature='',rowEpoch=null,rowNodes=new Map(),limit=chunk,reportBox=null,reportBaseline=null;
  const active=()=>!disposed&&isActive()&&!signal?.aborted;
  const scopeOK=()=>active()&&store.pipe===pipe&&samePolicy(baseline,store.policy)&&!!selectedBubble(store.policy,id);
  const readModel=()=>{
    const age=Number.isFinite(store.statusReceivedAt)?Math.max(0,Math.ceil(performance.now()-store.statusReceivedAt)):Number.MAX_SAFE_INTEGER;
    return inspectProcessEvidence(store,{bubbleId:id},{elapsedMs:age});
  };
  function renderRows(){
    const filtered=current.rows.filter(row=>filter.value==='all'||filter.value===row.role||
      (filter.value==='shared'&&(row.shared||row.sharedKind==='browser'||row.sharedKind==='interpreterOrSystem')));
    const visible=filtered.slice(0,limit),scopeKey=JSON.stringify([current.session,current.policyRevision]);
    const signature=JSON.stringify([scopeKey,current.state,filter.value,visible,limit]);
    if(signature!==rowSignature){
      const focused=[...rowNodes.entries()].find(([,x])=>x.item.contains(document.activeElement))?.[0];
      const openKeys=scopeKey===rowEpoch?new Map([...rowNodes.entries()].filter(([,x])=>x.local.open).map(([k,x])=>[k,x.identity])):new Map();
      rowNodes=new Map();
      const fragment=document.createDocumentFragment();
      for(const row of visible){
        const key=rowKey(row),r=processRow(row);
        r.identity=JSON.stringify([row.name,row.path,row.role]);
        if(openKeys.get(key)===r.identity){r.local.open=true;r.sync();}
        fragment.append(r.item);rowNodes.set(key,r);
      }
      rows.replaceChildren(fragment);rowSignature=signature;rowEpoch=scopeKey;
      if(focused) (rowNodes.get(focused)?.summary||filter).focus({preventScroll:true});
    }
    empty.hidden=visible.length>0;
    empty.textContent=tr(current.rows.length?'filterEmpty':current.state==='ready'?'noObserved':'noRows');
    more.hidden=limit>=filtered.length;
    more.textContent=tr('loadMore',{n:Math.min(chunk,Math.max(0,filtered.length-limit))});
    rows.hidden=!visible.length;
  }
  function draw(){
    const s=stateOf(current.state);
    stateLabel.dataset.evidenceState=s;
    if(stateLabel.textContent!==tr('state.'+s))stateLabel.textContent=tr('state.'+s);
    age.hidden=!integer(current.ageMs);
    age.textContent=age.hidden?'':tr('age',{n:Math.floor(current.ageMs/1000)});
    const notes=[expired?tr('closedTarget'):'',current.state==='retained'?tr('retainedHint'):'',current.partial?tr('partial'):'',current.truncated?tr('truncated'):''].filter(Boolean).join(' ');
    limits.textContent=notes;limits.hidden=!notes;
    configured.hidden=!integer(current.configuredCount);
    configured.textContent=configured.hidden?'':tr('configuredSelectors')+': '+current.configuredCount;
    config.hidden=configured.hidden||expired||store.forbidden||!store.policyFresh;
    if(config.hidden)config.open=false;
    scopeName.textContent=expired||store.forbidden?tr('title'):tr('scope',{name:bubble.name});
    stats.hidden=!current.counts;
    for(const k of STATS)metrics[k].textContent=integer(current.counts?.[k])?String(current.counts[k]):'';
    // Keep keyboard focus on Refresh while the bounded cached read completes.
    read.disabled=expired||store.forbidden;
    read.setAttribute('aria-disabled',String(read.disabled||loading));
    read.setAttribute('aria-busy',String(loading));
    read.textContent=tr(loading?'refreshing':'refresh');
    report.disabled=expired||store.forbidden;
    const exact=current.canCompare&&exactSample(comparisonFor,current);
    const previous=current.canCompare&&sameEpoch(comparisonFor,current)&&comparisonFor.generation<current.generation&&comparison?.state==='compared';
    const c=(exact||previous)?comparison:null;
    const cmpText=c?.state==='compared'?(previous?tr('previousComparison')+': ':'')+tr('compared',c):tr(c?.state==='same'?'same':'noComparison');
    if(comparisonLine.textContent!==cmpText)comparisonLine.textContent=cmpText;
    comparisonLine.dataset.evidenceComparison=c?.state||'unavailable';
    renderRows();
  }
  function update(){
    if(!active())return;
    if(!scopeOK()&&!expired){
      expired=true;pending++;loading=false;reportBox?.closest('.backdrop')?.close?.(null);
    }
    const next=expired?{state:'mismatch',rows:[],counts:null,configuredCount:null}:readModel();
    if(!next.canCompare||!current?.canCompare||next.session!==current.session||next.policyRevision!==current.policyRevision||
      (current.generation!=null&&next.generation<current.generation)){
      checkpoint=null;comparison=null;comparisonFor=null;
    }
    if(next.canCompare&&current?.canCompare&&sameEpoch(next,current)&&next.generation===current.generation&&!exactSample(current,next)){
      checkpoint=null;comparison=null;comparisonFor=null;
    }
    current=next;
    if(reportBox&&!stillReportable())reportBox.closest('.backdrop')?.close?.(null);
    draw();
  }
  update();checkpoint=current?.canCompare?current:null;
  filter.addEventListener('change',()=>{limit=chunk;renderRows();});
  more.addEventListener('click',()=>{limit+=chunk;renderRows();if(more.hidden)filter.focus({preventScroll:true});});
  read.addEventListener('click',async()=>{
    if(!scopeOK()||expired||loading||store.forbidden)return;
    loading=true;const ticket=++pending;draw();
    try{await refresh();}
    finally{
      if(!active()||ticket!==pending)return;
      loading=false;update();
      if(expired)return;
      comparison=compareProcessEvidence(checkpoint,current);comparisonFor=current;
      checkpoint=current?.canCompare?current:null;draw();
    }
  });
  check.addEventListener('click',()=>{if(active())body.closest('.backdrop')?.close?.('check');});
  function currentReport(){
    const cmp=current.canCompare&&exactSample(comparisonFor,current)?comparison:null;
    return summaryText(current,cmp);
  }
  function stillReportable(){
    return !!reportBaseline&&scopeOK()&&!expired&&!store.forbidden&&sameEpoch(reportBaseline,current)&&
      reportBaseline.state===current.state&&reportBaseline.text===currentReport();
  }
  report.addEventListener('click',async()=>{
    update();if(!scopeOK()||expired||store.forbidden||reportBox)return;
    const text=currentReport();
    reportBaseline={session:current.session,policyRevision:current.policyRevision,state:current.state,text};
    const panel=node('div');panel.setAttribute('data-evidence-preview','');
    panel.setAttribute('aria-label',tr('reportTitle'));panel.append(node('p','evidence-note',tr('reportHint')));
    const preview=node('textarea','field evidence-report-preview');preview.readOnly=true;preview.rows=10;
    preview.setAttribute('aria-label',tr('reportTitle'));preview.value=text;panel.append(preview);
    reportBox=panel;
    let copy;
    try{copy=await dialog({title:tr('reportTitle'),lead:tr('countsOnly'),wide:true,body:panel,actions:[
      {label:tr('done'),value:false,initialFocus:true},{label:tr('copy'),value:true,kind:'solid'}]});}
    finally{reportBox=null;}
    update();
    const allowed=copy===true&&stillReportable();reportBaseline=null;
    if(allowed){
      try{await copyText(text);toast(tr('copied'),'ok');}
      catch{toast(tr('copyFailed'),'warn');}
    }
  });
  const off=on(event=>{if(event==='status'||event==='policy')update();});
  // Advance display age even when the main window stops polling. This timer
  // never reads files, IPC, or processes, nor does it request another sample.
  const ticker=setInterval(update,1000);
  const abort=()=>{reportBox?.closest('.backdrop')?.close?.(null);body.closest('.backdrop')?.close?.(null);};
  signal?.addEventListener('abort',abort,{once:true});
  try{return await dialog({title:tr('title'),lead:tr('lead'),body,wide:true,
    actions:[{label:tr('done'),value:false,initialFocus:true}]});}
  finally{disposed=true;pending++;clearInterval(ticker);off();signal?.removeEventListener('abort',abort);checkpoint=null;comparisonFor=null;rowNodes.clear();}
}
