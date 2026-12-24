import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appAvatar, avatarSpec, duplicateAvatarVariants } from '../ui/js/app-avatar.js';

test('compact deterministic monograms handle Cyrillic, words and normalized characters', () => {
  assert.equal(avatarSpec('Google Chrome').initials, 'GC');
  assert.equal(avatarSpec('Discord.exe').initials, 'DI');
  assert.equal(avatarSpec('Редактор Фото').initials, 'РФ');
  assert.equal(avatarSpec('  ＡＢ ').initials, 'AB');
  assert.equal(avatarSpec('🫧').initials, '?');
  assert.equal(avatarSpec('ßeta').initials, 'SS');
  assert.deepEqual(avatarSpec('Discord'), avatarSpec('Discord.exe'));
});

test('duplicate basenames get stable local ordinals, not an identifier in SVG', () => {
  const a = 'C:\\Fixture\\A\\Same.exe', b = 'C:/Fixture/B/same.EXE';
  const app = path => ({ path });
  const first = duplicateAvatarVariants([{apps:[app(b),app(a),app('Unique.exe')]}, {apps:[app(a.toUpperCase())]}]);
  const second = duplicateAvatarVariants([{apps:[app(a),app(b)]}]);
  assert.equal(first(a), second(a));
  assert.equal(first(b), second(b));
  assert.equal(first(a), first(a.toUpperCase()));
  assert.notEqual(first(a), first(b));
  assert.equal(first('Unique.exe'), undefined);
  assert.notEqual(avatarSpec('Demo',first(a)).variant, avatarSpec('Demo',first(b)).variant);
  assert.equal(duplicateAvatarVariants([{apps:[app(a),app(a.toUpperCase())]}])(a), undefined);
});

test('only fixed SVG nodes and bounded text, even with HTML-like app names', () => {
  const prior = globalThis.document;
  const fake = tag => ({ tag, attrs: {}, children: [], setAttribute(k,v) {this.attrs[k]=v;}, append(...children) {this.children.push(...children);} });
  globalThis.document = { createElementNS(ns,tag) {assert.equal(ns, 'http://www.w3.org/2000/svg'); return fake(tag);} };
  try {
    const node = appAvatar('<svg onload="alert(1)"><image href="https://invalid.example">', 0);
    assert.equal(node.tag,'svg');
    assert.equal(node.attrs['aria-hidden'],'true');
    assert.equal(node.attrs.focusable,'false');
    assert.deepEqual(node.children.map(x=>x.tag), ['rect','path','text']);
    assert.match(node.children[2].textContent,/^[\p{L}\p{N}?]{1,2}$/u);
    assert.doesNotMatch(JSON.stringify(node), /onload|https:\/\/|<svg|href/);
    assert.equal(avatarSpec('A'.repeat(10000),Infinity).initials.length,2);
  } finally { globalThis.document = prior; }
});
