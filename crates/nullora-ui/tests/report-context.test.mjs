import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reportText } from '../ui/js/report-text.js';
import { sanitizeReportContext, reportContextLines } from '../ui/js/report-context.js';
import { buildIncidents } from '../ui/js/incident-timeline.js';
import { __dictionaries } from '../ui/js/i18n.js';

const now = Date.UTC(2026,0,1,1);
const time = now - 60_000;
const sensitive = 'Fixture Person C:\\secret\\private.exe https://example.invalid/x 198.51.100.77';
const snapshot = {
  status:{state:'OK',mode:'bubble',version:'1.8.0',tunnel:{alias:sensitive},
    rules:{set:'normal',filters:6,verified:false},lastCheck:{ok:true,viaTunnel:true,agoS:0,target:sensitive}},
  policy:{mode:'bubble',bubbles:[]}, offline:false, forbidden:false,
  log:[{id:99,t:now-1,code:'emergency.release',level:'alarm',text:sensitive}],
};

const attempt = (at,rows,kind='problems') => ({checkedAt:at,kind,complete:true,incomplete:false,dry:false,invalid:0,rows});
test('recorded checks reveal actual normalized row outcomes and only validated comparison changes',()=>{
  const before=attempt(time,[{id:'route',outcome:'bad',reason:'dns',value:sensitive},{id:'service',outcome:'ok',value:sensitive}]);
  const after=attempt(time+1000,[{id:'route',outcome:'ok',value:sensitive},{id:'service',outcome:'ok'},{id:'rules',outcome:'unknown',reason:'rulesUnverified',value:sensitive}], 'notes');
  const context={diagnostic:after,previousDiagnostic:before,comparison:{kind:'comparable',changes:[
    {id:'route',before:'bad',after:'ok'}, {id:'service',before:'bad',after:'ok'}, {id:sensitive,before:'bad',after:'ok'}
  ]}};
  const safe=sanitizeReportContext(context,now);
  assert.deepEqual(safe.comparison,[{id:'route',before:'bad',after:'ok'}]);
  for(const full of [false,true]) {
    const report=reportText(full,snapshot,now,context);
    assert.ok(report.includes('Recorded diagnostic check'));
    assert.ok(report.includes('Previous recorded check'));
    assert.ok(report.includes('Failed') && report.includes('Passed') && report.includes('Unconfirmed'));
    assert.ok(report.includes('DNS'));
    assert.ok(report.includes('Failed → Passed'));
    assert.ok(report.includes('Current snapshot'));
    for(const token of ['Fixture Person','private.exe','example.invalid','198.51.100.77'])assert.ok(!report.includes(token));
  }
});

test('missing/contradictory/duplicate rows never gain false positive or arbitrary translation keys',()=>{
  const context={diagnostic:{checkedAt:now+1000,kind:'good',rows:[
    {id:'rules',outcome:'ok',ok:false,value:sensitive},
    {id:'route',outcome:'ok'}, {id:'route',outcome:'bad'},
    {id:sensitive,outcome:'ok'}, {id:'service',outcome:'surprise',reason:sensitive}
  ]}};
  const safe=sanitizeReportContext(context,now).diagnostic;
  assert.equal(safe.kind,'incomplete');assert.equal(safe.checkedAt,null);assert.equal(safe.rows.length,3);
  assert.ok(safe.rows.every(row=>row.outcome==='unknown'));
  const output=reportText(true,snapshot,now,context);
  assert.ok(!output.includes(sensitive) && !output.includes('report.reason.'));
});

test('selected incident uses only its recorded chronology, with redacted labels and exact duration',()=>{
  const row=(id,code,text,dt=id*1000)=>({id,t:time+dt,code,text,level:'warn'});
  const data=[
    row(1,'state','Ok → Down'),row(2,'check','check failed: '+sensitive),
    row(3,'bubble.freeze','froze 2 of 3 programs'),row(4,'check.manual','manual check requested'),
    row(5,'rules','rules Normal: 8 filters for 3 programs'),row(6,'machine','RulesApplied'),
    row(7,'check','check failed: '+sensitive),row(8,'state','Down → Ok'),row(9,'bubble.thaw','thawed 2 programs'),
    row(10,'state','Ok → Down'),row(11,'bubble.kill','closed 1 programs'),row(12,'state','Down → Ok'),
  ];
  const incidents=buildIncidents(data);
  assert.equal(incidents.length,2);
  const context={incident:incidents[0]};
  const sanitized=sanitizeReportContext(context,now).incident;
  assert.equal(sanitized.durationMs,7000);
  assert.equal(sanitized.status,'recovered');
  const full=reportText(true,snapshot,now,context),short=reportText(false,snapshot,now,context);
  assert.ok(full.includes('Selected recorded incident') && full.includes('Return to OK recorded'));
  assert.ok(full.includes('7 s') && full.includes('DOWN') && full.includes('OK'));
  assert.ok(full.includes('2') && full.includes('3'));
  assert.ok(short.includes('Recorded events:') && short.includes('more recorded items') && short.length<full.length);
  assert.ok(!full.includes('incident-') && !full.includes('example.invalid') && !full.includes('private.exe'));
  // An unrelated global emergency/log chapter is never pulled into a selected incident report.
  assert.ok(!full.includes('All journal entries') && !full.includes('Recent journal entries'));
  assert.ok(!reportContextLines(context,now,true).lines.some(line=>line.includes('closed 1')));
});

test('incomplete or clock-uncertain incidents do not fabricate duration or expose unrelated history',()=>{
  const recovered={kind:'down',status:'recovered',startRecorded:true,endRecorded:true,
    startAt:null,endAt:time,clockUncertain:true,endReason:'ok',durationMs:9999,
    events:[{kind:'transition',from:'OK',to:'DOWN',t:null,id:123},{kind:'transition',from:'DOWN',to:'OK',t:time,id:456}]};
  const safe=sanitizeReportContext({incident:recovered},now).incident;
  assert.equal(safe.status,'recovered');assert.equal(safe.durationMs,null);assert.equal(safe.startAt,null);
  const lines=reportContextLines({incident:recovered},now,true).lines.join('\n');
  assert.ok(lines.includes('Return to OK recorded') && lines.includes('Timestamp not reliable') && !lines.includes('9999') && !lines.includes('123'));
  const invalid=reportText(true,snapshot,now,{incident:{kind:sensitive,events:[]}});
  assert.ok(invalid.includes('Selected recorded incident') && !invalid.includes(sensitive));
  assert.ok(!invalid.includes('All journal entries'));
});

test('all dynamic diagnostic labels and outcome/incident keys are present in both dictionaries',()=>{
  const {en,ru}=__dictionaries();
  const ids=['windows','bfe','service','rights','vpnClients','happ','systemProxy','tunnel','localTunnel','route','internet','scope','rules','integrity','bubbles','coverage','processCoverage','vpnServers','state'];
  const keys=[...ids.map(id=>'ck.'+id),...['pass','fail','unknown'].map(k=>'report.result.'+k),
    ...['recovered','interrupted','incomplete','open'].map(k=>'incident.status.'+k),
    ...['local','incomplete','dry','problems','notes','good'].map(k=>'report.diagnosticKind.'+k)];
  for(const key of keys)assert.ok(en[key]&&ru[key],key);
});
