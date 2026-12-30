const T = window.__TAURI__;

export const inApp = !!T;
export const win = T ? T.window.getCurrentWindow() : null;
const LogicalSize = T ? T.dpi.LogicalSize : null;

let fake = null;
let previewStartup = false;
let trayLanguage;
const preview = () => (fake ??= import('./preview.js').then((m) => m.createPreview()));

export async function svc(req) {
  if (!T) return (await preview()).svc(req);
  return T.core.invoke('svc', { req });
}

// Connection material is read from the clipboard by the native vault only.
// The browser never reads a raw URI and cannot emulate or activate a tunnel.
async function connectionInvoke(command,args) {
  if(!T)throw new Error('connections:unavailable');
  return T.core.invoke(command,args);
}
export const inspectConnectionProfile=args=>connectionInvoke('connection_profile_preflight',args);
export const connectionCatalog=()=>connectionInvoke('connection_catalog');
export const previewConnectionImport=()=>connectionInvoke('connection_import_preview');
export const commitConnectionImport=args=>connectionInvoke('connection_import_commit',args);
export const cancelConnectionImport=draftId=>connectionInvoke('connection_import_cancel',{draftId});
export const removeConnectionProfile=args=>connectionInvoke('connection_remove_profile',args);
export const renameConnectionProfile=args=>connectionInvoke('connection_rename_profile',args);

export async function emergencyRelease(retryAsAdmin = false) {
  if (!T) return (await svc({ cmd: 'emergencyRelease', confirm: true })).data;
  return T.core.invoke('emergency_release', { confirm: true, retryAsAdmin });
}

export async function reopenOutageApps(entries) {
  if (!T) throw new Error('outage:unavailable');
  return T.core.invoke('reopen_outage_apps', { entries });
}

export function setTrayLanguage(language) {
  if (!T || language === trayLanguage) return;
  trayLanguage = language;
  T.core.invoke('set_tray_language', { language }).catch(() => {
    if (trayLanguage === language) trayLanguage = undefined;
  });
}

export function setTrayNotifications(enabled) {
  if (T) T.core.invoke('set_tray_notifications', { enabled }).catch(() => {});
}

export function onTrayProblem(listener) {
  if (T) T.event.listen('tray-problem', ({ payload }) => listener(payload)).catch(() => {});
}

const candidateLimit = 40;
const pathBatchLimit = 50;
const presence = new Set(['found','missing','denied','unsupported','unknown']);
const safeReasons = new Set(['notFound','permissionDenied','notFile','metadataUnavailable','pathShape',
  'nonFixedDrive','driveUnknown','reparse','metadataOnly','budget']);
const searchError = () => ({status:'error',items:[],incomplete:true,truncated:false});
const invalidSearch = () => ({status:'invalid',items:[],incomplete:true,truncated:false});
const unknownPath = () => ({status:'unknown',reason:'metadataUnavailable'});
const validQuery = query => typeof query === 'string' && query.length <= 200 &&
  Array.from(query.trim()).length >= 2 && Array.from(query.trim()).length <= 100 &&
  /[\p{L}\p{N}]/u.test(query.trim()) &&
  !/[\x00-\x1f\x7f-\x9f\uD800-\uDFFF\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufffd\\/:%*?"<>|]/u.test(query);

function normalizePathResult(result) {
  if (!presence.has(result?.status)) return unknownPath();
  return {status:result.status,...(safeReasons.has(result.reason)?{reason:result.reason}:{})};
}

export async function repairCandidates(query) {
  if (!validQuery(query)) return invalidSearch();
  try {
    let reply = T ? await T.core.invoke('discover', {query:query.trim()}) : await (await preview()).discover(query.trim());
    // Old synthetic test fixtures can return their list directly. Native IPC
    // must return the explicit completion/partial envelope.
    if (!T && Array.isArray(reply)) reply = {status:'ok',items:reply,incomplete:false,truncated:false};
    if (!['ok','error','invalid'].includes(reply?.status) || !Array.isArray(reply.items) ||
        typeof reply.incomplete !== 'boolean' || typeof reply.truncated !== 'boolean') return searchError();
    if (reply.status !== 'ok') return reply.status === 'invalid' ? invalidSearch() : searchError();
    const truncated = reply.truncated || reply.items.length > candidateLimit;
    return {status:'ok',items:reply.items.slice(0,candidateLimit),incomplete:reply.incomplete || truncated,truncated};
  } catch {
    return searchError();
  }
}
export const searchApps = repairCandidates;

// Compatibility for catalog consumers. New flows must retain incomplete/error
// rather than equating a partial result with absence.
export async function discover(query) {
  return (await repairCandidates(query)).items;
}

export async function scanSystem() {
  if (!T) return (await preview()).scan();
  return T.core.invoke('scan_system');
}

export async function quickVpnCheck() {
  if (T) return T.core.invoke('quick_vpn_check');
  return localTunnels(await scanSystem())?.map((adapter) => adapter.alias) ?? null;
}

export function localTunnels(system) {
  return Array.isArray(system?.adapters)
    ? system.adapters.filter((adapter) => adapter.tunnel && !adapter.virtual_switch)
    : null;
}

export async function runningApps() {
  if (!T) return (await preview()).running();
  return T.core.invoke('running_apps');
}

export async function checkAppPath(path) {
  if (typeof path !== 'string' || path.length > 260) return {status:'unsupported',reason:'pathShape'};
  try {
    const reply = T ? await T.core.invoke('check_app_path',{path}) : await (await preview()).inspect(path);
    return normalizePathResult(reply);
  } catch { return unknownPath(); }
}

export async function checkAppPaths(paths) {
  if (!Array.isArray(paths) || !paths.length || paths.length > pathBatchLimit ||
      !paths.every(path=>typeof path==='string')) return {status:'invalid',results:[]};
  try {
    const reply = T ? await T.core.invoke('check_app_paths',{paths}) :
      {status:'ok',results:await Promise.all(paths.map(checkAppPath))};
    if (reply?.status!=='ok' || !Array.isArray(reply.results) || reply.results.length!==paths.length)
      return {status:'error',results:[]};
    return {status:'ok',results:reply.results.map(normalizePathResult)};
  } catch { return {status:'error',results:[]}; }
}

// Deprecated display compatibility. This does not inspect signatures,
// contents, embedded resources or version information. Unknown is not absent.
export async function inspectApp(path) {
  const result=await checkAppPath(path);
  return {...result,valid:result.status!=='unsupported',
    exists:result.status==='found'?true:result.status==='missing'?false:null};
}

export async function appIconBytes(_path) {
  // Rendering a candidate must never inspect or extract from an arbitrary file.
  return null;
}

// Optional typography has its own fixed-ID-only native command surface.
// No fetching or local file paths come from profile preferences or JS input.
const optionalFontIds = new Set(['ibmplexsans','nunitosans','montserrat','literata','jetbrainsmono']);
const fontCacheStates = new Set(['ready','missing','corrupt','cacheError','cacheLimit','invalid','busy']);
const fontDownloadStates = new Set([...fontCacheStates,'unreachable','timeout','httpError',
  'tooLarge','sizeMismatch','hashMismatch','format']);
const fontByteFailures = new Set(['missing','corrupt','cacheError','invalid','busy']);
const fontMaxBytes = 1024*1024;
const invalidFont = () => ({status:'invalid'});
function fontStatus(id,reply,allowed){
  if (reply?.status === 'invalid' && (reply.id === undefined || reply.id === id)) return {id,status:'invalid'};
  if (reply?.id !== id || !allowed.has(reply.status)) return {id,status:'cacheError'};
  if (reply.status === 'ready') {
    if (typeof reply.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(reply.sha256)) return {id,status:'cacheError'};
    return {id,status:'ready',sha256:reply.sha256};
  }
  return {id,status:reply.status};
}
export async function fontCacheStatus(id){
  if (!optionalFontIds.has(id)) return invalidFont();
  try {
    const reply = T ? await T.core.invoke('font_cache_status',{id}) : await (await preview()).fontCacheStatus(id);
    return fontStatus(id,reply,fontCacheStates);
  } catch { return {id,status:'cacheError'}; }
}
export async function downloadFont(id){
  if (!optionalFontIds.has(id)) return invalidFont();
  try {
    const reply = T ? await T.core.invoke('download_font',{id}) : await (await preview()).downloadFont(id);
    return fontStatus(id,reply,fontDownloadStates);
  } catch { return {id,status:'unreachable'}; }
}
function boundedFontBytes(value){
  const view = value instanceof Uint8Array ? value : value instanceof ArrayBuffer ? new Uint8Array(value) : null;
  if (!view || view.byteLength < 12 || view.byteLength > fontMaxBytes) return null;
  return new Uint8Array(view);
}
export async function fontBytes(id){
  if (!optionalFontIds.has(id)) return {status:'invalid',bytes:null};
  try {
    const response = T ? {status:'ready',bytes:await T.core.invoke('font_bytes',{id})} : await (await preview()).fontBytes(id);
    if (response?.status !== 'ready') {
      return {status:fontByteFailures.has(response?.status)?response.status:'cacheError',bytes:null};
    }
    const bytes=boundedFontBytes(response.bytes);
    return bytes ? {status:'ready',bytes} : {status:'corrupt',bytes:null};
  } catch (error) {
    // Native errors are short enum values only; never expose opaque IPC
    // errors, local paths, connection details, or response text.
    const code=typeof error==='string'?error:error?.message;
    return {status:fontByteFailures.has(code)?code:'cacheError',bytes:null};
  }
}

// Immutable local view generation captured at the original user activation,
// not when the optional compositor delay eventually dispatches.
export const captureWindowTicket=()=>document.documentElement.dataset.windowTicket||'0';

// The first branded classic script is deliberately not a required dependency
// of the app module graph. If it failed (or never obtained local layout),
// the genuinely mounted shell still registers presentation IPC and retrieves
// the current native generation. No visual/protection claim is made here.
export function recoverWindowBridge() {
  if(!T)return;
  const root=document.documentElement;
  if(['binding','bound'].includes(root.dataset.windowBridge))return;
  root.dataset.windowBridge='binding';
  const accept=ticket=>{
    if(typeof ticket!=='string'||!(/^(0|[1-9][0-9]{0,19})$/).test(ticket))return false;
    try {
      const next=BigInt(ticket),previous=BigInt(captureWindowTicket());
      if(next>18446744073709551615n||next<previous)return false;
    }catch{return false;}
    root.dataset.windowTicket=ticket;return true;
  };
  const decode=(payload,kinds)=>{
    const kind=typeof payload==='string'?payload:payload?.kind;
    if(!kinds.includes(kind))return null;
    return typeof payload==='string'||accept(payload.ticket)?kind:null;
  };
  let signalled=false;
  const ready=()=>{
    if(signalled)return;signalled=true;
    try{Promise.resolve(T.core.invoke('window_shell_ready')).then(accept,()=>{});}catch{}
  };
  try {
    const events=T.event;
    Promise.all([events?.listen('window-presented',({payload}={})=>{
      const kind=decode(payload,['cold','restore','focus']);if(!kind)return;
      if(kind!=='focus')root.dataset.windowPresentation=kind;
      document.dispatchEvent(new CustomEvent('nullora:window-presented',{detail:kind}));
    }),events?.listen('window-dismissed',({payload}={})=>{
      const kind=decode(payload,['os-hide','caption-hide','minimize']);if(!kind)return;
      root.dataset.windowPresentation='hidden';
      document.dispatchEvent(new Event('nullora:window-dismissed'));
    })]).then(()=>{root.dataset.windowBridge='bound';ready();},()=>{
      root.dataset.windowBridge='failed';ready();
    });
    setTimeout(ready,65);
  }catch{root.dataset.windowBridge='failed';ready();}
}
export function exitApp(ticket=captureWindowTicket()) {
  if (T) return T.core.invoke('exit_app',{ticket});
}
export function hideApp(ticket=captureWindowTicket()) {
  if(T)return T.core.invoke('window_hide',{ticket});
}

export async function runsAtLogin() {
  return T ? T.core.invoke('run_at_login') : previewStartup;
}

export async function setRunAtLogin(enabled) {
  if (T) return T.core.invoke('set_run_at_login', { enabled });
  previewStartup = enabled;
  return previewStartup;
}

export function buildInfo() {
  return T ? T.core.invoke('build_info') : Promise.resolve(null);
}

export function checkForUpdates() {
  return T ? T.core.invoke('check_for_updates') : preview().then(p => p.checkForUpdates());
}

export function previewUpdateVersion() {
  return T ? Promise.resolve(null) : preview().then(p => p.version);
}

export function openUpdateRelease(tag) {
  return T ? T.core.invoke('open_update_release', { tag }) : preview().then(p => p.openUpdateRelease(tag));
}

export function setWindowSize(width, height) {
  if (win) win.setSize(new LogicalSize(width, height)).catch(() => {});
}
