import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { appAvatar, appAvatarAsset, duplicateAppBasenames } from '../ui/js/app-avatar.js';

test('real local SVG chosen by exact executable basename, not user-controlled URLs', () => {
  assert.equal(appAvatarAsset('Discord','C:\\Fixture\\DISCORD.EXE'),'discord-icon.svg');
  assert.equal(appAvatarAsset('Chrome','C:/Fixture/chrome.exe'),'chrome.svg');
  assert.equal(appAvatarAsset('Telegram Desktop','telegram.exe'),'telegram.svg');
  assert.equal(appAvatarAsset('Visual Studio Code','Code.exe'),'visual-studio-code.svg');
  assert.equal(appAvatarAsset('Firefox','firefox.exe'),'firefox.svg');
  assert.equal(appAvatarAsset('  Telegram Desktop  ',''),'telegram.svg');
  for (const path of ['NotDiscord.exe','discord.exe.bak','evil.exe','chrome.exe:evil','<svg onload="x">','javascript:alert(1)']) {
    assert.equal(appAvatarAsset('Discord',path),null);
  }
  assert.equal(appAvatarAsset('Not Telegram Desktop',null),null);
  assert.equal(appAvatarAsset('🫧','Emoji.exe'),null);
});

test('duplicate basenames remain exact, distinct path rows, not identifiers in SVG', () => {
  const a = 'C:\\Fixture\\A\\Same.exe', b = 'C:/Fixture/B/same.EXE';
  const app = path => ({ path });
  const first = duplicateAppBasenames([{apps:[app(b),app(a),app('Unique.exe')]}, {apps:[app(a.toUpperCase())]}]);
  const second = duplicateAppBasenames([{apps:[app(a),app(b)]}]);
  assert.equal(first(a), second(a));
  assert.equal(first(b), second(b));
  assert.equal(first(a), first(a.toUpperCase()));
  assert.equal(first(a),true);
  assert.equal(first(b),true);
  assert.equal(first('Unique.exe'),false);
  assert.equal(duplicateAppBasenames([{apps:[app(a),app(a.toUpperCase())]}])(a),false);
});

test('only fixed local asset or generic window glyph; no user-controlled SVG or initials', () => {
  const prior = globalThis.document;
  const fake = tag => ({ tag, attrs: {}, children: [], events: {}, setAttribute(k,v) {this.attrs[k]=v;}, append(...children) {this.children.push(...children);}, replaceChildren(...children) {this.children=children;}, addEventListener(event,fn){this.events[event]=fn;} });
  globalThis.document = { createElement:fake, createElementNS(ns,tag) {assert.equal(ns, 'http://www.w3.org/2000/svg'); return fake(tag);} };
  try {
    const node = appAvatar('<svg onload="alert(1)"><image href="https://invalid.example">','Unknown.exe');
    assert.equal(node.tag,'span');
    assert.equal(node.attrs['aria-hidden'],'true');
    assert.deepEqual(node.children[0].children.map(x=>x.tag), ['rect','path']);
    assert.doesNotMatch(JSON.stringify(node), /onload|https:\/\/|<svg|href/);
    const known=appAvatar('Display name','C:\\Demo\\Discord.exe');
    const img=known.children[0];
    assert.equal(img.tag,'img');assert.equal(img.src,'app-icons/discord-icon.svg');assert.equal(img.alt,'');
    assert.doesNotMatch(JSON.stringify(known),/Demo|Discord.exe|Display name/);
    img.events.error();assert.equal(known.children[0].tag,'svg');
  } finally { globalThis.document = prior; }
});

test('all bundled SVGs and the license match the independently reviewed pinned bytes', () => {
  const files = {
    // Public upstream SVG SHA-256, not an API credential.
    'discord-icon.svg':
      '3e33e7256ff99a760707b6c1d9a5f002119d7174e659bbb13af44787cf918122',
    'chrome.svg':'8796690095bdf6bc3e7ceb19197710b2012ea3dce1032343758d18e6ca03a540',
    'telegram.svg':'9744d0980f9276493d459b6dd0aac472687b38f4896ea8c68f42d7d492306575',
    'visual-studio-code.svg':'522c38640dcbe0710c0d208a6b865f831f80a7a9fe962e174056cdfc36c37257',
    'firefox.svg':'43cb695820054741530cac4d227fdb2bf73dae0787b111a2ce8837ebb2537226',
    'LICENSE.txt':'36ffd9dc085d529a7e60e1276d73ae5a030b020313e6c5408593a6ae2af39673',
  };
  for (const [file, hash] of Object.entries(files)) {
    const bytes=readFileSync(new URL('../ui/app-icons/'+file,import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),hash,file);
  }
});


test('legacy and orbit icon lookup only returns fixed bundled SVG URLs, not executable-derived URLs', async () => {
  const {iconUrl}=await import('../ui/js/icons.js');
  assert.equal(await iconUrl(String.raw`C:\Fixture\Chrome.exe`),'app-icons/chrome.svg');
  assert.equal(await iconUrl('Telegram.exe'),'app-icons/telegram.svg');
  assert.equal(await iconUrl('','Visual Studio Code'),'app-icons/visual-studio-code.svg');
  assert.equal(await iconUrl(String.raw`C:\Fixture\Unknown.exe`,'Discord'),null);
  assert.equal(await iconUrl('https://outside.invalid/anything.exe'),null);
});
