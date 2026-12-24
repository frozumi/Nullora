import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupJournal, inPeriod } from '../ui/js/journal-filters.js';

const row = (id, t, code = 'check', text = 'probe failed', level = 'warn') => ({
  event: { id, t, code, text, level }, label: text,
});
const minute = 60 * 1000;

test('today and yesterday use local calendar days; rolling windows are inclusive', () => {
  const now = new Date(2026, 11, 24, 12, 0).getTime();
  const start = new Date(2026, 11, 24).getTime();
  const yesterday = new Date(2026, 11, 23).getTime();
  assert.equal(inPeriod(start, 'today', now), true);
  assert.equal(inPeriod(start - 1, 'today', now), false);
  assert.equal(inPeriod(yesterday, 'yesterday', now), true);
  assert.equal(inPeriod(start, 'yesterday', now), false);
  assert.equal(inPeriod(now - 7 * 1440 * minute, '7d', now), true);
  assert.equal(inPeriod(now - 7 * 1440 * minute - 1, '7d', now), false);
  assert.equal(inPeriod(now - 30 * 1440 * minute, '30d', now), true);
  assert.equal(inPeriod(now - 31 * 1440 * minute, 'all', now), true);
  assert.equal(inPeriod(NaN, 'all', now), false);
  assert.equal(inPeriod(0, 'all', now), false);
  assert.equal(inPeriod(now + minute, 'all', now), false);
  assert.equal(inPeriod(now + minute, 'today', now), false);
});

test('nearby exact repetitions retain each row and must never cross the time window', () => {
  const t = new Date(2026, 11, 24, 12).getTime();
  const rows = [
    row(4, t, 'rules', 'retry', 'warn'),
    row(3, t - minute, 'rules', 'retry', 'warn'),
    row(2, t - 10 * minute, 'rules', 'retry', 'warn'),
    row(1, t - 11 * minute, 'rules', 'different warning', 'warn'),
  ];
  const groups = groupJournal(rows);
  assert.deepEqual(groups.map(g => g.map(r => r.event.id)), [[4, 3], [2], [1]]);
  assert.deepEqual(groups.flat(), rows);
});

test('VPN disconnect/reconnect events group without dropping the actual checks or their severities', () => {
  const t = new Date(2026, 11, 24, 12).getTime();
  const rows = [
    row(7, t, 'tunnel', 'tunnel adapter A (LUID 123)', 'info'),
    row(6, t - minute, 'check', 'probe failed', 'alarm'),
    row(5, t - 1.5 * minute, 'tunnel', 'tunnel adapter A is gone', 'warn'),
    row(4, t - 2 * minute, 'emergency.release', 'released', 'alarm'),
    row(3, t - 2.5 * minute, 'tunnel', 'tunnel adapter B is gone', 'warn'),
    row(2, t - 8 * minute, 'tunnel', 'tunnel adapter B (LUID 1)', 'info'),
  ];
  const groups = groupJournal(rows);
  assert.deepEqual(groups.map(g => g.map(r => r.event.id)), [[7,6,5],[4],[3],[2]]);
  assert.deepEqual(groups.flat(), rows);
});

test('groups stay within a day and do not collapse manual checks or emergency actions', () => {
  const midnight = new Date(2026, 11, 24).getTime();
  const rows = [
    row(6, midnight + 1000, 'tunnel', 'tunnel adapter A is gone'),
    row(5, midnight - 1000, 'tunnel', 'tunnel adapter A is gone'),
    row(4, midnight - 1500, 'check.manual', 'manual'),
    row(3, midnight - 2000, 'check.manual', 'manual'),
    row(2, midnight - 2500, 'emergency.apps', 'apps remain', 'alarm'),
    row(1, midnight - 3000, 'emergency.apps', 'apps remain', 'alarm'),
  ];
  assert.deepEqual(groupJournal(rows).map(g => g.length), [1,1,1,1,1,1]);
});

test('short consecutive gaps cannot chain into one huge group', () => {
  const t = new Date(2026, 11, 24, 12).getTime();
  const rows = [0,1,2,3,4,5,6].map((n) => row(10-n,t-n*minute));
  assert.deepEqual(groupJournal(rows).map(g => g.length), [4,3]);
});
