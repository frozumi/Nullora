// Pure v1 profile codec and import planner. No storage, IPC, or network access.
export const MAX_PROFILE_BYTES = 512 * 1024;
export const MAX_POLICY_BYTES = 256 * 1024;
const FORMAT = 'nullora-profile';
const VERSION = 1;
const bytes = text => new TextEncoder().encode(text).length;
const own = (value,key) => Object.hasOwn(value,key);
const obj = value => Boolean(value && typeof value==='object' && !Array.isArray(value) &&
  (Object.getPrototypeOf(value)===Object.prototype || Object.getPrototypeOf(value)===null));
const clone = value => JSON.parse(JSON.stringify(value));
const bool = value => typeof value==='boolean';
const int = (min,max) => value => Number.isSafeInteger(value) && value>=min && value<=max;
const one = (...values) => value => values.includes(value);
const text = (value,min,max) => typeof value==='string' && !/[\x00-\x1f\x7f-\x9f\uD800-\uDFFF]/u.test(value) && [...value].length>=min && [...value].length<=max;
const list = (value,max,valid) => Array.isArray(value) && value.length<=max && value.every(valid);
function shape(value,required,optional=[]) {
  return obj(value) && required.every(key=>own(value,key)) && Object.keys(value).every(key=>required.includes(key)||optional.includes(key));
}
class Invalid extends Error { constructor(code='INVALID'){super(code);this.code=code;} }
const fail = code => {throw new Invalid(code);};
const require = (condition,code) => {if(!condition)fail(code);};
const error = e => ({ok:false,code:e instanceof Invalid?e.code:'INVALID'});
const equal = (a,b) => a===b || (a!=null && b!=null && typeof a==='object' && typeof b==='object' &&
  Array.isArray(a)===Array.isArray(b) && Object.keys(a).length===Object.keys(b).length &&
  Object.keys(a).every(key=>own(b,key)&&equal(a[key],b[key])));

// The native policy validator remains authoritative. Match its existing schema,
// field types and static constraints without attempting network or filesystem I/O.
const enumFields = {
  mode:one('bubble','whole'),strict:one('strict','normal'),speed:one('instant','fast','balance','eco'),
  bubbleAction:one('freeze','soft','kill'),isolation:one('A','B'),privateAddr:one('none','gateway','all'),ipv6:one('disable','block'),
};
const boolFields=['ownVds','interpByPath','extBlock','closeOnDown','autostart','bootRules','direct','happRetry'];
const numberFields={rulesTimerS:int(6,30),okSuccesses:int(1,5),pauseDefaultMin:one(0,5,15,30),portalMin:int(1,5),
  autoQuarantineS:value=>value===0||int(5,300)(value),leaseS:int(2,10),softCloseS:int(5,30),canaryMin:int(1,30),
  publicIntervalS:int(30,300),logDays:int(7,90),holdMs:int(500,3000)};
const listFields=['protectedSites','cmdRoots','directApps','exceptions','checkTargets'];
const protectionKeys=['schemaVersion',...Object.keys(enumFields),...boolFields,...Object.keys(numberFields),...listFields];
const systemExes=new Set(['winlogon.exe','csrss.exe','lsass.exe','services.exe','svchost.exe','wininit.exe','smss.exe','explorer.exe','dwm.exe',
  'system','registry','fontdrvhost.exe','sihost.exe','taskhostw.exe','ctfmon.exe','lsm.exe']);
const localDrive = path => /^[a-zA-Z]:\\./u.test(path) && !/[:*?"<>|]/.test(path.slice(3)) && !path.includes('\\\\');
function exePath(path) {
  if(!text(path,1,260)||path.includes('..')||!/\.exe$/i.test(path))return false;
  const bare=!/[\\/:]/.test(path), env=/^%[^%]+%/.test(path)&&!path.includes('\\\\');
  return (bare||env||localDrive(path))&&!systemExes.has(path.split(/[\\/]/).at(-1).toLowerCase());
}
const app = value => shape(value,['name','path'])&&text(value.name,1,80)&&exePath(value.path);
function ipKind(value) {
  if(typeof value!=='string')return 0;
  if(value.includes(':')) {
    if(!/^[a-fA-F0-9:.]+$/.test(value))return 0;
    try { new URL(`http://[${value}]/`); return 6; } catch {return 0;}
  }
  const parts=value.split('.');
  return parts.length===4&&parts.every(part=>/^(0|[1-9]\d{0,2})$/.test(part)&&Number(part)<=255)?4:0;
}
function cidr(value) {
  if(typeof value!=='string')return false;
  const parts=value.split('/'); const kind=ipKind(parts[0]);
  return Boolean(kind&&(parts.length===1||(parts.length===2&&/^\d{1,3}$/.test(parts[1])&&Number(parts[1])<=(kind===4?32:128))));
}
function unicast(value) {
  const kind=ipKind(value);
  if(kind===4) {
    const n=value.split('.').map(Number);
    return value!=='0.0.0.0'&&value!=='255.255.255.255'&&n[0]!==127&&!(n[0]>=224&&n[0]<=239);
  }
  if(kind!==6)return false;
  const normalized=new URL(`http://[${value}]/`).hostname.slice(1,-1);
  const mapped=/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(normalized);
  if(mapped){const hi=parseInt(mapped[1],16),lo=parseInt(mapped[2],16);return unicast([hi>>8,hi&255,lo>>8,lo&255].join('.'));}
  return normalized!=='::'&&normalized!=='::1'&&parseInt(normalized.split(':')[0]||'0',16)<0xff00;
}
function peer(value,bubble=false) {
  return shape(value,['programPath','address','port','proto'])&&exePath(value.programPath)&&localDrive(value.programPath)&&
    unicast(value.address)&&int(1,65535)(value.port)&&(bubble?value.proto==='tcp':one('tcp','udp')(value.proto));
}
function readPeer(value) {
  let address=value.address;
  if(ipKind(address)===6){
    address=new URL(`http://[${address}]/`).hostname.slice(1,-1);
    const mapped=/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(address);
    if(mapped){const hi=parseInt(mapped[1],16),lo=parseInt(mapped[2],16);address='::ffff:'+ [hi>>8,hi&255,lo>>8,lo&255].join('.');}
  }
  return {...clone(value),address};
}
function readBubbles(value) {
  require(Array.isArray(value)&&value.length<=32);
  const ids=new Set();
  return value.map(b=>{
    require(shape(b,['id','name','enabled','apps'],['preset','vpnServer'])&&typeof b.id==='string'&&/^[a-z0-9-]{1,40}$/.test(b.id)&&
      text(b.name,1,60)&&bool(b.enabled)&&list(b.apps,50,app)&&
      (b.preset==null||text(b.preset,0,MAX_POLICY_BYTES))&&(b.vpnServer==null||peer(b.vpnServer,true)));
    require(!ids.has(b.id),'DUPLICATE');ids.add(b.id);
    const result={id:b.id,name:b.name,enabled:b.enabled,preset:b.preset??null,apps:clone(b.apps)};
    if(b.vpnServer!=null)result.vpnServer=readPeer(b.vpnServer);
    return result;
  });
}
function readExceptions(value) {
  require(Array.isArray(value)&&value.length<=50);
  return value.map(item=>{
    require(shape(item,['cidr','proto'],['port','note','untilUnixMs'])&&cidr(item.cidr)&&one('tcp','udp','any')(item.proto)&&
      (item.port==null||int(1,65535)(item.port))&&(!own(item,'note')||text(item.note,0,120))&&
      (item.untilUnixMs==null||int(0,Number.MAX_SAFE_INTEGER)(item.untilUnixMs)));
    return {...clone(item),port:item.port??null,note:item.note??'',untilUnixMs:item.untilUnixMs??null};
  });
}
const domain = value => text(value,1,253)&&value.includes('.')&&value.split('.').every(p=>/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(p));
function probeUrl(v) {
  if(!text(v,1,260)||!v.startsWith('https://')||bytes(v)>260||/[\s\\]/u.test(v)||!v.slice(8).split('/')[0])return false;
  try {const url=new URL(v);return url.protocol==='https:'&&Boolean(url.hostname)&&!url.username&&!url.password;}catch{return false;}
}
function readProtection(value) {
  require(shape(value,protectionKeys,['wholePc']));
  require(value.schemaVersion===VERSION,'VERSION');
  require(Object.entries(enumFields).every(([key,check])=>check(value[key]))&&boolFields.every(key=>bool(value[key]))&&
    Object.entries(numberFields).every(([key,check])=>check(value[key])));
  require(list(value.protectedSites,50,domain)&&list(value.cmdRoots,20,v=>text(v,1,260))&&list(value.directApps,20,app)&&
    list(value.checkTargets,5,probeUrl));
  const exceptions=readExceptions(value.exceptions);
  const whole=value.wholePc;
  require(whole==null||(shape(whole,['peers'])&&list(whole.peers,16,p=>peer(p))));
  require(value.mode!=='whole'||whole?.peers.length>0);
  const result={...clone(value),exceptions};
  if(whole==null)delete result.wholePc;
  else result.wholePc={peers:whole.peers.map(readPeer)};
  return result;
}
function readPolicy(value) {
  require(shape(value,[...protectionKeys,'bubbles'],['wholePc']));
  const {bubbles,...protection}=value;
  const result={...readProtection(protection),bubbles:readBubbles(bubbles)};
  require(bytes(JSON.stringify(result,null,2))<=MAX_POLICY_BYTES,'SIZE');
  return result;
}
function readInterface(value) {
  require(shape(value,['lang','level'],['closeToTray','notify'])&&one('en','ru')(value.lang)&&one('basic','plus','dev')(value.level)&&
    (!own(value,'closeToTray')||bool(value.closeToTray))&&(!own(value,'notify')||bool(value.notify)));
  return {lang:value.lang,level:value.level,closeToTray:value.closeToTray??true,notify:value.notify??true};
}
const fonts=one('inter','golos','onest','manrope','system');
const modes=one('adaptive','max','balanced','minimal','static');
const colors=value=>typeof value==='string'&&(value===''||/^#[0-9a-f]{6}$/i.test(value));
const appearanceKeys=['theme','font','accent','windowTint','zoom','contrast','fxMode'];
function readAppearance(value) {
  require(shape(value,appearanceKeys.filter(k=>k!=='font'),['font','lookStyle'])&&(!own(value,'lookStyle')||one('classic','glass')(value.lookStyle))&&one('system','dark','light')(value.theme)&&
    (!own(value,'font')||fonts(value.font))&&colors(value.accent)&&
    colors(value.windowTint)&&one(90,100,115,130)(value.zoom)&&bool(value.contrast)&&modes(value.fxMode));
  return clone(value);
}
function checkProfile(value) {
  require(obj(value),'FORMAT');
  if(!own(value,'format'))return {kind:'legacy',legacyPolicy:readPolicy(value)};
  require(value.format===FORMAT,'FORMAT');
  require(value.version===VERSION,'VERSION');
  require(shape(value,['format','version'],['bubbles','protection','interface','appearance']));
  const result={kind:'profile'};
  if(own(value,'bubbles'))result.bubbles=readBubbles(value.bubbles);
  if(own(value,'protection'))result.protection=readProtection(value.protection);
  if(own(value,'interface'))result.interface=readInterface(value.interface);
  if(own(value,'appearance'))result.appearance=readAppearance(value.appearance);
  require(result.bubbles?.length||result.protection||result.interface||result.appearance,'EMPTY');
  return result;
}
// JSON.parse discards repeated members. Detect them in the already valid text,
// including escaped keys, before planning a write. Limit nested structure too.
function uniqueMembers(raw) {
  const token=/"(?:[^"\\]|\\[\s\S])*"|[{}\[\]]/g;
  const stack=[];
  for(const match of raw.matchAll(token)) {
    const t=match[0];
    if(t==='{'||t==='['){stack.push(t==='{'?new Set():null);require(stack.length<=64);}
    else if(t==='}'||t===']')stack.pop();
    else if(stack.at(-1)&&/^\s*:/.test(raw.slice(match.index+t.length))) {
      const key=JSON.parse(t), seen=stack.at(-1);require(!seen.has(key),'DUPLICATE');seen.add(key);
    }
  }
}
export function parseProfileText(raw) {
  if(typeof raw!=='string')return {ok:false,code:'FORMAT'};
  if(raw.length>MAX_PROFILE_BYTES||bytes(raw)>MAX_PROFILE_BYTES)return {ok:false,code:'SIZE'};
  const input=raw.replace(/^\uFEFF/,'');
  let value;
  try {value=JSON.parse(input);} catch {return {ok:false,code:'JSON'};}
  try {
    if(obj(value)&&!own(value,'format'))require(bytes(raw)<=MAX_POLICY_BYTES,'SIZE');
    uniqueMembers(input);return {ok:true,profile:checkProfile(value)};
  } catch(e){return error(e);}
}
function verifiedCurrent(current) {
  try {return readPolicy(current);} catch {return null;}
}
function checkedParsed(profile) {
  require(obj(profile));
  if(profile.kind==='legacy'){
    require(shape(profile,['kind','legacyPolicy']));return checkProfile(profile.legacyPolicy);
  }
  require(profile.kind==='profile'&&shape(profile,['kind'],['bubbles','protection','interface','appearance']));
  const {kind,...rest}=profile;return checkProfile({format:FORMAT,version:VERSION,...rest});
}
function describe(parsed,current) {
  const legacy=parsed.kind==='legacy';
  const incoming=legacy?parsed.legacyPolicy.bubbles:(parsed.bubbles||[]);
  const available={bubbles:!legacy&&incoming.length>0,settings:!legacy&&Boolean(parsed.protection||parsed.interface),
    protection:!legacy&&Boolean(parsed.protection),interface:!legacy&&Boolean(parsed.interface),appearance:!legacy&&Boolean(parsed.appearance)};
  const before=current?new Map(current.bubbles.map(b=>[b.id,b])):null;
  const conflictOrdinals=[], conflictEntries=[];
  const safeLabel=name=>typeof name==='string'&&/^[\p{L}\p{M}\p{N}\p{Zs} _()+&-]{1,60}$/u.test(name)?name:undefined;
  const counts={incoming:incoming.length,add:before?0:null,conflicts:before?0:null,identical:before?0:null,removed:before?0:null};
  if(before){
    const incomingIds=new Set(incoming.map(b=>b.id));
    for(const [i,b] of incoming.entries()){
      if(!before.has(b.id))counts.add++;
      else if(equal(before.get(b.id),b))counts.identical++;
      else {
        counts.conflicts++;conflictOrdinals.push(i+1);
        const currentName=safeLabel(before.get(b.id).name),incomingName=safeLabel(b.name);
        conflictEntries.push({ordinal:i+1,...(currentName?{currentName}:{}),...(incomingName?{incomingName}:{})});
      }
    }
    if(legacy)counts.removed=[...before.keys()].filter(id=>!incomingIds.has(id)).length;
  }
  return {kind:parsed.kind,available,requiresPolicy:legacy||available.bubbles||available.protection,policyAvailable:Boolean(current),
    counts,conflictOrdinals,conflictEntries,hasProtection:available.protection,hasInterface:available.interface};
}
export function describeProfileImport(profile,currentPolicy) {return describe(checkedParsed(profile),verifiedCurrent(currentPolicy));}
const selectionKeys=['bubbles','settings','protection','interface','appearance','collision','replaceOrdinals','legacyReplace'];
export function planProfileImport(profile,currentPolicy,selection={}) {
  try {
    const parsed=checkedParsed(profile), current=verifiedCurrent(currentPolicy), summary=describe(parsed,current);
    require(shape(selection,[],selectionKeys)&&selectionKeys.filter(k=>!['collision','replaceOrdinals'].includes(k)).every(k=>!own(selection,k)||bool(selection[k])),'SELECTION');
    const collision=own(selection,'collision')?selection.collision:'keep', ordinals=own(selection,'replaceOrdinals')?selection.replaceOrdinals:[];
    require(one('keep','replace')(collision)&&Array.isArray(ordinals)&&ordinals.length<=32&&new Set(ordinals).size===ordinals.length&&
      ordinals.every(n=>summary.conflictOrdinals.includes(n))&&(collision!=='replace'||ordinals.length===0),'SELECTION');
    const effect={added:0,replaced:0,kept:0,removed:0,identical:0};
    if(parsed.kind==='legacy') {
      require(selection.legacyReplace===true&&!['bubbles','settings','protection','interface','appearance'].some(k=>selection[k])&&collision==='keep'&&!ordinals.length,'SELECTION');
      require(current,'OFFLINE');
      Object.assign(effect,{added:summary.counts.add,replaced:summary.counts.conflicts,removed:summary.counts.removed,identical:summary.counts.identical});
      return {ok:true,plan:{nextPolicy:equal(current,parsed.legacyPolicy)?null:clone(parsed.legacyPolicy),prefsPatch:{},requiresPolicy:true,summary:{...summary,effects:effect}}};
    }
    require(!selection.legacyReplace,'SELECTION');
    const bubbles=selection.bubbles===true, protection=selection.protection===true||(selection.settings===true&&summary.available.protection),
      iface=selection.interface===true||(selection.settings===true&&summary.available.interface), appearance=selection.appearance===true;
    require((bubbles||protection||iface||appearance)&&(!bubbles||summary.available.bubbles)&&(!protection||summary.available.protection)&&
      (!iface||summary.available.interface)&&(!appearance||summary.available.appearance)&&(!selection.settings||summary.available.settings)&&
      (bubbles||(collision==='keep'&&!ordinals.length)),'SELECTION');
    const requiresPolicy=bubbles||protection;
    if(requiresPolicy)require(current,'OFFLINE');
    let next=null;
    if(requiresPolicy){
      next=protection?{...clone(parsed.protection),bubbles:clone(current.bubbles)}:clone(current);
      if(bubbles){
        const positions=new Map(next.bubbles.map((b,i)=>[b.id,i]));
        for(const [i,b] of parsed.bubbles.entries()){
          if(!positions.has(b.id)){next.bubbles.push(clone(b));effect.added++;}
          else if(equal(next.bubbles[positions.get(b.id)],b))effect.identical++;
          else if(collision==='replace'||ordinals.includes(i+1)){next.bubbles[positions.get(b.id)]=clone(b);effect.replaced++;}
          else effect.kept++;
        }
      }
      next=readPolicy(next);
      if(equal(current,next))next=null;
    }
    const prefsPatch={...(iface?parsed.interface:{}),...(appearance?parsed.appearance:{})};
    return {ok:true,plan:{nextPolicy:next,prefsPatch,requiresPolicy,summary:{...summary,effects:effect}}};
  } catch(e){return error(e);}
}
export function buildProfileExport(policy,prefs,selection={}) {
  const data={format:FORMAT,version:VERSION};
  if(selection.bubbles&&Array.isArray(policy?.bubbles)){
    const ids=selection.bubbleIds;
    const bubbles=policy.bubbles.filter(b=>!Array.isArray(ids)||ids.includes(b.id));
    if(bubbles.length)data.bubbles=clone(bubbles);
  }
  if(selection.settings){
    if(policy){const {bubbles,...protection}=policy;data.protection=clone(protection);}
    data.interface={lang:prefs.lang,level:prefs.level,closeToTray:prefs.closeToTray!==false,notify:prefs.notify!==false};
  }
  if(selection.appearance)data.appearance={...(one('glass','classic')(prefs.lookStyle)?{lookStyle:prefs.lookStyle}:{}),theme:one('system','dark','light')(prefs.theme)?prefs.theme:'system',font:fonts(prefs.font)?prefs.font:'inter',
    accent:colors(prefs.accent)?prefs.accent:'',windowTint:colors(prefs.windowTint)?prefs.windowTint:'',zoom:one(90,100,115,130)(prefs.zoom)?prefs.zoom:100,
    contrast:prefs.contrast===true,fxMode:modes(prefs.fxMode)?prefs.fxMode:'adaptive'};
  return data;
}