import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOTION_FAMILIES,MOTION_STYLES,MOTION_INTENSITIES,MOTION_PACKS,MOTION_COMBINATIONS,defaultMotionLab,normalizeMotionLab,motionLabPack,serializeMotionLab,parseMotionLab,effectiveFxTier,effectiveMotionLab,effectiveMotionOccurrence,isMotionLabConfig } from '../ui/js/motion-policy.js';
import { buildProfileExport,parseProfileText } from '../ui/js/profile-transfer.js';

const off=()=>defaultMotionLab();
const on=()=>({...off(),enabled:true});
const env={tier:3,ceiling:3,performanceTier:3,reducedMotion:false,visible:true,activeCount:0,supported:true};

test('contrast palette and reduced transparency each suppress motion without misreporting OS reduced motion',()=>{
  for(const flag of ['forcedColors','reducedTransparency']){
    const config=on(),environment={...env,[flag]:true,preview:true};
    assert.equal(effectiveMotionLab(config,environment).reason,flag);
    assert.equal(effectiveMotionLab(config,environment).active,false);
    assert.equal(effectiveMotionOccurrence(config,environment,'surfaces').active,false);
  }
});

test('default/upgrade/malformed Lab never opt in; valid local schema preserves independent choices',()=>{
  const initial=off();assert.equal(initial.version,1);assert.equal(initial.enabled,false);
  assert.equal(MOTION_FAMILIES.length,6);assert.ok(MOTION_STYLES.length>=4);assert.equal(MOTION_INTENSITIES.length,3);
  assert.equal(MOTION_COMBINATIONS,(MOTION_STYLES.length*MOTION_INTENSITIES.length)**MOTION_FAMILIES.length);
  for(const family of MOTION_FAMILIES)assert.deepEqual(initial.families[family],{style:'cinematic',intensity:'showcase'});
  for(const raw of [undefined,null,true,{}, {enabled:true}, {...on(),version:2}, {...on(),enabled:'true'}, {...on(),extra:'private'}, {...on(),families:{...on().families,navigation:{style:'fake',intensity:'showcase'}}}])assert.equal(normalizeMotionLab(raw).enabled,false);
  const configured=on();configured.families.navigation={style:'orbital',intensity:'subtle'};configured.families.controls={style:'elastic',intensity:'expressive'};
  assert.equal(isMotionLabConfig(configured),true);assert.deepEqual(normalizeMotionLab(configured),configured);
  assert.equal(normalizeMotionLab(configured,{allowEnabled:false}).enabled,false);
  assert.equal(configured.enabled,true);assert.notEqual(off().families,off().families);
});

test('packs prefill only drafts and share contains only versioned styles, never opt-in or telemetry',()=>{
  const source=on();source.families.navigation={style:'orbital',intensity:'subtle'};const before=JSON.stringify(source);
  assert.equal(Object.keys(MOTION_PACKS).length,5);
  assert.equal(new Set(Object.values(MOTION_PACKS).map(JSON.stringify)).size,5);
  for(const id of Object.keys(MOTION_PACKS)){
    const draft=motionLabPack(id,source);assert.equal(draft.enabled,true);assert.ok(isMotionLabConfig(draft));assert.notEqual(draft.families,source.families);
    assert.equal(motionLabPack(id).enabled,false);
  }
  assert.equal(JSON.stringify(source),before);
  const text=serializeMotionLab({...source,hostname:'PRIVATE',gpu:'PRIVATE',fps:99});const file=JSON.parse(text);
  assert.deepEqual(Object.keys(file).sort(),['families','format','version']);
  assert.equal(file.format,'nullora-motion-lab');assert.ok(!text.includes('PRIVATE'));assert.ok(!text.includes('enabled'));assert.ok(!text.includes('gpu'));assert.ok(!text.includes('fps'));
  const parsed=parseMotionLab(text);assert.equal(parsed.ok,true);assert.equal(parsed.config.enabled,false);assert.deepEqual(parsed.config.families,source.families);
  for(const blob of [JSON.stringify({...file,enabled:true}),JSON.stringify({...file,version:2}),JSON.stringify({...file,families:{...file.families,navigation:{style:'invalid',intensity:'subtle'}}}),'{"format":"nullora-motion-lab","version":1,"version":1}', 'x'.repeat(20000),'{bad json'])assert.equal(parseMotionLab(blob).ok,false);
  assert.equal(parseMotionLab(text).config.enabled,false);assert.equal(source.enabled,true);
});

test('appearance/profile transfer cannot carry or enable Motion Lab; old style prefs remain valid',()=>{
  const appearancePrefs={lang:'en',level:'basic',theme:'system',font:'inter',fxMode:'max',motionLab:on()};
  const exported=buildProfileExport(null,appearancePrefs,{appearance:true});
  assert.equal(Object.hasOwn(exported.appearance,'motionLab'),false);
  const parsed=parseProfileText(JSON.stringify(exported));assert.equal(parsed.ok,true);
  assert.equal(Object.hasOwn(parsed.profile.appearance,'motionLab'),false);
  const injected={...exported,appearance:{...exported.appearance,motionLab:on()}};
  assert.equal(parseProfileText(JSON.stringify(injected)).ok,false);
});

test('manual Max and adaptive/preview requests cannot override reduced/hidden/power/fallback ceilings',()=>{
  for(const flags of [{reducedMotion:true},{visible:false},{minimized:true},{offscreen:true},{fallback:true},{supported:false}]){
    for(const mode of ['max','adaptive','balanced','minimal'])assert.equal(effectiveFxTier(mode,3,3,{...env,...flags}).tier,0,JSON.stringify(flags));
    const effective=effectiveMotionLab(on(),{...env,...flags,preview:true});assert.equal(effective.active,false);assert.equal(effective.tier,0);
  }
  assert.equal(effectiveFxTier('max',3,0,env).tier,0);
  assert.equal(effectiveFxTier('max',3,3,{...env,onBattery:true}).tier,2);
  assert.equal(effectiveFxTier('max',3,3,{...env,onBattery:true,batteryLow:true}).tier,1);
  assert.equal(effectiveFxTier('max',3,3,{...env,charging:false,batteryLevel:0.1}).tier,1);
  assert.equal(effectiveFxTier('max',3,3,{...env,lowPower:true}).tier,1);
  assert.equal(effectiveFxTier('max',3,3,{...env,performanceTier:1}).tier,1);
  assert.equal(effectiveFxTier('static',3,3,env).tier,0);
  assert.equal(effectiveFxTier('max',3,3,{}).tier,0);
  assert.equal(effectiveFxTier('invalid',3,3,env).tier,0);
});

test('effective experience differs from chosen config; independent intensity cap and finite budget',()=>{
  const chosen=on();chosen.families.navigation={style:'orbital',intensity:'subtle'};chosen.families.controls={style:'elastic',intensity:'expressive'};
  const original=JSON.stringify(chosen);
  const max=effectiveMotionLab(chosen,env);assert.equal(max.active,true);assert.equal(max.tier,3);assert.equal(max.maxConcurrent,3);
  assert.equal(max.families.navigation.style,'orbital');assert.equal(max.families.navigation.intensity,'subtle');assert.equal(max.families.state.intensity,'showcase');
  assert.equal(effectiveMotionOccurrence(chosen,env,'navigation').maxDurationMs,180);
  assert.equal(effectiveMotionOccurrence(chosen,env,'controls').maxDurationMs,360);
  const battery=effectiveMotionLab(chosen,{...env,onBattery:true});assert.equal(battery.active,true);assert.equal(battery.tier,2);assert.equal(battery.reason,'battery');
  assert.equal(battery.families.navigation.intensity,'subtle');assert.equal(battery.families.state.intensity,'expressive');assert.equal(battery.maxConcurrent,2);
  const low=effectiveMotionLab(chosen,{...env,performanceTier:1,reason:'lowFps'});assert.equal(low.tier,1);assert.equal(low.reason,'lowFps');
  assert.equal(low.families.controls.intensity,'subtle');assert.equal(low.maxConcurrent,1);
  for(let tier=1;tier<=3;tier++){
    const free=effectiveMotionOccurrence(chosen,{...env,tier,activeCount:tier-1},'loading');assert.equal(free.active,true);assert.ok(free.maxDurationMs>0);
    const full=effectiveMotionOccurrence(chosen,{...env,tier,activeCount:tier},'loading');assert.equal(full.active,false);assert.equal(full.reason,'budget');
  }
  assert.equal(effectiveMotionOccurrence(chosen,env,'unregistered').active,false);
  assert.equal(JSON.stringify(chosen),original);
});

test('explicit preview can sample while Lab Off but never bypass actual limits, never opt in',()=>{
  const config=off();assert.equal(effectiveMotionLab(config,env).active,false);
  assert.equal(effectiveMotionLab(config,env).reason,'labOff');
  assert.equal(effectiveMotionLab(config,{...env,preview:true}).active,true);
  assert.equal(effectiveMotionLab(config,{...env,preview:true,reducedMotion:true}).active,false);
  assert.equal(effectiveMotionLab(config,{...env,preview:true,tier:0}).active,false);
  assert.equal(effectiveMotionLab(config,{...env,preview:true,activeCount:3}).active,false);
  assert.equal(effectiveMotionLab({enabled:true},{...env,preview:true}).active,false);
  assert.equal(config.enabled,false);
});

test('actual local prefs store can enable only explicit valid Apply; import/reset/upgrade stays off',async()=>{
  globalThis.window=new EventTarget();globalThis.document=new EventTarget();document.hidden=false;document.documentElement={dataset:{}};
  globalThis.matchMedia=()=>({matches:false,addEventListener(){}});
  let data=JSON.stringify({lang:'ru',anim:false,motionLab:{enabled:true}}),writes=0;
  globalThis.localStorage={getItem:()=>data,setItem:(key,value)=>{assert.equal(key,'nullora.prefs');data=value;writes++;}};
  const m=await import('../ui/js/store.js?motionfixture=1');
  assert.equal(m.store.prefs.lang,'ru');assert.equal(m.store.prefs.fxMode,'static');assert.equal(m.store.prefs.motionLab.enabled,false);
  const original=JSON.stringify(m.store.prefs.motionLab);
  const injected=on();injected.families.navigation.style='elastic';
  m.setPrefs({motionLab:injected,theme:'dark'});assert.equal(m.store.prefs.motionLab.enabled,false);assert.equal(m.store.prefs.theme,'dark');
  assert.equal(JSON.stringify(m.store.prefs.motionLab),original);
  assert.throws(()=>{m.store.prefs.motionLab.enabled=true;},TypeError);
  assert.throws(()=>{m.store.prefs.motionLab.families.navigation.style='fluid';},TypeError);
  assert.throws(()=>{m.store.prefs.motionLab=on();},TypeError);
  const before=writes;assert.equal(m.setMotionLab({enabled:true}),false);assert.equal(writes,before);
  assert.equal(m.setMotionLab(on()),true);assert.equal(m.store.prefs.motionLab.enabled,true);assert.equal(writes,before+1);
  m.setPrefs({zoom:130,motionLab:off()});assert.equal(m.store.prefs.motionLab.enabled,true);
  const beforeFailure=m.store.prefs;const savedData=data;const writer=localStorage.setItem;
  localStorage.setItem=()=>{throw new Error('test storage failure');};
  assert.equal(m.setMotionLab(off(),{returnAuto:true}),false);assert.equal(m.store.prefs,beforeFailure);assert.equal(data,savedData);
  localStorage.setItem=writer;
  const reload=await import('../ui/js/store.js?motionfixture=2');assert.equal(reload.store.prefs.motionLab.enabled,true);
  const beforeAuto=writes;assert.equal(reload.setMotionLab(off(),{returnAuto:true}),true);assert.equal(writes,beforeAuto+1);assert.equal(reload.store.prefs.fxMode,'adaptive');assert.equal(reload.store.prefs.motionLab.enabled,false);
  assert.equal(reload.setMotionLab(on()),true);reload.resetPrefs();assert.equal(reload.store.prefs.motionLab.enabled,false);
  assert.equal(reload.store.prefs.fxMode,'adaptive');
});
test('cinema is separate explicit local opt-in; old settings and shares cannot start long scenes',()=>{
  const old=on();delete old.cinematic;
  assert.equal(isMotionLabConfig(old),true);
  assert.equal(normalizeMotionLab(old).enabled,true);
  assert.equal(normalizeMotionLab(old).cinematic,false);
  const long={...on(),cinematic:true};
  assert.equal(normalizeMotionLab(long).cinematic,true);
  assert.equal(normalizeMotionLab({...long,enabled:false}).cinematic,false);
  assert.equal(normalizeMotionLab({...long,cinematic:'yes'}).enabled,false);
  assert.equal(normalizeMotionLab(long,{allowEnabled:false}).cinematic,false);
  const share=serializeMotionLab(long);
  assert.equal(Object.hasOwn(JSON.parse(share),'cinematic'),false);
  assert.equal(parseMotionLab(share).config.cinematic,false);
  assert.equal(parseMotionLab(JSON.stringify({...JSON.parse(share),cinematic:true})).ok,false);
});
