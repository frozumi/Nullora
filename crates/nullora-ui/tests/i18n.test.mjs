import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'ui', 'js');
const SKIP = new Set(['faq-data.js', 'catalog.js']);

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? files(full) : full.endsWith('.js') ? [full] : [];
  });
}

async function dictionaries() {
  const mod = await import('../ui/js/i18n.js');
  return mod.__dictionaries();
}

function usedKeys() {
  const keys = new Map();
  for (const file of files(root)) {
    const name = file.split(/[\\/]/).pop();
    if (SKIP.has(name) || name === 'i18n.js' || name === 'strings.js') continue;
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/\bt\(\s*'([\w.-]+)'/g)) keys.set(m[1], name);
  }
  return keys;
}

test('every literal key used by the UI exists in the Russian dictionary', async () => {
  const { ru } = await dictionaries();
  const missing = [...usedKeys()].filter(([key]) => !(key in ru)).map(([key, file]) => `${key} (${file})`);
  assert.deepEqual(missing, []);
});

test('every Russian key has an English text (the language chooser offers both)', async () => {
  const { ru, en } = await dictionaries();
  const missing = Object.keys(ru).filter((key) => !(key in en));
  assert.deepEqual(missing, []);
});

test('placeholders match between languages', async () => {
  const { ru, en } = await dictionaries();
  const names = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  const bad = Object.keys(ru).filter((k) => k in en && names(ru[k]) !== names(en[k]));
  assert.deepEqual(bad, []);
});

test('all reorderable dock labels exist in both languages', async () => {
  const dict = await dictionaries();
  for (const route of ['home','bubbles','connections','check','history','privacy','safety','settings','help','about']) {
    for (const lang of ['ru','en']) assert.ok(dict[lang][`nav.${route}`]?.trim(), `${lang}: ${route}`);
  }
});
