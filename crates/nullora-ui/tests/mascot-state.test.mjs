import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeObservation, createMascotReading } from '../ui/js/mascot-state.js';
import { FRESH_CHECK_S, verdict } from '../ui/js/verdict.js';

const policy={mode:'whole',bubbles:[]};
const status={mode:'whole',state:'OK',dryRun:false,checksEnabled:true,tunnel:{alias:'happ'},lastCheck:{ok:true,viaTunnel:true,agoS:2,ms:20},rules:{set:'normal',filters:6,verified:true},canary:null};
function show(read,patch={},opts={}) {
  const snapshot={status:{...status,...patch},statusReceivedAt:1000,policy,policyFresh:true,...opts};
  const observation=homeObservation(snapshot,opts.now ?? 1000);
  const v=verdict({...snapshot,status:observation.status});
  return read(v,observation,opts.pipe ?? 'a');
}

test('same mounted shield loses an observed adapter, holds loss on repeated reads; no inferred loss at startup',()=>{
  const read=createMascotReading();
  assert.equal(show(read,{state:'DOWN',tunnel:null}),'missing');
  assert.equal(show(read),'active');
  assert.equal(show(read,{state:'DOWN',tunnel:null}),'lost');
  assert.equal(show(read,{state:'OFF',tunnel:null}),'lost');
  assert.equal(show(read),'active');
  assert.equal(show(read,{state:'DOWN',tunnel:null},{pipe:'b'}),'missing');
});

test('unknown, stale snapshot and discontinuity do not become loss or success',()=>{
  for (const opts of [{offline:true},{forbidden:true},{statusReceivedAt:null},{statusReceivedAt:2000},{now:1000+(FRESH_CHECK_S+1)*1000}]) {
    const read=createMascotReading(); assert.equal(show(read),'active');
    assert.ok(['unknown','stale'].includes(show(read,{},opts)));
    assert.equal(show(read,{state:'DOWN',tunnel:null}),'missing');
  }
  for(const adapter of [{},undefined,{alias:'  '}]) {
    const read=createMascotReading(); assert.equal(show(read),'active');
    assert.equal(show(read,{tunnel:adapter}),'unknown');
    assert.equal(show(read,{tunnel:null}),'missing');
  }
});

test('display never promotes configured, paused, incompatible, dry or unverified state',()=>{
  const check=patch=>show(createMascotReading(),patch);
  assert.equal(check({tunnel:{alias:'wg0'}}),'compat');
  assert.equal(check({dryRun:true}),'dry');
  assert.equal(check({state:'BREACH'}),'breach');
  assert.equal(check({state:'LOCKDOWN'}),'lockdown');
  assert.equal(check({state:'SETUP',setupReason:'noTun',tunnel:null}),'missing');
  assert.equal(check({state:'SETUP',setupReason:'noAdmin'}),'error');
  assert.equal(check({state:'PAUSED'}),'paused');
  assert.equal(check({state:'CHECKING'}),'checking');
  assert.equal(check({state:'STALE'}),'recovering');
  assert.equal(check({lastCheck:{...status.lastCheck,viaTunnel:false}}),'failed');
  assert.equal(check({state:'DOWN',lastCheck:{...status.lastCheck,ok:false}}),'down');
  assert.equal(check({checksEnabled:false}),'partial');
  assert.equal(check({rules:{...status.rules,verified:false}}),'partial');
  assert.equal(show(createMascotReading(),{},{policyFresh:false}),'partial');
});

test('bounded expiry follows monotonic receipt even when no service event arrives; no mutation',()=>{
  const s={...status,lastCheck:{...status.lastCheck,agoS:FRESH_CHECK_S}};
  const snap={status:s,statusReceivedAt:1000};
  assert.equal(homeObservation(snap,1999).nextMs,1);
  const expired=homeObservation(snap,2000);
  assert.equal(expired.status.lastCheck.agoS,FRESH_CHECK_S+1);
  assert.equal(s.lastCheck.agoS,FRESH_CHECK_S);
  assert.equal(show(createMascotReading(),s,{now:2000}),'stale');
  const aged=homeObservation(snap,1000+(FRESH_CHECK_S+1)*1000);
  assert.equal(aged.status,null); assert.equal(aged.nextMs,null);
});


test('expired accepted alarms are historical only and never become a current verdict',()=>{
  const now=1000+(FRESH_CHECK_S+1)*1000;
  for(const [patch,id] of [[{state:'BREACH'},'breach'],[{state:'LOCKDOWN'},'lockdown'],
      [{state:'SETUP',setupReason:'noAdmin'},'error'],[{state:'SETUP',lastFailure:{code:'fixture'}},'error']]){
    const raw={...status,...patch},obs=homeObservation({status:raw,statusReceivedAt:1000},now);
    assert.equal(obs.expired,true);assert.equal(obs.nextMs,null);assert.equal(obs.status,null);assert.equal(obs.lastAlarm,id);
    const v=verdict({status:obs.status,policy,policyFresh:true});
    assert.equal(v.id,'unknown');
    assert.equal(createMascotReading()(v,obs,'fixture'),'stale');
    assert.deepEqual(raw.rules,status.rules);
  }
  // Unknown receipt, offline or forbidden isn't a current accepted alarm.
  for(const patch of [{statusReceivedAt:null},{offline:true},{forbidden:true}]){
    const obs=homeObservation({status:{...status,state:'BREACH'},statusReceivedAt:1000,...patch},now);
    assert.equal(obs.status,null);assert.equal(obs.lastAlarm,undefined);
  }
});
