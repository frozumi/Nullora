import { test } from 'node:test';
import assert from 'node:assert/strict';
import {MAX_PROFILE_BYTES,MAX_POLICY_BYTES,parseProfileText,describeProfileImport,planProfileImport,buildProfileExport} from '../ui/js/profile-transfer.js';
import {policy,bubble,prefs,appearance,profile} from './fixtures/profile-policy.mjs';

const parse = data => parseProfileText(JSON.stringify(data));
function accepted(data) { const result=parse(data); assert.equal(result.ok,true,JSON.stringify(result)); return result.profile; }
function plan(data,current,selection) { const r=planProfileImport(data,current,selection);assert.equal(r.ok,true,JSON.stringify(r));return r.plan; }

test('actual export roundtrips all categories and historical omitted booleans; false preserved',()=>{
  const current=policy();
  const exported=buildProfileExport(current,prefs,{settings:true,bubbles:true,appearance:true});
  assert.equal(exported.format,'nullora-profile'); assert.equal(exported.version,1);
  assert.equal(exported.interface.closeToTray,true); assert.equal(exported.interface.notify,true);
  assert.deepEqual(exported.bubbles,current.bubbles);
  const imported=accepted(exported);
  const applied=plan(imported,policy([]),{bubbles:true,protection:true,interface:true,appearance:true});
  assert.deepEqual(applied.nextPolicy,current);
  assert.equal(applied.prefsPatch.closeToTray,true); assert.equal(applied.prefsPatch.notify,true);
  const legacy=accepted(profile({interface:{lang:'ru',level:'plus'}}));
  assert.deepEqual(legacy.interface,{lang:'ru',level:'plus',closeToTray:true,notify:true});
  const disabled=accepted(buildProfileExport(current,{...prefs,closeToTray:false,notify:false},{settings:true}));
  assert.equal(disabled.interface.closeToTray,false);assert.equal(disabled.interface.notify,false);
});

test('previews use safe local labels only; collision keep default, individual and all explicit replacement',()=>{
  const privateMarker='C:\\Users\\Synthetic\\private.exe';
  const current=policy([bubble('one','Original'),bubble('two','Other'),bubble('same')]);
  const incoming=accepted(profile({bubbles:[bubble('one',privateMarker),bubble('two','<img>'),bubble('same'),bubble('new','203.0.113.1')]}));
  const original=JSON.stringify(current), file=JSON.stringify(incoming);
  const summary=describeProfileImport(incoming,current);
  assert.deepEqual(summary.counts,{incoming:4,add:1,conflicts:2,identical:1,removed:0});
  assert.deepEqual(summary.conflictOrdinals,[1,2]);
  assert.deepEqual(summary.conflictEntries,[{ordinal:1,currentName:'Original'},{ordinal:2,currentName:'Other'}]);
  for(const marker of [privateMarker,'private.exe','<img>','203.0.113.1','"one"']) assert.ok(!JSON.stringify(summary).includes(marker));
  const keep=plan(incoming,current,{bubbles:true});
  assert.deepEqual(keep.nextPolicy.bubbles,[...current.bubbles,bubble('new','203.0.113.1')]);
  assert.deepEqual(keep.summary.effects,{added:1,replaced:0,kept:2,removed:0,identical:1});
  const some=plan(incoming,current,{bubbles:true,replaceOrdinals:[2]});
  assert.equal(some.nextPolicy.bubbles[0].name,'Original');assert.equal(some.nextPolicy.bubbles[1].name,'<img>');
  assert.equal(some.summary.effects.replaced,1);
  const all=plan(incoming,current,{bubbles:true,collision:'replace'});
  assert.equal(all.nextPolicy.bubbles[0].name,privateMarker);assert.equal(all.summary.effects.replaced,2);
  for(const replaceOrdinals of [[3],[4],[0],[1,1],[9],['1']]) assert.equal(planProfileImport(incoming,current,{bubbles:true,replaceOrdinals}).ok,false);
  assert.equal(JSON.stringify(current),original); assert.equal(JSON.stringify(incoming),file);
});

test('independent selected categories leave everything else unchanged; no-op keep and offline prefs',()=>{
  const current=policy([bubble('existing')]);
  const next=policy([bubble('incoming')]);next.logDays=60;
  const data=accepted(buildProfileExport(next,{...prefs,...appearance,lang:'ru',notify:false},{bubbles:true,settings:true,appearance:true}));
  const look=plan(data,null,{appearance:true});assert.equal(look.nextPolicy,null);assert.equal(look.requiresPolicy,false);assert.deepEqual(look.prefsPatch,appearance);
  const {font,...olderLook}=appearance;
  const oldAppearance=accepted(profile({appearance:olderLook}));
  assert.deepEqual(plan(oldAppearance,null,{appearance:true}).prefsPatch,olderLook);
  assert.equal(parse(profile({appearance:{...olderLook,font:null}})).ok,false);
  const iface=plan(data,null,{interface:true});assert.deepEqual(iface.prefsPatch,{lang:'ru',level:'basic',notify:false,closeToTray:true});
  const protection=plan(data,current,{protection:true});assert.deepEqual(protection.nextPolicy,{...current,logDays:60});assert.deepEqual(protection.prefsPatch,{});
  const groups=plan(data,current,{bubbles:true});assert.deepEqual(groups.nextPolicy,{...current,bubbles:[...current.bubbles,...next.bubbles]});
  const same=accepted(profile({bubbles:[bubble('existing','Changed')]}));
  const noOp=plan(same,current,{bubbles:true});assert.equal(noOp.nextPolicy,null);assert.equal(noOp.requiresPolicy,true);
  assert.equal(planProfileImport(data,null,{bubbles:true}).code,'OFFLINE');
  assert.equal(describeProfileImport(data,null).policyAvailable,false);
  assert.equal(describeProfileImport(data,null).counts.conflicts,null);
  assert.equal(planProfileImport(data,current,{}).code,'SELECTION');
});

test('raw full policy is distinct, never implicit merge or default reset',()=>{
  const before=policy([bubble('old'),bubble('same')]);const target=policy([bubble('same'),bubble('new')]);
  const legacy=accepted(target);assert.equal(legacy.kind,'legacy');assert.equal(describeProfileImport(legacy,before).counts.removed,1);
  assert.equal(planProfileImport(legacy,before,{bubbles:true}).ok,false);
  const applied=plan(legacy,before,{legacyReplace:true});assert.deepEqual(applied.nextPolicy,target);assert.equal(applied.summary.effects.removed,1);assert.deepEqual(applied.prefsPatch,{});
  assert.equal(parse({schemaVersion:1,mode:'bubble'}).ok,false);
  const {bubbles,...prot}=target;
  const {logDays,...partial}=prot;
  assert.equal(parse(profile({protection:partial})).ok,false);
});

test('invalid shape, nested data, unsupported versions, duplicate IDs/keys and unknown properties reject with safe codes',()=>{
  for(const data of [null,[],true,{},profile({}),{...profile({bubbles:[bubble()]}),version:2},
    profile({bubbles:[{id:'one'}]}),profile({bubbles:[bubble('one'),bubble('one')]}),
    profile({bubbles:[{...bubble(),enabled:'true'}]}),profile({bubbles:[{...bubble(),apps:[{name:'x',path:'notexe.txt'}]}]}),
    profile({bubbles:[{...bubble(),apps:[{name:'x',path:'\\\\synthetic\\shared.exe'}]}]}),
    profile({bubbles:[{...bubble(),unknown:'private'}]}),profile({bubbles:[bubble('Bad Id')]}),
    profile({interface:{lang:'en',level:'basic',notify:null}}),profile({interface:{lang:'en',level:'basic',closeToTray:'false'}}),
    profile({appearance:{...appearance,zoom:999}}),profile({appearance:{...appearance,color:'private'}}),
    {format:'nullora-appearance',version:1,appearance}, {...policy(),schemaVersion:9},
    {...policy(),logDays:0}, {...policy(),bubbles:[{...bubble(),apps:Array.from({length:51},()=>({name:'x',path:'x.exe'}))}]},
  ]) {const r=parse(data);assert.equal(r.ok,false,JSON.stringify(data));assert.deepEqual(Object.keys(r).sort(),['code','ok']);}
  assert.equal(parseProfileText('{"format":"nullora-profile","version":1,"version":1,"interface":{"lang":"en","level":"basic"}}').code,'DUPLICATE');
  assert.equal(parseProfileText('{"format":"nullora-profile","version":1,"interface":{"lang":"en","level":"basic","__proto__":{}}}').ok,false);
  assert.equal(parse(profile({bubbles:[bubble('one'),bubble('one')]})).code,'DUPLICATE');
});

test('byte limit and merged policy bounds reject before any proposed write',()=>{
  assert.equal(parseProfileText(' '.repeat(MAX_PROFILE_BYTES+1)).code,'SIZE');
  assert.equal(parseProfileText('é'.repeat(MAX_PROFILE_BYTES/2+1)).code,'SIZE');
  const current=policy(Array.from({length:32},(_,i)=>bubble('current-'+i)));
  const incoming=accepted(profile({bubbles:[bubble('new')]}));
  assert.equal(planProfileImport(incoming,current,{bubbles:true}).code,'INVALID');
  const appList=Array.from({length:28},(_,i)=>({name:'x'.repeat(60),path:'C:\\'+('a'.repeat(230))+i+'.exe'}));
  const group=i=>({...bubble('group-'+i),apps:appList});
  const currentBig=policy(Array.from({length:14},(_,i)=>group(i)));
  const incomingBig=accepted(profile({bubbles:Array.from({length:14},(_,i)=>group(i+14))}));
  assert.equal(planProfileImport(incomingBig,currentBig,{bubbles:true}).code,'SIZE');
});
test('near persisted byte cap v1 wrapper roundtrips; raw text and merged cap stay separate',()=>{
  const apps=Array.from({length:28},(_,i)=>({name:'x'.repeat(60),path:'C:\\'+('a'.repeat(230))+i+'.exe'}));
  const groups=[];
  const size=value=>new TextEncoder().encode(JSON.stringify(value,null,2)).length;
  for(let i=0;i<32;i++){
    const group={...bubble('near-'+i),apps};
    if(size(policy([...groups,group]))>MAX_POLICY_BYTES)break;
    groups.push(group);
  }
  // Fill the remaining space close to the persisted limit while keeping each field valid.
  const current=policy(groups);
  for(let i=0;i<50;i++){
    const group=groups.at(-1), candidate={name:'b'.repeat(80),path:'C:\\'+('c'.repeat(240))+i+'.exe'};
    if(group.apps.length===50)break;
    group.apps=[...group.apps,candidate];
    if(size(current)>MAX_POLICY_BYTES){group.apps.pop();break;}
  }
  assert.ok(size(current)>MAX_POLICY_BYTES-11000&&size(current)<=MAX_POLICY_BYTES);
  const exported=buildProfileExport(current,{...prefs,...appearance},{bubbles:true,settings:true,appearance:true});
  assert.ok(size(exported)>MAX_POLICY_BYTES&&size(exported)<MAX_PROFILE_BYTES);
  const result=parseProfileText(JSON.stringify(exported,null,2));assert.equal(result.ok,true);
  const applied=plan(result.profile,policy([]),{bubbles:true,protection:true,interface:true,appearance:true});
  assert.deepEqual(applied.nextPolicy,current);
  const raw=JSON.stringify(policy());
  assert.equal(parseProfileText(raw+' '.repeat(MAX_POLICY_BYTES)).code,'SIZE');
});

test('full shape preserves optional network-related fields exactly without testing any connection',()=>{
  const old=policy([bubble('old')]);
  const peer={programPath:'C:\\Fixture\\client.exe',address:'203.0.113.8',port:443,proto:'tcp'};
  old.wholePc={peers:[peer]};old.mode='whole';
  const replacement=policy([bubble('new')]);
  const file=accepted(buildProfileExport(replacement,prefs,{settings:true}));
  const settings=plan(file,old,{protection:true});
  assert.equal(settings.nextPolicy.mode,'bubble');assert.equal(Object.hasOwn(settings.nextPolicy,'wholePc'),false);
  assert.deepEqual(settings.nextPolicy.bubbles,old.bubbles);
  const raw=accepted(old);assert.deepEqual(raw.legacyPolicy,old);
  const bad={...old,wholePc:{peers:[{...peer,address:'127.0.0.1'}]}};
  assert.equal(parse(bad).ok,false);
  assert.equal(parse({...replacement,checkTargets:['https://']}).ok,false);
  assert.equal(parse({...replacement,checkTargets:['https://user:pass@example.com/']}).ok,false);
  for(const selection of [{bubbles:true,collision:null},{bubbles:true,replaceOrdinals:null}])
    assert.equal(planProfileImport(accepted(profile({bubbles:[bubble()]})),old,selection).ok,false);
});
test('Glass and Classic round-trip as optional appearance only, old profiles keep current layout',()=>{
  for(const lookStyle of ['classic','glass']){
    const exported=buildProfileExport(policy(),{...prefs,lookStyle},{appearance:true});
    const result=plan(accepted(exported),null,{appearance:true});
    assert.equal(result.prefsPatch.lookStyle,lookStyle);
    assert.equal(result.nextPolicy,null);
  }
  assert.ok(!Object.hasOwn(plan(accepted(profile({appearance})),null,{appearance:true}).prefsPatch,'lookStyle'));
  assert.equal(parse(profile({appearance:{...appearance,lookStyle:'unknown'}})).ok,false);
});
