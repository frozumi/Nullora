// Local typography preferences contain only allowlisted IDs, scale and weight.
// This pure planner does not load fonts, download bytes, or promise file trust.
export const TYPOGRAPHY_ROLES=Object.freeze(['body','heading','reader','mono']);
export const TYPOGRAPHY_SCALES=Object.freeze([100,105,110,115,120]);
export const LEGACY_FONT_IDS=Object.freeze(['inter','golos','onest','manrope','system']);
export const TYPOGRAPHY_VERSION=1;
const SHARE_FORMAT='nullora-typography';
const MAX_SHARE_BYTES=16*1024;
const SANS=Object.freeze(['body','heading','reader']);
const HEAD=Object.freeze(['heading']);
const MONO=Object.freeze(['mono']);
const ROLE_IDS=Object.freeze({inter:SANS,golos:SANS,onest:SANS,manrope:SANS,sourcesans3:SANS,rubik:SANS,exo2:HEAD,
  ibmplexsans:SANS,nunitosans:SANS,montserrat:HEAD,literata:HEAD,jetbrainsmono:MONO,system:TYPOGRAPHY_ROLES});
const OPTIONAL_IDS=new Set(['ibmplexsans','nunitosans','montserrat','literata','jetbrainsmono']);
const BUNDLED_IDS=new Set(['inter','golos','onest','manrope','sourcesans3','rubik','exo2']);
const NONREADY=new Set(['missing','corrupt','cacheError','cacheLimit','invalid','busy','unavailable','hashMismatch','sizeMismatch','format','unsupported','loadError','unreachable','timeout','httpError','tooLarge']);
const record=v=>Boolean(v)&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const own=(v,k)=>Object.hasOwn(v,k);
const exact=(v,keys)=>record(v)&&Object.keys(v).length===keys.length&&keys.every(k=>own(v,k));
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const integral=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
const fail=code=>({ok:false,code});
const legacyRole=()=>({id:'legacy',weight:null,scale:100});
const roleAllowed=(id,role)=>id==='legacy'||own(ROLE_IDS,id)&&ROLE_IDS[id].includes(role);
const maxRoleWeight=role=>role==='heading'?800:700;
export const normalizeLegacyFont=id=>LEGACY_FONT_IDS.includes(id)?id:'inter';
export function defaultTypography(){return {version:TYPOGRAPHY_VERSION,enabled:false,roles:Object.fromEntries(TYPOGRAPHY_ROLES.map(role=>[role,legacyRole()]))};}
function roleValid(value,role){
  if(!exact(value,['id','weight','scale'])||typeof value.id!=='string'||!roleAllowed(value.id,role)||!TYPOGRAPHY_SCALES.includes(value.scale))return false;
  if(value.id==='legacy')return value.weight===null&&value.scale===100;
  if(value.id==='system')return value.weight===null;
  return integral(value.weight,400,maxRoleWeight(role));
}
export function isTypographyConfig(value,catalog){
  if(!exact(value,['version','enabled','roles'])||value.version!==TYPOGRAPHY_VERSION||typeof value.enabled!=='boolean'||!exact(value.roles,TYPOGRAPHY_ROLES)||
    !TYPOGRAPHY_ROLES.every(role=>roleValid(value.roles[role],role)))return false;
  if(catalog!==undefined){
    const index=catalogIndex(catalog);
    return TYPOGRAPHY_ROLES.every(role=>{
      const selected=value.roles[role];if(selected.id==='legacy')return true;
      const font=index.get(selected.id);return Boolean(font&&fontWeights(font,role).includes(selected.weight));
    });
  }
  return true;
}
// Persisted config is a request, never evidence of a loaded face. A valid
// previously chosen optional ID may remain requested when its cache is missing;
// effective/activation checks separately fail closed to legacy until verified.
export function normalizeTypography(value,_catalog){
  if(!isTypographyConfig(value))return defaultTypography();
  return {version:TYPOGRAPHY_VERSION,enabled:value.enabled,roles:Object.fromEntries(TYPOGRAPHY_ROLES.map(role=>[role,{...value.roles[role]}]))};
}
export const sameTypographyConfig=(a,b)=>isTypographyConfig(a)&&isTypographyConfig(b)&&JSON.stringify(normalizeTypography(a))===JSON.stringify(normalizeTypography(b));

// Manifest metadata is from the bundled reviewed catalog, not an imported
// appearance file. Never copy URL, file path, license path, bytes or family CSS.
function catalogFont(value){
  if(!record(value)||typeof value.id!=='string'||!own(ROLE_IDS,value.id)||!Array.isArray(value.roles)||!value.roles.length||
    new Set(value.roles).size!==value.roles.length||!value.roles.every(role=>ROLE_IDS[value.id].includes(role)))return null;
  const id=value.id, mode=value.mode;
  if(id==='system'){
    if(mode!=='system'||(value.sha256??null)!==null||(value.size??0)!==0)return null;
    return {id,mode,roles:[...value.roles],sha256:null,weightMin:null,weightMax:null,axes:[],availability:'system'};
  }
  if((OPTIONAL_IDS.has(id)?mode!=='optional':!BUNDLED_IDS.has(id)||mode!=='bundled')||!hash(value.sha256)||!integral(value.size,12,2*1024*1024)||
    !integral(value.weightMin,1,1000)||!integral(value.weightMax,value.weightMin,1000)||!Array.isArray(value.axes))return null;
  const weights=value.axes.filter(a=>record(a)&&a.tag==='wght');
  const validAxis=axis=>axis.min===value.weightMin&&axis.max===value.weightMax&&integral(axis.default,value.weightMin,value.weightMax);
  if(value.weightMin===value.weightMax){if(weights.length>1||weights.length===1&&!validAxis(weights[0]))return null;}
  else if(weights.length!==1||!validAxis(weights[0]))return null;
  const local=record(value.availability)?value.availability:record(value.cacheStatus)?value.cacheStatus:null;
  let availability=local?.status??(typeof value.availability==='string'?value.availability:value.status)??'unknown';
  if(availability==='ready'&&local?.sha256!=null&&local.sha256!==value.sha256)availability='corrupt';
  if(!NONREADY.has(availability)&&!['ready','unknown','bundled'].includes(availability))availability='unknown';
  return {id,mode,roles:[...value.roles],sha256:value.sha256,size:value.size,weightMin:value.weightMin,weightMax:value.weightMax,
    axes:weights.map(a=>({tag:'wght',min:a.min,max:a.max,default:a.default})),availability};
}
function catalogIndex(catalog){
  const rows=Array.isArray(catalog)?catalog:record(catalog)&&catalog.version===1&&Array.isArray(catalog.fonts)?catalog.fonts:[];
  const index=new Map(),seen=new Set();
  if(rows.length>64)return index;
  for(const raw of rows){
    const id=raw?.id;
    if(typeof id!=='string'||!own(ROLE_IDS,id))continue;
    // Never choose the first valid record if a duplicate (even malformed)
    // claims the same immutable manifest ID.
    if(seen.has(id)){index.delete(id);continue;}
    seen.add(id);
    const entry=catalogFont(raw);
    if(entry)index.set(id,entry);
  }
  return index;
}
export function fontWeights(font,role){
  if(!TYPOGRAPHY_ROLES.includes(role))return [];
  if(font==='legacy'||font?.id==='legacy')return [null];
  const entry=catalogFont(font);
  if(!entry||!entry.roles.includes(role))return [];
  if(entry.mode==='system')return [null]; // generic fallback, no claimed system axes
  if(entry.weightMin===entry.weightMax)return integral(entry.weightMin,400,maxRoleWeight(role))?[entry.weightMin]:[];
  // Only actual verified wght range, no synthetic bold/unsupported variation.
  return [400,500,600,700,800].filter(w=>w<=maxRoleWeight(role)&&w>=entry.weightMin&&w<=entry.weightMax);
}
function frozenConfig(value){
  const config=normalizeTypography(value);for(const role of Object.values(config.roles))Object.freeze(role);
  Object.freeze(config.roles);return Object.freeze(config);
}
export function prepareTypographyActivation(value,catalog,generation){
  if(!isTypographyConfig(value)||!integral(generation,1,Number.MAX_SAFE_INTEGER))return fail('INVALID');
  const config=frozenConfig(value),index=catalogIndex(catalog),requirements=[];
  if(config.enabled)for(const role of TYPOGRAPHY_ROLES){
    const selected=config.roles[role];if(selected.id==='legacy')continue;
    const entry=index.get(selected.id);
    if(!entry||NONREADY.has(entry.availability))return fail('UNAVAILABLE');
    if(!entry.roles.includes(role)||!fontWeights(entry,role).includes(selected.weight))return fail('INVALID');
    requirements.push(Object.freeze({role,id:selected.id,weight:selected.weight,sha256:entry.sha256,mode:entry.mode}));
  }
  // No cache fetch or install is requested by this plan. A runtime may verify
  // bundled or already-cached bytes only; an optional download is separate.
  return {ok:true,request:Object.freeze({generation,config,requirements:Object.freeze(requirements)})};
}
function requirementValid(req,config){
  if(!exact(req,['role','id','weight','sha256','mode'])||!TYPOGRAPHY_ROLES.includes(req.role)||req.id==='legacy')return false;
  const choice=config.roles[req.role];if(choice.id!==req.id||choice.weight!==req.weight)return false;
  if(req.id==='system')return req.mode==='system'&&req.weight===null&&req.sha256===null;
  return hash(req.sha256)&&(OPTIONAL_IDS.has(req.id)?req.mode==='optional':BUNDLED_IDS.has(req.id)&&req.mode==='bundled');
}
function faceMatches(face,req){
  if(!record(face)||face.role!==req.role||face.id!==req.id||face.weight!==req.weight||face.sha256!==req.sha256)return false;
  // System is explicitly a generic fallback, not an asserted loaded FontFace.
  return req.mode==='system'?face.status==='system'&&face.verified===false:face.status==='loaded'&&face.verified===true;
}
export function validateTypographyActivation(request,proof){
  if(!record(request)||!integral(request.generation,1,Number.MAX_SAFE_INTEGER)||!isTypographyConfig(request.config)||!Array.isArray(request.requirements))return fail('INVALID');
  const required=request.config.enabled?TYPOGRAPHY_ROLES.filter(role=>request.config.roles[role].id!=='legacy'):[];
  if(request.requirements.length!==required.length||new Set(request.requirements.map(x=>x?.role)).size!==required.length||
    !request.requirements.every(req=>requirementValid(req,request.config)&&required.includes(req.role)))return fail('INVALID');
  if(!record(proof)||proof.generation!==request.generation)return fail('STALE');
  if(!Array.isArray(proof.faces)||proof.faces.length!==required.length||new Set(proof.faces.map(x=>x?.role)).size!==required.length)return fail('PROOF');
  for(const req of request.requirements){
    const face=proof.faces.find(x=>x?.role===req.role);
    if(!faceMatches(face,req))return fail(NONREADY.has(face?.status)?'UNAVAILABLE':'PROOF');
  }
  return {ok:true};
}
export function effectiveTypography(value,catalog,proof,legacyFont='inter'){
  const config=normalizeTypography(value),index=catalogIndex(catalog),roles={},fallbackRoles=[];
  for(const role of TYPOGRAPHY_ROLES){
    const requested={...config.roles[role]};
    let effective=legacyRole(),state='legacy';
    if(config.enabled&&requested.id!=='legacy'){
      const entry=index.get(requested.id);
      if(!entry||NONREADY.has(entry.availability))state='unavailable';
      else if(!fontWeights(entry,role).includes(requested.weight))state='invalid';
      else {
        const req={role,id:requested.id,weight:requested.weight,sha256:entry.sha256,mode:entry.mode};
        const faces=Array.isArray(proof?.faces)?proof.faces.filter(f=>f?.role===role):[];
        if(faces.length===1&&faceMatches(faces[0],req)){effective={...requested};state=entry.mode==='system'?'system':'verified';}
        else state=NONREADY.has(faces[0]?.status)?'unavailable':'pending';
      }
      if(effective.id==='legacy')fallbackRoles.push(role);
    }
    roles[role]={requested,effective,state};
  }
  return {enabled:config.enabled,legacyFont:normalizeLegacyFont(legacyFont),roles,fallbackRoles,
    critical:legacyRole()}; // no decorative/mono/weight/scale changes to critical controls or status
}

// Optional standalone style-only share codec, not an automatic profile import
// or installation path. Missing approved optional IDs remain OFF draft requests.
export function serializeTypography(value){
  const sanitized=record(value)?{version:value.version,enabled:false,roles:value.roles}:null;
  const config=normalizeTypography(sanitized);
  return JSON.stringify({format:SHARE_FORMAT,version:TYPOGRAPHY_VERSION,roles:config.roles},null,2);
}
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
export function parseTypography(raw,catalog){
  if(typeof raw!=='string')return fail('FORMAT');
  if(raw.length>MAX_SHARE_BYTES||new TextEncoder().encode(raw).length>MAX_SHARE_BYTES)return fail('SIZE');
  const input=raw.replace(/^\uFEFF/,'');let value;
  try{value=JSON.parse(input);}catch{return fail('JSON');}
  if(!uniqueMembers(input))return fail('INVALID');
  if(!record(value)||value.format!==SHARE_FORMAT)return fail('FORMAT');
  if(value.version!==TYPOGRAPHY_VERSION)return fail('VERSION');
  if(!exact(value,['format','version','roles']))return fail('INVALID');
  const config={version:TYPOGRAPHY_VERSION,enabled:false,roles:value.roles};
  if(!isTypographyConfig(config))return fail('INVALID');
  const index=catalogIndex(catalog),unavailableRoles=[];
  for(const role of TYPOGRAPHY_ROLES){
    const selected=config.roles[role];if(selected.id==='legacy')continue;
    const entry=index.get(selected.id);
    if(!entry||NONREADY.has(entry.availability)){unavailableRoles.push(role);continue;}
    if(!fontWeights(entry,role).includes(selected.weight))return fail('INVALID');
  }
  return {ok:true,config:normalizeTypography(config),unavailableRoles};
}