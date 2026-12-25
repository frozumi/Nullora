import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeConnectionCatalog as catalog, normalizeConnectionImport as draft,
  planCatalogAction as plan, revalidateCatalogAction as args, catalogActionApplied as applied,
  sameConnectionCatalog as same, connectionCenter as center,
} from '../ui/js/connection-center-model.js';

const caps={clipboardImport:true,subscriptionFetch:false,connectionActivation:false};
const entry=(kind='vless',extra={})=>({name:'Demo',kind,security:kind==='vless'?'reality':null,
  transport:kind==='vless'?'tcp':null,status:kind==='subscription'?'sourceStored':'stored',canConnect:false,...extra});
const row=(id,kind='vless',extra={})=>({...entry(kind),id,source:'clipboard',...extra});
const wire=(profiles=[row('A'),row('B','subscription')],extra={})=>({version:1,session:'fixture',revision:4,profiles,capabilities:{...caps},...extra});
const dWire=(profiles=[entry('openvpn'),entry('wireguard')],extra={})=>({version:1,session:'fixture',revision:4,draftId:'new-draft',skipped:0,profiles,...extra});
const side=(state='unique',ageMs=10)=>({version:1,managed:{activationAvailable:false},external:{
 state,ageMs,candidateCount:state==='unique'?1:0,candidates:state==='unique'?[{kind:'happ',name:'Test tunnel',selected:true}]:[],truncated:false}});
const state=()=>({offline:false,forbidden:false,policyFresh:true,policyPending:false,pipe:'nullora',
  policy:{mode:'bubble',bubbles:[],checkTargets:['https://example.invalid/fixture']},
  status:{state:'OK',busy:null,dryRun:false,mode:'bubble',canary:null,lastFailure:null,checksEnabled:true,
    lastCheck:{agoS:1,ok:true,viaTunnel:true},rules:{set:'normal',verified:true,filters:2},
    tunnel:{alias:'Test tunnel'},connectionCenter:side()}});
const ok=(s,age=0)=>center(s,null,{elapsedMs:age});

test('accepts stored metadata only for supported inert profile families; no remote or managed activation',()=>{
  const base=catalog(wire([row('1','vless'),row('2','subscription'),row('3','openvpn'),row('4','wireguard')]));
  assert.equal(base.state,'ready');assert.equal(base.capabilities.connectionActivation,false);
  assert(Object.isFrozen(base.profiles));assert(Object.isFrozen(base.profiles[2]));assert.equal(catalog(null).state,'unavailable');
  for(const raw of [wire([],{version:2}),wire([row('a'),row('a')]),
    wire([row('a','wg')]),wire([row('a','openvpn',{security:'tls'})]),
    wire([row('a','openvpn',{status:'connected'})]),wire([row('a','vless',{transport:'ws'})]),
    wire([row('a','subscription',{canConnect:true})]),wire([],{revision:'4'}),
    wire([],{capabilities:{...caps,subscriptionFetch:true}}),wire([],{private:'TOP-SECRET'})])
    assert.equal(catalog(raw).state,'invalid');
  assert.equal(same(base,{...base}),false);
});
test('refuses private-looking native fields and metadata, does not echo invalid content',()=>{
  const bad=['vless://USER@EXAMPLE','https://host.example/path?token=abcdef','PrivateKey = value',
    '\\\\host\\private','C:\\Users\\fixture\\private.conf','203.0.113.4:443','[2001:db8::42]:443',
    'cee3ef81-597c-494c-bf84-476f063c4b50','<img src=x>','A'.repeat(44),'bad\u202Elabel',' bad'];
  for(const name of bad){
    const c=catalog(wire([row('first','vless',{name})]));assert.equal(c.state,'invalid',name);
    assert.equal(JSON.stringify(c).includes(name),false,name);
    assert.equal(draft(dWire([entry('vless',{name})]),catalog(wire())),null,name);
  }
  assert.equal(catalog(wire([row('a','vless',{name:'Домашнее подключение 💠'})])).state,'ready');
});
test('opaque draft and unchanged full catalog required to produce exact native arguments',()=>{
  const base=catalog(wire()),good=draft(dWire(),base);assert(good);
  const review=plan(base,{kind:'commit',draft:good});assert.equal(review.added,2);
  assert.deepEqual(args(review,catalog(wire())),{action:'commit',args:{session:'fixture',revision:4,draftId:'new-draft'}});
  for(const c of [catalog(wire(undefined,{revision:5})),catalog(wire(undefined,{session:'different'})),catalog(wire([row('A'),row('C','subscription')]))])
    assert.equal(args(review,c),null);
  for(const raw of [dWire([]),dWire(undefined,{session:'other'}),dWire(undefined,{revision:5}),dWire(undefined,{more:'raw'}),
    dWire(Array(51).fill(entry())),dWire([entry('vless',{accessToken:'secret'})])])assert.equal(draft(raw,base),null);
  assert.equal(plan(base,{kind:'commit',draft:{...good}}),null);
  assert.equal(args({...review},base),null);
  assert.equal(plan(catalog(wire(Array.from({length:200},(_,i)=>row(String(i))))),{kind:'commit',draft:good}),null);
});
test('commit acknowledgment must append exact reviewed metadata, preserve prior rows, and increment generation exactly once',()=>{
  const base=catalog(wire()),d=draft(dWire(),base),p=plan(base,{kind:'commit',draft:d});
  const rows=[row('A'),row('B','subscription'),row('C','openvpn'),row('D','wireguard')];
  const next=ps=>catalog(wire(ps,{revision:5}));
  assert.equal(applied(p,next(rows)),true);
  for(const wrong of [next(rows.slice(0,3)),next([rows[1],rows[0],...rows.slice(2)]),
    next([...rows.slice(0,3),row('D','wireguard',{name:'different'})]),
    next([rows[0],rows[1],rows[3],rows[2]]),catalog(wire(rows,{revision:6})),
    catalog(wire(rows,{session:'restart',revision:5})),base])assert.equal(applied(p,wrong),false);
  assert.equal(applied({...p},next(rows)),false);
});
test('rename and remove are scope-bound, require no unrelated mutation and never use name as identity',()=>{
  const base=catalog(wire()),rename=plan(base,{kind:'rename',id:'A',name:'Home profile'}),del=plan(base,{kind:'remove',id:'B'});
  assert.deepEqual(args(rename,base).args,{session:'fixture',revision:4,id:'A',name:'Home profile'});
  assert.deepEqual(args(del,base).args,{session:'fixture',revision:4,id:'B'});
  assert.equal(applied(rename,catalog(wire([row('A','vless',{name:'Home profile'}),row('B','subscription')],{revision:5}))),true);
  assert.equal(applied(rename,catalog(wire([row('B','subscription'),row('A','vless',{name:'Home profile'})],{revision:5}))),false);
  assert.equal(applied(del,catalog(wire([row('A')],{revision:5}))),true);
  assert.equal(applied(del,catalog(wire([row('A','vless',{name:'not reviewed'})],{revision:5}))),false);
  for(const name of ['',' Demo ','vless://secret@example.com','Demo'])assert.equal(plan(base,{kind:'rename',id:'A',name}),null);
  assert.equal(plan(base,{kind:'remove',id:'UNKNOWN'}),null);
});
test('external adapter and guard check are separate, bounded and freshness-based, never claim Bubble routing',()=>{
  const s=state(),good=ok(s);assert.equal(good.external.state,'unique');assert.equal(good.guard.state,'checked');assert.equal(good.managedActivation,false);
  assert.equal(ok(s,4990).external.state,'unique');assert.equal(ok(s,4991).external.state,'stale');assert.notEqual(ok(s,5001).guard.state,'checked');
  const cfg=(mut)=>{const a=state();mut(a);return ok(a)};
  for(const mutate of [s=>s.status.tunnel.alias='another',s=>s.status.rules.verified=false,s=>s.status.state='BREACH',
    s=>s.status.canary={leaked:true,agoS:3},s=>s.status.canary={},s=>s.status.busy='rules',
    s=>s.policyPending=true,s=>s.policyFresh=false,s=>s.status.lastFailure={},s=>s.pipe=null,
    s=>s.status.lastCheck.agoS=100,s=>s.status.lastCheck.ok=false,s=>s.status.lastCheck.viaTunnel=false,
    s=>s.policy.mode='whole',s=>s.policy.checkTargets=[],s=>s.status.connectionCenter=null,
    s=>s.status.connectionCenter.external.candidates[0].selected=false,s=>s.status.dryRun=true,s=>s.forbidden=true]) {
    assert.notEqual(cfg(mutate).guard.state,'checked');
  }
  assert.equal(cfg(s=>delete s.status.connectionCenter).external.state,'legacy');
  assert.equal(cfg(s=>s.offline=true).external.state,'offline');
  assert.equal(cfg(s=>s.status.connectionCenter.external.rawConfig='oops').external.state,'invalid');
});
test('real ambiguity may be truncated; inconsistent single selection, counts or truncated bit invalidates metadata',()=>{
  const s=state(),e=s.status.connectionCenter.external;
  Object.assign(e,{state:'ambiguous',candidateCount:20,truncated:true,candidates:Array.from({length:16},(_,i)=>({selected:false,kind:'other',name:'Tunnel '+i}))});
  assert.equal(ok(s).external.state,'ambiguous');assert.notEqual(ok(s).guard.state,'checked');
  e.candidates[5].selected=true;assert.equal(ok(s).external.state,'invalid');e.candidates[5].selected=false;e.truncated=false;
  assert.equal(ok(s).external.state,'invalid');e.truncated=true;e.candidates.pop();assert.equal(ok(s).external.state,'invalid');
});