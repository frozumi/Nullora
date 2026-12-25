import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagnosticReport, diagnosticContext } from '../ui/js/diagnostic-results.js';
import { diagnosticConfigKey,diagnosticAttempt,diagnosticGuide,compareDiagnosticAttempts } from '../ui/js/diagnostic-guide.js';

const app = {name:'Sensitive Synthetic App',path:'C:\\Fixture\\private.exe'};
const bubble = {id:'private-bubble',enabled:true,apps:[app],vpnServer:null};
const system = {windows:{build:26100,product:'Windows',version:'24H2'},bfe:'running',vpn:[{name:'Sensitive Synthetic VPN'}],systemProxy:false,adapters:[{alias:'happ-xray',tunnel:true,virtual_switch:false}]};
const status = {version:'1.8.0',mode:'bubble',dryRun:false,state:'OK',checksEnabled:true,
  tunnel:{alias:'happ-xray',luid:1},lastCheck:{ok:true,viaTunnel:true,target:'https://synthetic.example/private',agoS:1,ms:25},
  rules:{set:'normal',filters:20,verified:true,coveredApps:{[bubble.id]:[app.path]},reservedApps:{[bubble.id]:[]}},
  bubble:{processes:[{pid:123,bubble:bubble.id,name:app.name,path:app.path,frozen:false}],coveredProcesses:[123]},
  bubbleServers:{},canary:{leaked:false,agoS:1},happRunning:true};
const snapshot={status,policy:{mode:'bubble',bubbles:[bubble],checkTargets:['https://synthetic.example/private'],speed:'fast'},offline:false,forbidden:false,pipe:'nullora',policyPending:false,policyFresh:true};
const base=[{id:'service',ok:true,value:'1.8.0',dryRun:false},{id:'rights',ok:true},{id:'tunnel',ok:true,value:'happ-xray'},
  {id:'route',ok:true,value:'https://synthetic.example/private'},{id:'internet',ok:true,value:25},{id:'happ',ok:true},
  {id:'rules',ok:true,value:20,set:'normal'},{id:'integrity',ok:true},{id:'state',ok:true,value:'OK'},
  {id:'bubbles',ok:true,value:{bubbles:1,programs:1,processes:1}},{id:'coverage',ok:true,value:[],total:0}];
const failed=base.map(row=>row.id==='route'?{id:'route',ok:false,value:'https://synthetic.example/private',reason:'dns'}:row.id==='internet'?{id:'internet',ok:null}:row);
const report=(items=base,s=snapshot,over={})=>diagnosticReport({items,system,snapshot:s,...over});
const attempt=(items=base,s=snapshot,time=1000,over={})=>diagnosticAttempt(report(items,s,over),s,time);
const find=(g,id,reason)=>g.findings.find(x=>x.id===id&&x.reason===reason);

test('fresh failed route controls guidance even cached probe is OK; incomplete does not erase it',()=>{
  const a=attempt(failed);const g=diagnosticGuide(a,snapshot);
  assert.equal(g.kind,'blocked');assert.deepEqual(g.primary,{id:'route',reason:'dns',kind:'bad'});
  assert.equal(g.disagreement,'freshFailedCachedOk');assert.notEqual(g.action,null);
  const incomplete=attempt(failed.filter(x=>x.id!=='rights'));
  const h=diagnosticGuide(incomplete,snapshot);
  assert.equal(h.kind,'blocked');assert.equal(h.incomplete,true);assert.ok(find(h,'route','dns'));
  assert.ok(find(h,'rights','missing'));
  assert.ok(['navigate','recheck'].includes(h.action.kind));
});

test('fresh successful probe does not override cached failure or stale/disabled ongoing evidence',()=>{
  const cachedFailure={...snapshot,status:{...status,lastCheck:{...status.lastCheck,ok:false}}};
  const a=attempt(base,cachedFailure);assert.equal(a.kind,'good');
  const g=diagnosticGuide(a,cachedFailure);assert.equal(g.kind,'unknown');assert.equal(g.disagreement,'freshOkCachedFailed');
  assert.ok(find(g,'snapshot','cachedProbeFailed'));assert.equal(g.action.kind,'recheck');
  for(const s of [
    {...snapshot,status:{...status,lastCheck:{...status.lastCheck,agoS:120}}},
    {...snapshot,policyPending:true}, {...snapshot,policyFresh:false}, {...snapshot,status:{...status,busy:'check'}},
    {...snapshot,policy:{...snapshot.policy,mode:'whole'}},
  ]) assert.notEqual(diagnosticGuide(attempt(base,s),s).kind,'confirmed');
  const good=diagnosticGuide(attempt(),snapshot);assert.equal(good.kind,'confirmed');assert.equal(good.action,null);
});

test('current danger and explicit local failure stay known; archived observations cannot authorize action',()=>{
  const breachStatus={...snapshot,status:{...status,state:'BREACH',canary:{leaked:true}}};
  const breached=attempt(base.map(r=>r.id==='state'?{id:'state',ok:false,value:'BREACH'}:r),breachStatus);
  const b=diagnosticGuide(breached,breachStatus);assert.equal(b.kind,'blocked');assert.ok(find(b,'state','breach'));
  const denied=attempt(undefined,{...snapshot,offline:true,forbidden:true},1000,{error:'access denied: Windows account'});
  const d=diagnosticGuide(denied,{...snapshot,offline:true,forbidden:true});assert.equal(d.kind,'blocked');assert.ok(find(d,'service','accessDenied'));
  const old=attempt(failed);const stale=diagnosticGuide(old,snapshot,{current:false});
  assert.equal(stale.kind,'unknown');assert.equal(stale.current,false);assert.equal(stale.action.kind,'recheck');assert.ok(find(stale,'route','dns'));
  const newState={...snapshot,status:{...status,state:'DOWN'}};
  assert.equal(diagnosticGuide(old,newState).current,false);
});

test('stable configuration key ignores dynamic evidence, fingerprints exact config changes privately',()=>{
  const k=diagnosticConfigKey(snapshot);assert.equal(typeof k,'string');
  const dynamic={...snapshot,status:{...status,state:'DOWN',lastCheck:{...status.lastCheck,ok:false,ms:999,agoS:45},rules:{...status.rules,filters:15},bubble:{processes:[],coveredProcesses:[]}}};
  assert.equal(diagnosticConfigKey(dynamic),k);assert.notEqual(diagnosticContext(dynamic),diagnosticContext(snapshot));
  for(const changed of [{...snapshot,pipe:'preview'}, {...snapshot,status:{...status,version:'1.8.1'}},
    {...snapshot,status:{...status,dryRun:true}}, {...snapshot,status:{...status,checksEnabled:false}},
    {...snapshot,policy:{...snapshot.policy,speed:'eco'}}, {...snapshot,policy:{...snapshot.policy,checkTargets:['https://other.invalid']}},
    {...snapshot,policy:{...snapshot.policy,bubbles:[]}},
  ]) assert.notEqual(diagnosticConfigKey(changed),k);
  const reordered={...snapshot,policy:{speed:'fast',checkTargets:snapshot.policy.checkTargets,bubbles:snapshot.policy.bubbles,mode:'bubble'}};
  assert.equal(diagnosticConfigKey(reordered),k);
  for(const value of [k,JSON.stringify(attempt()),JSON.stringify(diagnosticGuide(attempt(),snapshot))]) {
    for(const marker of ['private.exe','Sensitive Synthetic','synthetic.example','private-bubble','happ-xray'])assert.ok(!value.includes(marker));
  }
});

test('only common validated rows compared; bad→unknown not restored; strictly newer complete agreed result required',()=>{
  const prior=attempt(failed, snapshot,1000);
  const now=attempt(base,snapshot,2000);
  const c=compareDiagnosticAttempts(prior,now,snapshot);
  assert.equal(c.kind,'comparable');assert.ok(c.improved>=1);assert.equal(c.restored,true);
  assert.deepEqual(c.changes.find(x=>x.id==='route'),{id:'route',before:'bad',after:'ok'});
  assert.equal(compareDiagnosticAttempts(prior,now,snapshot,{current:false}).restored,false);
  assert.equal(compareDiagnosticAttempts(now,prior,snapshot).reason,'notNewer');
  const missing=attempt(failed.filter(r=>r.id!=='route'),snapshot,2000);
  const m=compareDiagnosticAttempts(prior,missing,snapshot);assert.equal(m.restored,false);assert.ok(!m.changes.some(x=>x.id==='route'));
  const unknown=attempt(failed.map(r=>r.id==='route'?{id:'route',ok:null}:r),snapshot,2000);
  const u=compareDiagnosticAttempts(prior,unknown,snapshot);assert.equal(u.restored,false);assert.ok(u.unconfirmed>0);
  const discrepant={...snapshot,status:{...status,lastCheck:{...status.lastCheck,ok:false}}};
  const newFail=attempt(base,discrepant,2000);
  assert.equal(compareDiagnosticAttempts(prior,newFail,discrepant).restored,false);
  const changed={...snapshot,policy:{...snapshot.policy,checkTargets:['https://different.invalid']}};
  assert.equal(compareDiagnosticAttempts(prior,attempt(base,changed,2000),changed).reason,'configurationChanged');
  assert.equal(compareDiagnosticAttempts(null,now,snapshot).kind,'unavailable');
});

test('missing or malformed report rows are never fabricated confirmed findings or exported personal data',()=>{
  const r={kind:'good',incomplete:false,dry:false,invalid:0,items:[{id:'future',ok:true,value:'PRIVATE'},{id:'route',ok:true,reason:'PRIVATE'},{id:'route',ok:false,value:'PRIVATE'}]};
  const a=diagnosticAttempt(r,snapshot,1000),g=diagnosticGuide(a,snapshot);
  assert.equal(g.kind,'unknown');assert.equal(a.complete,false);assert.ok(!JSON.stringify({a,g}).includes('PRIVATE'));
  const dry={...snapshot,status:{...status,dryRun:true},pipe:'nullora-dry'};
  const dryRows=base.map(r=>r.id==='service'?{...r,dryRun:true}:r).filter(r=>r.id!=='coverage');
  assert.notEqual(diagnosticGuide(attempt(dryRows,dry),dry).kind,'confirmed');
  assert.equal(compareDiagnosticAttempts(attempt(),attempt(dryRows,dry,2000),dry).reason,'configurationChanged');
});
test('whole mode, heartbeat changes and intentional dry exclusions remain honest',()=>{
  const whole={...snapshot,status:{...status,mode:'whole'},policy:{...snapshot.policy,mode:'whole'}};
  const items=[...base.filter(r=>!['bubbles','coverage'].includes(r.id)),{id:'scope',ok:true,value:'whole'}];
  const live=attempt(items,whole);
  assert.equal(diagnosticGuide(live,whole).kind,'confirmed');
  assert.notEqual(diagnosticConfigKey(whole),diagnosticConfigKey(snapshot));
  const heartbeat={...whole,status:{...whole.status,lastCheck:{...status.lastCheck,ms:90,agoS:55},nextCheckS:2}};
  assert.equal(diagnosticGuide(live,heartbeat).kind,'confirmed');
  const expired={...heartbeat,status:{...heartbeat.status,lastCheck:{...heartbeat.status.lastCheck,agoS:91}}};
  assert.equal(diagnosticGuide(live,expired).kind,'unknown');
  const dry={...snapshot,status:{...status,dryRun:true},pipe:'nullora-dry'};
  const dryItems=base.map(row=>row.id==='service'?{...row,dryRun:true}:row).filter(row=>row.id!=='coverage');
  const a=attempt(dryItems,dry);
  assert.equal(a.kind,'dry');assert.equal(a.incomplete,false);assert.equal(diagnosticGuide(a,dry).kind,'unknown');
});

test('incomplete previous known failure may improve only after agreed current result; no comparable unknown-only rows',()=>{
  const partial=attempt(failed.filter(x=>x.id!=='rights'),snapshot,1000);
  const current=attempt(base,snapshot,2000);
  assert.equal(compareDiagnosticAttempts(partial,current,snapshot).restored,true);
  assert.equal(compareDiagnosticAttempts(partial,attempt(base,snapshot,1000),snapshot).reason,'notNewer');
  const blank={kind:'incomplete',invalid:0,incomplete:true,dry:false,items:[{id:'route',ok:null}]};
  const first=diagnosticAttempt(blank,snapshot,1000), second=diagnosticAttempt(blank,snapshot,2000);
  assert.equal(compareDiagnosticAttempts(first,second,snapshot).reason,'noCommonRows');
  const down={...snapshot,status:{...status,state:'DOWN',lastCheck:{...status.lastCheck,ok:false}}};
  const success=attempt(base.map(row=>row.id==='state'?{id:'state',ok:false,value:'DOWN'}:row),down,2000);
  const guide=diagnosticGuide(success,down);
  assert.equal(guide.kind,'blocked');assert.equal(guide.disagreement,'freshOkCachedFailed');
  assert.ok(find(guide,'state','down'));assert.equal(compareDiagnosticAttempts(partial,success,down).restored,false);
});