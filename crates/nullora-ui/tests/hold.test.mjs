import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bindHold, holdDuration } from '../ui/js/hold.js';

test('honour valid configured holds, otherwise wait two seconds', () => {
  for (const ms of [500, 1000, 2000, 3000]) assert.equal(holdDuration(ms), ms);
  for (const ms of [undefined, null, -1, 0, 499, 3001, '500', Infinity])
    assert.equal(holdDuration(ms), 2000);
});

test('hold needs a continuous primary press; keyboard, loss of focus and cancellation', (t) => {
  const button = Object.assign(new EventTarget(), {
    style: { setProperty() {} }, classList: { add() {}, remove() {} },
    isConnected: true, closest: () => null, setPointerCapture() {},
    getBoundingClientRect: () => ({ left: 0, right: 60, top: 0, bottom: 20 }),
  });
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const win = new EventTarget();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const send = (target, type, fields = {}) => target.dispatchEvent(Object.assign(new Event(type), fields));
  const pointer = { pointerId: 1, isPrimary: true, button: 0 };
  let count = 0;
  const cleanup = bindHold(button, 2000, () => count++, { doc, win });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointermove']) {
    send(button, 'pointerdown', pointer);
    t.mock.timers.tick(1999);
    send(button, type, { ...pointer, clientX: -1, clientY: 10 });
    t.mock.timers.tick(2000);
    assert.equal(count, 0);
  }
  for (const [target, type] of [[button, 'keyup'], [button, 'blur'], [win, 'blur'], [doc,'visibilitychange']]) {
    send(button, 'keydown', { key: 'Enter', repeat: false });
    t.mock.timers.tick(1999);
    send(target, type, { key: 'Enter' });
    t.mock.timers.tick(2000);
    assert.equal(count, 0);
  }
  send(button, 'keydown', { key: 'Enter', repeat: true });
  send(button, 'pointerdown', { ...pointer, button: 2 });
  send(button, 'click');
  t.mock.timers.tick(2000);
  assert.equal(count, 0);
  send(button, 'keydown', { key: ' ', repeat: false });
  t.mock.timers.tick(2000);
  assert.equal(count, 1);
  send(button, 'pointerdown', pointer);
  t.mock.timers.tick(2000);
  assert.equal(count, 2);
  send(button, 'pointerdown', pointer);
  cleanup();
  t.mock.timers.tick(2000);
  assert.equal(count, 2);
});
