// Deterministic local recommendation engine. These are reviewable suggestions,
// not background actions, remote AI, network checks, or an authorization source.
import { samePolicy } from './policy-review.js';
import { FRESH_CHECK_S } from './coverage-evidence.js';
import { CONNECTION_FRESH_MS, reviewClock, reviewCurrent } from './connection-center-model.js';

const freeze=Object.freeze;
const plans=new WeakMap();
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const count=(v,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const knownPolicy=p=>p&&p.schemaVersion===1&&['bubble','whole'].includes(p.mode)&&Array.isArray(p.bubbles);
function receiptFresh(snapshot,elapsedMs) {
  return count(elapsedMs,CONNECTION_FRESH_MS)&&!snapshot?.offline&&!snapshot?.forbidden&&
    snapshot?.status?.dryRun===false&&typeof snapshot.pipe==='string'&&snapshot.pipe.length>0;
}
function exactScope(snapshot,elapsedMs) {
  return receiptFresh(snapshot,elapsedMs)&&snapshot.policyFresh===true&&!snapshot.policyPending&&!snapshot.status.busy&&
    knownPolicy(snapshot.policy)&&snapshot.policy.mode===snapshot.status.mode;
}
function suggestion(id,evidence,action,risk='navigation',proposed=null,canReview=true){
  return freeze({id,evidence:freeze(evidence),action,risk,proposed:proposed?freeze(proposed):null,canReview});
}
const local=(fact,value)=>({source:'localStatus',fact,value});
const policyFact=(fact,value)=>({source:'localPolicy',fact,value});
const retentionPlans=new WeakMap();
const daysAllowed=v=>v===null||Number.isInteger(v)&&v>=7&&v<=90;
const u64decimal=v=>typeof v==='string'&&/^(?:0|[1-9][0-9]{0,19})$/.test(v)&&
  (v.length<20||v<='18446744073709551615');
const emptyRetention=state=>freeze({state,session:null,revision:null,configuredDays:null,days:null,enforced:false,lastSweepAt:null});
const wireKeys=['version','session','revision','configuredDays','days','enforced','state','lastSweepAt'];
export function normalizeHistoryRetention(raw) {
  if(raw==null)return emptyRetention('legacy');
  if(typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==wireKeys.length||
     !wireKeys.every(k=>Object.hasOwn(raw,k))||raw.version!==1||!u64decimal(raw.revision)||
     typeof raw.session!=='string'||!/^[a-f0-9-]{1,100}$/.test(raw.session)||
     !daysAllowed(raw.configuredDays)||!daysAllowed(raw.days)||typeof raw.enforced!=='boolean'||
     !['off','active','cleanupPending','unavailable'].includes(raw.state)||
     !(raw.lastSweepAt===null||count(raw.lastSweepAt,8640000000000000)))return emptyRetention('invalid');
  if(raw.state==='active'&&(!raw.enforced||raw.days===null||raw.configuredDays!==raw.days||raw.lastSweepAt===null)||
     raw.state==='off'&&(raw.enforced||raw.days!==null||raw.configuredDays!==null)||
     ['unavailable','cleanupPending'].includes(raw.state)&&(raw.enforced||raw.days!==null)||raw.state==='cleanupPending'&&raw.configuredDays===null)return emptyRetention('invalid');
  const {state,session,revision,configuredDays,days,enforced,lastSweepAt}=raw;
  return freeze({state,session,revision,configuredDays,days,enforced,lastSweepAt});
}

// Exact plan for changing the journal's real on-disk expiry policy. It is
// independent of legacy Policy.logDays and never describes packet collection.
export function planHistoryRetention(snapshot,days,{elapsedMs,nowMs=reviewClock()}={}) {
  if(!exactScope(snapshot,elapsedMs)||!Number.isFinite(nowMs)||nowMs<0||!daysAllowed(days))return null;
  const before=normalizeHistoryRetention(snapshot.status.historyRetention);
  if(!['active','off'].includes(before.state)||before.configuredDays===days)return null;
  const removes=days!==null&&(before.configuredDays===null||days<before.configuredDays);
  const plan=freeze({kind:'historyRetention',session:before.session,revision:before.revision,beforeDays:before.configuredDays,
    days,risk:removes?'historyRemoval':'retentionSettings'});
  try {retentionPlans.set(plan,{created:nowMs,pipe:snapshot.pipe,baseline:immutable(structuredClone(snapshot.policy)),before});}
  catch{return null;}
  return plan;
}
export function revalidateHistoryRetention(plan,snapshot,{elapsedMs,nowMs=reviewClock()}={}) {
  const prior=retentionPlans.get(plan);
  if(!prior||!reviewCurrent(prior.created,nowMs)||!exactScope(snapshot,elapsedMs)||prior.pipe!==snapshot.pipe||!samePolicy(prior.baseline,snapshot.policy))
    return null;
  const now=normalizeHistoryRetention(snapshot.status.historyRetention);
  if(now.session!==plan.session||now.state!==prior.before.state||now.enforced!==prior.before.enforced||now.revision!==plan.revision||
     now.configuredDays!==plan.beforeDays||now.days!==prior.before.days)return null;
  return freeze({cmd:'setHistoryRetention',expectedSession:plan.session,expectedRevision:plan.revision,days:plan.days,confirm:true});
}
export function historyRetentionActionApplied(plan,rawSidecar) {
  if(!retentionPlans.has(plan))return 'unknown';
  const after=normalizeHistoryRetention(rawSidecar);
  if(!after.revision||after.session!==plan.session||BigInt(after.revision)!==BigInt(plan.revision)+1n||after.configuredDays!==plan.days)return 'unknown';
  if(after.state==='cleanupPending')return 'pending';
  if(plan.days===null)return after.state==='off'?'applied':'unknown';
  return after.state==='active'&&after.enforced&&after.days===plan.days?'applied':'unknown';
}

export function privacyRecommendations(snapshot={}, {elapsedMs=Number.MAX_SAFE_INTEGER}={}) {
  snapshot=snapshot??{};
  const s=snapshot.status,p=snapshot.policy;
  // Do not turn old receipt, unavailable service, forbidden status or simulation
  // into factual advice. A stale network check can be diagnosed only from a new
  // trusted local receiving status.
  if(!receiptFresh(snapshot,elapsedMs))return freeze([]);
  if(!exactScope(snapshot,elapsedMs))return freeze([
    suggestion('scopePending',local('scope','pending'),'openSettings','navigation',null,false)
  ]);
  const result=[];
  // Optional local notifications can be restored without touching the network,
  // routes, or rules. The controller applies only this narrow setting after review.
  if(snapshot.prefs?.notify===false)result.push(suggestion('enableAlerts',
    {source:'localPreferences',fact:'statusAlerts',value:'disabled'},'enableAlerts','localPreference',{notify:true}));
  const ext=s.connectionCenter?.external;
  const externalState=s.connectionCenter?.version===1&&['none','ambiguous','unavailable'].includes(ext?.state)?ext.state:null;
  if(externalState||!s.tunnel?.alias)
    result.push(suggestion('connectionUnknown',local('tunnel',externalState||'unconfirmed'),'openConnections'));
  if(s.rules?.verified!==true||s.rules?.set!=='normal'||!Number.isSafeInteger(s.rules?.filters)||s.rules.filters<=0||
     s.lastFailure||s.canary?.leaked||s.state!=='OK')
    result.push(suggestion('rulesUnverified',local('rules','unconfirmed'),'openSafety'));
  if(s.checksEnabled===false)
    result.push(suggestion('diagnosticsOff',local('checks','disabled'),'openSettings'));
  else if(s.checksEnabled===true){
    const c=s.lastCheck;
    if(!c||!finite(c.agoS)||c.agoS<0||c.agoS+elapsedMs/1000>FRESH_CHECK_S||
      typeof c.ok!=='boolean'||typeof c.viaTunnel!=='boolean')
      result.push(suggestion('checkStale',local('checks','unconfirmed'),'openCheck'));
    else if(c.ok!==true||c.viaTunnel!==true)
      result.push(suggestion('checkFailed',local('checks','failed'),'openCheck'));
  }
  if(p.direct===true||Array.isArray(p.directApps)&&p.directApps.length>0||Array.isArray(p.exceptions)&&p.exceptions.length>0){
    // No names, paths, exception CIDRs/hosts or raw strings in recommendations.
    result.push(suggestion('reviewDirect',policyFact('exceptions','configured'),'openSettings'));
  }
  const retention=normalizeHistoryRetention(s.historyRetention);
  if(retention.state==='active'&&retention.days>7)
    result.push(suggestion('shorterRetention',local('retention',retention.days),'setHistoryRetention','historyRemoval',{days:7}));
  // An absent sidecar is NOT evidence that the legacy logDays field is enforced.
  // Expiry remains off on upgrade. Only offer a choice, not a purported cleanup.
  if(retention.state==='off')
    result.push(suggestion('reviewRetention',local('retentionConfigured','off'),'openSettings'));
  return freeze(result);
}

function immutable(value) {
  if(value&&typeof value==='object'){
    for(const child of Object.values(value))immutable(child);
    freeze(value);
  }
  return value;
}
function sameSuggestion(a,b){
  return a.id===b.id&&a.action===b.action&&a.risk===b.risk&&a.canReview===b.canReview&&
    JSON.stringify(a.evidence)===JSON.stringify(b.evidence)&&JSON.stringify(a.proposed)===JSON.stringify(b.proposed);
}
export function planPrivacyRecommendation(snapshot,id,options={}) {
  if(!exactScope(snapshot,options.elapsedMs))return null;
  const item=privacyRecommendations(snapshot,options).find(r=>r.id===id&&r.canReview);
  if(!item)return null;
  // A review's content is frozen and contains only generic evidence. The exact
  // full policy baseline stays private, used exclusively by the revalidation
  // gate and existing reviewed policy-save path.
  const plan=freeze({...item});
  try {
    const created=options.nowMs??reviewClock();
    if(!Number.isFinite(created)||created<0)return null;
    const retentionPlan=item.action==='setHistoryRetention'?planHistoryRetention(snapshot,item.proposed.days,options):null;
    if(item.action==='setHistoryRetention'&&!retentionPlan)return null;
    plans.set(plan,{created,pipe:snapshot.pipe,baseline:immutable(structuredClone(snapshot.policy)),retentionPlan});
  }
  catch{return null;}
  return plan;
}

export function revalidatePrivacyPlan(plan,currentSnapshot,options={}) {
  const bound=plans.get(plan);
  if(!bound||!reviewCurrent(bound.created,options.nowMs??reviewClock())||!exactScope(currentSnapshot,options.elapsedMs)||currentSnapshot.pipe!==bound.pipe||
    !samePolicy(currentSnapshot.policy,bound.baseline))return null;
  const now=privacyRecommendations(currentSnapshot,options).find(r=>r.id===plan.id&&r.canReview);
  if(!now||!sameSuggestion(plan,now))return null;
  // Navigation never runs a check. A later explicit user click on Check is
  // a separate action; a local suggestion does not authorize network traffic.
  if(['openCheck','openSafety','openConnections','openSettings'].includes(plan.action))return freeze({action:plan.action});
  if(plan.id==='enableAlerts'&&plan.action==='enableAlerts'&&currentSnapshot.prefs?.notify===false)
    return freeze({action:'enableAlerts',patch:freeze({notify:true})});
  if(plan.action==='setHistoryRetention'&&plan.id==='shorterRetention'){
    const request=revalidateHistoryRetention(bound.retentionPlan,currentSnapshot,options);
    return request?freeze({action:'setHistoryRetention',request,retentionPlan:bound.retentionPlan}):null;
  }
  return null;
}
