import { test } from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { TYPOGRAPHY_ROLES,TYPOGRAPHY_SCALES,LEGACY_FONT_IDS,defaultTypography,normalizeTypography,isTypographyConfig,fontWeights,prepareTypographyActivation,validateTypographyActivation,effectiveTypography,serializeTypography,parseTypography } from '../ui/js/typography-policy.js';
import {buildProfileExport,parseProfileText} from '../ui/js/profile-transfer.js';

// Read the shipped local manifest metadata only; no native font activation,
// network request, OS install or font-cache operation in these pure tests.
const catalog=JSON.parse(readFileSync(new URL('../ui/fonts/catalog.json',import.meta.url),'utf8'));
const font=id=>catalog.fonts.find(f=>f.id===id);
const off=()=>defaultTypography();
const config=()=>({version:1,enabled:true,roles:{
  body:{id:'sourcesans3',weight:400,scale:105}, heading:{id:'literata',weight:700,scale:110},
  reader:{id:'system',weight:null,scale:100},mono:{id:'jetbrainsmono',weight:400,scale:105},
}});
const makeProof=request=>({generation:request.generation,faces:request.requirements.map(x=>({role:x.role,id:x.id,weight:x.weight,sha256:x.sha256,status:x.mode==='system'?'system':'loaded',verified:x.mode!=='system'}))});
const prepared=(value=config(),manifest=catalog,generation=1)=>{const r=prepareTypographyActivation(value,manifest,generation);assert.equal(r.ok,true,JSON.stringify(r));return r.request;};

test('legacy font default unchanged; malformed or arbitrary role prefs cannot opt in',()=>{
  assert.deepEqual(LEGACY_FONT_IDS,['inter','golos','onest','manrope','system']);
  assert.deepEqual(TYPOGRAPHY_ROLES,['body','heading','reader','mono']);
  const d=off();assert.equal(d.enabled,false);assert.equal(d.version,1);
  for(const role of TYPOGRAPHY_ROLES)assert.deepEqual(d.roles[role],{id:'legacy',weight:null,scale:100});
  for(const raw of [null,undefined,{enabled:true},{...config(),version:2},{...config(),enabled:'true'},
    {...config(),url:'https://synthetic.invalid'}, {...config(),roles:{...config().roles,body:{id:'https://synthetic.invalid',weight:400,scale:100}}},
    {...config(),roles:{...config().roles,body:{id:'literata',weight:400,scale:100}}},
    {...config(),roles:{...config().roles,reader:{id:'exo2',weight:400,scale:100}}},
    {...config(),roles:{...config().roles,heading:{id:'jetbrainsmono',weight:400,scale:100}}},
    {...config(),roles:{...config().roles,mono:{id:'inter',weight:400,scale:100}}},
    {...config(),roles:{...config().roles,body:{id:'legacy',weight:500,scale:100}}},
    {...config(),roles:{...config().roles,body:{id:'legacy',weight:null,scale:120}}},
    {...config(),roles:{...config().roles,body:{id:'sourcesans3',weight:400,scale:90}}},
  ])assert.deepEqual(normalizeTypography(raw),d);
  const local=config();assert.equal(isTypographyConfig(local),true);assert.deepEqual(normalizeTypography(local),local);
  assert.deepEqual(TYPOGRAPHY_SCALES,[100,105,110,115,120]);
});

test('shipped catalog role restrictions and actual wght axes prevent faux unsupported weights',()=>{
  assert.equal(catalog.fonts.length,13);
  assert.deepEqual(fontWeights(font('literata'),'body'),[]);assert.ok(fontWeights(font('literata'),'heading').includes(700));
  assert.deepEqual(fontWeights(font('exo2'),'reader'),[]);assert.deepEqual(fontWeights(font('jetbrainsmono'),'heading'),[]);
  assert.ok(fontWeights(font('jetbrainsmono'),'mono').includes(400));
  assert.deepEqual(fontWeights(font('system'),'body'),[null]);assert.deepEqual(fontWeights(font('system'),'mono'),[null]);
  assert.deepEqual(fontWeights({id:'literata',...font('literata'),roles:['heading','body']},'body'),[]);
  assert.deepEqual(fontWeights({...font('ibmplexsans'),axes:[]},'body'),[]); // not a verified variable axis
  const staticFont={...font('sourcesans3'),weightMin:600,weightMax:600,axes:[]};
  assert.deepEqual(fontWeights(staticFont,'body'),[600]);
  assert.equal(prepareTypographyActivation({...config(),roles:{...config().roles,body:{id:'ibmplexsans',weight:800,scale:100}}},catalog,1).ok,false);
});

test('activation proof tied to exact generation, role, source hash, actual selected weight and verified face',()=>{
  const req=prepared(), proof=makeProof(req);
  assert.equal(req.requirements.length,4);assert.equal(validateTypographyActivation(req,proof).ok,true);
  assert.ok(req.requirements.every(r=>Object.keys(r).every(k=>['role','id','weight','sha256','mode'].includes(k))));
  for(const bad of [{...proof,generation:2},{...proof,faces:proof.faces.slice(1)},
    {...proof,faces:[...proof.faces,proof.faces[0]]}, {...proof,faces:proof.faces.map((r,i)=>i===0?{...r,sha256:'a'.repeat(64)}:r)},
    {...proof,faces:proof.faces.map((r,i)=>i===0?{...r,id:'rubik'}:r)}, {...proof,faces:proof.faces.map((r,i)=>i===0?{...r,weight:600}:r)},
    {...proof,faces:proof.faces.map((r,i)=>i===0?{...r,verified:false}:r)}, {...proof,faces:proof.faces.map((r,i)=>i===0?{...r,status:'missing'}:r)},
    {...proof,faces:proof.faces.map(r=>r.id==='system'?{...r,status:'loaded',verified:true}:r)}]) assert.equal(validateTypographyActivation(req,bad).ok,false);
  assert.equal(prepareTypographyActivation(config(),{...catalog,fonts:catalog.fonts.filter(f=>f.id!=='literata')},1).code,'UNAVAILABLE');
  const corrupt={...catalog,fonts:catalog.fonts.map(f=>f.id==='literata'?{...f,status:'corrupt'}:f)};
  assert.equal(prepareTypographyActivation(config(),corrupt,1).code,'UNAVAILABLE');
  const reset=prepared(off());assert.equal(reset.requirements.length,0);assert.equal(validateTypographyActivation(reset,makeProof(reset)).ok,true);
});

test('persisted optional missing or failed proof falls back honestly without activating, critical remains legacy',()=>{
  const requested=config();const req=prepared(requested); const proof=makeProof(req);
  const effective=effectiveTypography(requested,catalog,proof,'golos');
  assert.equal(effective.roles.body.effective.id,'sourcesans3');assert.equal(effective.roles.heading.effective.id,'literata');
  assert.equal(effective.roles.mono.effective.id,'jetbrainsmono');assert.equal(effective.roles.reader.state,'system');
  assert.deepEqual(effective.critical,{id:'legacy',weight:null,scale:100});assert.equal(effective.legacyFont,'golos');
  const partial={...catalog,fonts:catalog.fonts.filter(f=>f.id!=='literata')};
  const fallback=effectiveTypography(requested,partial,proof,'golos');
  assert.deepEqual(fallback.roles.heading.effective,{id:'legacy',weight:null,scale:100});assert.equal(fallback.roles.heading.state,'unavailable');
  assert.equal(fallback.roles.heading.requested.id,'literata');
  const mismatch={...proof,faces:proof.faces.map(r=>r.role==='mono'?{...r,sha256:'0'.repeat(64)}:r)};
  assert.equal(effectiveTypography(requested,catalog,mismatch,'golos').roles.mono.effective.id,'legacy');
  assert.equal(effectiveTypography(requested,catalog,null,'golos').roles.body.effective.id,'legacy');
  assert.deepEqual(normalizeTypography(requested,partial),requested); // retain request, not a loaded face promise
  assert.equal(normalizeTypography(requested).enabled,true);
  assert.equal(effectiveTypography(off(),catalog,proof,'system').roles.body.effective.id,'legacy');
});

test('profile/appearance legacy compatibility, optional separate import remains disabled draft with safe missing ID',()=>{
  const prefs={font:'manrope',theme:'system',lang:'en',level:'basic',fxMode:'adaptive',typography:config()};
  const d=buildProfileExport(null,prefs,{appearance:true});assert.equal(d.appearance.font,'manrope');assert.equal(Object.hasOwn(d.appearance,'typography'),false);
  assert.equal(parseProfileText(JSON.stringify(d)).ok,true);
  assert.equal(parseProfileText(JSON.stringify({...d,appearance:{...d.appearance,typography:config()}})).ok,false);
  const text=serializeTypography({...config(),bytes:'PRIVATE',url:'PRIVATE'});assert.ok(!text.includes('PRIVATE'));assert.ok(!text.includes('enabled'));assert.ok(!text.includes('sha256'));
  const partial={...catalog,fonts:catalog.fonts.filter(f=>f.id!=='literata')};const parsed=parseTypography(text,partial);
  assert.equal(parsed.ok,true);assert.equal(parsed.config.enabled,false);assert.ok(parsed.unavailableRoles.includes('heading'));
  assert.equal(parsed.config.roles.heading.id,'literata'); // draft only, no automatic activation/download
  const injected=JSON.parse(text);injected.enabled=true;assert.equal(parseTypography(JSON.stringify(injected),catalog).ok,false);
});

test('actual local prefs store latest explicit Apply only; stale, mismatch, storage failure, reset preserve prior config',async()=>{
  globalThis.window=new EventTarget();globalThis.document=new EventTarget();document.hidden=false;document.documentElement={dataset:{}};
  globalThis.matchMedia=()=>({matches:false,addEventListener(){}});
  let data=JSON.stringify({font:'golos',typography:{enabled:true,roles:{heading:{id:'arbitrary'}}}}),writes=0;
  globalThis.localStorage={getItem:()=>data,setItem:(key,value)=>{assert.equal(key,'nullora.prefs');data=value;writes++;}};
  const m=await import('../ui/js/store.js?typographyfixture=1');
  assert.equal(m.store.prefs.font,'golos');assert.equal(m.store.prefs.typography.enabled,false);
  m.setPrefs({typography:config(),font:'onest'});assert.equal(m.store.prefs.typography.enabled,false);assert.equal(m.store.prefs.font,'onest');
  assert.throws(()=>{m.store.prefs.typography.enabled=true;},TypeError);
  const first=m.beginTypographyApply(config(),catalog);assert.equal(first.ok,true);
  const second=m.beginTypographyApply(config(),catalog);assert.equal(second.ok,true);
  const before=writes;assert.equal(m.commitTypographyApply(first.request,makeProof(first.request)).code,'STALE');assert.equal(writes,before);
  const bad={...makeProof(second.request),faces:[]};assert.equal(m.commitTypographyApply(second.request,bad).ok,false);assert.equal(writes,before);
  const third=m.beginTypographyApply(config(),catalog);assert.equal(third.ok,true);assert.equal(m.commitTypographyApply(third.request,makeProof(third.request)).ok,true);
  assert.equal(m.store.prefs.typography.enabled,true);assert.equal(writes,before+1);
  m.setPrefs({typography:off(),theme:'dark'});assert.equal(m.store.prefs.typography.enabled,true);assert.equal(m.store.prefs.theme,'dark');
  const reload=await import('../ui/js/store.js?typographyfixture=2');assert.equal(reload.store.prefs.typography.enabled,true);assert.equal(reload.store.prefs.font,'onest');
  const pending=reload.beginTypographyApply(config(),catalog);reload.setPref('font','manrope');
  assert.equal(reload.commitTypographyApply(pending.request,makeProof(pending.request)).code,'STALE');
  const cancelled=reload.beginTypographyApply(config(),catalog);reload.cancelTypographyApply(cancelled.request);
  assert.equal(reload.commitTypographyApply(cancelled.request,makeProof(cancelled.request)).code,'STALE');
  const changed=config();changed.roles.heading.scale=120;
  const storage=reload.beginTypographyApply(changed,catalog), old=reload.store.prefs, oldData=data, writer=localStorage.setItem;
  localStorage.setItem=()=>{throw new Error('test failure');};assert.equal(reload.commitTypographyApply(storage.request,makeProof(storage.request)).code,'STORAGE');assert.equal(reload.store.prefs,old);assert.equal(data,oldData);
  localStorage.setItem=writer;assert.equal(reload.resetTypography(),true);assert.equal(reload.store.prefs.typography.enabled,false);assert.equal(reload.store.prefs.font,'manrope');
  reload.setPref('font','https://synthetic.invalid/a');assert.equal(reload.store.prefs.font,'inter');
});
test('ambiguous catalog IDs, contradictory axes, oversized or unavailable sources fail closed',()=>{
  const duplicate={...catalog,fonts:[...catalog.fonts,{id:'literata',roles:['body']}]};
  assert.equal(prepareTypographyActivation(config(),duplicate,1).code,'UNAVAILABLE');
  const fakeAxis={...font('sourcesans3'),weightMin:600,weightMax:600,axes:[{tag:'wght',min:100,max:900,default:400}]};
  assert.deepEqual(fontWeights(fakeAxis,'body'),[]);
  const oversized={...catalog,fonts:catalog.fonts.map(f=>f.id==='literata'?{...f,size:2*1024*1024+1}:f)};
  assert.equal(prepareTypographyActivation(config(),oversized,1).code,'UNAVAILABLE');
  const mismatch={...catalog,fonts:catalog.fonts.map(f=>f.id==='literata'?{...f,availability:{status:'ready',sha256:'0'.repeat(64)}}:f)};
  assert.equal(prepareTypographyActivation(config(),mismatch,1).code,'UNAVAILABLE');
  const disabled={...config(),enabled:false};
  const dormant=prepared(disabled,null);assert.equal(dormant.requirements.length,0);assert.equal(validateTypographyActivation(dormant,makeProof(dormant)).ok,true);
  const reset=prepared(off(),null);assert.equal(reset.requirements.length,0);assert.equal(validateTypographyActivation(reset,makeProof(reset)).ok,true);
});