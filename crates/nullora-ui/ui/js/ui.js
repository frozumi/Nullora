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

function syncInert() {
  const top = modals[modals.length - 1];
  for (const node of document.querySelectorAll('#nav, #page, .onboarding, #layer > .backdrop')) {
    node.inert = Boolean(top) && node !== top;
  }
}

export function lockBackground(node) {
  modals.push(node);
  syncInert();
  return () => {
    const at = modals.indexOf(node);
    if (at >= 0) modals.splice(at, 1);
    syncInert();
  };
}

function bindHold(button, ms, submit) {
  let input;
  let timer;
  const stop = () => {
    clearTimeout(timer);
    input = undefined;
    button.classList.remove('holding');
  };
  const start = (source) => {
    if (input !== undefined) return;
    input = source;
    button.classList.add('holding');
    timer = setTimeout(() => {
      stop();
      if (button.isConnected && !document.hidden) submit();
    }, ms);
  };
  button.style.setProperty('--hold-time', `${ms}ms`);
  button.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || input !== undefined) return;
    button.setPointerCapture(event.pointerId);
    start(event.pointerId);
  });
  button.addEventListener('pointermove', (event) => {
    if (input !== event.pointerId) return;
    const box = button.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right
      || event.clientY < box.top || event.clientY > box.bottom) stop();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(type, (event) => {
      if (input === event.pointerId) stop();
    });
  }
  button.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) start(event.key);
  });
  button.addEventListener('keyup', (event) => {
    if (input === event.key) stop();
  });
  button.addEventListener('blur', stop);
  window.addEventListener('blur', stop);
  document.addEventListener('visibilitychange', stop);
  return () => {
    window.removeEventListener('blur', stop);
    document.removeEventListener('visibilitychange', stop);
    stop();
  };
}

export function dialog({ title, lead = '', body = '', wide = false, actions = [] }) {
  return new Promise((resolve) => {
    const back = el(`<div class="backdrop"><div class="dialog ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="dlgTitle">
      <div class="dialog-body"><h2 id="dlgTitle">${esc(title)}</h2>${lead ? `<p class="lead">${esc(lead)}</p>` : ''}<div class="dlg-content"></div></div>
      <div class="dialog-actions"></div></div></div>`);
    const content = back.querySelector('.dlg-content');
    if (body instanceof Node) content.append(body);
    else content.innerHTML = body;
    const row = back.querySelector('.dialog-actions');
    const prev = document.activeElement;
    let closed = false;
    let unlock = () => {};
    const releaseActions = [];
    const close = (value) => {
      if (closed) return;
      closed = true;
      releaseActions.forEach((release) => release());
      unlock();
      document.removeEventListener('keydown', onKey, true);
      if (prev && prev.focus) prev.focus();
      resolve(value);
      if (fx.tier() === 0) return back.remove();
      back.classList.add('leaving');
      back.firstElementChild.classList.add('leaving');
      setTimeout(() => back.remove(), 170);
    };
    for (const a of actions) {
      const b = el(`<button type="button" class="btn ${a.kind || ''}"><span>${esc(a.label)}</span></button>`);
      const submit = () => {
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
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(null);
      }
    };
    back.addEventListener('mousedown', (e) => {
      if (e.target === back) close(null);
    });
    document.addEventListener('keydown', onKey, true);
    document.getElementById('layer').append(back);
    unlock = lockBackground(back);
    const first = back.querySelector('input, textarea, .dialog-actions .btn.solid, .dialog-actions .btn');
    if (first) first.focus();
    back.close = close;
  });
}

let activeMenu = null;

export function menu(anchor, items) {
  const same = activeMenu?.anchor === anchor;
  activeMenu?.close(same);
  if (same) return;
  const m = el('<div class="menu" role="menu"></div>');
  const close = (restore = true) => {
    activeMenu = null;
    anchor.setAttribute('aria-expanded', 'false');
    m.remove();
    document.removeEventListener('pointerdown', away, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', onResize);
    if (restore) anchor.focus({ preventScroll: true });
  };
  const away = (e) => {
    if (!m.contains(e.target) && !anchor.contains(e.target)) close(false);
  };
  const onScroll = (e) => { if (!(e.target instanceof Node && m.contains(e.target))) close(false); };
  const onResize = () => close(false);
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
      close(false);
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
  const index = [...container.children].findIndex((child) => child.contains(document.activeElement));
  const active = index >= 0 ? document.activeElement : null;
  const selector = active?.matches('.switch') ? '.switch' : active?.dataset.act ? `[data-act="${active.dataset.act}"]` : '';
  rebuild();
  if (selector) container.children[index]?.querySelector(selector)?.focus({ preventScroll: true });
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
