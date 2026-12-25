import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagnosticContext, diagnosticReport } from '../ui/js/diagnostic-results.js';

const system = {
  windows: {build:26100, product:'Windows 11 Pro', version:'24H2'},
  bfe: 'running', vpn:[{name:'Example VPN'}], systemProxy:false,
  adapters:[{alias:'vpn0', tunnel:true, virtual_switch:false}],
};
const app = {name:'Example',path:'C:\\Fixture\\example.exe'};
const bubble = {id:'demo',enabled:true,apps:[app],vpnServer:null};
const status = {
  version:'1.6.0',mode:'bubble',dryRun:false,state:'OK',checksEnabled:true,
  tunnel:{alias:'vpn0',luid:1},lastCheck:{ok:true,viaTunnel:true,target:'example.com',agoS:1,ms:25},
  rules:{set:'normal',filters:20,verified:true,coveredApps:{demo:[app.path]},reservedApps:{demo:[]}},
  bubble:{processes:[{pid:123,bubble:'demo',name:'example.exe',path:app.path,frozen:false}],coveredProcesses:[123]},
  bubbleServers:{}, canary:{leaked:false,agoS:1}, happRunning:true,
};
const snapshot = {status, policy:{mode:'bubble',bubbles:[bubble],checkTargets:['https://example.com/']},offline:false,forbidden:false,pipe:'nullora',policyPending:false};
const base = [
  {id:'service',ok:true,value:'1.6.0',dryRun:false},
  {id:'rights',ok:true},
  {id:'tunnel',ok:true,value:'vpn0'},
  {id:'route',ok:true,value:'example.com'},
  {id:'internet',ok:true,value:25},
  {id:'happ',ok:true},
  {id:'rules',ok:true,value:20,set:'normal'},
  {id:'integrity',ok:true},
  {id:'state',ok:true,value:'OK'},
  {id:'bubbles',ok:true,value:{bubbles:1,programs:1,processes:1}},
  {id:'coverage',ok:true,value:[],total:0},
];
const whole = {...snapshot,status:{...status,mode:'whole'},policy:{...snapshot.policy,mode:'whole',wholePc:{peers:[]}}};
const wholeItems=[...base.filter(i=>!['bubbles','coverage'].includes(i.id)),{id:'scope',ok:true,value:'whole'}];
const find=(r,id)=>r.items.find(x=>x.id===id);
const report=(items,opts={})=>diagnosticReport({items,system,snapshot,...opts});

test('missing, empty, unknown or duplicate diagnosis never yields a successful verdict',()=>{
  for(const items of [undefined,null,{},[],[{id:'future',ok:true}],[null],[{id:'service',ok:true,value:'1.6.0',dryRun:false}], [...base,{id:'state',ok:true,value:'OK'}], [...base,{id:'future',ok:true}]]){
    const r=report(items);
    assert.equal(r.incomplete,true);
    assert.notEqual(r.kind,'good');
    assert.ok(r.counts.unknown>0 || r.invalid>0);
    assert.equal(r.items.some(i=>i.id==='future'),false);
  }
  assert.equal(find(report([]),'service').ok,null);
});

test('valid live bubble and whole reports can pass only the observed checks',()=>{
  const r=report(base);
  assert.equal(r.kind,'good');assert.equal(r.incomplete,false);
  assert.equal(find(r,'localTunnel').ok,true);
  assert.equal(find(r,'processCoverage').ok,true);
  assert.deepEqual(find(r,'processCoverage').value,{covered:1,total:1});
  const w=report(wholeItems,{snapshot:whole});
  assert.equal(w.kind,'good');
  assert.equal(find(w,'bubbles'),undefined);
  assert.equal(find(w,'coverage'),undefined);
  assert.equal(find(w,'processCoverage'),undefined);
});

test('conditional protection scope and bindings are required; missing optional Happ is not failure',()=>{
  assert.equal(report(base.filter(x=>x.id!=='happ')).kind,'good');
  const noCoverage=report(base.filter(x=>x.id!=='coverage'));
  assert.equal(noCoverage.kind,'incomplete');
  assert.equal(find(noCoverage,'coverage').reason,'missing');
  const withServer={...snapshot,policy:{...snapshot.policy,bubbles:[{...bubble,vpnServer:{address:'203.0.113.1'}}]},status:{...status,bubbleServers:{demo:true}}};
  assert.equal(find(report(base,{snapshot:withServer}),'vpnServers').reason,'missing');
  assert.equal(report(base,{snapshot:whole}).kind,'incomplete');
});

test('strict input validation: known IDs with malformed values become unknown instead of crashing or green',()=>{
  for(const patch of [
    {id:'bubbles',ok:true,value:null},
    {id:'service',ok:true,value:'1.6.0'},
    {id:'rules',ok:true,value:'20',set:'normal'},
    {id:'rules',ok:true,value:0,set:'off'},
    {id:'internet',ok:true,value:'25'},
    {id:'route',ok:'true',value:'example.com'},
    {id:'coverage',ok:true,value:['x'],total:1},
    {id:'state',ok:true,value:'DOWN'},
  ]){
    const r=report(base.map(i=>i.id===patch.id?patch:i));
    assert.equal(r.kind,'incomplete',patch.id);
    assert.equal(find(r,patch.id).ok,null,patch.id);
  }
});

test('internally valid claims that conflict with the current snapshot are unconfirmed',()=>{
  const edits = [
    {id:'service',ok:true,value:'1.0.0',dryRun:false},
    {id:'tunnel',ok:true,value:'another-tunnel'},
    {id:'state',ok:false,value:'DOWN'},
    {id:'rules',ok:true,value:19,set:'normal'},
    {id:'bubbles',ok:true,value:{bubbles:1,programs:1,processes:2}},
  ];
  for(const changed of edits) {
    const r=report(base.map(row=>row.id===changed.id?changed:row));
    assert.equal(r.kind,'incomplete',changed.id);
    assert.equal(find(r,changed.id).reason,'invalid',changed.id);
    assert.equal(find(r,changed.id).ok,null,changed.id);
  }
  const uncovered={...snapshot,status:{...status,rules:{...status.rules,coveredApps:{demo:[]}}}};
  assert.equal(find(report(base,{snapshot:uncovered}),'coverage').reason,'invalid');
  const unbound={...snapshot,policy:{...snapshot.policy,bubbles:[{...bubble,vpnServer:{address:'203.0.113.1'}}]},status:{...status,bubbleServers:{demo:false}}};
  assert.equal(find(report([...base,{id:'vpnServers',ok:true,value:[]}],{snapshot:unbound}),'vpnServers').reason,'invalid');
});

test('dry, intentionally disabled and unconfirmed paths never suggest live protection',()=>{
  const dryItems=base.map(i=>i.id==='service'?{...i,dryRun:true}:i).filter(i=>i.id!=='coverage');
  const dry=report(dryItems,{snapshot:{...snapshot,status:{...status,dryRun:true}}});
  assert.equal(dry.kind,'dry');
  assert.equal(find(dry,'rules').reason,'dry');
  assert.equal(find(dry,'state').ok,null);
  const disabled={...snapshot,status:{...status,checksEnabled:false},policy:{...snapshot.policy,checkTargets:[]}};
  const noProbe=base.map(i=>['route','internet'].includes(i.id)?{id:i.id,ok:null}:i);
  const r=report(noProbe,{snapshot:disabled});
  assert.equal(r.incomplete,false);
  assert.notEqual(r.kind,'good');
  assert.equal(find(r,'route').reason,'disabled');
  assert.equal(find(report(noProbe),'route').reason,'unknown');
  assert.notEqual(report(base,{snapshot:disabled}).kind,'good');
  const unverified=report(base,{snapshot:{...snapshot,status:{...status,rules:{...status.rules,verified:false}}}});
  assert.equal(find(unverified,'rules').reason,'rulesUnverified');
  assert.notEqual(unverified.kind,'good');
  const conflicting=report(base.map(i=>i.id==='route'?{id:'route',ok:false,value:'example.com',reason:'route'}:i));
  assert.equal(find(conflicting,'internet').reason,'routeUnconfirmed');
  assert.notEqual(conflicting.kind,'good');
});

test('local scan failure is only unknown local facts, no false assumption that VPN is absent',()=>{
  const malformed=report(base,{system:{error:'scan failed'}});
  assert.equal(malformed.kind,'incomplete');
  assert.equal(find(malformed,'localTunnel').ok,null);
  assert.equal(find(malformed,'windows').ok,null);
  const missingProxy=report(base,{system:{...system,systemProxy:undefined}});
  assert.equal(missingProxy.kind,'incomplete');
  assert.equal(find(missingProxy,'systemProxy').ok,null);
  const empty=report(base,{system:{...system,adapters:[]}});
  assert.equal(find(empty,'localTunnel').reason,'noneLocalTunnel');
  assert.notEqual(empty.kind,'good');
  const local=report(undefined,{error:'access denied: Windows account'});
  assert.equal(local.kind,'local');
  assert.equal(find(local,'service').denied,true);
  assert.equal(find(local,'rules'),undefined);
  assert.equal(find(local,'localTunnel').ok,true);
});

test('tracked runtime process rules are a separate status snapshot, unconfirmed PID or missing list cannot pass',()=>{
  const s={...snapshot,status:{...status,bubble:{...status.bubble,coveredProcesses:[]}}};
  assert.equal(find(report(base,{snapshot:s}),'processCoverage').ok,false);
  assert.notEqual(report(base,{snapshot:s}).kind,'good');
  const unknown={...snapshot,status:{...status,bubble:{processes:status.bubble.processes}}};
  assert.equal(find(report(base,{snapshot:unknown}),'processCoverage').ok,null);
});

test('cache signature invalidates real policy/probe/process changes, not progress/heartbeat or reordering',()=>{
  const hash=diagnosticContext(snapshot);
  const heartbeat={...snapshot,status:{...status,lastLogId:42,nextCheckS:2,busy:'check',
    lastCheck:{...status.lastCheck,agoS:59,ms:500}, canary:{...status.canary,agoS:55}}};
  assert.equal(diagnosticContext(heartbeat),hash);
  for(const changed of [
    {...snapshot,status:{...status,checksEnabled:false}},
    {...snapshot,policy:{...snapshot.policy,checkTargets:['https://other.invalid']}},
    {...snapshot,policy:{...snapshot.policy,speed:'eco'}},
    {...snapshot,status:{...status,bubble:{...status.bubble,processes:[...status.bubble.processes,{pid:124,name:'example.exe',bubble:'demo',path:app.path}]}}},
    {...snapshot,status:{...status,bubble:{...status.bubble,coveredProcesses:[]}}},
    {...snapshot,policy:{...snapshot.policy,bubbles:[{...bubble,apps:[{...app,path:'C:/changed.exe'}]}]}},
    {...snapshot,status:{...status,rules:{...status.rules,verified:false}}},
    {...snapshot,policyPending:true},
  ]) assert.notEqual(diagnosticContext(changed),hash);
  const p2={pid:124,name:'example.exe',bubble:'demo',path:app.path};
  const order1={...snapshot,status:{...status,bubble:{processes:[p2,...status.bubble.processes],coveredProcesses:[123,124]}}};
  const order2={...order1,status:{...order1.status,bubble:{processes:[...status.bubble.processes,p2],coveredProcesses:[124,123]}}};
  assert.equal(diagnosticContext(order1),diagnosticContext(order2));
});

test('lost policy freshness invalidates cached diagnostics even when content and mode are unchanged',()=>{
  const fresh={...snapshot,policyFresh:true};
  const stale={...fresh,policyFresh:false};
  assert.notEqual(diagnosticContext(fresh),diagnosticContext(stale));
  assert.equal(report(base,{snapshot:stale}).kind,'incomplete');
  assert.equal(report(base,{snapshot:fresh}).kind,'good');
});
