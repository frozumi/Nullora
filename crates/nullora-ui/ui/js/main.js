import { openFinder } from './pages/find-view.js';
import { emphasisMode, label as findLabel } from './settings-finder.js';
import {createCaptionDeparture} from './caption-departure.js';
import {CAPTION_EXIT_MS,CINEMATIC_EXIT_MS,createWindowSurface,ordinaryDeparture} from './window-lifecycle.js';
import { captureWindowTicket, exitApp, hideApp, recoverWindowBridge, inApp, onTrayProblem, setTrayLanguage, setTrayNotifications, setWindowSize, win } from './api.js';
import { allowsMotion, fx } from './fx.js';
import { motion } from './motion-lab.js';
import { fontRuntime } from './font-runtime.js';
import { setLang, t } from './i18n.js';
import { icon } from './icons.js';
import { arrowDestination, getDockLayout, mountDock } from './dock-runtime.js';
import { DOCS, openDoc } from './legal.js';
import { mountParticles, trackButtonLight } from './motion.js';
import { refreshPalette } from './stage.js';
import { customColor, loadPolicy, on, refresh, setPref, state, store } from './store.js';
import { createSymbol } from './symbol.js';
import { dismissMenu, el, esc, toast } from './ui.js';
import { FRESH_CHECK_S, verdict } from './verdict.js';
import { homeObservation } from './mascot-state.js';
import * as about from './pages/about.js';
import * as bubbles from './pages/bubbles.js';
import * as check from './pages/check.js';
import * as connections from './pages/connections.js';
import * as privacy from './pages/privacy-center.js';
import * as help from './pages/help.js';
import * as history from './pages/history.js';
import * as home from './pages/home.js';
import { startOnboarding } from './pages/onboarding.js';
import * as safety from './pages/safety.js';
import * as settings from './pages/settings.js';

export const SIZES = { mini: [420, 330], compact: [420, 640], normal: [1100, 720], large: [1360, 860] };
const PAGES = { home, bubbles, check, history, help, settings, safety, about, connections, privacy };
const CLASSIC_NAV = [
  ['home', 'home'],
  ['bubbles', 'bubble'],
  ['check', 'check'],
  ['history', 'history', 'plus'],
  ['help', 'help'],
  ['settings', 'settings'],
  ['safety', 'shield'],
  ['about', 'info'],
];
// Short captions are always visible. The full translated destination is also
// the accessible name; no destination depends on a level, screen width or popover.
const GLASS_NAV = [
  ['home','home','Home','Главная'], ['bubbles','bubble','Bubbles','Пузыри'],
  ['connections','globe','VPN','VPN'], ['check','check','Check','Тест'],
  ['history','history','History','Журнал'], ['privacy','shield','Privacy','Данные'],
  ['safety','lock','Safety','Защита'], ['settings','settings','Settings','Опции'],
  ['help','help','Help','Помощь'], ['about','info','About','Инфо'],
];
const navOrder=()=>store.prefs.lookStyle==='classic'?CLASSIC_NAV:
  getDockLayout().order.map(id=>GLASS_NAV.find(route=>route[0]===id));
const POLL_MS = 1000;
const POLL_HIDDEN_MS = 5000;

let current = 'home';
let cleanup = null;
let navigation = 0;
let first = true;
let titleSymbol = null;
let navSymbol = null;
const scrollMemory = new Map();
let mounted = null;
let syncAmbient=()=>{};

export function legalFooter() {
  const box = el('<div class="legal"></div>');
  const [license, disclaimer, privacy, components] = DOCS;
  for (const d of [license, disclaimer, components, privacy]) {
    const b = el(`<button>${esc(t(d.short))}</button>`);
    b.addEventListener('click', () => openDoc(d.file));
    box.append(b);
  }
  box.append(el(`<span class="copy">${esc(t('legal.copy'))}</span>`));
  return box;
}

const order = (page) => navOrder().findIndex(([id]) => id === page);
export const currentPage = () => current;

export function changeWindowSize(size) {
  if (!SIZES[size]) return;
  clearMotion();
  const previous = store.prefs.size;
  if (size === 'mini' && previous !== 'mini') setPref('restoreSize', previous);
  setPref('size', size);
  document.documentElement.dataset.window = size;
  if (win) win.unmaximize().catch(() => {}).then(() => setWindowSize(...SIZES[size]));
  renderTitlebar();
  syncChrome(true);
  if (size === 'mini') go('home');
}

const legacyCues = new Set();
let cueEpoch=0;
function stopLegacyCues() {
  document.querySelectorAll('.ripple').forEach(node=>node.remove());
  for (const animation of legacyCues) try{animation.cancel();}catch{}
  legacyCues.clear();
}
function legacyCue(target,frames,duration=150) {
  if (!allowsMotion() || !target?.isConnected || !target.animate) return;
  try {
    const animation=target.animate(frames,{duration,easing:'ease-out'});
    legacyCues.add(animation);
    animation.finished.catch(()=>{}).finally(()=>legacyCues.delete(animation));
  } catch { /* decorative only */ }
}
function clearMotion() { cueEpoch++;try{motion.cancelAll();}catch{} stopLegacyCues(); }
const cue=(target,id,options)=>{try{return motion.play(target,id,options);}catch{return null;}};
// These are notifications of interactions, not gates around native commands.
const studioOn=()=>store.prefs.lookStyle==='glass'&&store.prefs.motionLab?.enabled===true;
const studioCue=(target,scene,fallback,options)=>cue(target,studioOn()?scene:fallback,options);
const labActive=family=>{try{return motion.isActive(family);}catch{return false;}};

const quietMedia=matchMedia('(prefers-reduced-motion: reduce), (prefers-contrast: more), (prefers-reduced-transparency: reduce), (forced-colors: active)');
const lifecycleAllowed=()=>!quietMedia.matches&&store.prefs.contrast!==true&&
  !['static','minimal'].includes(store.prefs.fxMode)&&fx.active()&&fx.tier()>=2;
const cinematicWindow=()=>studioOn()&&store.prefs.motionLab?.cinematic===true&&fx.tier()===3;
const surface=createWindowSurface(document,{canMove:lifecycleAllowed,cinematic:cinematicWindow,
  isShown:win?async()=>{await fx.refreshWindow(win);return fx.active();}:null});
const criticalSurfaces=[
  '.backdrop','.dialog:not(.leaving)','.onboarding','.toast.alarm','[aria-modal="true"]',
  '.hold-confirm:active','.hold-confirm.holding','.home-check[aria-busy="true"]',
  '.home-recovery[aria-busy="true"]','.home-whole[aria-busy="true"]',
  '[data-diagnostic-state="checking"]','[data-diagnostic-state="busy"]',
].join(',');
const isCriticalView=()=>current==='safety'||!!document.querySelector(criticalSurfaces);
const departure=createCaptionDeparture({
  eligible:()=>lifecycleAllowed()&&!isCriticalView()&&document.documentElement.dataset.stateTone!=='alarm'&&document.documentElement.dataset.historicalAlarm!=='true'&&
    ordinaryDeparture(store,verdict(store).id,performance.now(),FRESH_CHECK_S),
  duration:()=>cinematicWindow()?CINEMATIC_EXIT_MS:CAPTION_EXIT_MS,
  draw:(ms,kind)=>surface.drawExit(ms,kind)
});
function syncWindowMotion() {
  // Event registration order varies across WebView2/media/FX. A hidden view
  // must cancel, not finish, even if a tier/status signal beats visibilitychange.
  if(document.hidden||!fx.active()){departure.cancel();surface.sync();return;}
  departure.sync();surface.sync();
}
let nativePresentation=0;
motion.on(event=>{if(event.type==='state')syncWindowMotion();});
quietMedia.addEventListener('change',syncWindowMotion);
document.addEventListener('visibilitychange',()=>{
  // Native Alt+F4, taskbar/minimize and OS shutdown win immediately. Never
  // dispatch a pending frontend Quit after the user/OS already hid the window.
  if(document.hidden){nativePresentation++;departure.cancel();surface.cancel();return;}
  syncWindowMotion();
});
document.addEventListener('nullora:window-dismissed',()=>{nativePresentation++;departure.cancel();surface.cancel();fx.dismissWindow();});
document.addEventListener('nullora:window-presented',e=>{
  if(e.detail==='focus'){
    nativePresentation++;departure.cancel();surface.cancel();return;
  }
  if(!['cold','restore'].includes(e.detail))return;
  if(e.detail==='restore')departure.cancel();
  const generation=++nativePresentation;
  const present=()=>{if(generation===nativePresentation&&fx.active()&&!isCriticalView())surface.present(e.detail);};
  if(win)void fx.refreshWindow(win).then(present,present);else present();
});
// Never steal a later emergency/route/keyboard action to finish a decoration.
for(const type of ['pointerdown','keydown'])window.addEventListener(type,e=>{
  if(!departure.waiting&&!departure.holding){surface.cancel();return;}
  const activate=type==='pointerdown'?e.button===0:['Enter',' '].includes(e.key);
  if(activate&&e.target?.closest?.('#titlebar [data-act=close],[data-about=exit]'))departure.finish();
  else departure.cancel();
},{capture:true,passive:true});
window.addEventListener('pagehide',()=>{departure.cancel();surface.cancel();});
export function go(page, params = {}) {
  departure.cancel();
  surface.cancel();
  if (!PAGES[page]) page = 'home';
  const request = ++navigation;
  const previousPage = mounted;
  const previousScroll = document.getElementById('page').scrollTop;
  const prev = current;
  const root = document.getElementById('page');
  const initial = first;
  const critical = page==='safety' || Boolean(params.recovery || params.outage || params.autorun || params.coverageTarget || params.wholePc);
  first = false;
  current = page;
  syncAmbient();
  // Old view transitions defer their update callback until a browser snapshot.
  // Mount the real route, accessibility state and focus immediately in every
  // motion mode. Any experimental layer is created only after the new DOM.
  clearMotion();
  if (previousPage) scrollMemory.set(previousPage, previousScroll);
  dismissMenu();
  mounted = page;
  const previousCleanup = cleanup;
  cleanup = null;
  if (typeof previousCleanup === 'function') previousCleanup();
  root.replaceChildren();
  root.dataset.page = page;
  const nextCleanup = PAGES[page].mount(root, params);
  if (request!==navigation) { if(typeof nextCleanup==='function')nextCleanup();return; }
  cleanup=nextCleanup;
  if (page === 'home') root.scrollTop = 0;
  else if (previousPage === page) root.scrollTop = previousScroll;
  else root.scrollTop = store.prefs.scrollMemory ? scrollMemory.get(page) || 0 : 0;
  if(critical||labActive('navigation'))root.querySelectorAll('.enter').forEach(node=>node.classList.remove('enter'));
  renderNav();
  root.focus({ preventScroll: true });
  if (!initial && !critical && (prev!==page || params.section)) {
    const direction=order(page)>=order(prev)?1:-1;
    document.documentElement.dataset.dir=direction===1?'fwd':'back';
    const started=performance.now(),epoch=cueEpoch;
    const decorate=()=>{
      if(request!==navigation||cueEpoch!==epoch||performance.now()-started>180||root.dataset.page!==page||!fx.active())return;
      if(prev!==page){const selected=document.querySelector('.nav-item[aria-current=page]');
        cue(selected,'nav-marker',{direction,scope:'navigation'});
        if(!labActive('navigation'))legacyCue(selected?.querySelector('svg'),[{transform:'scale(.94)'},{transform:'scale(1)'}]);
      }
      if(params.section){
        if(studioOn())cue(document.querySelector('#nav [aria-current=page] svg')||root,'desk-page',{direction,scope:'route'});
        else cue(root,'section-jump',{direction,scope:'route'});
      }
      else cue(root,'route-enter',{direction,scope:'route'});
    };
    // Restoring saved page scroll can dispatch a scroll event after this
    // synchronous mount. Wait at most two frames for optional decoration only;
    // stale navigations cannot emit a later cue for a different route.
    if(previousScroll>0||root.scrollTop>0)requestAnimationFrame(()=>requestAnimationFrame(decorate));
    else decorate();
  }
}

function findInApp() {
  if(document.querySelector('.backdrop,.onboarding,[aria-modal="true"]'))return;
  void openFinder(result=>{
    if(result.route){go(result.route);return;}
    if(current==='settings' && settings.revealSetting(result))return;
    go('settings',{find:result});
  });
}
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.repeat||e.isComposing||!e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||e.key.toLowerCase()!=='k')return;
  if(e.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),.backdrop,.onboarding')||
    document.querySelector('.backdrop,.onboarding,[aria-modal="true"]'))return;
  e.preventDefault();findInApp();
});
export function requestWindowQuit() {
  clearMotion();const ticket=captureWindowTicket();
  departure.request(()=>exitApp(ticket),'exit');
}
function renderTitlebar() {
  const bar = document.getElementById('titlebar');
  const compact = store.prefs.size === 'compact';
  const mini = store.prefs.size === 'mini';
  const sizeLabel = t(mini ? 'tb.restoreSize' : compact ? 'tb.wide' : 'tb.compact');
  titleSymbol?.destroy();
  titleSymbol = createSymbol({ face: 'ok' });
  titleSymbol.el.classList.add('mark');
  bar.innerHTML = `<span class="app-name">nullora</span><span class="spacer"></span><span class="chip-slot"></span>
    <div class="caption">
      <button class="size" data-act="size" title="${esc(sizeLabel)}" aria-label="${esc(sizeLabel)}">${icon(compact || mini ? 'wide' : 'compact')}</button>
      <button data-act="min" title="${esc(t('tb.min'))}" aria-label="${esc(t('tb.min'))}">${icon('min')}</button>
      <button data-act="max" title="${esc(t('tb.max'))}" aria-label="${esc(t('tb.max'))}">${icon('max')}</button>
      <button class="close" data-act="close" title="${esc(t('tb.close'))}" aria-label="${esc(t('tb.close'))}">${icon('close')}</button>
    </div>`;
  if(store.prefs.lookStyle!=='classic'){
    const findButton=el('<button type="button" data-app-find aria-keyshortcuts="Control+K">'+icon('search')+'</button>');
    findButton.setAttribute('aria-label',findLabel('find'));findButton.title=findLabel('find')+' (Ctrl+K)';
    findButton.addEventListener('click',findInApp);bar.querySelector('.caption').prepend(findButton);
  }
  bar.prepend(titleSymbol.el);
  // Start an opt-in departure on intent while the caption is visible. The system's
  // own close/shutdown is never intercepted by this visual.
  for(const button of bar.querySelectorAll('[data-act="close"],[data-act="min"]')){
    const anticipate=e=>{
      if(!e.isTrusted||!studioOn()||(e.type==='pointerenter'&&e.pointerType!=='mouse'))return;
      if(e.type==='focus'&&!button.matches(':focus-visible'))return;
      const scene=button.dataset.act==='min'?'window-minimize':store.prefs.closeToTray===false?'window-leave':'window-tray';
      cue(bar.querySelector('.spacer')||button,scene,{scope:'caption-intent'});
    };
    button.addEventListener('pointerenter',anticipate);
    button.addEventListener('focus',anticipate);
    button.addEventListener('pointerleave',()=>motion.cancelScope('caption-intent'));
    button.addEventListener('blur',()=>motion.cancelScope('caption-intent'));
  }
  bar.querySelector('[data-act="size"]').addEventListener('click', () => {
    const next = mini ? (store.prefs.restoreSize || 'normal') : compact ? 'normal' : 'compact';
    changeWindowSize(next);
  });
  bar.querySelector('[data-act="min"]').addEventListener('click', () => {clearMotion();win?.minimize();});
  bar.querySelector('[data-act="max"]').addEventListener('click', () => {clearMotion();win?.toggleMaximize();});
  bar.querySelector('[data-act="close"]').addEventListener('click', () => {
    clearMotion();
    const close=store.prefs.closeToTray===false,ticket=captureWindowTicket();
    departure.request(()=>close?exitApp(ticket):hideApp(ticket),close?'exit':'hide');
  });
}

function bindTitlebarDoubleClick() {
  document.getElementById('titlebar').addEventListener('dblclick', (e) => {
    if (!e.target.closest('button') && store.prefs.size !== 'mini') {clearMotion();win?.toggleMaximize();}
  });
}

function renderNav() {
  const nav = document.getElementById('nav');
  const focusedPage = nav.contains(document.activeElement) ? document.activeElement.dataset.page : null;
  const glass = store.prefs.lookStyle !== 'classic';
  nav.classList.toggle('glass-dock', glass);
  nav.setAttribute('aria-label', store.prefs.lang === 'ru' ? 'Разделы' : 'Navigation');
  if (glass) {
    navSymbol?.destroy();
    navSymbol = null;
    const dock = el('<div class="glass-dock-items"></div>');
    for (const [id, glyph, en, ru] of GLASS_NAV) {
      const label = store.prefs.lang === 'ru' ? ru : en;
      const name = t(`nav.${id}`);
      const wide = store.prefs.lang === 'ru' ? ({settings:'Настройки', check:'Проверка', about:'О Nullora', privacy:'Приватность', connections:'Подключения'}[id] || label) : ({connections:'Connections'}[id] || label);
      const button = el(`<button type="button" class="nav-item" data-page="${id}" title="${esc(name)}" aria-label="${esc(name)}">${icon(glyph)}<span class="glass-dock-label"><span class="glass-label-wide">${esc(wide)}</span><span class="glass-label-short">${esc(label)}</span></span></button>`);
      if (id === current) button.setAttribute('aria-current', 'page');
      button.addEventListener('click', () => go(id));
      dock.append(button);
    }
    dock.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const buttons = [...dock.children];
      if (!buttons.includes(document.activeElement)) return;
      const next = arrowDestination(buttons,document.activeElement,event.key);
      if (next) { event.preventDefault(); next.focus(); }
    });
    mountDock(nav,dock,cue);
    syncChrome(true);
    if (focusedPage) dock.querySelector(`[data-page="${focusedPage}"]`)?.focus({preventScroll:true});
    return;
  }
  const previous = nav.querySelector('[aria-current="page"]');
  const previousCount=nav.querySelector('.nav-item[data-page=bubbles] .count')?.textContent ?? null;
  const previousNav=previous?.dataset.page;
  const level = store.prefs.level;
  const items = navOrder().filter(([, , min]) => !min || level !== 'basic');
  navSymbol?.destroy();
  navSymbol = createSymbol({ face: 'ok' });
  nav.innerHTML = `<span class="nav-pip" aria-hidden="true"></span><div class="nav-items"></div><div class="nav-spacer"></div>
    <div class="nav-status"><span class="who">Nullora</span><div class="what"></div></div>`;
  const list = nav.querySelector('.nav-items');
  for (const [id, ic] of items) {
    const b = el(`<button class="nav-item ${id === 'history' ? 'extra' : ''}" data-page="${id}" ${id === current ? 'aria-current="page"' : ''} title="${esc(t(`nav.${id}`))}">${icon(ic)}<span>${esc(t(`nav.${id}`))}</span></button>`);
    if (id === 'bubbles') {
      const n = (store.policy?.bubbles || []).filter((x) => x.enabled).length;
      if (n) b.append(el(`<span class="count">${n}</span>`));
    }
    b.addEventListener('click', () => go(id));
    list.append(b);
  }
  const status = nav.querySelector('.nav-status');
  navSymbol.el.classList.add('nav-sym');
  status.prepend(navSymbol.el);
  nav.append(legalFooter());
  syncChrome(true);
  placePip(true);
  if (focusedPage) [...nav.querySelectorAll('button')].find((button) => button.dataset.page === focusedPage)?.focus({ preventScroll: true });
  const count=list.querySelector('.nav-item[data-page=bubbles] .count');
  if (previousNav && previousCount!==(count?.textContent??null) && count) cue(count,'nav-count',{scope:'navigation'});

}

function placePip(immediate) {
  const pip = document.querySelector('.nav-pip');
  const active = document.querySelector('.nav-item[aria-current="page"]');
  if (!pip || !active) return;
  const y = active.offsetTop + (active.offsetHeight - 16) / 2;
  if (immediate) pip.style.transition = 'none';
  pip.style.setProperty('--y', `${y}px`);
  if (immediate) {
    pip.getBoundingClientRect();
    pip.style.transition = '';
  }
}

// Chrome has the same monotonic display-only evidence clock as Home. A
// delayed/absent service sample must not leave stale success in the caption.
let chromeAgeTimer=0,chromeSuspended=false;
function stopChromeAge(){clearTimeout(chromeAgeTimer);chromeAgeTimer=0;}
window.addEventListener('pagehide',()=>{chromeSuspended=true;stopChromeAge();});
window.addEventListener('pageshow',()=>{chromeSuspended=false;syncChrome(true);});
let lastVerdict = '';
let lastId = '';
const BAD = new Set(['down', 'lockdown', 'breach', 'error']);
const GOOD = new Set(['active', 'compat']);

let dismissServiceToast = null;
function announce(v) {
  // An unobscured Glass Home already has the authoritative visible, live
  // heading. Announcing a second floating status here can cover the shield and
  // the text during a flap. Other routes still get a single latest notice.
  const liveHome = document.querySelector('#page[data-page="home"]:not([inert]) .glass-home .state-title[aria-live]');
  if ((liveHome || store.prefs.notify === false) && dismissServiceToast) {
    dismissServiceToast(); dismissServiceToast = null;
  }
  if (store.prefs.notify === false || !lastId || lastId === v.id) {
    lastId = v.id;
    return;
  }
  const prev = lastId;
  lastId = v.id;
  if (liveHome) return;
  const message = BAD.has(v.id) ? [`note.${v.id}`, 'alarm']
    : GOOD.has(v.id) && BAD.has(prev) ? ['note.back', 'ok']
    : v.id === 'paused' ? ['note.paused', 'warn'] : null;
  // Never let a previous status hang over a newer verdict, including unknown.
  dismissServiceToast?.();
  dismissServiceToast = message ? toast(t(message[0]), message[1]) : null;
}

function syncChrome(force = false) {
  syncWindowMotion();
  const observation=homeObservation(store,performance.now());
  const v=verdict({...store,status:observation.status});
  stopChromeAge();
  // Reset even when the rendered key has not changed: a newly accepted
  // same-verdict sample may extend validity. Never launch IPC from expiry.
  if(!chromeSuspended&&observation.nextMs!=null)
    chromeAgeTimer=setTimeout(()=>syncChrome(),Math.max(1,Math.ceil(observation.nextMs)));
  const historicalAlarm=Boolean(observation.lastAlarm);
  if(isCriticalView()||v.tone==='alarm'||historicalAlarm||store.forbidden||store.status?.busy||
      (store.policyFresh===true&&v.id==='down'&&(store.policy?.mode==='whole'||store.policy?.bubbles?.some(b=>b.enabled===true))))surface.cancel();
  const key = `${v.id}|${store.pipe}|${store.prefs.lang}|${store.prefs.lookStyle}|${historicalAlarm}`;
  if (!force && key === lastVerdict) return v;
  lastVerdict = key;
  if(lastId!==v.id&&BAD.has(v.id))clearMotion();
  announce(v);
  document.documentElement.dataset.stateTone = v.tone === 'alarm' ? 'alarm' : 'calm';
  document.documentElement.dataset.historicalAlarm=String(historicalAlarm);
  syncAmbient();
  const neutralDown=store.prefs.lookStyle==='glass'&&v.id==='down';
  // Outside mounted Home there is no observed continuity. Never label a
  // first-observed absence as a connection that dropped.
  document.title = `Nullora — ${neutralDown?t('home.vpnUnavailable'):t(`v.${v.id}.title`)}`;
  titleSymbol?.setFace(v.face);
  titleSymbol?.setTone(v.tone);
  if(titleSymbol){titleSymbol.el.title=historicalAlarm?t('home.cachedAlarm'):'';}
  navSymbol?.setFace(v.face);
  navSymbol?.setTone(v.tone);
  if(navSymbol){navSymbol.el.title=historicalAlarm?t('home.cachedAlarm'):'';}
  const what = document.querySelector('.nav-status .what');
  if (what) {
    const text = neutralDown?t('home.vpnUnavailable'):t(`short.${v.id}`);
    what.textContent = text.charAt(0).toUpperCase() + text.slice(1);
  }
  const slot = document.querySelector('.chip-slot');
  if (slot) {
    const dry = v.id === 'dry' || store.pipe === 'nullora-dry' || store.status?.dryRun;
    slot.innerHTML = dry ? `<span class="test-mode" title="${esc(t('tb.testTip'))}">${esc(t('tb.test'))}</span>` : '';
  }
  return v;
}

function applyTheme() {
  const previous=document.documentElement.dataset.theme;
  const pref = store.prefs.theme;
  const dark = pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if (win && win.setTheme) win.setTheme(pref === 'system' ? null : pref).catch(() => {});
  refreshPalette();
  return Boolean(previous && previous!==document.documentElement.dataset.theme);
}

function contrastInk(color) {
  const weights = [0.2126, 0.7152, 0.0722];
  const luminance = weights.reduce((sum, weight, index) => {
    const channel = Number.parseInt(color.slice(1 + index * 2, 3 + index * 2), 16) / 255;
    const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    return sum + weight * linear;
  }, 0);
  return luminance >= 0.179 ? '#000000' : '#ffffff';
}

export function applyColors(prefs = store.prefs, target = document.documentElement) {
  const style = target.style;
  const accent = customColor(prefs.accent);
  const tint = customColor(prefs.windowTint);
  if (accent) {
    style.setProperty('--solid', accent);
    style.setProperty('--on-solid', contrastInk(accent));
  } else {
    style.removeProperty('--solid');
    style.removeProperty('--on-solid');
  }
  if (tint) style.setProperty('--window-tint', `color-mix(in srgb, var(--tint) 82%, ${tint})`);
  else style.removeProperty('--window-tint');
}

let lastMotionPreference = null;
function syncMotionPreference(){
  const key=JSON.stringify(store.prefs.motionLab);
  if(key===lastMotionPreference)return;lastMotionPreference=key;
  try{motion.setConfig(store.prefs.motionLab);}catch{}
}

function syncTypographyPreference() {
  // Preference state, navigation and critical UI are never gated on a face.
  // The runtime uses a local-only, latest-generation load and falls back.
  try { void fontRuntime?.apply(store.prefs.typography, { legacyFont: store.prefs.font }).catch(() => {}); } catch { /* appearance only */ }
}

export function applyPrefs({ rerender = true } = {}) {
  syncMotionPreference();
  syncWindowMotion();
  setLang(store.prefs.lang);
  setTrayLanguage(store.prefs.lang);
  const themeChanged=applyTheme();
  applyColors();
  document.documentElement.dataset.lookStyle = store.prefs.lookStyle==='classic'?'classic':'glass';
  document.documentElement.dataset.textEmphasis = emphasisMode(store.prefs);
  document.documentElement.dataset.font = store.prefs.font || 'inter';
  syncTypographyPreference();
  if (fx.mode() !== store.prefs.fxMode) fx.setMode(store.prefs.fxMode);
  document.documentElement.dataset.zoom = String(store.prefs.zoom || 100);
  document.documentElement.dataset.contrast = store.prefs.contrast ? 'high' : 'normal';
  document.documentElement.dataset.window = store.prefs.size;
  renderTitlebar();
  if (rerender) go(current);
  else if (!first) renderNav();
  if(themeChanged) cue(titleSymbol?.el,'shell-reveal',{scope:'shell'});
}

on((what) => {
  if (what === 'status' || what === 'policy') syncChrome();
});
on((what) => what === 'policy' && renderNav());
on((what) => { if (what === 'prefs') {syncMotionPreference();syncTypographyPreference();setTrayNotifications(store.prefs.notify !== false);} });

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (store.prefs.theme === 'system' && applyTheme()) cue(titleSymbol?.el,'shell-reveal',{scope:'shell'});
});

// Delegated feedback is restricted to real human input. Lab sample controls,
// holds, emergency/safety actions and programmatic focus are not previews.
const controlSelector='.btn,.nav-item,.preset,.pick,.chip,.icon-btn,.seg button,button[aria-pressed],summary,input,select,textarea';
const forbiddenMotionTarget=target=>!target?.isConnected||target.closest('.motion-lab,.motion-lab-gallery,.motion-lab-preview-stage,.hold-confirm,.home-recovery,.home-whole,.actions-main,.recovery-warning,.danger,.toast.alarm,[data-act=emergency],.nav-item[data-page=safety]')||target.disabled;
const hoverAt=new WeakMap(),disclosureIntent=new WeakMap();
let focusIntentAt=-Infinity;
const currentControl=event=>event.target instanceof Element?event.target.closest(controlSelector):null;
function decoratePress(host) {
  if(forbiddenMotionTarget(host))return;
  const recipe=host.matches('.icon-btn')?'icon-action':'button-press';
  cue(host,recipe,{scope:'input'});
}
document.addEventListener('pointerdown', e => {
  if (!e.isTrusted || e.button !== 0) return;
  focusIntentAt=performance.now();
  const caption=e.target.closest?.('#titlebar .caption button[data-act]');
  if(caption){
    if(['min','close'].includes(caption.dataset.act)){
      const scene=caption.dataset.act==='min'?'window-minimize':store.prefs.closeToTray===false?'window-leave':'window-tray';
      if(studioOn()&&store.prefs.motionLab?.cinematic===true)
        cue(document.querySelector('#titlebar .spacer')||caption,scene,{scope:'caption-intent'});
      else {
        // Restore the original press gesture in ordinary motion; Studio's
        // extra hover/focus preview is not a replacement for the press itself.
        try{motion.cancelScope('caption-intent');}catch{}
        cue(caption,'exit-cue',{scope:'shell'});
      }
    }
    return;
  }
  const host=currentControl(e);
  if(!host||forbiddenMotionTarget(host))return;
  // A real press is just feedback, never a state transition or command.
  if(!host.matches('input,select,textarea,[role=switch],summary')) decoratePress(host);
  if(labActive('controls')||!allowsMotion()||!host.matches('.btn,.nav-item,.preset,.pick,.chip'))return;
  const r=host.getBoundingClientRect();const size=Math.max(r.width,r.height)*2;
  const dot=document.createElement('span');dot.className='ripple';
  dot.style.cssText=`width:${size}px;height:${size}px;left:${e.clientX-r.left-size/2}px;top:${e.clientY-r.top-size/2}px`;
  host.append(dot);
  const remove=()=>dot.remove();dot.addEventListener('animationend',remove,{once:true});dot.addEventListener('animationcancel',remove,{once:true});
});
document.addEventListener('pointerover',e=>{
  if(!e.isTrusted||e.pointerType!=='mouse'||!labActive('controls'))return;
  const host=currentControl(e);if(!host||host.matches('input,select,textarea,summary')||forbiddenMotionTarget(host)||(e.relatedTarget instanceof Node&&host.contains(e.relatedTarget)))return;
  const now=performance.now();if(now-(hoverAt.get(host)??-Infinity)<250)return;hoverAt.set(host,now);
  cue(host,'button-hover',{scope:'input'});
});
document.addEventListener('keydown',e=>{
  if(e.isTrusted&&['Tab','ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].includes(e.key))focusIntentAt=performance.now();
},true);
document.addEventListener('focusin',e=>{
  const host=currentControl(e);
  if(!host||forbiddenMotionTarget(host)||performance.now()-focusIntentAt>300||!host.matches('input:not([type=checkbox]),textarea,select'))return;
  cue(host,'form-check',{scope:'input'});
});
document.addEventListener('click',e=>{
  if(!e.isTrusted)return;
  const host=currentControl(e);if(!host||forbiddenMotionTarget(host))return;
  if(e.detail===0&&!host.matches('input,select,textarea,[role=switch],summary'))decoratePress(host);
  if(host.matches('summary')&&host.parentElement?.matches('details'))disclosureIntent.set(host.parentElement,performance.now());
  if(host.matches('.chip,.seg button,[role=tab],button[aria-pressed]')&&!host.matches('.pick')) {
    const before=host.getAttribute('aria-pressed')??host.getAttribute('aria-selected');
    queueMicrotask(()=>{
      const after=host.getAttribute('aria-pressed')??host.getAttribute('aria-selected');
      if(!forbiddenMotionTarget(host)&&before!==after&&after==='true')cue(host,'segment-select',{scope:'input'});
    });
  }
},true);
document.addEventListener('toggle',e=>{
  const details=e.target;if(!(details instanceof HTMLDetailsElement)||!details.open||forbiddenMotionTarget(details)||performance.now()-(disclosureIntent.get(details)??-Infinity)>400)return;
  disclosureIntent.delete(details);cue(details.querySelector('summary')||details,'disclosure-open',{scope:'input'});
},true);
document.addEventListener('change',e=>{
  const host=currentControl(e);if(!e.isTrusted||!host||forbiddenMotionTarget(host)||!host.matches('input[type=checkbox],input[type=radio],select'))return;
  cue(host,'form-check',{scope:'input'});
});

trackButtonLight(()=>labActive('controls'));

document.addEventListener('keydown', (e) => {
  if (store.prefs.size === 'mini' || e.defaultPrevented || e.isComposing || e.repeat ||
      e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || !/^[0-9]$/.test(e.key) ||
      e.target.closest?.('input, textarea, select, [contenteditable], [role="textbox"], [role="slider"], [role="spinbutton"], [role="combobox"]') ||
      document.querySelector('.backdrop, .onboarding, [role="menu"], [aria-modal="true"]')) return;
  // Use the rendered order: Classic level filtering and Glass captions have
  // different tuple shapes. Zero is the tenth destination, never a control.
  const items = document.querySelectorAll('#nav button[data-page]:not(:disabled)');
  const item = items[e.key === '0' ? 9 : Number(e.key) - 1];
  if (item) { e.preventDefault(); go(item.dataset.page); }
});

let pollTimer = 0;

function schedulePoll() {
  clearTimeout(pollTimer);
  pollTimer = setTimeout(async () => {
    try {
      if (fx.active()) await refresh();
    } finally {
      schedulePoll();
    }
  }, fx.active() ? POLL_MS : POLL_HIDDEN_MS);
}

fx.on((what) => {
  syncWindowMotion();
  if (!allowsMotion()) {cueEpoch++;stopLegacyCues();}
  if (what==='visibility') {
    if(fx.active()){syncChrome(true);if(!isCriticalView())surface.present('visible');refresh();studioCue(studioOn()?(document.querySelector('.glass-visual')||titleSymbol?.el):titleSymbol?.el,'window-return','shell-wake',{scope:'shell'});}
    else clearMotion();
  }
});

async function boot() {
  fx.init(store.prefs.fxMode, win);
  bindTitlebarDoubleClick();
  const field = mountParticles(document.getElementById('field'));
  const syncField = () => {try{field.setActive(fx.tier()===3&&fx.active()&&!['settings','safety'].includes(current)&&!BAD.has(lastId)&&document.documentElement.dataset.historicalAlarm!=='true'&&!(store.prefs.lookStyle==='glass'&&store.prefs.size==='mini'&&current==='home'));}catch{}};
  syncAmbient=syncField;
  fx.on(syncField);
  syncField();
  applyPrefs({ rerender: false });
  setTrayNotifications(store.prefs.notify !== false);
  onTrayProblem((page) => {
    if (!['home', 'check', 'safety', 'recovery', 'outage'].includes(page)) return;
    if (store.prefs.size === 'mini') changeWindowSize('compact');
    if (page === 'recovery') go('home', { recovery: true });
    else if (page === 'outage') go('home', { outage: true });
    else go(page, page === 'check' ? { autorun: true } : {});
  });
  if (inApp) setWindowSize(...(SIZES[store.prefs.size] || SIZES.compact));
  go('home');
  surface.mount();
  recoverWindowBridge();
  studioCue(studioOn()?(document.querySelector('.glass-visual')||titleSymbol?.el):titleSymbol?.el,'window-arrival','shell-reveal',{scope:'shell'});
  await Promise.all([refresh(), loadPolicy()]);
  syncChrome(true);
  if (!store.prefs.onboarded && (state() === 'SETUP' || !store.policy?.bubbles?.length) && store.policy) {
    if (store.prefs.size === 'mini') changeWindowSize('compact');
    // Welcome has its own real Stage entrance; do not keep a Home sweep
    // running behind its live modal and first-run controls.
    surface.cancel();
    startOnboarding();
  }
  schedulePoll();
  setInterval(() => store.policy || loadPolicy(), 5000);
  if (!inApp) {
    document.documentElement.dataset.preview = 'true';
    window.__nullora = { store, fx, refresh };
  }
}

boot();
