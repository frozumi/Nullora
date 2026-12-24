// A guide relates validated observations to a current local snapshot. It never
// executes a command or treats a successful probe as proof of all traffic.
import { diagnosticContext } from './diagnostic-results.js';
import { FRESH_CHECK_S, isProtected, ruleEvidence, verdict } from './verdict.js';

const SERVICE_REQUIRED=['service','rights','tunnel','route','internet','rules','integrity','state'];
const LOCAL_REQUIRED=['windows','bfe','vpnClients','localTunnel'];
export const DIAGNOSTIC_ROW_IDS=Object.freeze([...LOCAL_REQUIRED,'systemProxy','happ',...SERVICE_REQUIRED,'scope','bubbles','coverage','processCoverage','vpnServers']);
const ROW_IDS=new Set(DIAGNOSTIC_ROW_IDS);
const REPORT_KINDS=new Set(['local','incomplete','dry','problems','notes','good']);
const PROBE_REASONS=new Set(['dns','route','tunnel','connection','response','timeout','target']);
const UNKNOWN_REASONS=new Set(['missing','invalid','dry','disabled','rulesUnverified','routeUnconfirmed','noneLocalTunnel','emptyBubbles','unknown']);
const STATE_REASONS={BREACH:'breach',LOCKDOWN:'quarantine',PAUSED:'paused',PORTAL:'paused',DOWN:'down',OFF:'down',SETUP:'setup',CHECKING:'checking',STALE:'recovering',NOCTRL:'unknown'};
const TRANSIENT=new Set(['checking','recovering','unknown']);
export const DIAGNOSTIC_REASON_IDS=Object.freeze([...PROBE_REASONS,...UNKNOWN_REASONS,'failed','accessDenied','offline','pending','stale','configurationChanged','modeMismatch','ongoingUnconfirmed','cachedProbeFailed','cachedProbeUnconfirmed','breach','quarantine','paused','down','setup','checking','recovering','released','error']);
const record=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const mode=value=>value==='bubble'||value==='whole';
const count=value=>Number.isSafeInteger(value)&&value>=0;
const text=value=>typeof value==='string'&&value.length>0;

// The exact canonical configuration and strict evidence context are held only
// inside this module; neither is serialized into an attempt or a shared report.
const contexts=new WeakMap();
function canonical(value,depth=0){
  if(depth>32)throw new Error('invalid configuration');
  if(Array.isArray(value))return value.map(item=>canonical(item,depth+1));
  if(record(value))return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key],depth+1)]));
  return value;
}
function configuration(snapshot={}){
  const {status:s,policy:p,pipe}=snapshot||{};
  if(!record(s)||!record(p)||!mode(s.mode)||p.mode!==s.mode||!text(s.version)||s.version.length>64||
    !text(pipe)||pipe.length>64||typeof s.dryRun!=='boolean'||typeof s.checksEnabled!=='boolean'||
    !Array.isArray(p.checkTargets)||p.checkTargets.length>5||!p.checkTargets.every(t=>text(t)&&t.length<=260))return null;
  try {return JSON.stringify(canonical({version:s.version,pipe,mode:s.mode,dryRun:s.dryRun,checksEnabled:s.checksEnabled,policy:p}));}
  catch{return null;}
}
// A local convenience fingerprint exposes no paths, URLs, names or raw policy.
// This digest is not a security primitive; comparison itself uses exact private
// canonical equality rather than relying on a hash with potential collisions.
export function diagnosticConfigKey(snapshot){
  const raw=configuration(snapshot);if(raw===null)return null;
  let a=2166136261,b=0x9e3779b9;
  for(let i=0;i<raw.length;i++){const c=raw.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,2246822507);}
  return `diag-v1-${(a>>>0).toString(16).padStart(8,'0')}${(b>>>0).toString(16).padStart(8,'0')}`;
}
function strictContext(snapshot){try{return diagnosticContext(snapshot||{});}catch{return null;}}
function scopeSettled(snapshot){
  const {status:s,policy:p}=snapshot||{};
  return snapshot?.offline!==true&&snapshot?.forbidden!==true&&snapshot?.policyPending!==true&&snapshot?.policyFresh===true&&
    !s?.busy&&mode(s?.mode)&&p?.mode===s.mode;
}
const stateReason=(state)=>Object.hasOwn(STATE_REASONS,state)?STATE_REASONS[state]:'unknown';
function normalized(row){
  if(!record(row)||!ROW_IDS.has(row.id))return null;
  const id=row.id;
  if(![true,false,null].includes(row.ok))return {id,outcome:'unknown',reason:'invalid'};
  if(UNKNOWN_REASONS.has(row.reason))return {id,outcome:'unknown',reason:row.reason};
  if(row.ok===true)return {id,outcome:'ok',reason:null};
  if(row.ok===null)return {id,outcome:'unknown',reason:'unknown'};
  if(id==='service'&&row.denied===true)return {id,outcome:'bad',reason:'accessDenied'};
  if(id==='state'){
    const reason=stateReason(row.value);
    return {id,outcome:TRANSIENT.has(reason)?'unknown':'bad',reason};
  }
  const reason=(id==='route'||id==='internet')&&PROBE_REASONS.has(row.reason)?row.reason:'failed';
  return {id,outcome:'bad',reason};
}
function requiredRows(snapshot){
  const s=snapshot?.status,p=snapshot?.policy;
  const ids=[...LOCAL_REQUIRED,...SERVICE_REQUIRED];
  if(s?.mode==='whole')ids.push('scope');
  else if(s?.mode==='bubble'){
    ids.push('bubbles');
    const enabled=Array.isArray(p?.bubbles)?p.bubbles.filter(b=>b?.enabled):[];
    if(s.dryRun!==true&&snapshot?.pipe!=='nullora-dry'&&enabled.some(b=>Array.isArray(b.apps)&&b.apps.length>0))ids.push('coverage','processCoverage');
    if(enabled.some(b=>b.vpnServer)||Object.keys(s?.bubbleServers||{}).length)ids.push('vpnServers');
  }
  return ids;
}
export function diagnosticAttempt(report,snapshot={},checkedAt=Date.now()){
  const byId=new Map();let malformed=0,invalidRows=0;
  const source=Array.isArray(report?.items)?report.items:[];
  if(!Array.isArray(report?.items)||source.length>64)malformed++;
  for(const item of source.slice(0,64)){
    const row=normalized(item);
    if(!row){malformed++;continue;}
    if(byId.has(row.id)){byId.set(row.id,{id:row.id,outcome:'unknown',reason:'invalid'});malformed++;}
    else{byId.set(row.id,row);if(row.reason==='invalid')invalidRows++;}
  }
  const rows=[...byId.values()].map(Object.freeze);
  const invalid=Math.max(count(report?.invalid)?report.invalid:1,invalidRows)+malformed;
  const kind=REPORT_KINDS.has(report?.kind)?report.kind:'incomplete';
  const dry=report?.dry===true||snapshot?.status?.dryRun===true||snapshot?.pipe==='nullora-dry';
  const missingRequired=kind!=='local'&&requiredRows(snapshot).some(id=>!byId.has(id)||['invalid','missing'].includes(byId.get(id).reason));
  const time=Number.isSafeInteger(checkedAt)&&checkedAt>0?checkedAt:0;
  const incomplete=report?.incomplete!==false||invalid>0||missingRequired||!time;
  const exact=configuration(snapshot),ctx=strictContext(snapshot);
  const config=scopeSettled(snapshot)?exact:null;
  const complete=kind==='good'&&!incomplete&&!dry&&Boolean(config)&&Boolean(ctx)&&rows.length>0&&rows.every(row=>row.outcome==='ok');
  const attempt=Object.freeze({checkedAt:time,kind:kind==='good'&&!complete?'incomplete':kind,incomplete:incomplete||(kind==='good'&&!complete),dry,invalid,rows:Object.freeze(rows),complete});
  contexts.set(attempt,{config,ctx});return attempt;
}
const finding=(id,reason,kind)=>({id,reason,kind});
const rank=id=>['service','state','integrity','rules','rights','bfe','windows','tunnel','route','internet','vpnServers','coverage','processCoverage','scope','bubbles','systemProxy','localTunnel','vpnClients','happ','snapshot'].indexOf(id);
const nextAction=primary=>{
  if(!primary)return null;
  const {id,reason,kind}=primary;
  if(reason==='accessDenied')return {kind:'navigate',page:'safety'};
  if(reason==='disabled'||reason==='target')return {kind:'navigate',page:'settings',params:{section:'connection'}};
  if(id==='snapshot'||kind==='unknown'&&['missing','invalid','unknown','dry','routeUnconfirmed'].includes(reason))return {kind:'recheck'};
  if(id==='state')return {kind:'navigate',page:'home'};
  if(['rules','integrity'].includes(id))return {kind:'navigate',page:'history',params:{filter:'issues'}};
  if(['coverage','processCoverage','bubbles','vpnServers','scope'].includes(id))return {kind:'navigate',page:id==='scope'?'home':'bubbles'};
  if(['service','rights','windows','bfe'].includes(id))return {kind:'navigate',page:'safety'};
  if(['tunnel','route','internet','localTunnel','vpnClients','systemProxy','happ'].includes(id))return {kind:'navigate',page:'help',params:{category:'drop'}};
  return {kind:'recheck'};
};
function freshProbe(attempt){
  const map=new Map(attempt.rows.map(row=>[row.id,row.outcome]));
  return map.get('route')==='bad'||map.get('internet')==='bad'?'bad':
    map.get('route')==='ok'&&map.get('internet')==='ok'?'ok':'unknown';
}
function probeEvidence(snapshot){
  const s=snapshot?.status,check=s?.lastCheck;
  if(s?.checksEnabled!==true||!Array.isArray(snapshot?.policy?.checkTargets)||snapshot.policy.checkTargets.length===0)return 'unknown';
  if(check?.ok===false||check?.viaTunnel===false)return 'bad';
  return check?.ok===true&&check?.viaTunnel===true&&Number.isFinite(check.agoS)&&check.agoS>=0&&check.agoS<=FRESH_CHECK_S?'ok':'unknown';
}
export function diagnosticGuide(attempt,snapshot={},options={}){
  const meta=contexts.get(attempt),rows=meta?attempt.rows:[];
  const findings=[];
  const add=(id,reason,kind)=>{if(!findings.some(x=>x.id===id&&x.reason===reason))findings.push(finding(id,reason,kind));};
  for(const row of rows)if(row.outcome!=='ok')add(row.id,row.reason||'unknown',row.outcome==='bad'?'bad':'unknown');
  if(attempt?.invalid&&!findings.some(x=>x.reason==='invalid'))add('snapshot','invalid','unknown');
  const exact=configuration(snapshot),ctx=strictContext(snapshot);
  const current=options.current!==false&&Boolean(meta?.ctx)&&meta.ctx===ctx&&(!meta.config||meta.config===exact);
  const s=snapshot?.status;
  const dry=Boolean(attempt?.dry||s?.dryRun===true||snapshot?.pipe==='nullora-dry');
  let incomplete=Boolean(!meta||attempt.incomplete);
  let disagreement=null;
  if(!current){
    const primary=finding('snapshot',meta?.config&&exact&&meta.config!==exact?'configurationChanged':'stale','unknown');
    return {kind:'unknown',primary,findings:[primary,...findings],incomplete:true,dry,disagreement,action:{kind:'recheck'},current:false};
  }
  if(snapshot?.forbidden===true){add('service','accessDenied','bad');incomplete=true;}
  else if(snapshot?.offline===true){add('service','offline','bad');incomplete=true;}
  else if(!s){add('snapshot','missing','unknown');incomplete=true;}
  else {
    if(dry)add('snapshot','dry','unknown');
    if(!mode(s.mode)||snapshot?.policy?.mode!==s.mode){add('snapshot','modeMismatch','unknown');incomplete=true;}
    if(snapshot?.policyPending===true||snapshot?.policyFresh!==true||s.busy){add('snapshot','pending','unknown');incomplete=true;}
    if(s.state!=='OK'&&!dry){
      const reason=s.state==='SETUP'?(s.setupReason==='released'?'released':s.setupReason==='noAdmin'||s.lastFailure?'error':'setup'):stateReason(s.state);
      add('state',reason,TRANSIENT.has(reason)?'unknown':'bad');
    }
    if(!dry&&s.canary?.leaked===true)add('integrity','breach','bad');
    if(!dry&&s.lastFailure)add('rules','error','bad');
    if(!dry&&s.rules?.set==='off')add('rules','failed','bad');
    const fresh=freshProbe(attempt),ongoing=probeEvidence(snapshot);
    const cachedExplicitOk=s.lastCheck?.ok===true&&s.lastCheck?.viaTunnel===true;
    if(fresh==='bad'&&cachedExplicitOk)disagreement='freshFailedCachedOk';
    if(fresh==='ok'&&ongoing==='bad'){
      disagreement='freshOkCachedFailed';add('snapshot','cachedProbeFailed','unknown');
    } else if(fresh==='ok'&&ongoing==='unknown')add('snapshot','cachedProbeUnconfirmed','unknown');
    else if(fresh==='unknown'&&ongoing==='bad')add('snapshot','cachedProbeFailed','unknown');
    if(!dry&&s.checksEnabled===false)add('snapshot','disabled','unknown');
    if(!dry&&ruleEvidence(s).state!=='ok'&&!findings.some(x=>x.id==='rules'))add('rules','rulesUnverified','unknown');
  }
  let ongoingConfirmed=false;
  if(!dry&&scopeSettled(snapshot)&&probeEvidence(snapshot)==='ok'&&s?.state==='OK'&&exact&&meta.config===exact){
    try{ongoingConfirmed=isProtected(verdict(snapshot));}catch{/* do not assume ongoing agreement */}
  }
  if(!findings.length&&(!attempt.complete||!ongoingConfirmed))add('snapshot','ongoingUnconfirmed','unknown');
  const priority=x=>x.reason==='accessDenied'? -4 : ['breach','quarantine','paused'].includes(x.reason)? -3 :
    ['integrity','rules','service','rights','bfe','windows'].includes(x.id)? rank(x.id) :
    ['route','internet'].includes(x.id)&&PROBE_REASONS.has(x.reason)? 6 : rank(x.id)+10;
  const bad=findings.filter(x=>x.kind==='bad').sort((a,b)=>priority(a)-priority(b));
  // Fresh failed observations take precedence over a stale cached OK, while
  // explicit access/breach/lockdown observations still remain visible.
  const unknown=findings.filter(x=>x.kind==='unknown');
  const priorityUnknown=unknown.find(x=>x.reason==='cachedProbeFailed')||unknown.find(x=>x.id==='snapshot')||unknown[0];
  const primary=bad[0]||priorityUnknown||null;
  const kind=bad.length?'blocked':!primary&&attempt.complete&&ongoingConfirmed?'confirmed':'unknown';
  return {kind,primary,findings,incomplete,dry,disagreement,action:nextAction(primary),current:true};
}
const notComparable=(kind,reason)=>({kind,reason,changes:[],common:0,improved:0,regressed:0,unconfirmed:0,restored:false});
export function compareDiagnosticAttempts(previous,currentAttempt,snapshot={},options={}){
  if(!previous||!currentAttempt)return notComparable('unavailable','noPrevious');
  const a=contexts.get(previous),b=contexts.get(currentAttempt);
  if(!a?.config||!b?.config)return notComparable('incomparable','configurationUnknown');
  if(a.config!==b.config)return notComparable('incomparable','configurationChanged');
  if(!previous.checkedAt||currentAttempt.checkedAt<=previous.checkedAt)return notComparable('incomparable','notNewer');
  const before=new Map(previous.rows.map(row=>[row.id,row]));
  const changes=[];let common=0,improved=0,regressed=0,unconfirmed=0;
  for(const after of currentAttempt.rows){
    const old=before.get(after.id);
    if(!old||['invalid','missing'].includes(old.reason)||['invalid','missing'].includes(after.reason)||
      old.outcome==='unknown'&&after.outcome==='unknown')continue;
    common++;
    if(old.outcome===after.outcome)continue;
    changes.push({id:after.id,before:old.outcome,after:after.outcome});
    if(old.outcome==='bad'&&after.outcome==='ok')improved++;
    else if(old.outcome==='ok'&&after.outcome==='bad')regressed++;
    else if(old.outcome==='unknown'||after.outcome==='unknown')unconfirmed++;
  }
  if(!common)return notComparable('incomparable','noCommonRows');
  const guide=diagnosticGuide(currentAttempt,snapshot,options);
  const restored=improved>0&&regressed===0&&currentAttempt.complete&&guide.current&&guide.kind==='confirmed';
  return {kind:'comparable',changes,common,improved,regressed,unconfirmed,restored};
}