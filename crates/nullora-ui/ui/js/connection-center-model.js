// Privacy-safe, read-only projections for the connection center. This module
// does not contact the network, read the clipboard, or invoke native commands.
import { FRESH_CHECK_S } from './coverage-evidence.js';

export const CONNECTION_FRESH_MS = 5000;
export const REVIEW_TTL_MS = 120_000;
// Monotonic, injectable for isolated tests; no wall-clock clock resets.
export const reviewClock=()=>performance.now();
export const reviewCurrent=(started,now)=>Number.isFinite(started)&&Number.isFinite(now)&&started>=0&&now>=started&&now-started<=REVIEW_TTL_MS;
const CATALOG_MAX=200, DRAFT_MAX=50;
const freeze=Object.freeze;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,expected)=>object(v)&&Object.keys(v).length===expected.length&&expected.every(k=>Object.hasOwn(v,k));
const number=(v,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const opaque=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const controls=/[\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u;
const name=(v,max=80)=>typeof v==='string'&&v.length>0&&v.length<=max*2&&[...v].length<=max&&v.trim()===v&&!controls.test(v);
// The native importer assigns neutral labels, never URI fragments or endpoints.
// Reject obvious secrets even on strictly shaped responses (e.g. mixed-version
// backend accidentally writes the clipboard content into a valid metadata field).
const credentialShape=/(?:[a-z][a-z0-9+.-]*:\/\/|-----BEGIN |[a-z]:[\\/]|^\\|(?:^|[\s&;?])(?:privatekey|presharedkey|password|auth-token|token|uuid|endpoint|pbk|sid)\s*[:=]|<[^>]+>|(?:^|\s)[a-z0-9_=-]{32,}(?:$|\s)|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})/i;
const endpointShape=/^(?:(?:[a-z0-9-]+\.)+[a-z]{2,}|(?:[0-9]{1,3}\.){3}[0-9]{1,3}|\[?[a-f0-9]*:[a-f0-9:]+\]?)(?::[0-9]+)?(?:[/?#].*)?$/i;
const displayName=v=>name(v)&&!credentialShape.test(v)&&!endpointShape.test(v);
const capabilities=freeze({clipboardImport:false,subscriptionFetch:false,connectionActivation:false});
const catalogs=new WeakSet(), drafts=new WeakMap(), plans=new WeakMap();

function blankCatalog(state) {
  return freeze({state,session:null,revision:null,profiles:freeze([]),capabilities});
}
function profileSummary(p,saved) {
  if (!keys(p,saved?['id','name','kind','security','transport','source','status','canConnect']:['name','kind','security','transport','status','canConnect'])||
      !displayName(p.name)||p.canConnect!==false||saved&&(!opaque(p.id)||p.source!=='clipboard')) return null;
  if (p.kind==='subscription') {
    if(p.security!==null||p.transport!==null||p.status!=='sourceStored')return null;
  } else if (p.kind==='vless') {
    if(!['tls','reality'].includes(p.security)||!['tcp','ws','grpc'].includes(p.transport)||
       p.security==='reality'&&p.transport==='ws'||p.status!=='stored')return null;
  } else if (p.kind==='wireguard'||p.kind==='openvpn') {
    // These are stored client-profile excerpts, not a loaded provider engine.
    if(p.security!==null||p.transport!==null||p.status!=='stored')return null;
  } else return null;
  return freeze({...p});
}
export function normalizeConnectionCatalog(raw) {
  if (raw==null) return blankCatalog('unavailable');
  if (!keys(raw,['version','session','revision','profiles','capabilities'])||raw.version!==1||
      !opaque(raw.session)||!number(raw.revision,1)||!Array.isArray(raw.profiles)||raw.profiles.length>CATALOG_MAX||
      !keys(raw.capabilities,['clipboardImport','subscriptionFetch','connectionActivation'])||
      raw.capabilities.clipboardImport!==true||raw.capabilities.subscriptionFetch!==false||raw.capabilities.connectionActivation!==false)
    return blankCatalog('invalid');
  const profiles=[],ids=new Set();
  for(const p of raw.profiles){
    const row=profileSummary(p,true);
    if(!row||ids.has(row.id))return blankCatalog('invalid');
    profiles.push(row);ids.add(row.id);
  }
  const normalized=freeze({state:'ready',session:raw.session,revision:raw.revision,profiles:freeze(profiles),
    capabilities:freeze({...raw.capabilities})});
  catalogs.add(normalized);return normalized;
}
export function sameConnectionCatalog(a,b) {
  return catalogs.has(a)&&catalogs.has(b)&&a.session===b.session&&a.revision===b.revision&&
    a.profiles.length===b.profiles.length&&a.profiles.every((p,i)=>{
      const q=b.profiles[i];return Object.keys(p).every(k=>p[k]===q[k]);
    });
}
export function normalizeConnectionImport(raw,catalog) {
  if(!catalogs.has(catalog)||!keys(raw,['version','session','revision','draftId','profiles','skipped'])||raw.version!==1||
     raw.session!==catalog.session||raw.revision!==catalog.revision||!opaque(raw.draftId)||
     !number(raw.skipped,0,100000)||!Array.isArray(raw.profiles)||raw.profiles.length<1||raw.profiles.length>DRAFT_MAX||
     raw.profiles.length+catalog.profiles.length>CATALOG_MAX)return null;
  const profiles=raw.profiles.map(p=>profileSummary(p,false));
  if(profiles.some(p=>!p))return null;
  const draft=freeze({session:raw.session,revision:raw.revision,draftId:raw.draftId,profiles:freeze(profiles),skipped:raw.skipped});
  drafts.set(draft,catalog);return draft;
}

// A plan captures the exact nonsecret catalog and an opaque native draft,
// never raw incoming URI, subscription content, key, credential or endpoint.
export function planCatalogAction(catalog,choice,{nowMs=reviewClock()}={}) {
  if(!catalogs.has(catalog)||!object(choice)||!Number.isFinite(nowMs)||nowMs<0)return null;
  let plan;
  if(keys(choice,['kind','draft'])&&choice.kind==='commit'&&sameConnectionCatalog(catalog,drafts.get(choice.draft))) {
    plan={kind:'commit',draft:choice.draft,added:choice.draft.profiles.length};
  }else if(choice.kind==='remove'&&keys(choice,['kind','id'])){
    const item=catalog.profiles.find(p=>p.id===choice.id);
    if(!item)return null;
    plan={kind:'remove',item};
  }else if(choice.kind==='rename'&&keys(choice,['kind','id','name'])){
    const item=catalog.profiles.find(p=>p.id===choice.id);
    if(!item||!displayName(choice.name)||choice.name===item.name)return null;
    plan={kind:'rename',item,name:choice.name};
  }else return null;
  const result=freeze({...plan,session:catalog.session,revision:catalog.revision});
  plans.set(result,{catalog,created:nowMs});return result;
}
export function revalidateCatalogAction(plan,currentCatalog,{nowMs=reviewClock()}={}) {
  const prior=plans.get(plan);
  if(!prior||!reviewCurrent(prior.created,nowMs)||!sameConnectionCatalog(prior.catalog,currentCatalog))return null;
  const base={session:plan.session,revision:plan.revision};
  if(plan.kind==='commit')return freeze({action:'commit',args:freeze({...base,draftId:plan.draft.draftId})});
  if(plan.kind==='remove')return freeze({action:'remove',args:freeze({...base,id:plan.item.id})});
  if(plan.kind==='rename')return freeze({action:'rename',args:freeze({...base,id:plan.item.id,name:plan.name})});
  return null;
}

// Validate the WHOLE success reply, not just revision or target existence. A
// different writer, service restart, or lost response must not be reported
// as this user's action. The append order is part of catalog protocol v1.
export function catalogActionApplied(plan,after) {
  const before=plans.get(plan)?.catalog;
  if(!catalogs.has(before)||!catalogs.has(after)||before.session!==after.session||
      !Number.isSafeInteger(before.revision+1)||after.revision!==before.revision+1)return false;
  const eq=(a,b)=>a&&b&&Object.keys(a).every(k=>a[k]===b[k])&&Object.keys(a).length===Object.keys(b).length;
  const old=before.profiles,next=after.profiles;
  if(plan.kind==='remove'){
    const kept=old.filter(row=>row.id!==plan.item.id);
    return next.length===kept.length&&kept.every((row,i)=>eq(row,next[i]));
  }
  if(plan.kind==='rename')return next.length===old.length&&old.every((row,i)=>
    eq(row.id===plan.item.id?{...row,name:plan.name}:row,next[i]));
  if(plan.kind!=='commit'||next.length!==old.length+plan.added||!old.every((row,i)=>eq(row,next[i])))return false;
  return plan.draft.profiles.every((summary,i)=>{
    const row=next[old.length+i];
    const {id,source,...metadata}=row;
    return source==='clipboard'&&eq(summary,metadata);
  });
}

function blankExternal(state) {
  return freeze({state,ageMs:null,candidateCount:null,truncated:false,candidates:freeze([])});
}
function normalizeExternal(status,elapsedMs) {
  const center=status.connectionCenter;
  if(center==null)return blankExternal('legacy');
  if(!keys(center,['version','external','managed'])||center.version!==1||!keys(center.managed,['activationAvailable'])||
     center.managed.activationAvailable!==false||!keys(center.external,['state','ageMs','candidateCount','truncated','candidates']))
    return blankExternal('invalid');
  const v=center.external;
  if(!Array.isArray(v.candidates)||v.candidates.length>16||typeof v.truncated!=='boolean')return blankExternal('invalid');
  if(v.state==='unavailable'){
    if(v.ageMs!==null||v.candidateCount!==null||v.candidates.length||v.truncated)return blankExternal('invalid');
    return blankExternal('unavailable');
  }
  if(!['none','unique','ambiguous'].includes(v.state)||!number(v.ageMs)||!number(v.candidateCount)||!number(elapsedMs)||
     v.candidates.length!==Math.min(v.candidateCount,16)||v.truncated!==(v.candidateCount>16)||
     v.state!==(v.candidateCount===0?'none':v.candidateCount===1?'unique':'ambiguous'))return blankExternal('invalid');
  for(const c of v.candidates){
    if(!keys(c,['kind','name','selected'])||!['happ','xray','wireguard','openvpn','other'].includes(c.kind)||
       !name(c.name,80)||typeof c.selected!=='boolean'||c.selected!==(v.state==='unique'))return blankExternal('invalid');
  }
  const ageMs=Math.min(Number.MAX_SAFE_INTEGER,v.ageMs+elapsedMs);
  if(ageMs>CONNECTION_FRESH_MS)return blankExternal('stale');
  return freeze({state:v.state,ageMs,candidateCount:v.candidateCount,truncated:v.truncated,
    candidates:freeze(v.candidates.map(c=>freeze({...c})))});
}
function guardProjection(snapshot,external,elapsedMs) {
  const {status:s,policy:p}=snapshot;
  let rule='unknown',check='unknown';
  if(s?.dryRun===true) return freeze({state:'test',rule,check});
  if(snapshot.offline||snapshot.forbidden||!s||typeof snapshot.pipe!=='string'||!snapshot.pipe||!number(elapsedMs)||elapsedMs>CONNECTION_FRESH_MS)
    return freeze({state:'unknown',rule,check});
  if(s.dryRun!==false||snapshot.policyPending||s.busy||snapshot.policyFresh!==true||!p||
     !['bubble','whole'].includes(s.mode)||p.mode!==s.mode)return freeze({state:'pending',rule,check});
  const canaryKnown=s.canary===null||object(s.canary)&&s.canary.leaked===false&&number(s.canary.agoS);
  if(s.rules?.set==='normal'&&s.rules.verified===true&&number(s.rules.filters,1)&&s.lastFailure===null&&canaryKnown)
    rule='verified';
  else if(s.rules?.verified===false||s.lastFailure||s.canary?.leaked||s.rules?.set==='off')rule='unverified';
  if(s.checksEnabled===false)check='disabled';
  else if(s.checksEnabled===true&&!(Array.isArray(p.checkTargets)&&!p.checkTargets.length)&&s.lastCheck&&typeof s.lastCheck.ok==='boolean'&&typeof s.lastCheck.viaTunnel==='boolean'&&
     Number.isFinite(s.lastCheck.agoS)&&s.lastCheck.agoS>=0){
    check=s.lastCheck.agoS+elapsedMs/1000>FRESH_CHECK_S?'stale':s.lastCheck.ok&&s.lastCheck.viaTunnel?'passed':'failed';
  }
  // Verified filter state is not a proof of blanket per-app traffic. Show
  // a successful recent check only for one currently matching observed tunnel.
  const coherent=external.state==='unique'&&typeof s.tunnel?.alias==='string'&&
    external.candidates[0].name===s.tunnel.alias&&s.state==='OK'&&rule==='verified'&&check==='passed';
  return freeze({state:coherent?'checked':'notVerified',rule,check});
}
export function connectionCenter(snapshot={},catalog=null,{elapsedMs=Number.MAX_SAFE_INTEGER}={}) {
  snapshot=snapshot??{};
  const safe=catalogs.has(catalog)?catalog:catalog&&['invalid','unavailable'].includes(catalog.state)?blankCatalog(catalog.state):normalizeConnectionCatalog(catalog);
  const external=snapshot.offline||snapshot.forbidden||!snapshot.status?blankExternal('offline'):
    snapshot.status.dryRun===true?blankExternal('unavailable'):normalizeExternal(snapshot.status,elapsedMs);
  return freeze({external,catalog:safe,guard:guardProjection(snapshot,external,elapsedMs),managedActivation:false});
}
