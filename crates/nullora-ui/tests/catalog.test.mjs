import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exeNames, matchPresets, slug, swapLayout } from '../ui/js/catalog.js';

test('russian names, slang and the wrong keyboard layout find presets', () => {
  assert.equal(matchPresets('дискорд')[0].id, 'discord');
  assert.equal(matchPresets('телега')[0].id, 'telegram');
  assert.equal(swapLayout('вшысщкв'), 'discord');
  assert.equal(matchPresets('вшысщкв')[0].id, 'discord');
  assert.ok(matchPresets('ютуб').every((p) => p.group === 'web'));
  assert.deepEqual(matchPresets('x'), []);
});

test('exe names are pulled out of a free-form AI answer', () => {
  const text = String.raw`Discord использует Discord.exe и Update.exe, путь C:\Users\me\AppData\Local\Discord\app-1.0\Discord.exe; ещё "crashpad_handler.exe".`;
  assert.deepEqual(exeNames(text), ['Discord.exe', 'Update.exe', 'crashpad_handler.exe']);
  assert.deepEqual(exeNames('нет файлов'), []);
});

test('bubble ids are transliterated and unique', () => {
  assert.equal(slug('Мой пузырь', []), 'moy-puzyr');
  assert.equal(slug('Discord', ['discord']), 'discord-2');
  assert.equal(slug('!!!', []), 'bubble');
});
