import { bindHold } from './hold.js';
import { icon } from './icons.js';
import { allowsMotion, fx } from './fx.js';
import { esc } from './markdown.js';
import { symbolMarkup } from './symbol.js';

export { esc };

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

const copyTimers = new WeakMap();

export function copyIcon() {
  return `<span class="copy-icon" aria-hidden="true">${icon('copy')}${icon('ok')}</span>`;
}

export async function copyText(text, button) {
  await navigator.clipboard.writeText(text);
  if (!button?.isConnected) return;
  clearTimeout(copyTimers.get(button));
  button.dataset.copied = '';
  copyTimers.set(button, setTimeout(() => {
    delete button.dataset.copied;
    copyTimers.delete(button);
  }, 1600));
}

const toastFace = { alarm: 'breach', warn: 'warn', ok: 'ok', info: 'ok' };

export function toast(text, kind = 'info') {
  const box = document.getElementById('toasts');
  const ttl = kind === 'alarm' ? 9000 : 5000;
  while (box.children.length >= 4) box.firstElementChild.remove();
  const node = el(`<div class="toast ${kind}" style="--ttl:${ttl}ms">${symbolMarkup(toastFace[kind] || 'ok')}<div>${esc(text)}</div><span class="bar"></span></div>`);
  box.append(node);
  const leave = () => {
    if (fx.tier() === 0) return node.remove();
    node.classList.add('leaving');
    setTimeout(() => node.remove(), 190);
  };
  const id = setTimeout(leave, ttl);
  node.addEventListener('click', () => {
    clearTimeout(id);
    leave();
  });
}

const modals = [];
let dialogSequence = 0;

function syncInert() {
  const top = modals[modals.length - 1];
  for (const node of document.querySelectorAll('#nav, #page, .onboarding, #layer > .backdrop')) {
    node.inert = node.classList.contains('leaving') || (Boolean(top) && node !== top);
  }
}

// Keep sequential keyboard focus inside the top dialog without disabling the
// window controls for pointer users. Re-read controls as dialog content changes.
function keepModalTab(event) {
  if (event.key !== 'Tab' || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
  const root = modals.at(-1);
  if (!root) return;
  const controls = [...root.querySelectorAll('button, input, select, textarea, summary, a[href], [tabindex], [contenteditable="true"]')]
    .filter((control) => control.tabIndex >= 0 && !control.matches(':disabled') && !control.closest('[inert]') &&
      control.getClientRects().length && getComputedStyle(control).visibility === 'visible');
  const first = controls[0], last = controls.at(-1);
  if (!first) {
    event.preventDefault();
    const surface = root.querySelector('[role="dialog"]') || root;
    surface.tabIndex = -1;
    surface.focus({ preventScroll: true });
    return;
  }
  const active = document.activeElement;
  if (!controls.includes(active) || active === (event.shiftKey ? first : last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

export function lockBackground(node) {
  const previous = document.activeElement;
  if (!modals.length) document.addEventListener('keydown', keepModalTab, true);
  modals.push(node);
  syncInert();
  return ({ closing = false } = {}) => {
    const at = modals.indexOf(node);
    if (at < 0) return;
    if (closing) node.classList.add('leaving');
    modals.splice(at, 1);
    if (!modals.length) document.removeEventListener('keydown', keepModalTab, true);
    syncInert();
    if (closing) {
      node.inert = true;
      const top = modals.at(-1);
      if (top?.contains(document.activeElement)) return;
      const fallback = top?.querySelector('[role="dialog"]') || top || document.getElementById('page');
      if (fallback && fallback.tabIndex < 0 && !fallback.hasAttribute('tabindex')) fallback.tabIndex = -1;
      const target = [previous, fallback].find((candidate) =>
        candidate?.isConnected && !node.contains(candidate) && !candidate.closest('[inert]') &&
        (candidate.tabIndex >= 0 || candidate.hasAttribute('tabindex')) && !candidate.matches(':disabled') &&
        candidate.getClientRects().length && getComputedStyle(candidate).visibility === 'visible');
      target?.focus({ preventScroll: true });
    }
  };
}

export function dialog({ title, lead = '', body = '', wide = false, actions = [] }) {
  return new Promise((resolve) => {
    const titleId = 'nullora-dialog-' + ++dialogSequence;
    const back = el(`<div class="backdrop"><div class="dialog ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="${titleId}">
      <div class="dialog-body"><h2 id="${titleId}">${esc(title)}</h2>${lead ? `<p class="lead">${esc(lead)}</p>` : ''}<div class="dlg-content"></div></div>
      <div class="dialog-actions"></div></div></div>`);
    const content = back.querySelector('.dlg-content');
    if (body instanceof Node) content.append(body);
    else content.innerHTML = body;
    const row = back.querySelector('.dialog-actions');
    let closed = false;
    let unlock = () => {};
    let preferredAction = null;
    const releaseActions = [];
    const actionStates = [];
    const close = (value) => {
      if (closed) return;
      closed = true;
      releaseActions.forEach((release) => release());
      unlock({ closing: true });
      document.removeEventListener('keydown', onKey, true);
      resolve(value);
      if (fx.tier() === 0) return back.remove();
      back.classList.add('leaving');
      back.firstElementChild.classList.add('leaving');
      setTimeout(() => back.remove(), 170);
    };
    for (const a of actions) {
      const b = el(`<button type="button" class="btn ${a.kind || ''}"><span>${esc(a.label)}</span></button>`);
      if (a.initialFocus && !preferredAction) preferredAction = b;
      if (a.enabled) {
        const sync = () => { b.disabled = !a.enabled(); };
        sync();
        actionStates.push(sync);
      }
      const submit = () => {
        if (a.enabled && !a.enabled()) return;
        if (a.validate && !a.validate()) return;
        close(a.value);
      };
      if (a.hold) {
        b.classList.add('hold-confirm');
        releaseActions.push(bindHold(b, a.hold, submit));
      } else {
        b.addEventListener('click', submit);
      }
      row.append(b);
    }
    if (actionStates.length) {
      const syncActions = () => actionStates.forEach((sync) => sync());
      back.addEventListener('change', syncActions);
      back.addEventListener('input', syncActions);
    }
    const onKey = (e) => {
      if (e.key === 'Escape' && modals.at(-1) === back) {
        e.stopImmediatePropagation();
        close(null);
      }
    };
    back.addEventListener('mousedown', (e) => {
      if (e.target === back) close(null);
    });
    document.addEventListener('keydown', onKey, true);
    document.getElementById('layer').append(back);
    unlock = lockBackground(back);
    const first = preferredAction || back.querySelector('input, textarea, .dialog-actions .btn.solid, .dialog-actions .btn');
    if (first && !first.matches(':disabled')) first.focus();
    else {
      const surface = back.querySelector('[role="dialog"]');
      surface.tabIndex = -1;
      surface.focus({ preventScroll: true });
    }
    back.close = close;
  });
}

let activeMenu = null;

export function dismissMenu() { activeMenu?.close(false); }

export function menu(anchor, items) {
  const same = activeMenu?.anchor === anchor;
  activeMenu?.close(same);
  if (same) return;
  const m = el('<div class="menu" role="menu"></div>');
  let closed = false;
  const close = (restore = true) => {
    if (closed) return;
    closed = true;
    activeMenu = null;
    anchor.setAttribute('aria-expanded', 'false');
    m.remove();
    document.removeEventListener('pointerdown', away, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', onResize);
    observer.disconnect();
    if (restore && anchor.isConnected) anchor.focus({ preventScroll: true });
  };
  const away = (e) => {
    if (!m.contains(e.target) && !anchor.contains(e.target)) close(false);
  };
  const onScroll = (e) => { if (!(e.target instanceof Node && m.contains(e.target))) close(false); };
  const onResize = () => close(false);
  const observer = new MutationObserver(() => { if (!anchor.isConnected) close(false); });
  const onKey = (e) => {
    const buttons = [...m.querySelectorAll('button')];
    const at = buttons.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      buttons[(at + step + buttons.length) % buttons.length]?.focus();
    } else if (e.key === 'Tab') {
      close();
    }
  };
  for (const [index, it] of items.entries()) {
    const b = el(`<button role="menuitem" type="button">${it.icon ? icon(it.icon) : '<span aria-hidden="true"></span>'}<span>${esc(it.label)}</span></button>`);
    b.style.setProperty('--menu-delay', `${Math.min(index, 4) * 22}ms`);
    b.addEventListener('click', () => {
      close();
      it.run();
    });
    m.append(b);
  }
  activeMenu = { anchor, close };
  anchor.setAttribute('aria-expanded', 'true');
  document.body.append(m);
  observer.observe(document.body, { childList: true, subtree: true });
  const r = anchor.getBoundingClientRect();
  const gap = 6;
  const bottom = r.bottom + gap;
  const above = r.top - m.offsetHeight - gap;
  const fitsBelow = bottom + m.offsetHeight + 8 <= innerHeight;
  const top = fitsBelow ? bottom : above;
  m.dataset.side = fitsBelow ? 'below' : 'above';
  m.style.top = `${Math.max(8, Math.min(top, innerHeight - m.offsetHeight - 8))}px`;
  m.style.left = `${Math.max(8, Math.min(r.right - m.offsetWidth, innerWidth - m.offsetWidth - 8))}px`;
  m.querySelector('button')?.focus({ preventScroll: true });
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('pointerdown', away, true);
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', onResize);
}

export function keepFocus(container, rebuild) {
  const item = [...container.children].find((child) => child.contains(document.activeElement));
  const active = item ? document.activeElement : null;
  const key = item?.dataset.focusKey;
  const control = active?.dataset.focusKey;
  const index = item ? [...container.children].indexOf(item) : -1;
  rebuild();
  if (!active) return;
  const restored = key ? [...container.children].find((child) => child.dataset.focusKey === key) : container.children[index];
  const target = control ? [...(restored?.querySelectorAll('[data-focus-key]') || [])].find((child) => child.dataset.focusKey === control)
    : active.matches('.switch') ? restored?.querySelector('.switch') : null;
  (target && !target.matches(':disabled') ? target : restored?.querySelector('.switch:not(:disabled)') || document.getElementById('page'))?.focus({ preventScroll: true });
}

export function switchEl(on, label) {
  return `<button class="switch" role="switch" aria-checked="${on ? 'true' : 'false'}" aria-label="${esc(label)}"></button>`;
}

export function animateSwitch(button) {
  if (!allowsMotion()) return;
  button.dataset.changed = '';
  const stop = () => {
    delete button.dataset.changed;
    button.removeEventListener('animationend', stop);
    button.removeEventListener('animationcancel', stop);
  };
  button.addEventListener('animationend', stop);
  button.addEventListener('animationcancel', stop);
}

export function debounce(fn, ms) {
  let id = 0;
  return (...args) => {
    clearTimeout(id);
    id = setTimeout(() => fn(...args), ms);
  };
}
