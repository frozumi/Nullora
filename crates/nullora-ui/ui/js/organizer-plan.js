// A Bubble Organizer edits configured rows only, not discovered/learned paths
// or runtime coverage. No IPC, file access, server probes, or policy writes.
import { slug } from './catalog.js';
import { samePolicy } from './policy-review.js';
import { classifySelector, selectorLabel, MAX_BUBBLE_APPS, MAX_NAME_SCALARS } from './selector-plan.js';
import { configuredPeerKey, reservedTransportExe } from './binding-peer.js';
export { configuredPeerKey } from './binding-peer.js';

const MAX_BUBBLES=32,MAX_POLICY_BYTES=256*1024,MAX_RISK_SAMPLES=128;
const record=v=>Boolean(v)&&typeof v==='object'&&!Array.isArray(v);
const own=(v,k)=>Object.hasOwn(v,k);
const fail=code=>({ok:false,code});
const copy=v=>structuredClone(v);
const controls=/[\x00-\x1f\x7f-\x9f\uD800-\uDFFF\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;
const text=(v,max)=>typeof v==='string'&&[...v].length>=1&&[...v].length<=max&&!controls.test(v);
const appRecord=a=>record(a)&&typeof a.name==='string'&&typeof a.path==='string';
const groupId=v=>typeof v==='string'&&/^[a-z0-9-]{1,40}$/.test(v);
const fitsPolicy=p=>{try{return new TextEncoder().encode(JSON.stringify(p,null,2)).length<=MAX_POLICY_BYTES;}catch{return false;}};
const sameBaseline=(p,b)=>{try{return samePolicy(p,b);}catch{return false;}};
function freezeDeep(value,seen=new WeakSet()){
  if(value&&typeof value==='object'&&!seen.has(value)){seen.add(value);for(const v of Object.values(value))freezeDeep(v,seen);Object.freeze(value);}
  return value;
}
function policyShape(policy){
  if(!record(policy)||!['bubble','whole'].includes(policy.mode)||!Array.isArray(policy.bubbles))return fail('INVALID');
  if(policy.bubbles.length>MAX_BUBBLES)return fail('LIMIT');
  const ids=new Set();
  for(const g of policy.bubbles){
    if(!record(g)||!groupId(g.id)||!text(g.name,60)||typeof g.enabled!=='boolean'||!Array.isArray(g.apps)||!g.apps.every(appRecord))return fail('INVALID');
    if(ids.has(g.id))return fail('AMBIGUOUS');ids.add(g.id);
    if(g.apps.length>MAX_BUBBLE_APPS)return fail('LIMIT');
    if(g.vpnServer!=null&&!configuredPeerKey(g.vpnServer))return fail('INVALID');
  }
  if(policy.wholePc!=null){
    if(!record(policy.wholePc)||!Array.isArray(policy.wholePc.peers)||policy.wholePc.peers.length>16||
      !policy.wholePc.peers.every(peer=>configuredPeerKey(peer,{allowUdp:true})))return fail('INVALID');
  }
  if(policy.mode==='whole'&&!policy.wholePc?.peers?.length)return fail('INVALID');
  return {ok:true};
}
const sameOriginal=(a,b)=>a?.name===b?.name&&a?.path===b?.path;
// Precompute lexical risk keys once per configured row. The original selector
// and its ASCII duplicate key remain untouched; only advisory overlap uses
// the Unicode-normalized path/basename keys.
function riskSelector(path){
  const selected=classifySelector(path);
  return selected.ok?{...selected,riskPath:selected.path.toLowerCase(),riskBase:selected.basename.toLowerCase()}:selected;
}
const baseRisk=s=>s.riskBase;
// Native matching normalizes Unicode case + separators. Be conservative for
// conflict warnings, but NEVER use this broader relation to deduplicate rows.
// Env templates and unsupported old selectors stay unresolved.
function relationOf(a,b){
  if(!a.ok||!b.ok)return 'unknown';
  const basename=baseRisk(a)===baseRisk(b);
  if(a.kind==='env'||b.kind==='env')return basename?'possible':'unknown';
  if(a.kind===b.kind&&a.riskPath===b.riskPath)return 'same';
  if(a.kind!==b.kind&&basename)return 'overlap';
  return 'distinct';
}
export function riskSelectorRelation(a,b){
  return relationOf(riskSelector(typeof a==='string'?a:a?.path),riskSelector(typeof b==='string'?b:b?.path));
}
const knownOverlap=r=>r==='same'||r==='overlap';
const unsure=r=>r==='possible'||r==='unknown';
const rowRef=(bubbleId,rowIndex)=>({bubbleId,rowIndex});
function riskRows(policy){
  return policy.bubbles.map(g=>({id:g.id,enabled:g.enabled,pin:g.vpnServer==null?null:configuredPeerKey(g.vpnServer),
    rows:g.apps.map((app,rowIndex)=>({ref:rowRef(g.id,rowIndex),app,selector:riskSelector(app.path)}))}));
}
function transportPeers(policy){
  const peers=[...(policy.wholePc?.peers||[]),...policy.bubbles.map(g=>g.vpnServer).filter(p=>p!=null)];
  return peers.map(p=>riskSelector(p.programPath));
}
function reservation(row,peers){
  const basename=row.app.path.split(/[\\/]/).at(-1);
  if(reservedTransportExe(basename))return {known:'builtIn',possible:false};
  let possible=false;
  for(const peer of peers){
    const relation=relationOf(row.selector,peer);
    if(relation==='same')return {known:'peerExact',possible:false};
    if(relation==='overlap')return {known:'peerBroad',possible:false};
    if(relation==='possible'||relation==='unknown'&&typeof basename==='string'&&peer.ok&&basename.toLowerCase()===baseRisk(peer))possible=true;
  }
  return {known:null,possible};
}
// Focused risks evaluate pairs involving specified configured rows (or a whole
// group), so unrelated pre-existing conflicts do not block an independent edit.
// Reserved transport programs are global, including disabled bubble pins and
// stored Whole PC peers, regardless of current policy mode. Unknown is never
// interpreted as a known alias, and raw paths/addresses are not returned.
export function configuredPolicyRisks(policy,{focusBubbleId,focusRowIndices}={}){
  const shape=policyShape(policy);if(!shape.ok)return shape;
  const groups=riskRows(policy), peers=transportPeers(policy);
  let focus=null;
  if(focusBubbleId!==undefined){
    const group=groups.find(g=>g.id===focusBubbleId);if(!group)return fail('STALE');
    if(focusRowIndices!==undefined&&(!Array.isArray(focusRowIndices)||new Set(focusRowIndices).size!==focusRowIndices.length||
       focusRowIndices.some(i=>!Number.isSafeInteger(i)||i<0||i>=group.rows.length)))return fail('INVALID');
    focus={id:focusBubbleId,rows:focusRowIndices===undefined?null:new Set(focusRowIndices)};
  } else if(focusRowIndices!==undefined)return fail('INVALID');
  const relevant=row=>!focus||row.ref.bubbleId===focus.id&&(!focus.rows||focus.rows.has(row.ref.rowIndex));
  const result={ok:true,conflicts:[],possible:[],reserved:[],reservedPossible:[],conflictCount:0,possibleCount:0,reservedCount:0,reservedPossibleCount:0,truncated:false};
  function add(list,count,item){result[count]++;if(result[list].length<MAX_RISK_SAMPLES)result[list].push(item);else result.truncated=true;}
  for(const group of groups)for(const row of group.rows)if(relevant(row)){
    const reserved=reservation(row,peers);
    if(reserved.known)add('reserved','reservedCount',{...row.ref,reason:reserved.known});
    else if(reserved.possible)add('reservedPossible','reservedPossibleCount',{...row.ref,reason:'peerPossible'});
  }
  for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;j++){
    const a=groups[i],b=groups[j];
    if(!a.enabled||!b.enabled||a.pin===b.pin||!a.pin&&!b.pin)continue;
    if(focus&&a.id!==focus.id&&b.id!==focus.id)continue;
    for(const l of a.rows)for(const r of b.rows){
      if(!relevant(l)&&!relevant(r))continue;
      const relation=relationOf(l.selector,r.selector);
      if(a.pin&&b.pin&&knownOverlap(relation))add('conflicts','conflictCount',{left:l.ref,right:r.ref,relation});
      else if(unsure(relation)||knownOverlap(relation)&&(!a.pin||!b.pin))add('possible','possibleCount',{
        left:l.ref,right:r.ref,relation,reason:a.pin&&b.pin?'uncertainPinnedOverlap':'autoPinnedOverlap'});
    }
  }
  return result;
}

export function captureOrganizer(policy,sourceId){
  const shape=policyShape(policy);if(!shape.ok)return shape;
  if(!fitsPolicy(policy))return fail('SIZE');
  const source=policy.bubbles.find(b=>b.id===sourceId);if(!source)return fail('STALE');
  const group=g=>({id:g.id,name:g.name,enabled:g.enabled,pinned:g.vpnServer!=null,rowCount:g.apps.length});
  try{
    const captured={baseline:copy(policy),sourceId,source:group(source),
      rows:source.apps.map((original,rowIndex)=>({rowIndex,ordinal:rowIndex+1,original:copy(original),
        kind:classifySelector(original.path).kind||'unknown',label:selectorLabel(original.path,rowIndex+1)})),
      targets:policy.bubbles.filter(b=>b.id!==sourceId).map(group)};
    return {ok:true,capture:freezeDeep(captured)};
  }catch{return fail('INVALID');}
}
function selectionRows(source,capture,options){
  if((own(options,'rowIndices')?1:0)+(own(options,'ordinals')?1:0)!==1)return fail('INVALID');
  const fromOrdinals=own(options,'ordinals');const input=fromOrdinals?options.ordinals:options.rowIndices;
  if(!Array.isArray(input)||input.length<1||input.length>MAX_BUBBLE_APPS||new Set(input).size!==input.length||
     !input.every(Number.isSafeInteger))return fail('INVALID');
  const indices=input.map(i=>fromOrdinals?i-1:i).sort((a,b)=>a-b);
  if(indices.some(i=>i<0||i>=source.apps.length))return fail('INVALID');
  if(!Array.isArray(capture.rows)||capture.rows.length!==source.apps.length||capture.rows.some((row,i)=>row?.rowIndex!==i||row?.ordinal!==i+1||!sameOriginal(row.original,source.apps[i])))return fail('STALE');
  return {ok:true,indices};
}
function targetGroup(policy,source,target){
  if(!record(target))return fail('INVALID');
  if(target.kind==='existing'){
    if(Object.keys(target).some(k=>!['kind','id'].includes(k)))return fail('INVALID');
    if(target.id===source.id)return fail('SAME_SOURCE');
    const group=policy.bubbles.find(b=>b.id===target.id);if(!group)return fail('STALE');
    return {ok:true,group,created:false};
  }
  if(target.kind!=='new'||Object.keys(target).some(k=>!['kind','name','enabled'].includes(k))||!text(target.name,60)||!target.name.trim()||own(target,'enabled')&&typeof target.enabled!=='boolean')return fail('INVALID');
  if(policy.bubbles.length>=MAX_BUBBLES)return fail('LIMIT');
  const name=target.name.trim(), id=slug(name,policy.bubbles.map(b=>b.id));
  if(!groupId(id)||policy.bubbles.some(b=>b.id===id))return fail('INVALID');
  return {ok:true,created:true,group:{id,name,enabled:target.enabled===true,preset:null,apps:[]}}; // explicitly Auto, never copy a pin
}
function affectedOverlap(policy,targetId,affected){
  const groups=riskRows(policy),target=groups.find(g=>g.id===targetId);
  if(!target)return {overlapCount:0,possibleCount:0};
  let overlapCount=0,possibleCount=0;
  for(const index of affected){
    const app=target.rows[index];if(!app)continue;
    let overlap=false,possible=false;
    outer:for(const group of groups){
      if(group.id!==targetId&&!group.enabled)continue;
      for(const other of group.rows){
        if(group.id===targetId&&other.ref.rowIndex===index)continue;
        const relation=relationOf(app.selector,other.selector);
        if(knownOverlap(relation))overlap=true;
        if(unsure(relation))possible=true;
        if(overlap&&possible)break outer;
      }
    }
    if(overlap)overlapCount++;
    if(possible)possibleCount++;
  }
  return {overlapCount,possibleCount};
}
export function planOrganizer(currentPolicy,capture,options={}){
  if(!record(capture)||!sameBaseline(currentPolicy,capture.baseline))return fail('STALE');
  const shape=policyShape(currentPolicy);if(!shape.ok)return shape;
  if(!record(options)||Object.keys(options).some(k=>!['rowIndices','ordinals','mode','target','duplicates'].includes(k)))return fail('INVALID');
  const source=currentPolicy.bubbles.find(b=>b.id===capture.sourceId);if(!source)return fail('STALE');
  const mode=own(options,'mode')?options.mode:'copy', duplicates=own(options,'duplicates')?options.duplicates:'keep';
  // Duplicate consolidation is deliberately not a batch Move option. An
  // individual configured row can be removed separately under its own review.
  if(!['copy','move'].includes(mode)||duplicates!=='keep')return fail('INVALID');
  const selected=selectionRows(source,capture,options);if(!selected.ok)return selected;
  const destination=targetGroup(currentPolicy,source,options.target);if(!destination.ok)return destination;
  const target=destination.group, apps=copy(target.apps),remove=new Set(),affected=new Set(),decisions=[];
  const summary={mode,selected:selected.indices.length,added:0,copied:0,moved:0,skipped:0,kept:0,droppedEquivalent:0,sourceRemoved:0,
    sourceBefore:source.apps.length,sourceAfter:source.apps.length,targetBefore:target.apps.length,targetAfter:target.apps.length,
    targetId:target.id,createdTarget:false,sourceEmpty:false,sourceEnabled:source.enabled,targetEnabled:target.enabled,
    sourcePinned:source.vpnServer!=null,targetPinned:target.vpnServer!=null,
    bindingChanged:(source.vpnServer==null?null:configuredPeerKey(source.vpnServer))!==(target.vpnServer==null?null:configuredPeerKey(target.vpnServer)),
    enabledChanged:source.enabled!==target.enabled,wholeMode:currentPolicy.mode==='whole',overlapCount:0,possibleCount:0,reservedPossibleCount:0,decisions};
  // Duplicate comparison is same configured selector key (ASCII case + slash)
  // ONLY, never broad-exact or Unicode-risk equivalence. Exact source ordinal
  // and raw selector/name survive intact. No merge or replacement of target rows.
  const keys=new Map();
  const addKey=(selector,index)=>{if(selector.ok){const list=keys.get(selector.key)||[];list.push(index);keys.set(selector.key,list);}};
  apps.forEach((app,i)=>addKey(classifySelector(app.path),i));
  for(const index of selected.indices){
    const app=source.apps[index],selector=classifySelector(app.path);
    if(!text(app.name,MAX_NAME_SCALARS))return fail('INVALID');
    if(!selector.ok)return fail(reservedTransportExe(app.path.split(/[\\/]/).at(-1))?'RESERVED':'INVALID');
    const matches=keys.get(selector.key)||[];
    const decision={rowIndex:index,ordinal:index+1};
    if(matches.length){
      decision.duplicateKind=selector.kind;
      summary.skipped++;summary.kept++;decision.action=mode==='copy'?'skipDuplicate':'keepSource';
    }else{
      const targetIndex=apps.length;
      apps.push(copy(app));addKey(selector,targetIndex);affected.add(targetIndex);summary.added++;
      if(mode==='move'){remove.add(index);summary.moved++;decision.action='move';}
      else{summary.copied++;summary.kept++;decision.action='copy';}
    }
    decisions.push(decision);
  }
  if(apps.length>MAX_BUBBLE_APPS)return fail('LIMIT');
  summary.sourceRemoved=remove.size;summary.sourceAfter=source.apps.length-remove.size;summary.targetAfter=apps.length;
  summary.sourceEmpty=remove.size>0&&summary.sourceAfter===0;
  if(summary.added===0&&remove.size===0)return {ok:true,plan:{nextPolicy:null,summary}};
  if(destination.created&&!apps.length)return fail('INVALID');
  const next=copy(currentPolicy);
  const sourceIndex=next.bubbles.findIndex(g=>g.id===source.id);
  if(remove.size)next.bubbles[sourceIndex].apps=next.bubbles[sourceIndex].apps.filter((_,index)=>!remove.has(index));
  // Retain the source group/pin/name even if intentionally emptied; deleting it
  // would also change global transport reservations and unrelated configuration.
  if(destination.created){next.bubbles.push({...copy(target),apps});summary.createdTarget=true;}
  else next.bubbles[next.bubbles.findIndex(g=>g.id===target.id)].apps=apps;
  if(!fitsPolicy(next))return fail('SIZE');
  const risks=configuredPolicyRisks(next,{focusBubbleId:target.id,focusRowIndices:[...affected]});
  if(!risks.ok)return risks;
  if(risks.reservedCount>0)return {ok:false,code:'RESERVED',count:risks.reservedCount};
  if(risks.conflictCount>0)return {ok:false,code:'PIN_CONFLICT',count:risks.conflictCount};
  const advisory=affectedOverlap(next,target.id,affected);
  summary.overlapCount=advisory.overlapCount;summary.possibleCount=advisory.possibleCount;
  summary.reservedPossibleCount=risks.reservedPossibleCount;
  return {ok:true,plan:{nextPolicy:next,summary}};
}