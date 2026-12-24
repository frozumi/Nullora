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

export async function emergencyRelease(retryAsAdmin = false) {
  if (!T) return (await svc({ cmd: 'emergencyRelease', confirm: true })).data;
  return T.core.invoke('emergency_release', { confirm: true, retryAsAdmin });
}

export async function reopenOutageApps(paths) {
  if (!T) throw new Error('outage:unavailable');
  return T.core.invoke('reopen_outage_apps', { paths });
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

export async function discover(query) {
  if (!T) return (await preview()).discover(query);
  return T.core.invoke('discover', { query });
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

export async function inspectApp(path) {
  if (!T) return (await preview()).inspect(path);
  return T.core.invoke('inspect_app', { path });
}

export async function appIconBytes(path) {
  if (!T) return null;
  return T.core.invoke('app_icon', { path }).catch(() => null);
}

export function exitApp() {
  if (T) T.core.invoke('exit_app');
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
