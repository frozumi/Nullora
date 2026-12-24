import { getLang, t } from './i18n.js';

// Optional report chapters are a second privacy boundary. Treat all caller
// values as untrusted, even when they came from the local diagnostic model.
const ROW_IDS = ['windows','bfe','service','rights','vpnClients','happ','systemProxy','tunnel','localTunnel','route','internet','scope','rules','integrity','bubbles','coverage','processCoverage','vpnServers','state'];
const ROW_SET = new Set(ROW_IDS);
const OUTCOMES = new Set(['ok','bad','unknown']);
const KINDS = new Set(['local','incomplete','dry','problems','notes','good']);
const REASONS = new Set(['dns','route','tunnel','connection','response','timeout','target','missing','invalid','dry','disabled','rulesUnverified','routeUnconfirmed','noneLocalTunnel','emptyBubbles']);
const INCIDENT_KINDS = new Set(['down','stale','breach']);
const INCIDENT_STATES = new Set(['OK','DOWN','OFF','PAUSED','PORTAL','CHECKING','SETUP','STALE','BREACH','LOCKDOWN','NOCTRL']);
const INCIDENT_STATUSES = new Set(['recovered','interrupted','incomplete','open']);
const END_REASONS = new Set(['ok','pause','portal','release','off','setup','controller','start','stop','clear','boundary']);
const EVENT_MAP = new Map([
  ['transition','state'], ['checkFailed','vpn'], ['checkRequested','vpn'], ['diagnoseRequested','vpn'],
  ['rulesUpdated','rules'], ['rulesUpdating','rules'], ['rulesRetry','rules'], ['rulesFailed','rules'],
  ['freeze','apps'], ['thaw','apps'], ['thawFailed','apps'], ['close','apps'], ['closeFailed','apps'],
  ['canaryMismatch','rules'], ['tunnelGone','vpn'], ['tunnelChanged','vpn'], ['happExited','vpn'],
  ['autoQuarantine','recovery'], ['machineRulesApplied','rules'], ['machineRulesReverted','rules'],
  ['machineRulesSaved','rules'], ['machineBreachRestored','rules'], ['effectFailed','recovery'], ['boundary','service'],
]);

const own = (value,key) => Boolean(value) && typeof value === 'object' && Object.hasOwn(value,key);
const object = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const count = value => Number.isSafeInteger(value) && value >= 0 && value <= 0xffffffff;
const translateKey = key => t(key);
const outcomeKey = outcome => outcome === 'ok' ? 'report.result.pass' : outcome === 'bad' ? 'report.result.fail' : 'report.result.unknown';
const safeTime = (value, now) => Number.isFinite(value) && value > 0 && value <= now && Number.isFinite(new Date(value).getTime()) ? value : null;

function safeAttempt(value, fallbackAt, now) {
  if (!object(value) || !Array.isArray(value.rows)) return null;
  const rows = new Map();
  for (const row of value.rows.slice(0,64)) {
    if (!object(row) || !ROW_SET.has(row.id)) continue;
    const boolOutcome = row.ok===true?'ok':row.ok===false?'bad':row.ok===null?'unknown':null;
    const outcome = OUTCOMES.has(row.outcome) ? (boolOutcome && boolOutcome!==row.outcome?'unknown':row.outcome) : (boolOutcome||'unknown');
    const reason = REASONS.has(row.reason) ? row.reason : null;
    rows.set(row.id, rows.has(row.id) ? {id:row.id,outcome:'unknown',reason:'invalid'} : {id:row.id,outcome,reason});
  }
  if (!rows.size) return null;
  const checkedAt = safeTime(value.checkedAt ?? fallbackAt,now);
  const ordered=ROW_IDS.filter(id=>rows.has(id)).map(id=>rows.get(id));
  const dry=value.dry===true || value.kind==='dry';
  const incomplete=value.incomplete!==false || checkedAt===null ||
    (value.kind==='good' && (value.complete!==true || ordered.some(row=>row.outcome!=='ok')));
  const kind=value.kind==='local'?'local':dry?'dry':incomplete?'incomplete':KINDS.has(value.kind)?value.kind:'incomplete';
  return {checkedAt,kind,dry,incomplete,rows:ordered};
}

function safeComparison(value, before, after) {
  if (!object(value) || value.kind !== 'comparable' || !before || !after || !Array.isArray(value.changes)) return null;
  const prior = new Map(before.rows.map(row=>[row.id,row.outcome]));
  const next = new Map(after.rows.map(row=>[row.id,row.outcome]));
  const changes = new Map();
  for (const row of value.changes.slice(0,64)) {
    if (!object(row) || !ROW_SET.has(row.id) || !OUTCOMES.has(row.before) || !OUTCOMES.has(row.after) ||
        row.before === row.after || prior.get(row.id)!==row.before || next.get(row.id)!==row.after) continue;
    changes.set(row.id,{id:row.id,before:row.before,after:row.after});
  }
  return ROW_IDS.filter(id=>changes.has(id)).map(id=>changes.get(id));
}

function safeIncident(value, now) {
  if (!object(value) || !INCIDENT_KINDS.has(value.kind) || !Array.isArray(value.events)) return null;
  const startAt=safeTime(value.startAt,now), endAt=safeTime(value.endAt,now);
  const startRecorded=value.startRecorded===true;
  const endRecorded=value.endRecorded===true;
  const clockUncertain=value.clockUncertain===true || (startRecorded && startAt===null) ||
    (endRecorded && endAt===null) || (startAt!==null && endAt!==null && endAt<startAt);
  let status=INCIDENT_STATUSES.has(value.status)?value.status:'incomplete';
  if (!startRecorded || (status==='recovered' && !endRecorded)) status='incomplete';
  if (status==='recovered' && (value.endReason!=='ok' || !value.events.some(row=>object(row) && row.kind==='transition' && row.to==='OK'))) status='incomplete';
  const durationMs = status==='recovered' && !clockUncertain && startAt!==null && endAt!==null &&
    endAt>=startAt && value.durationMs===endAt-startAt ? value.durationMs : null;
  const events=[];
  for (const row of value.events.slice(0,500)) {
    if (!object(row) || !EVENT_MAP.has(row.kind)) continue;
    const event={at:safeTime(row.t,now),type:row.kind,kind:EVENT_MAP.get(row.kind)};
    if (row.kind==='transition' && INCIDENT_STATES.has(row.from) && INCIDENT_STATES.has(row.to)) {
      event.from=row.from; event.to=row.to;
    }
    if (['freeze','thaw','thawFailed','close','closeFailed'].includes(row.kind) && count(row.count)) {
      event.count=row.count;
      if (count(row.total) && row.total>=row.count) event.total=row.total;
    }
    if (row.kind==='rulesUpdated' && count(row.filters) && count(row.programs) &&
        ['Normal','Lockdown','Portal','Off'].includes(row.set)) {
      event.filters=row.filters;event.programs=row.programs;event.set=row.set;
    }
    if (row.kind==='boundary' && END_REASONS.has(row.reason)) event.boundary=row.reason;
    if (row.dry===true) event.dry=true;
    events.push(event);
  }
  // The model supplies recorded order; preserving it matters if the clock
  // moved backward or a timestamp is unavailable. Never invent boundaries.
  return {kind:value.kind,startAt,endAt,startRecorded,endRecorded,clockUncertain,status,durationMs,endReason:END_REASONS.has(value.endReason)?value.endReason:null,events};
}

export function sanitizeReportContext(input,now=Date.now()) {
  const requestDiagnostic=own(input,'diagnostic'), requestIncident=own(input,'incident');
  const diagnostic=requestDiagnostic?safeAttempt(input.diagnostic,input.diagnosticAt,now):null;
  const previous=own(input,'previousDiagnostic')?safeAttempt(input.previousDiagnostic,null,now):null;
  const comparison=own(input,'comparison')?safeComparison(input.comparison,previous,diagnostic):null;
  return {requestDiagnostic,requestIncident,diagnostic,previous,comparison,
    incident:requestIncident?safeIncident(input.incident,now):null};
}

function time(value,formatter) {
  return value===null?t('report.incidentUnknown'):formatter.format(value);
}
function rowText(row) {
  const base=translateKey('ck.'+row.id)+'  '+t(outcomeKey(row.outcome));
  const key=row.reason?'report.reason.'+row.reason:null;
  return key&&t(key)!==key?base+' / '+t(key):base;
}
function attemptLines(attempt,title,formatter,full) {
  if (!attempt) return [t(title),t('report.unavailable')];
  const lines=[t(title),t('report.diagnosticAt')+'  '+time(attempt.checkedAt,formatter)];
  const kindKey='report.diagnosticKind.'+attempt.kind;
  if (t(kindKey)!==kindKey) lines.push(t(kindKey));
  const counts={ok:0,bad:0,unknown:0};
  for (const row of attempt.rows) counts[row.outcome]++;
  lines.push(t('report.diagnosticSummary',counts));
  let rows=attempt.rows;
  if (!full && rows.length>6) {
    const priority=[...rows.filter(row=>row.outcome!=='ok'),...rows.filter(row=>['service','tunnel','route','internet','rules','state'].includes(row.id) && row.outcome==='ok'),...rows.filter(row=>row.outcome==='ok')];
    const chosen=new Set();
    for (const row of priority) { chosen.add(row.id);if(chosen.size===6)break; }
    rows=rows.filter(row=>chosen.has(row.id));
  }
  lines.push(...rows.map(rowText));
  if (rows.length<attempt.rows.length) lines.push(t('report.moreRecorded',{n:attempt.rows.length-rows.length}));
  return lines;
}
function incidentLines(incident,formatter,full) {
  if (!incident) return [t('report.incident'),t('report.unavailable')];
  const statusKey='incident.status.'+incident.status;
  const lines=[t('report.incident'),t('report.incidentScope'),
    t('report.incidentStart')+'  '+(incident.startAt===null&&incident.startRecorded?t('report.clockUncertain'):time(incident.startAt,formatter)),
    t('report.incidentEnd')+'  '+(incident.endAt===null&&incident.endRecorded?t('report.clockUncertain'):time(incident.endAt,formatter))];
  if (t(statusKey)!==statusKey) lines.push(t('report.incidentState')+'  '+t(statusKey));
  if (incident.durationMs!==null) {
    // Measured interval in seconds between recorded boundaries, never elapsed
    // duration for an open or incomplete timeline.
    lines.push(t('report.incidentDuration')+'  '+t('report.incidentDurationSeconds',{n:Math.floor(incident.durationMs/1000)}));
  }
  lines.push(t('report.incidentTimeline'),t('report.incidentEventCount',{n:incident.events.length}));
  const events=!full&&incident.events.length>6
    ? [...incident.events.slice(0,3),null,...incident.events.slice(-3)]
    : incident.events;
  for (const event of events) {
    if (event===null) { lines.push(t('report.moreRecorded',{n:incident.events.length-6}));continue; }
    const key='incident.event.'+event.type;
    const fallback=translateKey('report.event.'+event.kind);
    let label=fallback;
    if (event.from && event.to) {
      label=t('incident.transition',{from:event.from,to:event.to});
    } else if (event.boundary && translateKey('incident.boundary.'+event.boundary)!=='incident.boundary.'+event.boundary) {
      label=translateKey('incident.boundary.'+event.boundary);
    } else if (event.type==='rulesUpdated' && event.set) {
      label=t(key,{set:translateKey('incident.rules.'+event.set),filters:event.filters,programs:event.programs});
    } else if (event.type==='freeze' && event.count!==undefined && event.total!==undefined) {
      label=t(key,{count:event.count,total:event.total});
    } else if (['thaw','close'].includes(event.type) && event.count!==undefined) {
      label=t(key,{count:event.count});
    } else if (t(key)!==key && !t(key).includes('{')) {
      label=t(key);
    }
    if (label===key || label.includes('{')) label=fallback;
    if (event.dry) label=t('incident.testEvent',{text:label});
    const line=(event.at===null?t('report.clockUncertain'):formatter.format(event.at))+'  '+label;
    lines.push(line);
  }
  if (!incident.events.length) lines.push(t('report.empty'));
  return lines;
}

export function reportContextLines(context,now=Date.now(),full=true) {
  const formatter=new Intl.DateTimeFormat(getLang(),{dateStyle:'short',timeStyle:'medium'});
  const data=sanitizeReportContext(context,now);
  const lines=[];
  if (data.requestDiagnostic) {
    lines.push('',t('report.diagnosticStored'),...attemptLines(data.diagnostic,'report.diagnostic',formatter,full));
    if (data.previous) lines.push('',...attemptLines(data.previous,'report.previousDiagnostic',formatter,full));
    if (data.comparison?.length) {
      lines.push('',t('report.comparison'));
      const changes=full?data.comparison:data.comparison.slice(0,6);
      for (const row of changes) lines.push(translateKey('ck.'+row.id)+'  '+t(outcomeKey(row.before))+' → '+t(outcomeKey(row.after)));
      if (changes.length<data.comparison.length) lines.push(t('report.moreRecorded',{n:data.comparison.length-changes.length}));
    }
  }
  if (data.requestIncident) lines.push('',...incidentLines(data.incident,formatter,full));
  return {lines,selectedIncident:data.requestIncident,selectedContext:data.requestDiagnostic||data.requestIncident};
}
