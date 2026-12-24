import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captureOrganizer,planOrganizer,configuredPolicyRisks,riskSelectorRelation } from '../ui/js/organizer-plan.js';

// Synthetic configured data only. No native service, network, file probe or
// actual policy write; documentation IPs are inert fixture strings.
const app=(path,name='Fixture')=>({name,path});
const peer=(programPath='C:\\Fixture\\client.exe',address='203.0.113.1',port=443,proto='tcp')=>({programPath,address,port,proto});
const bubble=(id,apps,enabled=true,vpnServer)=>({id,name:'Fixture '+id,enabled,preset:null,apps,...(vpnServer?{vpnServer}:{})});
const policy=(bubbles,extra={})=>({mode:'bubble',speed:'fast',checkTargets:['https://example.invalid'],bubbles,...extra});
const success=r=>{assert.equal(r.ok,true,JSON.stringify(r));return r;};
const capture=(p,id='source')=>success(captureOrganizer(p,id)).capture;
const plan=(p,c,options)=>success(planOrganizer(p,c,options)).plan;
const dest=id=>({kind:'existing',id});
const exact='C:\\Fixture\\Twin.exe', different='D:\\Fixture\\Twin.exe';

test('copy default and explicit Move use exact frozen row identity, preserve unrelated configured records',()=>{
  const p=policy([bubble('source',[app(exact,'First'),app(exact,'Second'),app(different,'Other')]),bubble('target',[]),bubble('unrelated',[app('Other.exe')],false)]);
  const c=capture(p);
  assert.equal(Object.isFrozen(c.baseline),true);assert.equal(Object.isFrozen(c.rows[1].original),true);
  assert.equal(c.rows[1].ordinal,2);assert.equal(c.rows[1].rowIndex,1);assert.deepEqual(c.rows[1].original,p.bubbles[0].apps[1]);
  const copied=plan(p,c,{rowIndices:[1],target:dest('target')});
  assert.deepEqual(copied.nextPolicy.bubbles[0],p.bubbles[0]);assert.deepEqual(copied.nextPolicy.bubbles[1].apps,[app(exact,'Second')]);
  assert.equal(copied.summary.mode,'copy');assert.equal(copied.summary.copied,1);assert.equal(copied.summary.kept,1);
  const moved=plan(p,c,{ordinals:[2],mode:'move',target:dest('target')});
  assert.deepEqual(moved.nextPolicy.bubbles[0].apps,[app(exact,'First'),app(different,'Other')]);
  assert.deepEqual(moved.nextPolicy.bubbles[1].apps,[app(exact,'Second')]);assert.equal(moved.summary.moved,1);
  assert.deepEqual(moved.nextPolicy.bubbles[2],p.bubbles[2]);assert.equal(moved.nextPolicy.speed,p.speed);assert.deepEqual(p,c.baseline);
  assert.deepEqual(moved.summary.decisions,[{rowIndex:1,ordinal:2,action:'move'}]);
});

test('destination duplicates keep/skip safely; no global duplicate source deletion',()=>{
  const p=policy([bubble('source',[app(exact,'First'),app('Twin.exe','Broad'),app('%APPDATA%\\Twin.exe','Env')]),bubble('target',[app('c:\\fixture\\TWIN.EXE','Existing'),app('twin.exe','Other Broad'),app('%appdata%\\twin.exe','Other Env')])]);
  const c=capture(p);
  for(const mode of ['copy','move']){
    const result=plan(p,c,{ordinals:[1,2,3],mode,target:dest('target')});
    assert.equal(result.nextPolicy,null);assert.equal(result.summary.skipped,3);assert.equal(result.summary.kept,3);assert.equal(result.summary.sourceRemoved,0);
    assert.equal(result.summary.decisions[0].action,mode==='copy'?'skipDuplicate':'keepSource');
  }
  assert.equal(planOrganizer(p,c,{ordinals:[1,2,3],mode:'move',duplicates:'dropEquivalent',target:dest('target')}).code,'INVALID');
  assert.equal(planOrganizer(p,c,{ordinals:[1],mode:'copy',duplicates:'dropEquivalent',target:dest('target')}).ok,false);
  assert.deepEqual(p,c.baseline);
});

test('multiple selected duplicates use stable source order; same basename paths remain independent',()=>{
  const p=policy([bubble('source',[app(exact,'First'),app(exact,'Second'),app(different,'Other')]),bubble('target',[])]);
  const result=plan(p,capture(p),{ordinals:[3,2,1],mode:'move',target:dest('target')});
  assert.deepEqual(result.nextPolicy.bubbles[1].apps,[app(exact,'First'),app(different,'Other')]);
  assert.deepEqual(result.nextPolicy.bubbles[0].apps,[app(exact,'Second')]);
  assert.equal(result.summary.moved,2);assert.equal(result.summary.kept,1);
  assert.deepEqual(result.summary.decisions.map(x=>x.action),['move','keepSource','move']);
  const p2=policy([bubble('source',[app('C:\\Ä\\Twin.exe')]),bubble('target',[app('C:\\ä\\Twin.exe')])]);
  const distinct=plan(p2,capture(p2),{ordinals:[1],target:dest('target')});
  assert.equal(distinct.summary.added,1);assert.equal(distinct.nextPolicy.bubbles[1].apps.length,2);
  assert.equal(riskSelectorRelation('C:\\Ä\\Twin.exe','C:\\ä\\Twin.exe'),'same'); // safety comparison only, not dedup identity
});

test('new target one draft, default disabled Auto, source group retained even empty; explicit enabled',()=>{
  const pin=peer();const p=policy([bubble('source',[app(exact)],true,pin),bubble('taken',[])],{wholePc:{peers:[peer('C:\\VPN\\whole.exe','203.0.113.2',443,'udp')]}});
  const c=capture(p);
  const r=plan(p,c,{ordinals:[1],mode:'move',target:{kind:'new',name:'Taken'}});
  const newGroup=r.nextPolicy.bubbles.at(-1);
  assert.equal(newGroup.id,'taken-2');assert.equal(newGroup.enabled,false);assert.equal(newGroup.preset,null);assert.equal(newGroup.vpnServer,undefined);
  assert.deepEqual(newGroup.apps,[app(exact)]);assert.deepEqual(r.nextPolicy.bubbles[0],{...p.bubbles[0],apps:[]});
  assert.equal(r.summary.sourceEmpty,true);assert.equal(r.summary.createdTarget,true);assert.equal(r.summary.bindingChanged,true);assert.equal(r.summary.enabledChanged,true);
  assert.deepEqual(r.nextPolicy.wholePc,p.wholePc);
  const explicit=plan(p,c,{ordinals:[1],target:{kind:'new',name:'Enabled',enabled:true}});
  assert.equal(explicit.nextPolicy.bubbles.at(-1).enabled,true);assert.equal(explicit.nextPolicy.bubbles.at(-1).vpnServer,undefined);
  assert.equal(planOrganizer(p,c,{ordinals:[],target:{kind:'new',name:'Empty'}}).ok,false);
});

test('known distinct pins block newly introduced affected overlap, Move allowed only after conflict removed',()=>{
  const a=peer('C:\\VPN\\a.exe','203.0.113.1'),b=peer('D:\\VPN\\b.exe','203.0.113.2');
  const p=policy([bubble('source',[app(exact)],true,a),bubble('target',[],true,b)]);
  const c=capture(p);
  assert.equal(planOrganizer(p,c,{ordinals:[1],target:dest('target')}).code,'PIN_CONFLICT');
  assert.equal(plan(p,c,{ordinals:[1],mode:'move',target:dest('target')}).summary.moved,1);
  const dup=policy([bubble('source',[app(exact),app(exact)],true,a),bubble('target',[],true,b)]);
  assert.equal(planOrganizer(dup,capture(dup),{ordinals:[1],mode:'move',target:dest('target')}).code,'PIN_CONFLICT');
  const broad=policy([bubble('source',[app('Twin.exe')],true,a),bubble('target',[],true,b),bubble('third',[app(exact)],true,a)]);
  assert.equal(planOrganizer(broad,capture(broad),{ordinals:[1],mode:'move',target:dest('target')}).code,'PIN_CONFLICT');
  const disabled=policy([bubble('source',[app(exact)],true,a),bubble('target',[],false,b)]);
  assert.equal(plan(disabled,capture(disabled),{ordinals:[1],target:dest('target')}).summary.targetEnabled,false);
  const samePeer=policy([bubble('source',[app(exact)],true,a),bubble('target',[],true,{...a,programPath:'c:\\vpn\\A.EXE'})]);
  assert.equal(plan(samePeer,capture(samePeer),{ordinals:[1],target:dest('target')}).summary.bindingChanged,false);
});

test('pre-existing unrelated conflicts do not block unrelated safe Organizer, uncertain env warnings do not claim coverage',()=>{
  const a=peer('C:\\VPN\\a.exe','203.0.113.1'),b=peer('D:\\VPN\\b.exe','203.0.113.2');
  const p=policy([bubble('source',[app('Different.exe')]),bubble('target',[]),bubble('old1',[app(exact)],true,a),bubble('old2',[app('Twin.exe')],true,b)]);
  assert.equal(success(configuredPolicyRisks(p)).conflictCount,1);
  assert.equal(plan(p,capture(p),{ordinals:[1],target:dest('target')}).summary.added,1);
  const unclear=policy([bubble('source',[app('%APPDATA%\\Twin.exe')],true,a),bubble('target',[],true,b),bubble('third',[app(exact)],true,a)]);
  const r=plan(unclear,capture(unclear),{ordinals:[1],mode:'move',target:dest('target')});
  assert.ok(r.summary.possibleCount>0);assert.equal(r.summary.moved,1);
  const whole=policy([bubble('source',[app('Different.exe')],false),bubble('target',[],false)],{mode:'whole',wholePc:{peers:[peer('C:\\VPN\\whole.exe','203.0.113.2',443,'udp')]}});
  const stored=plan(whole,capture(whole),{ordinals:[1],target:dest('target')});assert.equal(stored.summary.wholeMode,true);assert.equal(stored.summary.sourceEnabled,false);assert.equal(stored.summary.targetEnabled,false);
});

test('global transport reservations include disabled bubble peers and Whole PC peers; env possible advisory',()=>{
  const disabledPin=peer('C:\\Fixture\\Twin.exe','203.0.113.1');
  const base=[bubble('source',[app(exact)]),bubble('target',[]),bubble('disabled',[],false,disabledPin)];
  for(const value of [policy(base),policy([bubble('source',[app('Twin.exe')]),bubble('target',[])],{wholePc:{peers:[peer(exact,'203.0.113.1',443,'udp')]}}),policy([bubble('source',[app('C:\\VPN\\happ.exe')]),bubble('target',[])])]){
    const r=planOrganizer(value,capture(value),{ordinals:[1],target:dest('target')});assert.equal(r.code,'RESERVED');
  }
  const unclear=policy([bubble('source',[app('%APPDATA%\\Twin.exe')]),bubble('target',[]),bubble('disabled',[],false,disabledPin)]);
  const result=plan(unclear,capture(unclear),{ordinals:[1],target:dest('target')});assert.ok(result.summary.reservedPossibleCount>0);
  const risk=success(configuredPolicyRisks(policy(base)));
  assert.ok(risk.reservedCount>0);assert.ok(!JSON.stringify(risk).includes('203.0.113'));assert.ok(!JSON.stringify(risk).includes('Fixture\\\\Twin.exe'));
});

test('stale full baseline, exact selection, target shape and complete size/count limits fail atomically',()=>{
  const p=policy([bubble('source',[app(exact)]),bubble('target',[])]);const c=capture(p);
  assert.equal(planOrganizer({...p,speed:'eco'},c,{ordinals:[1],target:dest('target')}).code,'STALE');
  assert.equal(planOrganizer(p,c,{ordinals:[1],target:dest('source')}).code,'SAME_SOURCE');
  for(const selection of [{ordinals:[1,1]},{ordinals:[0]},{ordinals:[2]},{ordinals:[1],rowIndices:[0]},{rowIndices:[-1]},{rowIndices:['0']},{ordinals:[1],mode:'bad'}])assert.equal(planOrganizer(p,c,{target:dest('target'),...selection}).ok,false);
  const full=policy([bubble('source',[app(exact)]),bubble('target',Array.from({length:50},(_,i)=>app('a'+i+'.exe')))]);
  assert.equal(planOrganizer(full,capture(full),{ordinals:[1],target:dest('target')}).code,'LIMIT');
  const groups=policy([bubble('source',[app(exact)]),...Array.from({length:31},(_,i)=>bubble('b'+i,[]))]);
  assert.equal(planOrganizer(groups,capture(groups),{ordinals:[1],target:{kind:'new',name:'new'}}).code,'LIMIT');
  assert.deepEqual(p,c.baseline);assert.equal(planOrganizer(p,c,{ordinals:[1],target:{kind:'new',name:'x'.repeat(61)}}).ok,false);
  const bigApp=i=>app('C:\\'+('я'.repeat(240))+i+'.exe','😀'.repeat(80));
  const big=policy([bubble('source',[bigApp(0)]),bubble('target',[]),...Array.from({length:8},(_,n)=>bubble('big-'+n,Array.from({length:50},(_,i)=>bigApp(i))))]);
  assert.equal(captureOrganizer(big,'source').code,'SIZE');
});
test('risk sample caps do not undercount known pairs; focused rows and Auto advisories are exact',()=>{
  const a=peer('C:\\VPN\\a.exe','203.0.113.1'),b=peer('D:\\VPN\\b.exe','203.0.113.2');
  const rows=Array.from({length:50},()=>app('Twin.exe'));
  const p=policy([bubble('source',rows,true,a),bubble('target',rows,true,b)]);
  const all=success(configuredPolicyRisks(p));assert.equal(all.conflictCount,2500);assert.equal(all.conflicts.length,128);assert.equal(all.truncated,true);
  const focused=success(configuredPolicyRisks(p,{focusBubbleId:'source',focusRowIndices:[2]}));
  assert.equal(focused.conflictCount,50);assert.equal(focused.conflicts.length,50);assert.ok(focused.conflicts.every(r=>r.left.rowIndex===2));
  const auto=policy([bubble('source',[app('Twin.exe')],true,a),bubble('target',[app(exact)],true)]);
  const advisory=success(configuredPolicyRisks(auto));assert.equal(advisory.conflictCount,0);assert.equal(advisory.possibleCount,1);assert.equal(advisory.possible[0].reason,'autoPinnedOverlap');
});

test('near persisted byte boundary: valid captured policy cannot produce oversized copy or mutate input',()=>{
  const chosen=app('C:\\'+('😀'.repeat(253))+'.exe','😀'.repeat(80));
  const filler=i=>app('C:\\'+('я'.repeat(240))+i+'.exe','я'.repeat(80));
  const p=policy([bubble('source',[chosen]),bubble('target',[])]);
  const size=v=>new TextEncoder().encode(JSON.stringify(v,null,2)).length, cap=256*1024;
  outer:for(let n=0;n<28;n++){
    const group=bubble('bulk-'+n,[]);p.bubbles.push(group);
    for(let i=0;i<50;i++){
      group.apps.push(filler(i));if(size(p)>cap){group.apps.pop();break outer;}
    }
  }
  assert.ok(size(p)<=cap&&size(p)>cap-1500);
  const c=capture(p);
  assert.equal(planOrganizer(p,c,{ordinals:[1],target:dest('target')}).code,'SIZE');
  assert.deepEqual(p,c.baseline);
});

test('malformed explicit controls cannot silently select defaults or copy a new binding',()=>{
  const p=policy([bubble('source',[app(exact)]),bubble('target',[])]),c=capture(p);
  for(const selection of [{ordinals:[1],mode:null,target:dest('target')},{ordinals:[1],duplicates:null,target:dest('target')},
    {ordinals:[1],target:{kind:'new',name:'new',enabled:'true'}},{ordinals:[1],target:{kind:'new',name:'new',vpnServer:peer()}},
    {ordinals:[1],target:{kind:'existing',id:'target',enabled:true}},{ordinals:[1],target:dest('target'),extra:true}])assert.equal(planOrganizer(p,c,selection).ok,false);
});