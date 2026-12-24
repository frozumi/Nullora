import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifySelector, selectorRelation, normalizeCandidate, configuredOverlap, planDraftAdditions, planAddSelectors, captureRepairTarget, planRepairSelector, selectorLabel } from '../ui/js/selector-plan.js';

const app=(path,name='Synthetic')=>({name,path});
const exact=(path,name='Synthetic')=>({...app(path,name),kind:'exact'});
const broad=(path,name='Synthetic')=>({...app(path,name),kind:'broad'});
const env=(path,name='Synthetic')=>({...app(path,name),kind:'env'});
const bubble=(id,apps,enabled=true)=>({id,name:'Synthetic group',enabled,apps,preset:null});
const policy=(apps=[app('Legacy.exe')],others=[])=>({mode:'bubble',speed:'fast',checkTargets:['https://example.invalid'],bubbles:[bubble('one',apps),...others]});
const ok=r=>{assert.equal(r.ok,true,JSON.stringify(r));return r;};

test('exact Windows selectors are lexical only; intentional broad and unresolved env distinct',()=>{
  const a=ok(classifySelector('C:\\Programs\\One\\Alpha.exe'));
  assert.equal(a.kind,'exact');assert.equal(a.basename,'Alpha.exe');
  const b=ok(classifySelector('c:/Programs/One/ALPHA.EXE'));
  assert.equal(b.kind,'exact');assert.equal(a.key,b.key);assert.equal(b.path,'c:\\Programs\\One\\ALPHA.EXE');
  const name=ok(classifySelector('Alpha.exe'));assert.equal(name.kind,'broad');assert.notEqual(name.key,a.key);
  const template=ok(classifySelector('%LOCALAPPDATA%\\One\\Alpha.exe'));assert.equal(template.kind,'env');
  assert.equal(selectorRelation(a.path,b.path),'same');
  assert.equal(selectorRelation(a.path,'D:\\Other\\Alpha.exe'),'distinct');
  assert.equal(selectorRelation(a.path,name.path),'overlap');
  assert.equal(selectorRelation(template.path,a.path),'possible');
  assert.equal(selectorRelation(template.path,'%OTHER%\\Alpha.exe'),'possible');
  assert.equal(selectorRelation(template.path,'Different.exe'),'unknown');
  assert.equal(selectorRelation('ALPHA.exe','Alpha.exe'),'same');
});

test('scalar boundaries, unsafe shapes, and exact overlength never fall back to basename',()=>{
  const unicode='C:\\'+('я'.repeat(253))+'.exe';
  assert.equal([...unicode].length,260);assert.ok(new TextEncoder().encode(unicode).length>260);
  assert.equal(ok(classifySelector(unicode)).path,unicode);
  assert.equal(classifySelector('C:\\'+('я'.repeat(254))+'.exe').code,'TOO_LONG');
  const emoji='C:\\'+('😀'.repeat(253))+'.exe';assert.equal(ok(classifySelector(emoji)).kind,'exact');
  const long='C:\\'+('a'.repeat(266))+'\\example.exe';
  assert.equal(classifySelector(long).code,'TOO_LONG');assert.equal(normalizeCandidate({path:long,name:'x',source:'running'}).code,'TOO_LONG');
  for(const path of ['C:relative.exe','..\\a.exe','\\\\server\\fake\\a.exe','\\\\?\\C:\\a.exe','C:\\A\\..\\a.exe','C:\\A\\.\\a.exe','C:\\A\\x?.exe','C:\\A\\x.exe:stream','C:\\Windows\\svchost.exe','explorer.exe','a\n.exe','a\u202e.exe',' a.exe','a.exe ','foo*.exe','%VAR%a.exe','C:\\A\\a.txt','C:\\A\\\ud800.exe'])assert.equal(classifySelector(path).ok,false,path);
  assert.equal(classifySelector('relative\\a.exe').ok,false);
});

test('candidate metadata is observation only, exact path retained, same basename independent',()=>{
  const one=ok(normalizeCandidate({path:'C:\\A\\Alpha.exe',name:'Alpha',source:'running',publisher:'Registry label',kind:'app'})).candidate;
  const two=ok(normalizeCandidate({path:'D:\\B\\Alpha.exe',name:'Alpha',source:'installed',presence:'found',publisher:'Publisher',signature:'valid'})).candidate;
  assert.notEqual(one.key,two.key);assert.equal(one.exists,null);assert.equal(one.presence,'unknown');assert.equal(two.exists,true);
  assert.equal(two.signature,'valid');assert.equal(Object.hasOwn(two,'trusted'),false);assert.equal(Object.hasOwn(two,'authorized'),false);
  assert.equal(normalizeCandidate({path:'Alpha.exe',source:'running'}).ok,false);
  assert.equal(normalizeCandidate({path:'C:\\A\\Alpha.exe',exe:'other.exe',source:'running'}).ok,false);
  const unknown=ok(normalizeCandidate({path:'C:\\A\\Alpha.exe',name:'C:\\Users\\Synthetic\\private.exe',publisher:'https://synthetic.invalid',presence:'denied'},'manual')).candidate;
  assert.equal(unknown.source,'manual');assert.equal(unknown.exists,null);assert.equal(unknown.publisher,null);assert.equal(unknown.name,'Alpha');
  const label=selectorLabel('C:\\Users\\Synthetic\\Alpha.exe',3);
  assert.equal(label.basename,'Alpha.exe');assert.equal(label.ordinal,3);assert.ok(!JSON.stringify(label).includes('C:\\\\Users'));
});

test('staged add validates all choices, never forces broad or guesses helper/main, allows intentional overlap',()=>{
  const existing=[app('C:\\A\\Alpha.exe')];const baseline=JSON.stringify(existing);
  const r=ok(planDraftAdditions(existing,[exact('c:/a/ALPHA.EXE'),exact('D:\\B\\Alpha.exe'),broad('Alpha.exe'),broad('Helper.exe'),env('%APPDATA%\\Alpha.exe')]));
  assert.deepEqual(r.apps.map(x=>x.path),['C:\\A\\Alpha.exe','D:\\B\\Alpha.exe','Alpha.exe','Helper.exe','%APPDATA%\\Alpha.exe']);
  assert.deepEqual(r.summary,{added:4,skipped:1,overlapCount:2});
  assert.equal(JSON.stringify(existing),baseline);
  assert.equal(planDraftAdditions([], [{name:'x',path:'x.exe'}]).ok,false);
  assert.equal(planDraftAdditions([], [exact('x.exe')]).ok,false);
  assert.equal(planDraftAdditions([], [broad('C:\\x.exe')]).ok,false);
  assert.equal(planDraftAdditions([], [exact('C:\\'+('a'.repeat(270))+'\\x.exe')]).code,'TOO_LONG');
  assert.equal(planDraftAdditions([], [exact('C:\\x.exe','я'.repeat(81))]).ok,false);
  assert.equal(planDraftAdditions(Array.from({length:50},(_,i)=>app('x'+i+'.exe')),[broad('new.exe')]).code,'LIMIT');
});

test('overlap comparison is configured-only and independent of runtime observation order',()=>{
  const p=policy([app('Alpha.exe')],[bubble('two',[app('C:\\A\\Alpha.exe'),app('D:\\B\\Alpha.exe')]),bubble('three',[app('%APPDATA%\\Alpha.exe')]),bubble('disabled',[app('Alpha.exe')],false)]);
  assert.deepEqual(configuredOverlap(p,'one','Alpha.exe'),{same:0,overlap:2,possible:1,unknown:0});
  const reversed={...p,bubbles:[p.bubbles[0],...p.bubbles.slice(1).reverse().map(b=>({...b,apps:[...b.apps].reverse()}))]};
  assert.deepEqual(configuredOverlap(reversed,'one','Alpha.exe'),configuredOverlap(p,'one','Alpha.exe'));
  const distinct=policy([app('C:\\A\\Alpha.exe')],[bubble('two',[app('D:\\B\\Alpha.exe')])]);
  assert.deepEqual(configuredOverlap(distinct,'one','C:\\A\\Alpha.exe'),{same:0,overlap:0,possible:0,unknown:0});
});

test('one atomic staged policy draft preserves other configured rows and rejects stale/collision inputs',()=>{
  const p=policy([app('A.exe')],[bubble('two',[app('B.exe')])]);const b=structuredClone(p);
  const r=ok(planAddSelectors(p,b,'one',[exact('C:\\A\\A.exe'),broad('Helper.exe')]));
  assert.deepEqual(r.plan.nextPolicy.bubbles[1],b.bubbles[1]);assert.deepEqual(r.plan.nextPolicy.bubbles[0].apps,[app('A.exe'),app('C:\\A\\A.exe'),app('Helper.exe')]);
  assert.equal(r.plan.summary.overlapCount,1);assert.deepEqual(p,b);
  assert.equal(planAddSelectors({...p,speed:'eco'},b,'one',[broad('new.exe')]).code,'STALE');
  assert.equal(ok(planAddSelectors(p,b,'one',[broad('A.exe')])).plan.nextPolicy,null);
  const dup={...p,bubbles:[...p.bubbles,bubble('one',[])]};
  assert.equal(planAddSelectors(dup,structuredClone(dup),'one',[broad('new.exe')]).code,'AMBIGUOUS');
});

test('repair targets one ordinal under full baseline, no auto merge/broad downgrade or other configured changes',()=>{
  const p=policy([app('Old.exe','Original'),app('D:\\B\\Alpha.exe','Other'),app('Other.exe')],[bubble('two',[app('Old.exe')])]);
  const captured=ok(captureRepairTarget(p,'one',0));
  const raw={path:'C:\\A\\Alpha.exe',name:'Candidate',source:'running',presence:'found'};
  const r=ok(planRepairSelector(p,captured.baseline,captured.target,raw));
  assert.deepEqual(r.plan.nextPolicy.bubbles[0].apps,[app(raw.path,'Original'),p.bubbles[0].apps[1],p.bubbles[0].apps[2]]);
  assert.deepEqual(r.plan.nextPolicy.bubbles[1],p.bubbles[1]);assert.equal(r.plan.summary.otherRows,2);
  assert.equal(r.plan.summary.oldKind,'broad');assert.equal(r.plan.summary.newKind,'exact');assert.equal(r.plan.summary.changed,true);
  assert.equal(planRepairSelector(p,captured.baseline,captured.target,{path:'d:/b/ALPHA.EXE',source:'installed'}).code,'COLLISION');
  assert.equal(planRepairSelector(p,captured.baseline,captured.target,{path:'Alpha.exe',source:'manual'}).ok,false);
  assert.equal(planRepairSelector(p,captured.baseline,captured.target,{...raw,presence:'missing'}).code,'MISSING');
  assert.equal(planRepairSelector({...p,speed:'eco'},captured.baseline,captured.target,raw).code,'STALE');
  assert.equal(planRepairSelector(p,captured.baseline,{...captured.target,rowIndex:1},raw).code,'STALE');
  assert.deepEqual(p,captured.baseline);
});

test('duplicate exact configured rows are not guessed; explicit ordinal preserves other duplicate; same exact no-op',()=>{
  const p=policy([app('C:\\Program\\same.exe','First'),app('c:\\program\\SAME.EXE','Second')]);
  assert.equal(captureRepairTarget(p,'one','C:\\Program\\same.exe').code,'AMBIGUOUS');
  const target=ok(captureRepairTarget(p,'one',1));
  const no=ok(planRepairSelector(p,target.baseline,target.target,{path:'C:/Program/same.exe',source:'manual'}));assert.equal(no.plan.nextPolicy,null);assert.equal(no.plan.summary.changed,false);
  const repaired=ok(planRepairSelector(p,target.baseline,target.target,{path:'D:\\New\\same.exe',source:'manual',presence:'found',exists:true}));
  assert.deepEqual(repaired.plan.nextPolicy.bubbles[0].apps,[p.bubbles[0].apps[0],app('D:\\New\\same.exe','Second')]);
});
test('UTF-8 merged policy bound and Unicode display-name scalar bound do not partially apply',()=>{
  const name='я'.repeat(80);assert.equal(ok(planDraftAdditions([],[broad('Name.exe',name)])).apps[0].name,name);
  assert.equal(planDraftAdditions([],[broad('Name.exe',name+'я')]).ok,false);
  const makeApp=i=>app('C:\\'+('я'.repeat(240))+i+'.exe','😀'.repeat(80));
  const big=policy([]);
  // Synthetic oversized draft contains valid individual selectors; only the
  // persisted UTF-8 envelope is too large. No partial proposed write.
  for(let n=0;n<8;n++)big.bubbles.push(bubble('group-'+n,Array.from({length:50},(_,i)=>makeApp(i))));
  const baseline=structuredClone(big);
  assert.ok(new TextEncoder().encode(JSON.stringify(big,null,2)).length>256*1024);
  assert.equal(planAddSelectors(big,baseline,'one',[broad('New.exe')]).code,'SIZE');
  assert.deepEqual(big,baseline);
});

test('configured overlap ignores discovered or learned paths and does not expose a profile-folder label',()=>{
  const p=policy([app('C:\\A\\same.exe')],[bubble('two',[app('D:\\B\\same.exe')])]);
  for(const paths of [['C:\\A\\same.exe','D:\\B\\same.exe'],['D:\\B\\same.exe','C:\\A\\same.exe']]) {
    const local={...p,status:{rules:{paths}}};
    assert.deepEqual(configuredOverlap(local,'one','C:\\A\\same.exe'),{same:0,overlap:0,possible:0,unknown:0});
  }
  assert.equal(selectorLabel('C:\\Users\\Synthetic\\same.exe',1).folderHint,null);
  assert.equal(ok(normalizeCandidate({path:'C:\\A\\same.exe',exists:true,valid:false,signature:'valid'})).candidate.signature,'unknown');
  assert.equal(classifySelector('C:\\A\\CONIN$.exe').ok,false);
});
test('other enabled configured bubbles warn on overlap without cross-bubble merge or collision',()=>{
  const p=policy([app('Old.exe')],[bubble('two',[app('Twin.exe')]),bubble('three',[app('C:\\A\\Twin.exe')]),bubble('off',[app('Twin.exe')],false)]);
  const captured=ok(captureRepairTarget(p,'one',0));
  const r=ok(planRepairSelector(p,captured.baseline,captured.target,{path:'C:\\A\\Twin.exe',source:'manual',presence:'found',exists:true}));
  assert.equal(r.plan.summary.overlapCount,2);assert.equal(r.plan.summary.otherBubbleOverlapCount,2);
  assert.deepEqual(r.plan.nextPolicy.bubbles.slice(1),p.bubbles.slice(1));
  const added=ok(planAddSelectors(p,captured.baseline,'one',[exact('C:\\A\\Twin.exe')]));
  assert.equal(added.plan.summary.overlapCount,1);assert.equal(added.plan.summary.otherBubbleOverlapCount,1);
  assert.equal(added.plan.summary.added,1);
  const reversed={...p,bubbles:[p.bubbles[0],...p.bubbles.slice(1).reverse()]};
  const rev=ok(captureRepairTarget(reversed,'one',0));
  assert.deepEqual(ok(planRepairSelector(reversed,rev.baseline,rev.target,{path:'C:\\A\\Twin.exe',source:'manual',presence:'found',exists:true})).plan.summary,r.plan.summary);
});
test('changed repair requires coherent explicit current presence, not identity or authorization',()=>{
  const p=policy([app('Old.exe')]);const target=ok(captureRepairTarget(p,'one',0));
  const candidate={path:'C:\\New\\Actual.exe',source:'running'};
  for(const meta of [{},{presence:'unknown'},{presence:'denied'},{presence:'unsupported'},{exists:true},{presence:'found',exists:false},{presence:'found',valid:false}]) {
    assert.equal(planRepairSelector(p,target.baseline,target.target,{...candidate,...meta}).code,'PRESENCE');
  }
  assert.equal(planRepairSelector(p,target.baseline,target.target,{...candidate,presence:'missing'}).code,'MISSING');
  const result=ok(planRepairSelector(p,target.baseline,target.target,{...candidate,presence:'found',exists:true}));
  assert.equal(result.plan.nextPolicy.bubbles[0].apps[0].path,candidate.path);
  assert.deepEqual(p,target.baseline);
});