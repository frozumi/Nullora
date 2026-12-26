// Local-only optional motion preferences and a pure occurrence gate. These
// choices never alter network policy or infer GPU capability or file/system state.
export const MOTION_FAMILIES=Object.freeze(['navigation','surfaces','controls','state','loading','feedbackLifecycle']);
export const MOTION_STYLES=Object.freeze(['fluid','elastic','orbital','aperture','cinematic','ripple','ribbon','lens']);
export const MOTION_INTENSITIES=Object.freeze(['subtle','expressive','showcase']);
export const MOTION_COMBINATIONS=(MOTION_STYLES.length*MOTION_INTENSITIES.length)**MOTION_FAMILIES.length;
export const MOTION_VERSION=1;
const SHARE_FORMAT='nullora-motion-lab';
const MAX_SHARE_BYTES=16*1024;
const tierValue=v=>Number.isSafeInteger(v)&&v>=0&&v<=3;
const record=v=>Boolean(v)&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const own=(v,k)=>Object.hasOwn(v,k);
const exact=(v,keys)=>record(v)&&Object.keys(v).length===keys.length&&keys.every(k=>own(v,k));
const familyValid=v=>exact(v,['style','intensity'])&&MOTION_STYLES.includes(v.style)&&MOTION_INTENSITIES.includes(v.intensity);
const familiesValid=v=>exact(v,MOTION_FAMILIES)&&MOTION_FAMILIES.every(f=>familyValid(v[f]));
function families(style,intensity){return Object.fromEntries(MOTION_FAMILIES.map(f=>[f,{style,intensity}]));}
function preset(styles,intensities){return Object.freeze(Object.fromEntries(MOTION_FAMILIES.map((f,i)=>[f,Object.freeze({style:styles[i],intensity:intensities[i]})])));}
export const MOTION_PACKS=Object.freeze({
  cinematic:preset(MOTION_FAMILIES.map(()=> 'cinematic'),MOTION_FAMILIES.map(()=> 'showcase')),
  balanced:preset(['fluid','aperture','elastic','fluid','orbital','fluid'],MOTION_FAMILIES.map(()=> 'expressive')),
  calm:preset(MOTION_FAMILIES.map(()=> 'fluid'),MOTION_FAMILIES.map(()=> 'subtle')),
  orbital:preset(MOTION_FAMILIES.map(()=> 'orbital'),MOTION_FAMILIES.map(()=> 'expressive')),
  dynamic:preset(['orbital','elastic','elastic','aperture','orbital','cinematic'],['expressive','expressive','showcase','expressive','expressive','showcase']),
});
export function defaultMotionLab(){return {version:MOTION_VERSION,enabled:false,cinematic:false,families:families('cinematic','showcase')};}
export function isMotionLabConfig(value){
  return (exact(value,['version','enabled','families'])||
    (exact(value,['version','enabled','cinematic','families'])&&typeof value.cinematic==='boolean'))&&
    value.version===MOTION_VERSION&&typeof value.enabled==='boolean'&&familiesValid(value.families);
}
export function normalizeMotionLab(value,{allowEnabled=true}={}){
  const result=defaultMotionLab();
  // Only a complete, supported local preference can restore an explicit opt-in.
  // A malformed or unversioned record cannot enable effects, even with enabled:true.
  if(!record(value)||value.version!==MOTION_VERSION)return result;
  if(record(value.families))for(const family of MOTION_FAMILIES){
    const pick=value.families[family];
    if(familyValid(pick))result.families[family]={style:pick.style,intensity:pick.intensity};
  }
  result.enabled=allowEnabled===true&&isMotionLabConfig(value)&&value.enabled===true;
  result.cinematic=result.enabled&&value.cinematic===true;
  return result;
}
export function motionLabPack(id,draft){
  const result=normalizeMotionLab(draft);
  if(typeof id!=='string'||!own(MOTION_PACKS,id))return result;
  result.families=Object.fromEntries(MOTION_FAMILIES.map(f=>[f,{...MOTION_PACKS[id][f]}]));
  return result; // prefill only; no preference writes or automatic opt-in
}
export function serializeMotionLab(config){
  const safe=normalizeMotionLab(config,{allowEnabled:false});
  return JSON.stringify({format:SHARE_FORMAT,version:MOTION_VERSION,families:safe.families},null,2);
}
// Already-valid JSON: reject repeated object members (including escaped keys),
// rather than silently choosing the last style in an ambiguous share file.
function uniqueMembers(raw){
  const token=/"(?:[^"\\]|\\[\s\S])*"|[{}\[\]]/g,stack=[];
  for(const match of raw.matchAll(token)){
    const t=match[0];
    if(t==='{'||t==='['){stack.push(t==='{'?new Set():null);if(stack.length>12)return false;}
    else if(t==='}'||t===']')stack.pop();
    else if(stack.at(-1)&&/^\s*:/.test(raw.slice(match.index+t.length))){
      const key=JSON.parse(t), seen=stack.at(-1);if(seen.has(key))return false;seen.add(key);
    }
  }
  return true;
}
export function parseMotionLab(raw){
  if(typeof raw!=='string')return {ok:false,code:'FORMAT'};
  if(raw.length>MAX_SHARE_BYTES||new TextEncoder().encode(raw).length>MAX_SHARE_BYTES)return {ok:false,code:'SIZE'};
  const input=raw.replace(/^\uFEFF/,'');let value;
  try{value=JSON.parse(input);}catch{return {ok:false,code:'JSON'};}
  if(!uniqueMembers(input))return {ok:false,code:'INVALID'};
  if(!record(value)||value.format!==SHARE_FORMAT)return {ok:false,code:'FORMAT'};
  if(value.version!==MOTION_VERSION)return {ok:false,code:'VERSION'};
  if(!exact(value,['format','version','families'])||!familiesValid(value.families))return {ok:false,code:'INVALID'};
  return {ok:true,config:normalizeMotionLab({version:MOTION_VERSION,enabled:false,families:value.families})};
}

const MODE_TIER={static:0,minimal:1,balanced:2,max:3};
export const MOTION_REASONS=Object.freeze(['labOff','reduceMotion','forcedColors','reducedTransparency','hidden','minimized','offscreen','static','batteryLow','battery','lowPower','fallback',
  'unsupported','budget','adaptive','manual','ready','invalid','device','start','lowMemory','slowCpu','memoryPressure','lowFps','cpuLoad','recovered']);
const knownReason=v=>MOTION_REASONS.includes(v)?v:null;
const informativeReason=v=>['lowMemory','slowCpu','memoryPressure','lowFps','cpuLoad','batteryLow','battery','lowPower','reduceMotion','hidden','minimized','offscreen','fallback','unsupported','adaptive'].includes(v)?v:null;
function environmentLimit(ceiling,environment){
  const e=record(environment)?environment:{};
  // Visibility and reduced motion are required context, not guesses. A preview
  // must use the same current OS/device cap as any other moving occurrence.
  if(e.reducedMotion===true)return {ceiling:0,reason:'reduceMotion'};
  if(e.forcedColors===true)return {ceiling:0,reason:'forcedColors'};
  if(e.reducedTransparency===true)return {ceiling:0,reason:'reducedTransparency'};
  if(e.minimized===true)return {ceiling:0,reason:'minimized'};
  if(e.offscreen===true)return {ceiling:0,reason:'offscreen'};
  if(e.hidden===true||e.visible===false)return {ceiling:0,reason:'hidden'};
  if(e.supported===false)return {ceiling:0,reason:'unsupported'};
  if(e.fallback===true||e.visible!==true||e.reducedMotion!==false||!tierValue(ceiling))return {ceiling:0,reason:'fallback'};
  let cap=ceiling, reason=cap<3?(informativeReason(e.reason)||'fallback'):'ready';
  const lower=(value,why)=>{
    if(value<cap||(value===cap&&['ready','fallback','adaptive'].includes(reason))){cap=value;reason=why;}
  };
  const battery=e.onBattery===true||e.charging===false;
  if(e.batteryLow===true||(battery&&Number.isFinite(e.batteryLevel)&&e.batteryLevel>=0&&e.batteryLevel<0.2))lower(1,'batteryLow');
  else if(battery)lower(2,'battery');
  if(e.lowPower===true)lower(1,'lowPower');
  if(own(e,'performanceTier')){
    if(!tierValue(e.performanceTier))return {ceiling:0,reason:'fallback'};
    if(e.performanceTier<3)lower(e.performanceTier,informativeReason(e.reason)||'adaptive');
  }
  return {ceiling:cap,reason};
}
export function effectiveFxTier(mode,autoTier,ceiling,environment={}){
  const requested=mode==='adaptive'?autoTier:own(MODE_TIER,mode)?MODE_TIER[mode]:null;
  if(!tierValue(requested))return {tier:0,requestedTier:0,ceiling:0,reason:'invalid'};
  const limit=environmentLimit(ceiling,environment);
  const tier=Math.min(requested,limit.ceiling);
  const reason=tier<requested||limit.ceiling===0&&limit.reason!=='ready'?limit.reason:
    mode==='adaptive'?(knownReason(environment?.reason)||'adaptive'):(requested===0?'static':'manual');
  return {tier,requestedTier:requested,ceiling:limit.ceiling,reason};
}
const DURATION=[0,180,360,650]; // absolute finite per-occurrence ceilings in ms
const CONCURRENT=[0,1,2,3];
export function effectiveMotionLab(config,environment={}){
  const e=record(environment)?environment:{};
  const safe=normalizeMotionLab(config);
  const valid=isMotionLabConfig(config);
  const preview=e.preview===true;
  const limit=environmentLimit(own(e,'ceiling')?e.ceiling:3,e);
  const rawTier=tierValue(e.tier)?e.tier:0;
  const baseTier=Math.min(rawTier,limit.ceiling);
  let tier=baseTier,reason='ready';
  if(!valid){tier=0;reason='invalid';}
  else if(!safe.enabled&&!preview){tier=0;reason='labOff';}
  else if(!tierValue(e.tier)){tier=0;reason='invalid';}
  else if(limit.ceiling===0)reason=limit.reason;
  else if(baseTier===0)reason=informativeReason(e.reason)||'static';
  else if(baseTier<3)reason=limit.reason!=='ready'?limit.reason:informativeReason(e.reason)||'manual';
  const maxConcurrent=CONCURRENT[tier],maxDurationMs=DURATION[tier];
  const activeCount=own(e,'activeCount')?e.activeCount:0;
  const validCount=Number.isSafeInteger(activeCount)&&activeCount>=0;
  const active=tier>0&&validCount&&activeCount<maxConcurrent;
  if(tier>0&&(!validCount||!active))reason='budget';
  const applied=Object.fromEntries(MOTION_FAMILIES.map(f=>{
    const selected=safe.families[f];
    const intensity=tier>0?MOTION_INTENSITIES[Math.min(MOTION_INTENSITIES.indexOf(selected.intensity),tier-1)]:null;
    return [f,{style:selected.style,intensity,configuredIntensity:selected.intensity,active,maxDurationMs:intensity?DURATION[MOTION_INTENSITIES.indexOf(intensity)+1]:0}];
  }));
  return {enabled:safe.enabled,preview,active,tier,baseTier,reason,maxConcurrent,maxDurationMs,families:applied};
}
export function effectiveMotionOccurrence(config,environment,family){
  const state=effectiveMotionLab(config,environment);
  if(!MOTION_FAMILIES.includes(family))return {active:false,style:null,intensity:null,tier:0,reason:'invalid',maxConcurrent:0,maxDurationMs:0};
  const chosen=state.families[family];
  return {active:state.active,style:chosen.style,intensity:chosen.intensity,tier:state.tier,reason:state.reason,
    maxConcurrent:state.maxConcurrent,maxDurationMs:chosen.maxDurationMs};
}
