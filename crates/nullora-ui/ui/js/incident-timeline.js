// Build bounded, factual incidents from journal records in service ID order.
// A state transition is evidence; a nearby error or command is not its cause.
const KEEP = 500;
const STATES = {Ok:'OK', Down:'DOWN', Off:'OFF', Paused:'PAUSED', Portal:'PORTAL', Checking:'CHECKING',
  Setup:'SETUP', Stale:'STALE', Breach:'BREACH', Lockdown:'LOCKDOWN', NoCtrl:'NOCTRL'};
const INCIDENT = new Set(['DOWN','STALE','BREACH']);
const CONTINUATION = new Set([...INCIDENT,'CHECKING','LOCKDOWN']);
const STATE_BOUNDARY = {OFF:'off', PAUSED:'pause', PORTAL:'portal', SETUP:'setup', NOCTRL:'controller'};
const DRY_TAG=' (dry-run: nothing applied)';
const timestamp = t => Number.isSafeInteger(t) && t>0 && Number.isFinite(new Date(t).getTime()) ? t : null;
const validId = id => Number.isSafeInteger(id) && id>0;
const safeCount = value => /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value)<=10_000_000 ? Number(value) : null;
const countMatch = m => m && m.slice(1).every(v=>safeCount(v)!==null);

function transition(row) {
  const m=typeof row.text==='string' && row.text.match(/^(\w+) \u2192 (\w+)$/u);
  if (!m || !Object.hasOwn(STATES,m[1]) || !Object.hasOwn(STATES,m[2]) || m[1]===m[2]) return null;
  return {from:STATES[m[1]],to:STATES[m[2]]};
}
function boundary(row) {
  if (row.code==='start' || row.code==='stop' || row.code==='clear') return row.code;
  if (row.code!=='command' || typeof row.text!=='string') return null;
  if (/^Pause \{ minutes: (?:None|Some\(\d+\)) \}$/.test(row.text)) return 'pause';
  if (row.text==='Portal') return 'portal';
  if (row.text==='Release') return 'release';
  if (row.text==='HappTurnedOff') return 'off';
  if (row.text==='ClearLog') return 'clear';
  return null;
}
function normalizeEffect(row) {
  const code=row.code;
  if (typeof row.text!=='string') return null;
  const text=row.text.endsWith(DRY_TAG) ? row.text.slice(0,-DRY_TAG.length) : row.text;
  if (code==='check' && text.startsWith('check failed:')) return {kind:'checkFailed'};
  if (code==='check.manual' && text==='manual check requested') return {kind:'checkRequested'};
  if (code==='diagnose' && text==='full check requested') return {kind:'diagnoseRequested'};
  if (code==='rules') {
    const m=text.match(/^rules (Normal|Lockdown|Portal|Off): (\d+) filters for (\d+) programs$/);
    if (m && safeCount(m[2])!==null && safeCount(m[3])!==null) return {kind:'rulesUpdated',set:m[1],filters:Number(m[2]),programs:Number(m[3])};
    if (text==='updating rules: retry after a failed update') return {kind:'rulesRetry'};
    if (text.startsWith('updating rules: ')) return {kind:'rulesUpdating'};
    if (row.level==='warn' || row.level==='alarm') return {kind:'rulesFailed'};
  }
  if (code==='bubble.freeze') {
    const m=text.match(/^froze (\d+) of (\d+) programs$/);
    if (countMatch(m) && Number(m[1])<=Number(m[2])) return {kind:'freeze',count:Number(m[1]),total:Number(m[2])};
  }
  if (code==='bubble.thaw' || code==='bubble.kill') {
    const m=text.match(code==='bubble.thaw'?/^thawed (\d+) programs$/:/^closed (\d+) programs$/);
    if (countMatch(m)) return {kind:code==='bubble.thaw'?'thaw':'close',count:Number(m[1])};
  }
  if (code==='bubble.thaw-failed' || code==='bubble.kill-failed') {
    const m=text.match(/^could not (?:resume|close) (\d+) programs$/);
    return {kind:code==='bubble.thaw-failed'?'thawFailed':'closeFailed',...(countMatch(m)?{count:Number(m[1])}:{})};
  }
  if (code==='canary' && text==='Active Nullora filters differ from the installed set') return {kind:'canaryMismatch'};
  if (code==='tunnel' && text.startsWith('tunnel adapter ')) return {kind:text.endsWith(' is gone')?'tunnelGone':'tunnelChanged'};
  if (code==='happ' && text==='Happ / Xray process ended') return {kind:'happExited'};
  if (code==='effect.failed') return {kind:'effectFailed'};
  if (code==='machine') {
    const kinds={AutoQuarantine:'autoQuarantine',RulesApplied:'machineRulesApplied',RulesReverted:'machineRulesReverted',
      RulesSavedForLater:'machineRulesSaved',BreachRestored:'machineBreachRestored'};
    if (Object.hasOwn(kinds,text)) return {kind:kinds[text]};
  }
  return null;
}

// The journal clear marker is an entry ID, NOT a wall-clock timestamp. The
// native journal's ID may also jump on service restart; a gap alone is not proof
// of an omitted boundary. Duplicates are ignored, conflicting duplicates fence.
function journalRows(log,clearedAt) {
  const clear=validId(clearedAt)?clearedAt:0;
  const rows=(Array.isArray(log)?log.slice(-KEEP):[]).filter(r=>r && validId(r.id) && r.id>clear).sort((a,b)=>a.id-b.id);
  const unique=[];
  for (const row of rows) {
    const prior=unique.at(-1);
    if (prior?.id===row.id) {
      if (prior.code!==row.code || prior.text!==row.text || prior.t!==row.t || prior.level!==row.level)
        unique[unique.length-1]={id:row.id,t:null,code:'state',text:'',level:'warn'};
    } else unique.push(row);
  }
  return unique;
}

export function buildIncidents(log,{clearedAt=0}={}) {
  const complete=[];
  let active=null;
  let tail=null;
  let sessionDry=false;
  let suppressOrphan=false;
  const fact=(row,record,forceDry=false)=>({id:row.id,t:timestamp(row.t),...record,
    ...(sessionDry || forceDry || (typeof row.text==='string' && row.text.endsWith(DRY_TAG))?{dry:true}:{})});
  function clock(incident,t) {
    if (t===null || incident.lastClock!==null && t<incident.lastClock) incident.clockUncertain=true;
    if (t!==null) incident.lastClock=t;
  }
  function append(incident,event) {
    incident.events.push(event);
    clock(incident,event.t);
    if (event.t!==null) {
      if (incident.rangeStartAt===null) incident.rangeStartAt=event.t;
      incident.rangeEndAt=event.t;
    }
  }
  function begin(row,change,startRecorded) {
    active={key:`incident-${row.id}`,kind:(startRecorded?change.to:change.from).toLowerCase(),
      startRecorded,endRecorded:false,startAt:startRecorded?timestamp(row.t):null,endAt:null,
      rangeStartAt:null,rangeEndAt:null,status:startRecorded?'open':'incomplete',durationMs:null,endReason:null,
      clockUncertain:false,events:[],lastClock:null,lastState:change.from};
  }
  function finish(reason,recorded,row) {
    active.endReason=reason;
    active.endRecorded=recorded;
    active.endAt=recorded?timestamp(row?.t):null;
    active.status=!active.startRecorded || reason==='boundary'?'incomplete':reason==='ok'?'recovered':'interrupted';
    if (active.status==='recovered' && !active.clockUncertain && active.startAt!==null && active.endAt!==null && active.endAt>=active.startAt)
      active.durationMs=active.endAt-active.startAt;
    complete.push(active);
    tail=reason==='ok'?active:null;
    active=null;
  }
  for (const row of journalRows(log,clearedAt)) {
    const breakReason=boundary(row);
    if (breakReason) {
      tail=null;
      if (active) {
        append(active,fact(row,{kind:'boundary',reason:breakReason},row.code==='start' && typeof row.text==='string' && row.text.includes('DRY-RUN')));
        finish(breakReason,true,row);
        suppressOrphan=!['start','stop','clear'].includes(breakReason);
      } else if (['start','stop','clear'].includes(breakReason)) suppressOrphan=false;
      if (breakReason==='start') sessionDry=typeof row.text==='string' && row.text.includes('DRY-RUN');
      else if (breakReason==='stop') sessionDry=false;
      continue;
    }
    if (row.code==='state') {
      tail=null;
      const change=transition(row);
      if (!change) {
        if (active) { append(active,fact(row,{kind:'boundary',reason:'boundary'}));finish('boundary',false,null); }
        suppressOrphan=false;
        continue;
      }
      if (active && active.lastState!==change.from) finish('boundary',false,null);
      if (!active) {
        if (INCIDENT.has(change.from)) {
          if (suppressOrphan && !INCIDENT.has(change.to)) { suppressOrphan=false;continue; }
          begin(row,change,false);
        } else if (INCIDENT.has(change.to)) begin(row,change,true);
      }
      suppressOrphan=false;
      if (!active) continue;
      append(active,fact(row,{kind:'transition',...change}));
      active.lastState=change.to;
      if (change.to==='OK') finish('ok',true,row);
      else if (Object.hasOwn(STATE_BOUNDARY,change.to)) finish(STATE_BOUNDARY[change.to],true,row);
      else if (!CONTINUATION.has(change.to)) finish('boundary',false,null);
      continue;
    }
    const effect=normalizeEffect(row);
    if (active) {
      if (effect) append(active,fact(row,effect));
      else clock(active,timestamp(row.t));
    } else if (tail && effect && ['thaw','thawFailed'].includes(effect.kind)) {
      // Native OK entry immediately records thaw results. Show these facts,
      // but never extend the recorded start-to-OK interval with them.
      append(tail,fact(row,effect));
      if (tail.clockUncertain) tail.durationMs=null;
    } else tail=null;
  }
  if (active) complete.push(active);
  return complete.map(({lastState,lastClock,...incident})=>incident);
}
