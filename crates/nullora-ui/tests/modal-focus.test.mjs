import assert from 'node:assert/strict';
import { test } from 'node:test';

// Tiny DOM boundary double: the real module owns modal state, listeners and
// focus calls. The browser's default navigation, rendering and native chrome
// are deliberately not emulated. No browser, IPC, or third-party dependency.
class Element {
  constructor(tag, attrs = {}, children = []) {
    Object.assign(this, { tag, attrs, children: [], inert: false, disabled: false, visible: true });
    this.isConnected = true;
    this.classList = { add: name => this.attrs.class = [this.attrs.class, name].filter(Boolean).join(' '), contains: name => (this.attrs.class || '').split(' ').includes(name) };
    this.tabIndex = attrs.tabindex ?? (['button', 'input', 'textarea', 'select', 'a', 'summary'].includes(tag) ? 0 : -1);
    this.append(...children);
  }
  append(...children) { for (const child of children) { this.children.push(child); child.parent = this; } }
  contains(other) { for (let n = other; n; n = n.parent) if (n === this) return true; return false; }
  matches(selector) {
    if (selector === ':disabled') return this.disabled;
    if (selector === '[inert]') return this.inert;
    const child = selector.split(' > ');
    if (child.length === 2) return this.matches(child[1]) && this.parent?.matches(child[0]);
    if (selector.startsWith('#')) return this.attrs.id === selector.slice(1);
    if (selector.startsWith('.')) return this.classList.contains(selector.slice(1));
    const attribute = selector.match(/^(\w*)\[([^=\]]+)(?:="([^"]*)")?\]$/);
    if (attribute) {
      const [, tag, key, value] = attribute;
      return (!tag || this.tag === tag) && key in this.attrs && (value === undefined || this.attrs[key] === value);
    }
    return selector === this.tag;
  }
  hasAttribute(name) { return name in this.attrs; }
  closest(selector) { for (let n = this; n; n = n.parent) if (n.matches(selector)) return n; return null; }
  descendants() { return this.children.flatMap(n => [n, ...n.descendants()]); }
  querySelectorAll(selector) { return this.descendants().filter(n => selector.split(',').some(s => n.matches(s.trim()))); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  focus(options) { this.focusOptions = options; if (!this.closest('[inert]')) document.activeElement = this; }
  getClientRects() { return this.visible ? [{}] : []; }
}

globalThis.document = new EventTarget();
globalThis.window = new EventTarget();
globalThis.matchMedia = () => ({ matches: true });
globalThis.getComputedStyle = node => ({ visibility: node.visibility || 'visible' });
const { lockBackground } = await import('../ui/js/ui.js');
const button = () => new Element('button');
function modal(controls, onboarding = false) {
  const surface = new Element('div', { role: 'dialog' }, controls);
  if (onboarding) { surface.attrs.class = 'onboarding'; return { root: surface, surface }; }
  return { root: new Element('div', { class: 'backdrop' }, [surface]), surface };
}
function fixture(t, controls, onboarding = false, startup = false) {
  const chrome = button(), nav = new Element('nav', { id: 'nav' }), page = new Element('main', { id: 'page', tabindex: -1 }, [button()]);
  const {root, surface} = modal(controls, onboarding);
  const layer = new Element('div', { id: 'layer' }, onboarding ? [] : [root]);
  const body = new Element('body', {}, [chrome, nav, page, layer, ...(onboarding ? [root] : [])]);
  document.querySelectorAll = selector => body.querySelectorAll(selector);
  document.getElementById = id => body.querySelector('#' + id);
  (startup ? body : page.children[0]).focus();
  const unlock = lockBackground(root);
  t.after(unlock);
  return { chrome, nav, page, layer, root, surface, unlock };
}
function key(key, fields = {}, alreadyHandled = false) {
  const event = Object.assign(new Event('keydown', { cancelable: true }), { key, ...fields });
  if (alreadyHandled) event.preventDefault();
  document.dispatchEvent(event);
  return event.defaultPrevented;
}
const focused = control => assert.equal(document.activeElement, control);
function wraps(from, to, shiftKey = false) {
  from.focus();
  assert.equal(key('Tab', { shiftKey }), true);
  focused(to);
}

test('ordinary modal wraps both edges and lets default Tab advance between its controls', t => {
  const first = button(), input = new Element('input'), textarea = new Element('textarea'), select = new Element('select'), link = new Element('a', {href: '#'}), last = button();
  const { nav, page } = fixture(t, [first, input, textarea, select, link, last]);
  assert.ok(nav.inert && page.inert);
  wraps(last, first);
  wraps(first, last, true);
  for (const control of [first, input, textarea, select, link]) {
    control.focus();
    assert.equal(key('Tab'), false);
    focused(control);
  }
  for (const control of [last, input, textarea, select, link]) {
    control.focus();
    assert.equal(key('Tab', { shiftKey: true }), false);
  }
});

test('modal keyboard actions other than unmodified sequential Tab are not consumed', t => {
  const first = button(), last = new Element('input');
  fixture(t, [first, last]);
  last.focus();
  for (const name of ['Enter', ' ', 'Escape', 'Backspace', 'ArrowDown']) {
    assert.equal(key(name), false);
    focused(last);
  }
  for (const modifier of ['altKey', 'ctrlKey', 'metaKey']) {
    assert.equal(key('Tab', { [modifier]: true }), false);
    focused(last);
  }
  assert.equal(key('Tab', {}, true), true);
  focused(last);
});

test('nested modal owns focus; closing it reactivates the previous scope, and closing all removes interception', t => {
  const first = button(), last = button();
  const outer = fixture(t, [first, last]);
  const a = button(), b = button();
  const inner = modal([a, b]);
  outer.layer.append(inner.root);
  const closeInner = lockBackground(inner.root);
  t.after(closeInner);
  assert.ok(outer.root.inert);
  wraps(b, a);
  wraps(a, b, true);
  closeInner();
  assert.equal(outer.root.inert, false);
  wraps(last, first);
  outer.unlock();
  assert.equal(outer.page.inert, false);
  outer.chrome.focus();
  assert.equal(key('Tab'), false);
  assert.equal(key('Tab', { shiftKey: true }), false);
  focused(outer.chrome);
});

test('recomputed tabbables omit dynamically hidden, inert, disabled and negative-index controls', t => {
  const start = button(), hidden = button(), invisible = button(), disabled = button(), inert = button(), negative = button(), end = button();
  fixture(t, [start, hidden, invisible, disabled, inert, negative, end]);
  hidden.visible = false; invisible.visibility = 'hidden'; disabled.disabled = true; inert.inert = true; negative.tabIndex = -1;
  end.disabled = true;
  wraps(start, start);
  wraps(start, start, true);
  end.disabled = false;
  wraps(end, start);
  wraps(start, end, true);
});

test('onboarding trap also restores focus from window chrome without blocking chrome by pointer', t => {
  const start = button(), end = button();
  const { chrome } = fixture(t, [start, end], true);
  chrome.focus();
  assert.equal(chrome.inert, false);
  focused(chrome);
  assert.ok(key('Tab'));
  focused(start);
  chrome.focus();
  assert.ok(key('Tab', { shiftKey: true }));
  focused(end);
});

test('empty scope has a programmatic focus target and can recover when a control appears', t => {
  const { surface } = fixture(t, []);
  assert.ok(key('Tab'));
  assert.equal(surface.tabIndex, -1);
  focused(surface);
  const first = button(), last = button();
  surface.append(first, last);
  assert.ok(key('Tab', { shiftKey: true }));
  focused(last);
});

test('closing a wizard restores the invoking settings button and exiting wizard stays inert during reopen', t => {
  const first = button();
  const old = fixture(t, [first], true);
  const launcher = old.page.children[0];
  first.focus();
  old.unlock({ closing: true });
  assert.ok(old.root.inert && old.root.classList.contains('leaving'));
  focused(launcher);
  // A new wizard can appear before the old animation removes its DOM.
  const next = modal([button()], true);
  old.root.parent.append(next.root);
  const unlockNext = lockBackground(next.root);
  t.after(unlockNext);
  next.surface.children[0].focus();
  focused(next.surface.children[0]);
  unlockNext({ closing: true });
  assert.ok(old.root.inert && next.root.inert);
  focused(launcher);
});

test('startup or a rerendered, invisible or disabled launcher restores visible page; nested active scope keeps ownership', t => {
  for (const kind of ['startup body', 'detached', 'hidden', 'disabled', 'nested']) {
    const first = button();
    const f = fixture(t, [first], true, kind === 'startup body');
    const launcher = f.page.children[0];
    if (kind === 'detached') launcher.isConnected = false;
    if (kind === 'hidden') launcher.visible = false;
    if (kind === 'disabled') launcher.disabled = true;
    first.focus();
    let nested;
    if (kind === 'nested') {
      nested = modal([button()]);
      f.layer.append(nested.root);
      nested.unlock = lockBackground(nested.root);
      t.after(nested.unlock);
      nested.surface.children[0].focus();
    }
    f.unlock({ closing: true });
    assert.ok(f.root.inert);
    if (nested) {
      focused(nested.surface.children[0]);
      nested.unlock();
    } else focused(f.page);
  }
});

test('native summary uses default sequential Tab and cyclic wrap reveals destination in scroll container', t => {
  const first = button(), last = button(), summary = new Element('summary');
  fixture(t, [first, new Element('details', {}, [summary]), last], true);
  summary.focus();
  assert.equal(key('Tab'), false);
  assert.equal(key('Tab', { shiftKey: true }), false);
  focused(summary);
  wraps(last, first);
  assert.notEqual(first.focusOptions?.preventScroll, true);
  wraps(first, last, true);
  assert.notEqual(last.focusOptions?.preventScroll, true);
});
