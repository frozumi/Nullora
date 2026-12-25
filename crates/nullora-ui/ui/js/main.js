import { exitApp, inApp, onTrayProblem, setTrayLanguage, setTrayNotifications, setWindowSize, win } from './api.js';
import { fx } from './fx.js';
import { setLang, t } from './i18n.js';
import { icon } from './icons.js';
import { DOCS, openDoc } from './legal.js';
import { mountParticles, trackButtonLight } from './motion.js';
import { refreshPalette } from './stage.js';
import { customColor, loadPolicy, on, refresh, setPref, state, store } from './store.js';
import { createSymbol } from './symbol.js';
import { dismissMenu, el, esc, toast } from './ui.js';
import { verdict } from './verdict.js';
import * as about from './pages/about.js';
import * as bubbles from './pages/bubbles.js';
import * as check from './pages/check.js';
import * as help from './pages/help.js';
import * as history from './pages/history.js';
import * as home from './pages/home.js';
import { startOnboarding } from './pages/onboarding.js';
import * as safety from './pages/safety.js';
import * as settings from './pages/settings.js';

export const SIZES = { mini: [420, 330], compact: [420, 640], normal: [1100, 720], large: [1360, 860] };
const PAGES = { home, bubbles, check, history, help, settings, safety, about };
const NAV = [
  ['home', 'home'],
  ['bubbles', 'bubble'],
  ['check', 'check'],
  ['history', 'history', 'plus'],
  ['help', 'help'],
  ['settings', 'settings'],
  ['safety', 'shield'],
  ['about', 'info'],
];
const POLL_MS = 1000;
const POLL_HIDDEN_MS = 5000;
const compactNavigation = matchMedia('(max-width: 560px)');

let current = 'home';
let cleanup = null;
let pending = null;
let navigation = 0;
let first = true;
let titleSymbol = null;
let navSymbol = null;
const scrollMemory = new Map();
let mounted = null;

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

const order = (page) => NAV.findIndex(([id]) => id === page);
export const currentPage = () => current;

export function changeWindowSize(size) {
  if (!SIZES[size]) return;
  const previous = store.prefs.size;
  if (size === 'mini' && previous !== 'mini') setPref('restoreSize', previous);
  setPref('size', size);
  document.documentElement.dataset.window = size;
  if (win) win.unmaximize().catch(() => {}).then(() => setWindowSize(...SIZES[size]));
  renderTitlebar();
  syncChrome(true);
  if (size === 'mini') go('home');
}

export function go(page, params = {}) {
  if (!PAGES[page]) page = 'home';
  const request = ++navigation;
  const prev = current;
  const root = document.getElementById('page');
  current = page;
  const swap = () => {
    if (request !== navigation) return;
    const previousPage = mounted;
    const previousScroll = root.scrollTop;
    if (previousPage) scrollMemory.set(previousPage, previousScroll);
    dismissMenu();
    mounted = page;
    if (typeof cleanup === 'function') cleanup();
    root.replaceChildren();
    root.dataset.page = page;
    cleanup = PAGES[page].mount(root, params);
    if (page === 'home') root.scrollTop = 0;
    else if (previousPage === page) root.scrollTop = previousScroll;
    else root.scrollTop = store.prefs.scrollMemory ? scrollMemory.get(page) || 0 : 0;
    renderNav();
    root.focus({ preventScroll: true });
  };
  pending?.skipTransition?.();
  const animate = !first && prev !== page && document.startViewTransition && fx.tier() >= 1;
  first = false;
  if (!animate) {
    swap();
    return;
  }
  document.documentElement.dataset.dir = order(page) >= order(prev) ? 'fwd' : 'back';
  const run = document.startViewTransition(swap);
  pending = run;
  run.ready.catch(() => {});
  run.finished
    .catch(() => {})
    .finally(() => {
      if (pending === run) pending = null;
    });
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
  bar.prepend(titleSymbol.el);
  bar.querySelector('[data-act="size"]').addEventListener('click', () => {
    const next = mini ? (store.prefs.restoreSize || 'normal') : compact ? 'normal' : 'compact';
    changeWindowSize(next);
  });
  bar.querySelector('[data-act="min"]').addEventListener('click', () => win?.minimize());
  bar.querySelector('[data-act="max"]').addEventListener('click', () => win?.toggleMaximize());
  bar.querySelector('[data-act="close"]').addEventListener('click', () => (store.prefs.closeToTray === false ? exitApp() : win?.hide()));
}

function bindTitlebarDoubleClick() {
  document.getElementById('titlebar').addEventListener('dblclick', (e) => {
    if (!e.target.closest('button') && store.prefs.size !== 'mini') win?.toggleMaximize();
  });
}

function renderNav() {
  const nav = document.getElementById('nav');
  const focusedPage = nav.contains(document.activeElement) ? document.activeElement.dataset.page : null;
  const previous = nav.querySelector('[aria-current="page"]');
  const canTravel = fx.tier() >= 2 && compactNavigation.matches && previous?.offsetWidth && previous.dataset.page !== current;
  const from = canTravel ? previous.offsetLeft : null;
  const level = store.prefs.level;
  const items = NAV.filter(([, , min]) => !min || level !== 'basic');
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
  if (focusedPage) [...list.querySelectorAll('button')].find((button) => button.dataset.page === focusedPage)?.focus({ preventScroll: true });
  const selected = list.querySelector('[aria-current="page"]');
  if (from !== null && selected?.offsetWidth) {
    const distance = from - selected.offsetLeft;
    if (distance) {
      selected.style.setProperty('--dock-start', `${distance}px`);
      selected.style.setProperty('--dock-stretch', String(1 + Math.min(.46, Math.abs(distance) / 300)));
      selected.classList.add('dock-travel');
    }
  }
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

let lastVerdict = '';
let lastId = '';
const BAD = new Set(['down', 'lockdown', 'breach', 'error']);
const GOOD = new Set(['active', 'compat']);

function announce(v) {
  if (store.prefs.notify === false || !lastId || lastId === v.id) {
    lastId = v.id;
    return;
  }
  const prev = lastId;
  lastId = v.id;
  if (BAD.has(v.id)) toast(t(`note.${v.id}`), 'alarm');
  else if (GOOD.has(v.id) && BAD.has(prev)) toast(t('note.back'), 'ok');
  else if (v.id === 'paused') toast(t('note.paused'), 'warn');
}

function syncChrome(force = false) {
  const v = verdict({ status: store.status, offline: store.offline, policy: store.policy, policyPending: store.policyPending, policyFresh: store.policyFresh, forbidden: store.forbidden });
  const key = `${v.id}|${store.pipe}|${store.prefs.lang}`;
  if (!force && key === lastVerdict) return v;
  lastVerdict = key;
  announce(v);
  document.documentElement.dataset.stateTone = v.tone === 'alarm' ? 'alarm' : 'calm';
  document.title = `Nullora — ${t(`v.${v.id}.title`)}`;
  titleSymbol?.setFace(v.face);
  titleSymbol?.setTone(v.tone);
  navSymbol?.setFace(v.face);
  navSymbol?.setTone(v.tone);
  const what = document.querySelector('.nav-status .what');
  if (what) {
    const text = t(`short.${v.id}`);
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
  const pref = store.prefs.theme;
  const dark = pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if (win && win.setTheme) win.setTheme(pref === 'system' ? null : pref).catch(() => {});
  refreshPalette();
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

export function applyPrefs({ rerender = true } = {}) {
  setLang(store.prefs.lang);
  setTrayLanguage(store.prefs.lang);
  applyTheme();
  applyColors();
  document.documentElement.dataset.font = store.prefs.font || 'inter';
  if (fx.mode() !== store.prefs.fxMode) fx.setMode(store.prefs.fxMode);
  document.documentElement.dataset.zoom = String(store.prefs.zoom || 100);
  document.documentElement.dataset.contrast = store.prefs.contrast ? 'high' : 'normal';
  document.documentElement.dataset.window = store.prefs.size;
  renderTitlebar();
  if (rerender) go(current);
  else if (!first) renderNav();
}

on((what) => {
  if (what === 'status' || what === 'policy') syncChrome();
});
on((what) => what === 'policy' && renderNav());
on((what) => { if (what === 'prefs') setTrayNotifications(store.prefs.notify !== false); });

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (store.prefs.theme === 'system') applyTheme();
});

document.addEventListener('pointerdown', (e) => {
  if (fx.tier() < 2 || e.button !== 0) return;
  const host = e.target.closest('.btn, .nav-item, .preset, .pick, .chip');
  if (!host || host.disabled) return;
  const r = host.getBoundingClientRect();
  const size = Math.max(r.width, r.height) * 2;
  const dot = document.createElement('span');
  dot.className = 'ripple';
  dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
  host.append(dot);
  dot.addEventListener('animationend', () => dot.remove(), { once: true });
});

trackButtonLight();

document.addEventListener('keydown', (e) => {
  if (store.prefs.size === 'mini') return;
  if (e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const n = Number(e.key);
  const items = NAV.filter(([, , min]) => !min || store.prefs.level !== 'basic');
  if (n >= 1 && n <= items.length && !document.querySelector('.backdrop, .onboarding')) go(items[n - 1][0]);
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
  if (what === 'visibility' && fx.active()) refresh();
});

async function boot() {
  fx.init(store.prefs.fxMode, win);
  bindTitlebarDoubleClick();
  const field = mountParticles(document.getElementById('field'));
  const syncField = () => field.setActive(fx.tier() === 3 && fx.active());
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
  await Promise.all([refresh(), loadPolicy()]);
  syncChrome(true);
  if (!store.prefs.onboarded && (state() === 'SETUP' || !store.policy?.bubbles?.length) && store.policy) {
    if (store.prefs.size === 'mini') changeWindowSize('compact');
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
