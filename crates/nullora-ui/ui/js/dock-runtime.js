import { DOCK_EDGES, dockGeometry, edgeAt, normalizeDock } from './dock-model.js';
import { setPref, store } from './store.js';
import { allowsMotion } from './fx.js';

let live = null;
const words = () => store.prefs.lang === 'ru' ? {
  hide:'Свернуть панель', show:'Показать панель', menu:'Разделы',
  move:'Перетащите к краю окна или нажмите Alt и стрелку.',
} : {
  hide:'Collapse navigation', show:'Show navigation', menu:'Navigation',
  move:'Drag to a window edge or press Alt and an arrow key.',
};

export function getDockLayout() { return normalizeDock(store.prefs.dockLayout); }

export function changeDockLayout(patch) {
  const old = getDockLayout();
  const next = normalizeDock({...old,...patch});
  const sameOrder = next.order.every((id,i) => old.order[i] === id);
  if (sameOrder && ['edge','scale','labels','folded'].every(k => next[k] === old[k])) return;
  setPref('dockLayout', next);
  syncDock();
  if (live?.handle.isConnected && document.documentElement.dataset.lookStyle === 'glass') {
    const id = old.folded !== next.folded ? (next.folded ? 'dock-collapse' : 'dock-expand')
      : old.edge !== next.edge || !sameOrder ? 'dock-dock' : 'dock-scale';
    if (allowsMotion() && !matchMedia('(forced-colors:active)').matches) {
      // Decoration is optional; layout and keyboard restore already committed.
      clearTimeout(live.settleTimer);
      live.app.dataset.dockSettling = id;
      live.settleTimer = setTimeout(() => { delete live.app.dataset.dockSettling; },300);
    }
    live.cue(live.handle, id, {scope:'dock'});
  }
}

function syncDock() {
  const {app, handle, nav, grid} = live || {};
  if (!app || !handle.isConnected || !nav.classList.contains('glass-dock')) return;
  const p = getDockLayout();
  const g = dockGeometry(p, app.clientWidth, app.clientHeight);
  const data = app.dataset;
  data.dockEdge = g.effective;
  data.dockAsked = p.edge;
  data.dockAxis = g.vertical ? 'side' : 'shelf';
  data.dockTwin = String(g.twin);
  data.dockTight = String(g.tight);
  data.dockFallback = String(g.fallback);
  data.dockFolded = String(p.folded);
  data.dockScale = p.scale;
  data.dockLabels = p.labels;
  const s = words(), label = p.folded ? s.show : s.hide;
  const focusedGrid = p.folded && grid.contains(document.activeElement);
  const buttons = [...grid.children];
  if (buttons.length === p.order.length && buttons.some((b,i) => b.dataset.page !== p.order[i])) {
    const focus = grid.contains(document.activeElement) ? document.activeElement : null;
    const byId = new Map(buttons.map(b => [b.dataset.page,b]));
    // Strict normalization prevents duplicates, missing destinations, injected selectors or markup.
    if (p.order.every(id => byId.has(id))) grid.append(...p.order.map(id => byId.get(id)));
    if (focus && !p.folded) focus.focus({preventScroll:true});
  }
  grid.hidden = p.folded;
  handle.setAttribute('aria-expanded', String(!p.folded));
  handle.setAttribute('aria-label', label);
  handle.title = label + '. ' + s.move;
  handle.querySelector('.dock-handle-label').textContent = s.menu;
  if (focusedGrid) handle.focus({preventScroll:true});
  for (const ctl of document.querySelectorAll('[data-dock-pref]')) {
    const k = ctl.dataset.dockPref;
    if (k === 'folded') ctl.setAttribute('aria-checked',String(p.folded));
    else if (['edge','scale','labels'].includes(k)) ctl.value = p[k];
  }
}

function bindHandle(handle, app) {
  let drag = null, ignoreClick = false;
  const clear = () => { delete app.dataset.dockDrop; drag = null; };
  const cancel = () => { if (drag) { ignoreClick = true; clear(); } };
  const arrows = {ArrowLeft:'left', ArrowRight:'right', ArrowUp:'top', ArrowDown:'bottom'};
  handle.addEventListener('click', event => {
    if (ignoreClick && event.detail !== 0) { ignoreClick = false; return; }
    changeDockLayout({folded:!getDockLayout().folded});
  });
  handle.addEventListener('keydown', event => {
    if (event.key === 'Escape' && drag) { cancel(); return; }
    if (!event.altKey || event.ctrlKey || event.metaKey || !Object.hasOwn(arrows,event.key)) return;
    event.preventDefault();
    changeDockLayout({edge:arrows[event.key]});
  });
  handle.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    ignoreClick = false;
    drag = {id:event.pointerId,x:event.clientX,y:event.clientY,moved:false};
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX-drag.x,event.clientY-drag.y) < 8) return;
    drag.moved = true;
    const edge = edgeAt(event.clientX,event.clientY,app.getBoundingClientRect());
    if (edge) app.dataset.dockDrop = edge;
  });
  handle.addEventListener('pointerup', event => {
    if (!drag || drag.id !== event.pointerId) return;
    const edge = app.dataset.dockDrop;
    ignoreClick = drag.moved;
    clear();
    if (ignoreClick && DOCK_EDGES.includes(edge)) changeDockLayout({edge});
  });
  handle.addEventListener('pointercancel', cancel);
  handle.addEventListener('lostpointercapture', cancel);
}

export function mountDock(nav, grid, cue) {
  const app = document.getElementById('app');
  let handle = live?.handle;
  if (!handle) {
    handle = document.createElement('button');
    handle.type = 'button';
    handle.className = 'dock-handle';
    handle.id = 'glass-dock-handle';
    handle.setAttribute('aria-controls','glass-dock-routes');
    handle.setAttribute('aria-keyshortcuts','Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown');
    // The grip takes pointer drags; the chevron is also the permanent restore.
    handle.innerHTML = '<svg viewBox="0 0 20 24" width="20" height="24" aria-hidden="true"><g class="dock-grip" fill="currentColor"><circle cx="7" cy="6" r="1.15"/><circle cx="13" cy="6" r="1.15"/><circle cx="7" cy="10" r="1.15"/><circle cx="13" cy="10" r="1.15"/></g><path class="dock-chevron" d="m6 15 4 4 4-4" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"/></svg><span class="dock-handle-label"></span>';
    bindHandle(handle, app);
    const preview = document.createElement('i');
    preview.className = 'dock-snap-preview'; preview.setAttribute('aria-hidden','true');
    app.append(preview);
    new ResizeObserver(syncDock).observe(app);
  }
  grid.id = 'glass-dock-routes';
  if (handle.parentElement === nav && live?.grid?.parentElement === nav) live.grid.replaceWith(grid);
  else nav.replaceChildren(handle,grid);
  live = {app, handle, nav, grid, cue, settleTimer:live?.settleTimer};
  syncDock();
}

export function arrowDestination(buttons, current, key) {
  if (key === 'Home') return buttons[0];
  if (key === 'End') return buttons.at(-1);
  if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(key)) return null;
  // Move in the actual rendered grid, including folded two-column side rails.
  const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
  const sameLine = buttons.filter(b => Math.abs((horizontal?b.offsetTop:b.offsetLeft) -
    (horizontal?current.offsetTop:current.offsetLeft)) < 2);
  if (!sameLine.length) return null;
  const step = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1;
  return sameLine[(sameLine.indexOf(current) + step + sameLine.length) % sameLine.length];
}
