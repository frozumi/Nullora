import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bindingPlan,bindingReadOnly,bindingSummary} from '../ui/js/binding-plan.js';

const path=String.raw`C:\Fixture\App.exe`, path2=String.raw`D:\Fixture\App.exe`;
const peer={programPath:String.raw`C:\Fixture\VPN\xray.exe`,address:'203.0.113.8',port:443,proto:'tcp'};
const otherPeer={...peer,address:'203.0.113.9'};
const app=(p=path)=>({name:'Fixture',path:p});
const bubble=(id,apps=[app()],enabled=true,vpnServer)=>({id,name:'Fixture',enabled,preset:null,apps,...(vpnServer?{vpnServer}:{})});
const policy=(bubbles,extra={})=>({mode:'bubble',speed:'fast',checkTargets:['https://example.invalid'],bubbles,...extra});
const observed=peer=>({kind:'observed',peer});

test('same canonical configured pin is a no-op; explicit Auto removes only its peer',()=>{
  const mapped={...peer,address:'::ffff:203.0.113.8'};
  const p=policy([bubble('one',[app()],true,mapped),bubble('other',[app(path2)],true,otherPeer)]);
  assert.equal(bindingPlan(p,'one',observed(peer)).nextPolicy,null);
  assert.equal(bindingPlan(p,'one',{kind:'keep'}).nextPolicy,null);
  const auto=bindingPlan(p,'one',{kind:'auto'});
  assert.equal(auto.ok,true);assert.equal(auto.nextPolicy.bubbles[0].vpnServer,undefined);
  assert.deepEqual(auto.nextPolicy.bubbles[0].apps,p.bubbles[0].apps);
  assert.deepEqual(auto.nextPolicy.bubbles[1],p.bubbles[1]);
  assert.equal(auto.nextPolicy.speed,p.speed);assert.deepEqual(p.bubbles[0].vpnServer,mapped);
});

test('observed pin changes only enabled Bubble; Whole and disabled never produce mutation',()=>{
  const p=policy([bubble('one'),bubble('other',[app(path2)],false,otherPeer)]);
  const result=bindingPlan(p,'one',observed({...peer,address:'::ffff:203.0.113.8'}));
  assert.equal(result.ok,true);assert.deepEqual(result.nextPolicy.bubbles[0].vpnServer,peer);
  assert.deepEqual(result.nextPolicy.bubbles[0].apps,p.bubbles[0].apps);
  assert.deepEqual(result.nextPolicy.bubbles[1],p.bubbles[1]);assert.equal(p.bubbles[0].vpnServer,undefined);
  assert.equal(bindingPlan(p,'other',{kind:'auto'}).code,'readonly');
  assert.equal(bindingPlan({...p,mode:'whole'},'one',observed(peer)).ok,false);
  const wholeStored=policy([bubble('one')],{wholePc:{peers:[{...otherPeer,proto:'udp'}]}});
  assert.equal(bindingPlan(wholeStored,'one',observed(peer)).ok,true);
  assert.equal(bindingPlan(p,'one',observed({...peer,programPath:String.raw`C:\Fixture\Custom.exe`})).ok,false);
});

test('known differing pins with exact or broad overlap block; same peer/no alias stays possible',()=>{
  let p=policy([bubble('one'),bubble('two',[app()],true,otherPeer)]);
  assert.equal(bindingPlan(p,'one',observed(peer)).code,'conflict');
  p=policy([bubble('one'),bubble('two',[app('App.exe')],true,otherPeer)]);
  assert.equal(bindingPlan(p,'one',observed(peer)).code,'conflict');
  p=policy([bubble('one'),bubble('two',[app(path2)],true,otherPeer)]);
  assert.equal(bindingPlan(p,'one',observed(peer)).ok,true);
  p=policy([bubble('one'),bubble('two',[app()],true,peer)]);
  assert.equal(bindingPlan(p,'one',observed(peer)).ok,true);
  p=policy([bubble('one'),bubble('two',[app('%TEMP%\\App.exe')],true,otherPeer)]);
  const uncertain=bindingPlan(p,'one',observed(peer));
  assert.equal(uncertain.ok,true);assert.ok(uncertain.warnings.uncertain>0);
  p=policy([bubble('one'),bubble('two',[app()])]);
  assert.ok(bindingPlan(p,'one',observed(peer)).warnings.uncertain>0);
});

test('selected reserved transport conflicts visible, unrelated reservation warning only',()=>{
  let p=policy([bubble('one'),bubble('other',[app(peer.programPath)],false)]);
  assert.equal(bindingPlan(p,'one',observed(peer)).code,'reserved');
  p=policy([bubble('one'),bubble('other',[app('xray.exe')],true)]);
  assert.equal(bindingPlan(p,'one',observed(peer)).code,'reserved');
  p=policy([bubble('one',[app('Happ.exe')])]);
  const result=bindingPlan(p,'one',observed(peer));
  assert.equal(result.ok,true);assert.ok(result.warnings.reserved>0);
});

function snapshot(b) {
  return {policy:policy([b]),pipe:'preview',policyFresh:true,offline:false,forbidden:false,policyPending:false,
    status:{mode:'bubble',dryRun:false,state:'OK',busy:null,tunnel:{alias:'fixture'},checksEnabled:true,lastCheck:{ok:true,viaTunnel:true,agoS:1},
      rules:{set:'normal',verified:true,filters:2,reservedApps:{[b.id]:[]},coveredApps:{[b.id]:b.apps.map(a=>a.path)}},bubbleServers:{[b.id]:true},
      bubble:{processes:[],coveredProcesses:[]},canary:{leaked:false}}};
}
test('generic summary separates configured and actual readiness, never raw values',()=>{
  const b=bubble('one',[app()],true,peer), s=snapshot(b);
  assert.deepEqual(bindingSummary(b,s),{configured:'pinned',observed:'reported',readOnly:null});
  const auto=bubble('one');
  assert.deepEqual(bindingSummary(auto,snapshot(auto)),{configured:'auto',observed:'tunnel',readOnly:null});
  for(const changed of [
    {...s,policyFresh:false},{...s,offline:true},{...s,status:{...s.status,dryRun:true}},
    {...s,status:{...s.status,rules:{...s.status.rules,verified:false}}},
    {...s,status:{...s.status,lastCheck:{...s.status.lastCheck,agoS:100}}},
    {...s,status:{...s.status,bubbleServers:{}}},
  ]) assert.notEqual(bindingSummary(b,changed).observed,'reported');
  assert.equal(bindingSummary(b,{...s,status:{...s.status,bubbleServers:{one:false}}}).observed,'waiting');
  assert.equal(bindingSummary(auto,{...snapshot(auto),status:{...snapshot(auto).status,tunnel:null}}).observed,'notReported');
  assert.equal(bindingReadOnly(b,{...s,policy:{...s.policy,mode:'whole'}}),'stale');
  assert.equal(bindingReadOnly(b,{...s,status:{...s.status,mode:'whole'}}),'stale');
  assert.equal(bindingReadOnly(b,{...s,policy:{...s.policy,mode:'whole'},status:{...s.status,mode:'whole'}}),'whole');
  const disabled={...b,enabled:false};
  assert.equal(bindingSummary(disabled,snapshot(disabled)).readOnly,'disabled');
  assert.equal(bindingSummary({...b,vpnServer:otherPeer},s).observed,'unknown');
  assert.equal(bindingSummary({...b,apps:[app(path2)]},s).readOnly,'stale');
  assert.ok(!JSON.stringify(bindingSummary(b,s)).includes('203.0.113.8'));
  assert.ok(!JSON.stringify(bindingSummary(b,s)).includes('xray'));
});
