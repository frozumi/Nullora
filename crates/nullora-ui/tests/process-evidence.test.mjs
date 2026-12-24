import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectProcessEvidence,compareProcessEvidence,processEvidenceReport,PROCESS_EVIDENCE_MAX_ROWS } from '../ui/js/process-evidence.js';

const root='C:\\Fixture\\First\\same.exe', other='D:\\Another\\same.exe';
const local='C:\\Users\\PrivateFixture\\Shared\\helper.exe';
const row=(patch={})=>({bubbleId:'alpha',pid:42,start:'18446744073709551615',role:'descendant',sharedKind:'browser',
  name:'Fixture Helper',path:local,rule:'verifiedPath',...patch});
const sample=(patch={})=>({version:1,session:'fixture-session-opaque',policyRevision:2,generation:3,
  outcome:'sampled',ageMs:203,partial:false,truncated:false,rows:[row(),row({bubbleId:'beta',role:'configured'})],...patch});
function input(sidecar=sample()) {
  const bubbles=[{id:'alpha',enabled:true,name:'Same label',apps:[{name:'Same',path:root},{name:'Same',path:other}]},
    {id:'beta',enabled:true,name:'Same label',apps:[{name:'Same',path:other}]}];
  return {pipe:'private-fixture-pipe',policyFresh:true,policyPending:false,offline:false,forbidden:false,
    policy:{mode:'bubble',bubbles},status:{mode:'bubble',state:'OK',dryRun:false,busy:null,checksEnabled:true,
      tunnel:{alias:'Fixture tunnel'},lastCheck:{ok:true,viaTunnel:true,agoS:2},canary:null,lastFailure:null,
      rules:{set:'normal',filters:6,verified:true,coveredApps:{alpha:[root],beta:[]},reservedApps:{alpha:[],beta:[]}},
      bubble:{processes:[{pid:42,bubble:'alpha'}],coveredProcesses:[42]},processEvidence:sidecar}};
}
const inspect=(snapshot,group='alpha',opts)=>inspectProcessEvidence(snapshot,{bubbleId:group},opts);
const read=(patch={},group)=>inspect(input(sample(patch)),group);
test('each exact bubble sees its membership, independent roles and selected configured count',()=>{
  const a=read(),b=read({},'beta');
  assert.equal(a.state,'ready');assert.equal(a.configuredCount,2);assert.equal(b.configuredCount,1);
  assert.deepEqual(a.counts,{observed:1,configured:0,descendant:1,shared:1,verifiedPath:1,notInPlan:0,unknown:0});
  assert.equal(b.rows[0].role,'configured');assert.equal(a.rows[0].shared,true);
  assert.equal(a.rows[0].sharedKind,'browser');assert.equal(a.rows[0].start,'18446744073709551615');
  assert.equal(a.rows[0].path,local);assert.equal(a.rows[0].bubbleId,undefined);
  assert.equal(read({rows:[row()]}).rows[0].shared,false,'a browser category alone does not demonstrate multi-bubble membership');
});
test('fresh empty sample differs from missing or unsupported observation, legacy data is never substituted',()=>{
  const empty=read({rows:[]});assert.equal(empty.state,'ready');assert.equal(empty.counts.observed,0);
  for(const raw of [undefined,null,{version:2},sample({outcome:'unavailable',generation:0,ageMs:null,rows:[]})]){
    const s=input();s.status.processEvidence=raw;
    const m=inspect(s);assert.equal(m.state,'unavailable');assert.equal(m.counts,null);assert.equal(m.canReport,false);assert.equal(processEvidenceReport(m),null);
  }
  assert.equal(read({outcome:'unavailable',ageMs:1,rows:[]}).state,'invalid');
});
test('PID reuse, duplicate owner, invalid or contradictory identities fail closed even in other groups',()=>{
  for(const rows of [
    [row(),row()],[row(),row({bubbleId:'beta',start:'7'})],[row(),row({bubbleId:'beta',path:other})],
    [row(),row({bubbleId:'beta',sharedKind:'none'})],[row(),row({bubbleId:'beta',rule:'notInPlan'})],
    [row({bubbleId:'gamma'})],[row({pid:4})],[row({pid:2**32})],[row({pid:'42'})],
    [row({start:'0'})],[row({start:17})],[row({start:'18446744073709551616'})],[row({start:'01'})],
    [row({path:'helper.exe'})],[row({path:null,rule:'verifiedPath'})],[row({name:'hidden\u202ereversed'})],
    [row({name:'\u754c'.repeat(342)})],[row({role:'root'})],[row({rule:'active'})]
  ]) {const m=read({rows});assert.equal(m.state,'invalid');assert.deepEqual(m.rows,[]);assert.equal(m.counts,null);}
  const s=input();s.policy.bubbles[1].enabled=false;
  assert.equal(inspect(s).state,'invalid');
  assert.equal(read({rows:[row({path:null,rule:'unknown'})]}).rows[0].rule,'unknown');
});
test('bounded wire and unknown malformed metadata cannot create positives',()=>{
  const rows=Array.from({length:PROCESS_EVIDENCE_MAX_ROWS},(_,i)=>row({pid:100+i}));
  assert.equal(read({rows}).counts.observed,256);
  assert.equal(read({rows:[...rows,row()]}).state,'invalid');
  for(const patch of [{version:'1'},{session:''},{session:'bad\nkey'},{policyRevision:0},{generation:0},
    {outcome:'success'},{ageMs:-1},{ageMs:'5'},{partial:null},{truncated:0},{rows:null}])assert.equal(read(patch).state,'invalid');
  assert.equal(read({ageMs:0,rows:[]}).ageMs,0);
});
test('retained, incomplete, capped and old samples can illustrate last known rows but never assert live rules or deltas',()=>{
  for(const [patch,state] of [[{outcome:'retained'},'retained'],[{partial:true},'partial'],[{truncated:true},'partial'],
    [{ageMs:5001},'stale'],[{outcome:'retained',ageMs:9000,truncated:true},'retained']]){
    const m=read(patch);assert.equal(m.state,state);assert.equal(m.rows.length,1);
    assert.equal(m.rows[0].rule,'unknown');assert.equal(m.canCompare,false);assert.equal(m.canReport,true);
    assert.equal(compareProcessEvidence(m,read({generation:4})).state,'unavailable');
    const report=processEvidenceReport(m);assert.equal(report.state,state);assert.equal(report.verifiedPath,0);
  }
  assert.equal(read({ageMs:5000}).state,'ready');
  assert.equal(inspect(input(sample({ageMs:4999})),'alpha',{elapsedMs:2}).state,'stale');
  assert.equal(inspect(input(),'alpha',{elapsedMs:-1}).state,'invalid');
});
test('current bubble policy, modes, dry run and busy/offline state are explicit without rows',()=>{
  for(const [edit,state] of [
    [s=>s.offline=true,'offline'],[s=>s.forbidden=true,'offline'],[s=>s.status=null,'offline'],
    [s=>s.status.busy='policy','busy'],[s=>s.policyPending=true,'busy'],[s=>s.policyFresh=false,'mismatch'],
    [s=>s.policy.mode='whole','mismatch'],[s=>s.status.mode=s.policy.mode='whole','whole'],
    [s=>s.policy.bubbles[0].enabled=false,'disabled'],[s=>s.status.dryRun=true,'test'],
    [s=>delete s.status.dryRun,'invalid'],[s=>s.pipe=null,'mismatch'],[s=>s.policy.bubbles[1].id='alpha','mismatch']
  ]){
    const s=input();edit(s);const m=inspect(s);assert.equal(m.state,state);assert.equal(m.rows.length,0);assert.equal(m.counts,null);
  }
  assert.equal(inspect(input(),'does-not-exist').configuredCount,null);
});
test('rule facts downgrade when global evidence is weak; path-plan absence does not mean lack of VPN',()=>{
  assert.equal(read({rows:[row({rule:'notInPlan'})]}).rows[0].rule,'notInPlan');
  for(const edit of [s=>s.state='DOWN',s=>s.state='LOCKDOWN',s=>s.lastFailure={text:'private'},s=>s.canary={leaked:true},
    s=>s.checksEnabled=false,s=>s.lastCheck.agoS=91,s=>s.lastCheck.viaTunnel=false,s=>s.tunnel=null,
    s=>s.rules.set='off',s=>s.rules.verified=false,s=>s.rules.filters=0,s=>s.rules.coveredApps.unknown=[root]]) {
    const s=input();edit(s.status);const m=inspect(s);assert.equal(m.rows[0].rule,'unknown');assert.equal(m.counts.verifiedPath,0);
  }
  const timed=input();timed.status.lastCheck.agoS=90;
  assert.equal(inspect(timed,'alpha',{elapsedMs:1}).rows[0].rule,'unknown');
  const pin=input();pin.policy.bubbles[0].vpnServer={proto:'tcp',address:'192.0.2.1',port:443,programPath:root};
  assert.equal(inspect(pin).rows[0].rule,'unknown');
  pin.status.bubbleServers={alpha:true};assert.equal(inspect(pin).rows[0].rule,'verifiedPath');
});
test('compare identities without rounding u64, guessing exits, baseline-mixing or treating cached read as change',()=>{
  const old=read(),same=read({ageMs:500}),next=read({generation:4,rows:[
    row({start:'18446744073709551614'}),row({pid:49,start:'9',rule:'unknown'})]});
  assert.deepEqual(compareProcessEvidence(old,next),{state:'compared',added:2,removed:1,unchanged:0});
  assert.deepEqual(compareProcessEvidence(old,same),{state:'same',added:null,removed:null,unchanged:null});
  const retained=compareProcessEvidence(old,read({generation:5,rows:[row(),row({pid:49,start:'9'})]}));
  assert.deepEqual(retained,{state:'compared',added:1,removed:0,unchanged:1});
  for(const m of [read({session:'restart'}),read({generation:2}),read({policyRevision:3}),read({},'beta'),
    read({rows:[]}),read({rows:[row()]}),read({outcome:'retained'}),read({truncated:true}),{}]) {
    assert.equal(compareProcessEvidence(old,m).state,'unavailable');
  }
  for(const edit of [s=>s.pipe='new-pipe',s=>s.policy.bubbles[0].apps.reverse()]) {
    const s=input(sample({generation:4}));edit(s);assert.equal(compareProcessEvidence(old,inspect(s)).state,'unavailable');
  }
});
test('selected report is an immutable allowlist; cannot export raw identity, fake model or comparison from another selection',()=>{
  const first=read(),second=read({generation:4}),diff=compareProcessEvidence(first,second);
  const report=processEvidenceReport(second,diff);
  assert.deepEqual(Object.keys(report).sort(),[
    'format','state','partial','truncated','configuredSelectors','observed','configured','descendant','shared','verifiedPath','notInPlan',
    'unknown','comparison','added','removed','unchanged'].sort());
  assert.equal(report.comparison,'compared');assert.equal(report.unchanged,1);
  assert.equal(processEvidenceReport(read({generation:4,ageMs:300}),diff).comparison,'compared');
  assert.equal(processEvidenceReport(read({generation:4,ageMs:9000}),diff).comparison,'unavailable');
  assert.equal(processEvidenceReport(read({generation:4,rows:[]}),diff).comparison,'unavailable');
  for(const marker of ['alpha','beta','PrivateFixture','Fixture','18446744073709551615','fixture-session','42','pipe','.exe',':\\','192.0.2.1']){
    assert.ok(!JSON.stringify(report).includes(marker),marker);
  }
  assert.equal(processEvidenceReport({...second,raw:'secret'},diff),null);
  assert.equal(processEvidenceReport(second,{state:'compared',added:'secret',removed:3,unchanged:1}).comparison,'unavailable');
  assert.equal(processEvidenceReport(read({generation:4},'beta'),diff).added,null);
  assert.ok(Object.isFrozen(second.rows[0])&&Object.isFrozen(second.counts)&&Object.isFrozen(report));
});

test('publish exact Win32 file facts only for well-formed drive or UNC paths, not device or traversal strings',()=>{
  for (const path of [String.raw`C:\Apps\sample.exe`,String.raw`\\?\C:\Apps\sample.exe`,
    String.raw`\\files\share\sample.exe`,String.raw`\\?\UNC\files\share\sample.exe`]) assert.equal(read({rows:[row({path})]}).rows[0].rule,'verifiedPath');
  for (const path of [String.raw`C:\Apps\..\Else\sample.exe`,String.raw`\\.\pipe\sample`,
    String.raw`C:\Apps\wild*.exe`,String.raw`C:\Apps\sample.exe:alt`]) assert.equal(read({rows:[row({path})]}).state,'invalid');
});
