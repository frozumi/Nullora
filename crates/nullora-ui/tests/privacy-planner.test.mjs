import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeHistoryRetention as norm, planHistoryRetention as prepare,
  revalidateHistoryRetention as confirm, historyRetentionActionApplied as applied,
  privacyRecommendations as recommend, planPrivacyRecommendation as review,
  revalidatePrivacyPlan as act } from '../ui/js/privacy-planner.js';

const fresh={elapsedMs:0,nowMs:100};
const on=(days=30,extra={})=>({version:1,session:'abcdef-123-0',revision:'9007199254740993',
  configuredDays:days,days,enforced:true,state:'active',lastSweepAt:1_800_000_000_000,...extra});
const off=(extra={})=>on(null,{state:'off',enforced:false,lastSweepAt:null,...extra});
const pending=(days=7,extra={})=>on(null,{state:'cleanupPending',configuredDays:days,enforced:false,lastSweepAt:null,...extra});
function snap(retention=on()){
  return {pipe:'nullora',statusReceivedAt:100,offline:false,forbidden:false,policyFresh:true,policyPending:false,
    prefs:{notify:false,theme:'dark'},policy:{schemaVersion:1,mode:'bubble',bubbles:[{id:'secret-group'}],logDays:90,
      exceptions:[{note:'PRIVATE_LOCAL_NOTE',cidr:'198.51.100.70/32'}]},
    status:{dryRun:false,busy:null,state:'OK',mode:'bubble',canary:null,lastFailure:null,rules:{verified:true,set:'normal',filters:12},
      lastCheck:{ok:true,viaTunnel:true,agoS:4},checksEnabled:true,tunnel:{alias:'T'},historyRetention:retention,
      connectionCenter:{version:1,external:{state:'none'}}}};
}
test('journal retention metadata is distinct from policy.logDays; invalid data never becomes enforced',()=>{
  assert.equal(norm(null).state,'legacy');assert.equal(norm(off()).state,'off');assert.equal(norm(on()).days,30);
  assert.equal(norm(pending()).enforced,false);assert.equal(norm(on(90,{revision:'18446744073709551615'})).state,'active');
  for(const x of [on(8,{session:'secret words'}),on(7,{revision:1}),on(90,{revision:'18446744073709551616'}),
    on(6),on(91),on(7,{revision:'01'}),off({days:7}),off({enforced:true}),on(30,{configuredDays:7}),
    pending(7,{days:7}),on(7,{lastSweepAt:null}),on(30,{unknown:'secret'}),on(30,{state:'failed'})])
    assert.equal(norm(x).state,'invalid');
  const no=snap();delete no.status.historyRetention;
  assert.equal(prepare(no,7,fresh),null);assert(!recommend(no,fresh).some(x=>x.action==='setHistoryRetention'));
});
test('retention changes pin service session, u64 revision, exact policy and one reviewed duration',()=>{
  const s=snap(),p=prepare(s,7,fresh);assert.equal(p.risk,'historyRemoval');
  const req={cmd:'setHistoryRetention',expectedSession:'abcdef-123-0',expectedRevision:'9007199254740993',days:7,confirm:true};
  assert.deepEqual(confirm(p,s,fresh),req);assert.deepEqual(confirm(p,s,{...fresh,nowMs:120100}),req);
  assert.equal(prepare(s,30,fresh),null);assert.equal(prepare(s,91,fresh),null);assert.equal(prepare(s,'7',fresh),null);
  const extended=prepare(s,90,fresh);assert.equal(extended.risk,'retentionSettings');
  assert.equal(prepare(s,null,fresh).risk,'retentionSettings');assert.equal(prepare(snap(off()),7,fresh).risk,'historyRemoval');
  for(const change of [s=>s.status.historyRetention.session='feed-1',s=>s.status.historyRetention.revision='9007199254740994',
    s=>s.status.historyRetention=pending(),s=>s.policy.logDays=7,s=>s.pipe='new',s=>s.offline=true,
    s=>s.forbidden=true,s=>s.policyFresh=false,s=>s.policyPending=true,s=>s.status.busy='rules',s=>s.status.dryRun=true]){
    const c=snap();change(c);assert.equal(confirm(p,c,fresh),null);
  }
  assert.equal(confirm({...p},s,fresh),null);assert.equal(confirm(p,s,{elapsedMs:5001,nowMs:101}),null);
  assert.equal(confirm(p,s,{...fresh,nowMs:99}),null);assert.equal(confirm(p,s,{...fresh,nowMs:120101}),null);
  s.status.historyRetention.lastSweepAt+=1000;assert.deepEqual(confirm(p,s,fresh),req,'normal sweep does not invalidate same setting');
});
test('a configured delay, wrong epoch, wrong setting or unconfirmed cleanup cannot masquerade as success',()=>{
  const p=prepare(snap(),7,fresh),next={revision:'9007199254740994'};
  assert.equal(applied(p,on(7,next)),'applied');assert.equal(applied(p,pending(7,next)),'pending');
  assert.equal(applied(p,on(7,{...next,session:'abc-a'})),'unknown');assert.equal(applied(p,on(7)),'unknown');
  assert.equal(applied(p,on(7,{revision:'9007199254740995'})),'unknown');
  assert.equal(applied(p,on(30,next)),'unknown');assert.equal(applied({...p},on(7,next)),'unknown');
  const disable=prepare(snap(),null,fresh);assert.equal(applied(disable,off(next)),'applied');
});
test('recommendations are constructed from local evidence only and contain no local identities or endpoints',()=>{
  const s=snap(),list=recommend(s,fresh);assert.equal(JSON.stringify(list).includes('PRIVATE_LOCAL_NOTE'),false);
  assert.equal(JSON.stringify(list).includes('198.51.100.70'),false);assert.equal(JSON.stringify(list).includes('secret-group'),false);
  assert(list.find(x=>x.id==='enableAlerts'));assert(list.find(x=>x.id==='shorterRetention'));assert(list.find(x=>x.id==='reviewDirect'));
  for(const flag of ['offline','forbidden']){const c=snap();c[flag]=true;assert.deepEqual(recommend(c,fresh),[]);}
  assert.deepEqual(recommend(s,{...fresh,elapsedMs:-1}),[]);assert.deepEqual(recommend(s,{...fresh,elapsedMs:5001}),[]);
  const pendingScope=snap();pendingScope.status.busy='rules';const result=recommend(pendingScope,fresh);
  assert.equal(result.length,1);assert.equal(result[0].canReview,false);assert.equal(review(pendingScope,result[0].id,fresh),null);
  assert.equal(recommend(snap(off()),fresh).some(x=>x.id==='shorterRetention'),false);
  assert.equal(recommend(snap(pending()),fresh).some(x=>x.action==='setHistoryRetention'),false);
});
test('local alert recommendation is inert until controller confirms, immutable, narrowed to one preference, stale plans refused',()=>{
  const s=snap(),p=review(s,'enableAlerts',fresh);assert(Object.isFrozen(p));assert(Object.isFrozen(p.proposed));
  assert.equal(s.prefs.notify,false);assert.deepEqual(act(p,s,fresh),{action:'enableAlerts',patch:{notify:true}});
  const other=snap();other.policy.bubbles[0].id='changed';assert.equal(act(p,other,fresh),null);
  assert.equal(act(p,s,{...fresh,nowMs:120101}),null);assert.equal(act({...p},s,fresh),null);
  s.prefs.notify=true;assert.equal(act(p,s,fresh),null);assert.equal(review(s,'enableAlerts',fresh),null);
});
test('privacy recommendation converts only to guarded retention request and cannot use stale revisions or foreign plans',()=>{
  const s=snap(),p=review(s,'shorterRetention',fresh),result=act(p,s,fresh);assert.equal(result.action,'setHistoryRetention');
  assert.equal(result.request.cmd,'setHistoryRetention');assert.equal(result.request.days,7);
  assert.equal(result.request.expectedRevision,s.status.historyRetention.revision);assert.equal(result.request.expectedSession,s.status.historyRetention.session);
  assert.equal(s.policy.logDays,90);assert.equal(s.status.historyRetention.days,30);assert.equal(result.nextPolicy,undefined);
  assert.equal(act(p,snap(on(30,{revision:'9007199254740994'})),fresh),null);
  assert.equal(act(p,snap(on(30,{session:'fa'})),fresh),null);
  assert.equal(applied(result.retentionPlan,on(7,{revision:'9007199254740994'})),'applied');
});
test('navigation hints never request network checks, rule changes or echo contents of private facts',()=>{
  const s=snap();s.status.lastCheck={ok:false,viaTunnel:false,agoS:0};
  assert.deepEqual(act(review(s,'checkFailed',fresh),s,fresh),{action:'openCheck'});
  const p=review(s,'connectionUnknown',fresh);assert.deepEqual(act(p,s,fresh),{action:'openConnections'});
  s.status.connectionCenter.external.state='unique';assert.equal(act(p,s,fresh),null);
  assert.equal(review(s,'executeShell',fresh),null);
});
