import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIncidents } from '../ui/js/incident-timeline.js';
const T=Date.UTC(2026,0,1);
const e=(id,code,text,dt=id*1000,level='info')=>({id,t:dt===null?null:T+dt,code,text,level});
const s=(id,from,to,dt=id*1000)=>e(id,'state',`${from} \u2192 ${to}`,dt,'warn');

test('adjacent genuine Down to Ok loops stay separate; effects are recorded not inferred',()=>{
 const log=[e(1,'check','check failed: https://secret.invalid/a'),s(2,'Ok','Down'),e(3,'bubble.freeze','froze 2 of 3 programs'),e(4,'check.manual','manual check requested'),e(5,'rules','rules Normal: 8 filters for 3 programs'),s(6,'Down','Ok'),e(7,'bubble.thaw','thawed 2 programs'),s(8,'Ok','Down'),e(9,'bubble.kill','closed 1 programs'),s(10,'Down','Ok'),e(11,'rules','rules Normal: 5 filters for 1 programs')];
 const r=buildIncidents(log);assert.equal(r.length,2);
 assert.deepEqual(r.map(x=>[x.key,x.status,x.startAt,x.endAt,x.durationMs]),[['incident-2','recovered',T+2000,T+6000,4000],['incident-8','recovered',T+8000,T+10000,2000]]);
 assert.deepEqual(r[0].events.map(x=>x.kind),['transition','freeze','checkRequested','rulesUpdated','transition','thaw']);
 assert.deepEqual(r[1].events.map(x=>x.kind),['transition','close','transition']);
 assert.equal(r[0].events[1].count,2);assert.equal(r[0].events[1].total,3);assert.equal(r[0].events[3].filters,8);
 assert.ok(!JSON.stringify(r).includes('secret.invalid'));
});
test('incomplete loaded boundaries and open tail are never given fabricated duration or start/end',()=>{
 const r=buildIncidents([e(1,'machine','RulesApplied'),s(2,'Down','Ok'),s(3,'Ok','Down'),e(4,'check','check failed: C:\\secret\\app.exe')]);
 assert.equal(r.length,2);assert.equal(r[0].status,'incomplete');assert.equal(r[0].startAt,null);assert.equal(r[0].startRecorded,false);assert.equal(r[0].endRecorded,true);assert.equal(r[0].endAt,T+2000);assert.equal(r[0].durationMs,null);
 assert.equal(r[1].status,'open');assert.equal(r[1].endAt,null);assert.equal(r[1].endRecorded,false);assert.equal(r[1].durationMs,null);assert.ok(!JSON.stringify(r).includes('app.exe'));
});
test('Off/Happ, intentional manual quarantine, ordinary checking never start outage',()=>{
 assert.deepEqual(buildIncidents([s(1,'Ok','Off'),e(2,'happ','Happ / Xray process ended'),s(3,'Off','Ok'),s(4,'Ok','Lockdown'),s(5,'Lockdown','Ok'),s(6,'Ok','Checking'),s(7,'Checking','Ok')]),[]);
});
test('quarantine and Checking are continuation only inside coherent recorded incident',()=>{
 const r=buildIncidents([s(1,'Ok','Down'),e(2,'machine','AutoQuarantine'),s(3,'Down','Lockdown'),s(4,'Lockdown','Checking'),s(5,'Checking','Ok')]);
 assert.equal(r.length,1);assert.equal(r[0].status,'recovered');assert.equal(r[0].events[1].kind,'autoQuarantine');assert.equal(r[0].durationMs,4000);
 const breach=buildIncidents([s(1,'Ok','Breach'),e(2,'rules','updating rules: retry after a failed update'),s(3,'Breach','Down'),s(4,'Down','Ok')]);
 assert.equal(breach[0].kind,'breach');assert.equal(breach[0].events[1].kind,'rulesRetry');
});
test('pause, portal, release, off, stop and start interrupt instead of pretending recovery',()=>{
 for(const boundary of [e(2,'command','Pause { minutes: Some(5) }'),e(2,'command','Portal'),e(2,'command','Release'),s(2,'Down','Off'),s(2,'Down','Paused'),s(2,'Down','Portal'),e(2,'stop','service stopped; rules stay in place'),e(2,'start','Nullora service 1.8.0 started')]) {
  const r=buildIncidents([s(1,'Ok','Down'),boundary,s(3,'Ok','Down'),s(4,'Down','Ok')]);
  assert.equal(r.length,2,boundary.text);assert.equal(r[0].status,'interrupted');assert.equal(r[0].durationMs,null);assert.equal(r[1].status,'recovered');
 }
 const cut=buildIncidents([s(1,'Ok','Down'),e(2,'command','Pause { minutes: None }'),s(3,'Down','Paused'),s(4,'Paused','Ok')]);
 assert.equal(cut.length,1);assert.equal(cut[0].status,'interrupted');assert.equal(cut[0].endReason,'pause');
});
test('clear is an ID fence, journal bounded to 500, ID gap alone does not break chronology',()=>{
 const r=buildIncidents([s(4,'Ok','Down'),s(10,'Down','Ok')]);assert.equal(r[0].durationMs,6000);
 const cut=buildIncidents([s(4,'Ok','Down'),s(10,'Down','Ok')],{clearedAt:8});assert.equal(cut[0].status,'incomplete');assert.equal(cut[0].startAt,null);
 const long=[s(1,'Ok','Down'),...Array.from({length:500},(_,i)=>e(i+2,'check','check failed: redacted')),s(502,'Down','Ok')];
 const tail=buildIncidents(long);assert.ok(tail.every(i=>i.events.length<=500));assert.equal(tail[0].status,'incomplete');
});
test('time rollback or malformed time leaves duration unknown; real boundaries still reported',()=>{
 for(const log of [[s(1,'Ok','Down',4000),e(2,'check','check failed',3000),s(3,'Down','Ok',5000)],[s(1,'Ok','Down',null),s(2,'Down','Ok')],[s(1,'Ok','Down'),s(2,'Down','Ok',null)]]) {
  const x=buildIncidents(log)[0];assert.equal(x.status,'recovered');assert.equal(x.startRecorded,true);assert.equal(x.endRecorded,true);assert.equal(x.durationMs,null);assert.equal(x.clockUncertain,true);
 }
});
test('transition discontinuity and malformed state never give a falsely closed incident',()=>{
 for(const log of [[s(1,'Ok','Down'),s(2,'Checking','Ok')],[s(1,'Ok','Down'),e(2,'state','unparseable'),s(3,'Down','Ok')]]) {
  const x=buildIncidents(log)[0];assert.equal(x.status,'incomplete');assert.equal(x.endAt,null);assert.equal(x.endRecorded,false);assert.equal(x.durationMs,null);
 }
});
test('sanitized effects, dry markers, unknown raw payloads and duplicate records',()=>{
 const started=e(1,'start','Nullora service 1.8.0 started in DRY-RUN mode: no rules, no freezing');
 const begin=s(2,'Ok','Down'); const r=buildIncidents([started,begin,begin,e(3,'bubble.freeze','froze 1 of 2 programs (dry-run: nothing applied)'),e(4,'rules','cannot update rules: C:\\Users\\SecretName\\a.exe 192.0.2.4',4000,'alarm'),e(5,'unknown','https://example.invalid'),s(6,'Down','Ok')]);
 assert.equal(r.length,1);assert.equal(r[0].events.length,4);assert.ok(r[0].events.every(x=>x.dry===true));
 assert.ok(!/SecretName|192\.0\.2\.4|example\.invalid|text"/.test(JSON.stringify(r)));assert.equal(r[0].events[2].kind,'rulesFailed');
});
