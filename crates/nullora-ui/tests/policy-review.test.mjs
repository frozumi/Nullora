import assert from 'node:assert/strict';
import { test } from 'node:test';
import { policyReview, samePolicy } from '../ui/js/policy-review.js';

const app = (path, name = path.split(/[\\/]/).at(-1)) => ({ name, path });
const bubble = (id, paths, enabled = true, other = {}) => ({
  id, name: id, enabled, apps: paths.map((path) => typeof path === 'string' ? app(path) : path), ...other,
});
const policy = (bubbles = [], mode = 'bubble', other = {}) => ({ mode, bubbles, ...other });
const review = (before, after) => policyReview(policy(before), policy(after));
const a = 'C:\\Synthetic\\App\\a.exe';
const b = 'C:\\Synthetic\\Another\\b.exe';
const counts = (r) => [r.removed.length, r.added.length, r.retainedElsewhere.length];

test('a removed selection remains selected elsewhere when another enabled bubble selects the same full path', () => {
  const before = [bubble('one', [a]), bubble('two', [a.toUpperCase(), b])];
  const r = review(before, [bubble('one', [a], false), bubble('two', [a, b])]);
  assert.deepEqual(counts(r), [0, 0, 1]);
  assert.equal(r.retainedElsewhere[0].executable.toLowerCase(), 'a.exe');
  assert.deepEqual(r.changedGroups, { disabled: 1, enabled: 0, removed: 0, added: 0 });
  assert.equal(r.hasSelectionChanges, true);
});

test('disabled bubbles do not count as active selection; duplicate rows count once', () => {
  const before = [bubble('one', [a, a.toUpperCase()]), bubble('two', [a], false)];
  const r = review(before, [bubble('two', [a], false)]);
  assert.deepEqual(counts(r), [1, 0, 0]);
  assert.deepEqual(r.changedGroups, { disabled: 0, enabled: 0, removed: 1, added: 0 });
  assert.equal(r.hasAmbiguousPaths, false);
});

test('moving an app to a different enabled bubble does not claim that its selection was removed', () => {
  const r = review([bubble('one', [a])], [bubble('two', [a])]);
  assert.deepEqual(counts(r), [0, 0, 1]);
  assert.deepEqual(r.changedGroups, { disabled: 0, enabled: 0, removed: 1, added: 1 });
});

test('equal basenames in distinct folders are not the same selected executable', () => {
  const from = 'C:\\Synthetic\\PrivateOne\\client.exe';
  const to = 'C:\\Synthetic\\PrivateTwo\\client.exe';
  const r = review([bubble('one', [from])], [bubble('one', [to])]);
  assert.deepEqual(counts(r), [1, 1, 0]);
  assert.notEqual(r.removed[0].suffix, r.added[0].suffix);
  const json = JSON.stringify(r);
  assert.ok(!json.includes('Synthetic'), 'does not return full path prefixes');
  assert.ok(!json.includes('C:'), 'does not return absolute paths');
});

test('common parent or root paths get distinct local hints without absolute path', () => {
  for (const [from, to] of [
    ['C:\\Sample\\Parent\\client.exe', 'D:\\Sample\\Parent\\client.exe'],
    ['C:\\client.exe', 'D:\\client.exe'],
  ]) {
    const r = review([bubble('one', [from])], [bubble('one', [to])]);
    assert.notEqual(r.removed[0].suffix, r.added[0].suffix);
    assert.ok(!JSON.stringify(r).includes('C:'));
    assert.ok(!JSON.stringify(r).includes('D:'));
  }
});

test('unresolved basename and environment selectors do not assert identical physical file coverage', () => {
  for (const unresolved of ['a.exe', '%APPDATA%\\a.exe']) {
    const r = review([bubble('one', [a])], [bubble('two', [unresolved])]);
    assert.deepEqual(counts(r), [1, 1, 0]);
    assert.equal(r.hasAmbiguousPaths, true);
  }
  const both = review([bubble('one', ['a.exe']), bubble('two', ['a.exe'])], [bubble('two', ['a.exe'])]);
  assert.deepEqual(counts(both), [0, 0, 1]); // same unresolved selector, not evidence of process or network coverage
  assert.equal(both.hasAmbiguousPaths, true);
});

test('mode changes describe scope separately from selected bubble entries', () => {
  const before = policy([bubble('one', [a])], 'whole');
  const after = policy([bubble('one', [a])], 'bubble');
  const r = policyReview(before, after);
  assert.equal(r.beforeMode, 'whole');
  assert.equal(r.afterMode, 'bubble');
  assert.deepEqual(counts(r), [0, 0, 0]); // cannot enumerate unselected system programs
  assert.equal(r.hasSelectionChanges, true);
  assert.equal(policyReview(after, before).afterMode, 'whole');
});

test('empty scope, toggles without apps, and non-selection settings changes are separate', () => {
  assert.deepEqual(counts(review([], [])), [0, 0, 0]);
  const r = review([bubble('one', []), bubble('two', [], false)], [bubble('one', [], false), bubble('two', [])]);
  assert.equal(r.hasSelectionChanges, true);
  assert.deepEqual(r.changedGroups, { disabled: 1, enabled: 1, removed: 0, added: 0 });
  const strict = policyReview(policy([], 'bubble', { strict: 'strict' }), policy([], 'bubble', { strict: 'normal' }));
  assert.equal(strict.changedOther, true);
  assert.equal(strict.hasSelectionChanges, false);
  const binding = review([bubble('one', [a], true, { vpnServer: { address: '192.0.2.1', port: 443 } })], [bubble('one', [a])]);
  assert.equal(binding.changedOther, true);
  assert.ok(!JSON.stringify(binding).includes('192.0.2.1'));
});

test('identical file paths normalise separator and ASCII case, but do not depend on names', () => {
  const r = review([bubble('one', [app(a, 'Old label')])], [bubble('one', [app(a.toUpperCase().replaceAll('\\', '/'), 'New label')])]);
  assert.deepEqual(counts(r), [0, 0, 0]);
  assert.equal(r.hasSelectionChanges, false);
});

test('reporting selections is robust across the full supported 32 groups and 50 apps per group', () => {
  const old = Array.from({ length: 32 }, (_, group) =>
    bubble('g' + group, Array.from({ length: 50 }, (_, n) => 'C:\\Synthetic\\g' + group + '\\app' + n + '.exe')));
  const r = review(old, []);
  assert.equal(r.removed.length, 32 * 50);
  assert.equal(r.changedGroups.removed, 32);
  assert.equal(r.hasSelectionChanges, true);
});

test('review does not leak a custom app label containing an absolute path', () => {
  const r = review([bubble('one', [app(a, 'C:\\Synthetic\\Private\\a.exe')])], []);
  assert.equal(r.removed[0].name, 'a.exe');
  assert.ok(!JSON.stringify(r).includes('Private'));
});

test('missing or malformed baselines cannot turn into a reassuring empty review', () => {
  for (const invalid of [null, {}, policy([], 'unknown'), policy([null]), policy([bubble('one', [a]), bubble('one', [b])]), policy([bubble('one', [], 'true')]), policy([bubble('one', ['not-an-exe'])])]) {
    assert.equal(policyReview(invalid, policy()), null);
    assert.equal(policyReview(policy(), invalid), null);
  }
});

test('full policy equality ignores object key order but not revisions, array order, or unknown snapshots', () => {
  const first = policy([bubble('one', [a, b])], 'bubble', { wholePc: { peers: [] } });
  const reordered = { wholePc: { peers: [] }, bubbles: [{ apps: [{ path: a, name: 'a.exe' }, { path: b, name: 'b.exe' }], enabled: true, name: 'one', id: 'one' }], mode: 'bubble' };
  assert.equal(samePolicy(first, reordered), true);
  assert.equal(samePolicy(first, policy([bubble('one', [b, a])], 'bubble', { wholePc: { peers: [] } })), false);
  assert.equal(samePolicy(first, { ...reordered, bootRules: false }), false);
  assert.equal(samePolicy(first, null), false);
  assert.equal(samePolicy(null, null), false);
  assert.equal(samePolicy({}, {}), false);
});
test('unsupported legacy selector yields no advisory counts but the original JSON snapshot can be compared', () => {
  const prior = policy([bubble('one', ['\\\\legacy\\share\\app.exe'])]);
  assert.equal(policyReview(prior, policy()), null);
  assert.equal(samePolicy(prior, JSON.parse(JSON.stringify(prior))), true);
  assert.equal(samePolicy(prior, policy()), false);
});
test('invalid path shapes cannot become reassuring empty scope or full-path hints', () => {
  for (const path of ['C:\\Double\\\\a.exe', 'C:\\Synthetic\\a*.exe', 'C:\\Synthetic\\..\\a.exe']) {
    assert.equal(policyReview(policy([bubble('one', [path])]), policy()), null);
  }
});
