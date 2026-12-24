// Persisted selectors, not file identity, process trust, or runtime coverage.
// This pure planner never resolves environment variables, probes files, or writes.
import { samePolicy } from './policy-review.js';

export const MAX_SELECTOR_SCALARS=260;
export const MAX_NAME_SCALARS=80;
export const MAX_BUBBLE_APPS=50;
const MAX_POLICY_BYTES=256*1024;
const asciiLower=value=>value.replace(/[A-Z]/g,c=>c.toLowerCase());
const controls=/[\x00-\x1f\x7f-\x9f\uD800-\uDFFF\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;
const forbidden=/[<>:"|?*]/;
const reservedNames=new Set(['winlogon.exe','csrss.exe','lsass.exe','services.exe','svchost.exe','wininit.exe','smss.exe','explorer.exe','dwm.exe',
  'system','registry','fontdrvhost.exe','sihost.exe','taskhostw.exe','ctfmon.exe','lsm.exe']);
const dosDevice=/^(?:con|conin\$|conout\$|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i;
const sourceNames=new Set(['running','installed','file','manual','catalog','unknown']);
const presences=new Set(['found','missing','denied','unsupported','unknown']);
const signatures=new Set(['valid','unsigned','invalid','unknown']);
const record=v=>Boolean(v)&&typeof v==='object'&&!Array.isArray(v);
const fail=code=>({ok:false,code});
const scalarLength=v=>[...v].length;
const nameValid=v=>typeof v==='string'&&scalarLength(v)>=1&&scalarLength(v)<=MAX_NAME_SCALARS&&!controls.test(v);
const componentValid=v=>v.length>0&&v!=='.'&&!/[ .]$/.test(v)&&!forbidden.test(v)&&!dosDevice.test(v);

// Rust's App validator counts Unicode scalar values, not bytes or UTF-16 code
// units. Reject ambiguous Windows forms instead of broadening to a basename.
export function classifySelector(value){
  if(typeof value!=='string')return fail('INVALID_TYPE');
  if(!value.length)return fail('EMPTY');
  if(scalarLength(value)>MAX_SELECTOR_SCALARS)return fail('TOO_LONG');
  if(controls.test(value)||value!==value.trim()||value.includes('..'))return fail('INVALID_SHAPE');
  if(!/\.exe$/i.test(value))return fail('NOT_EXE');
  const path=value.replaceAll('/','\\');
  if(path.includes('\\\\'))return fail('INVALID_SHAPE');
  let kind,parts;
  if(/^[a-zA-Z]:\\[^\\]/.test(path)){
    kind='exact';parts=path.slice(3).split('\\');
  } else if(path.startsWith('%')) {
    // A template is an intentionally unresolved selector, never an exact file.
    const match=/^%[a-zA-Z0-9_ .()-]+%\\(.+)$/.exec(path);
    if(!match)return fail('INVALID_SHAPE');
    kind='env';parts=match[1].split('\\');
  } else if(!/[\\/:]/.test(path)&&!path.includes('%')){
    kind='broad';parts=[path];
  } else return fail('INVALID_SHAPE');
  if(!parts.every(componentValid))return fail('INVALID_SHAPE');
  const basename=parts.at(-1);
  if(basename.length<=4)return fail('INVALID_SHAPE');
  if(reservedNames.has(asciiLower(basename)))return fail('SYSTEM');
  return {ok:true,kind,path,key:`${kind}:${asciiLower(path)}`,basename};
}
const classified=value=>classifySelector(typeof value==='string'?value:value?.path);
export function selectorRelation(a,b){
  const left=classified(a),right=classified(b);
  if(!left.ok||!right.ok)return 'unknown';
  const sameName=asciiLower(left.basename)===asciiLower(right.basename);
  if(left.kind==='env'||right.kind==='env')return sameName?'possible':'unknown';
  if(left.key===right.key)return 'same'; // same configured selector, not same file identity
  if(left.kind!==right.kind&&sameName)return 'overlap';
  return 'distinct';
}
export function configuredOverlap(policy,bubbleId,path){
  const counts={same:0,overlap:0,possible:0,unknown:0};
  if(!Array.isArray(policy?.bubbles))return counts;
  for(const bubble of policy.bubbles){
    if(!bubble||bubble.id===bubbleId||bubble.enabled!==true||!Array.isArray(bubble.apps))continue;
    for(const entry of bubble.apps){
      const relation=selectorRelation(path,entry?.path);
      if(Object.hasOwn(counts,relation))counts[relation]++;
    }
  }
  return counts;
}
const safeMetadata=(value,max=120)=>typeof value==='string'&&value.trim().length>0&&scalarLength(value)<=max&&!controls.test(value)&&
  !/[\\/:<>]/.test(value)&&!/\b\d{1,3}(?:\.\d{1,3}){3}\b/.test(value)?value:null;
export function selectorLabel(value,ordinal=null){
  const s=classified(value);
  const index=Number.isSafeInteger(ordinal)&&ordinal>0?ordinal:null;
  if(!s.ok)return {kind:'unknown',basename:null,ordinal:index};
  const basename=safeMetadata(s.basename,MAX_SELECTOR_SCALARS);
  // Deliberately show only a short safe final folder hint; never a full path.
  const parts=s.path.split('\\');
  const directProfileFolder=parts.length===4&&asciiLower(parts[1])==='users';
  const parent=s.kind==='exact'&&parts.length>2&&!directProfileFolder?safeMetadata(parts.at(-2),40):null;
  return {kind:s.kind,basename,folderHint:parent,ordinal:index};
}
function displayName(raw,basename){
  return safeMetadata(raw,MAX_NAME_SCALARS)||[...basename.slice(0,-4)].slice(0,MAX_NAME_SCALARS).join('')||'Executable';
}
export function normalizeCandidate(raw,source){
  const value=typeof raw==='string'?{path:raw}:raw;
  if(!record(value))return fail('INVALID_TYPE');
  const s=classifySelector(value.path);
  if(!s.ok)return s;
  if(s.kind!=='exact')return fail('INVALID_SHAPE');
  if(value.exe!=null&&(typeof value.exe!=='string'||asciiLower(value.exe)!==asciiLower(s.basename)))return fail('INVALID');
  const origin=sourceNames.has(source)?source:sourceNames.has(value.source)?value.source:'unknown';
  let presence=presences.has(value.presence)?value.presence:presences.has(value.status)?value.status:
    value.exists===true?'found':value.exists===false?'missing':'unknown';
  if(value.valid===false||(presence==='found'&&value.exists===false)||(presence==='missing'&&value.exists===true))presence='unknown';
  const exists=presence==='found'?true:presence==='missing'?false:null;
  const system=value.kind==='system'||value.system===true?true:value.kind==='app'||value.system===false?false:null;
  const candidate={path:s.path,key:s.key,basename:s.basename,name:displayName(value.name,s.basename),source:origin,presence,exists,
    signature:exists===true&&signatures.has(value.signature)?value.signature:'unknown',publisher:safeMetadata(value.publisher),system};
  return {ok:true,candidate};
}

const appRecord=a=>record(a)&&typeof a.name==='string'&&typeof a.path==='string';
const copy=value=>structuredClone(value);
const sameBaseline=(current,baseline)=>{try{return samePolicy(current,baseline);}catch{return false;}};
const fitsPolicy=policy=>{try{return new TextEncoder().encode(JSON.stringify(policy,null,2)).length<=MAX_POLICY_BYTES;}catch{return false;}};
function findBubble(policy,bubbleId){
  if(!Array.isArray(policy?.bubbles)||typeof bubbleId!=='string'||!bubbleId)return fail('INVALID');
  const matches=policy.bubbles.map((b,index)=>({b,index})).filter(({b})=>b?.id===bubbleId);
  if(matches.length>1)return fail('AMBIGUOUS');
  if(matches.length!==1)return fail('STALE');
  const {b,index}=matches[0];
  if(!Array.isArray(b.apps)||!b.apps.every(appRecord))return fail('INVALID');
  if(b.apps.length>MAX_BUBBLE_APPS)return fail('LIMIT');
  return {ok:true,b,index};
}

// Validate the entire selected draft before proposing any changes. Basename
// overlap is a warning, not deduplication: adding an exact selector does not
// remove an existing intentional broad selector or resolve an env template.
export function planDraftAdditions(existingApps,additions){
  if(!Array.isArray(existingApps)||!existingApps.every(appRecord)||!Array.isArray(additions)||additions.length>MAX_BUBBLE_APPS)return fail('INVALID');
  if(existingApps.length>MAX_BUBBLE_APPS)return fail('LIMIT');
  const proposed=[];
  for(const value of additions){
    if(!record(value)||!nameValid(value.name)||!['exact','broad','env'].includes(value.kind))return fail('INVALID');
    const selector=classifySelector(value.path);
    if(!selector.ok)return selector;
    if(selector.kind!==value.kind)return fail('INVALID_SHAPE');
    proposed.push({selector,app:{name:value.name,path:selector.path}});
  }
  const apps=copy(existingApps);
  const keys=new Set(existingApps.map(a=>classifySelector(a.path)).filter(s=>s.ok).map(s=>s.key));
  const summary={added:0,skipped:0,overlapCount:0};
  for(const {selector,app} of proposed){
    if(keys.has(selector.key)){summary.skipped++;continue;}
    if(apps.some(other=>['overlap','possible'].includes(selectorRelation(other.path,selector.path))))summary.overlapCount++;
    apps.push(app);keys.add(selector.key);summary.added++;
  }
  if(apps.length>MAX_BUBBLE_APPS)return fail('LIMIT');
  return {ok:true,apps,summary};
}
export function planAddSelectors(currentPolicy,baseline,bubbleId,additions){
  if(!sameBaseline(currentPolicy,baseline))return fail('STALE');
  const group=findBubble(currentPolicy,bubbleId);if(!group.ok)return group;
  const result=planDraftAdditions(group.b.apps,additions);if(!result.ok)return result;
  const summary={...result.summary,overlapCount:0,otherBubbleOverlapCount:0};
  const start=group.b.apps.length;
  for(const [offset,app] of result.apps.slice(start).entries()){
    const local=result.apps.slice(0,start+offset).some(other=>['overlap','possible'].includes(selectorRelation(other.path,app.path)));
    const cross=configuredOverlap(currentPolicy,bubbleId,app.path);
    const elsewhere=cross.same+cross.overlap+cross.possible>0;
    if(elsewhere)summary.otherBubbleOverlapCount++;
    if(local||elsewhere)summary.overlapCount++;
  }
  if(summary.added===0)return {ok:true,plan:{nextPolicy:null,summary}};
  const next=copy(currentPolicy);next.bubbles[group.index].apps=result.apps;
  if(!fitsPolicy(next))return fail('SIZE');
  return {ok:true,plan:{nextPolicy:next,summary}};
}

// Exact ordinal + full cloned baseline is the identity of a configured row.
// A path-only request cannot silently choose the first of duplicate selectors.
export function captureRepairTarget(policy,bubbleId,rowIndex){
  if(!sameBaseline(policy,policy))return fail('INVALID');
  const group=findBubble(policy,bubbleId);if(!group.ok)return group;
  let index=rowIndex;
  if(typeof index==='string'){
    const wanted=classifySelector(index);
    if(!wanted.ok)return wanted;
    const matches=group.b.apps.map((app,i)=>({s:classifySelector(app.path),i})).filter(x=>x.s.ok&&x.s.key===wanted.key);
    if(matches.length>1)return fail('AMBIGUOUS');
    if(matches.length!==1)return fail('STALE');
    index=matches[0].i;
  }
  if(!Number.isSafeInteger(index)||index<0||index>=group.b.apps.length)return fail('AMBIGUOUS');
  const {name,path}=group.b.apps[index];
  return {ok:true,target:{bubbleId,rowIndex:index,original:{name,path}},baseline:copy(policy)};
}
export function planRepairSelector(currentPolicy,baseline,target,rawCandidate){
  if(!sameBaseline(currentPolicy,baseline))return fail('STALE');
  if(!record(target)||!record(target.original)||!Number.isSafeInteger(target.rowIndex))return fail('AMBIGUOUS');
  const group=findBubble(currentPolicy,target.bubbleId);if(!group.ok)return group;
  const row=group.b.apps[target.rowIndex];
  if(!row||row.path!==target.original.path||row.name!==target.original.name)return fail('STALE');
  if(!nameValid(row.name))return fail('INVALID');
  const result=normalizeCandidate(rawCandidate);if(!result.ok)return result;
  const candidate=result.candidate;
  const prior=classifySelector(row.path);
  const changed=!(prior.ok&&prior.key===candidate.key);
  const other=group.b.apps.filter((_,index)=>index!==target.rowIndex);
  const cross=configuredOverlap(currentPolicy,target.bubbleId,candidate.path);
  const otherBubbleOverlapCount=cross.same+cross.overlap+cross.possible;
  const summary={changed,oldKind:prior.ok?prior.kind:'unknown',newKind:'exact',otherRows:other.length,
    overlapCount:other.filter(a=>['overlap','possible'].includes(selectorRelation(a.path,candidate.path))).length+otherBubbleOverlapCount,
    otherBubbleOverlapCount};
  if(!changed)return {ok:true,plan:{nextPolicy:null,summary}};
  if(other.some(a=>{const s=classifySelector(a.path);return s.ok&&s.key===candidate.key;}))return fail('COLLISION');
  // Repair is a reviewed replacement using a contemporaneous local presence
  // observation. It is not authenticity or authorization; commit must recheck.
  if(candidate.presence==='missing')return fail('MISSING');
  if(rawCandidate?.presence!=='found'||candidate.presence!=='found'||candidate.exists!==true)return fail('PRESENCE');
  const next=copy(currentPolicy);
  next.bubbles[group.index].apps[target.rowIndex]={...row,path:candidate.path};
  if(!fitsPolicy(next))return fail('SIZE');
  return {ok:true,plan:{nextPolicy:next,summary}};
}