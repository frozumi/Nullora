import assert from 'node:assert/strict';
import { test } from 'node:test';
import { __dictionaries } from '../ui/js/i18n.js';

const {ru,en} = __dictionaries();
const prefix = 'about.updates.';
const statuses = ['idle','checking','current','available','ahead','unpublished','unconfigured',
  'unreachable','rate_limited','invalid','busy','error'];
const keys = ['title','lead','action','go','installed','latest','never','lastChecked','source','unknown',
  'checking','unconfigured','unpublished','current','available','unavailable','error','open','ahead',
  'unreachable','rate_limited','busy','invalid','notesTitle','notesEmpty','notesTruncated','published',
  'manual','verification','openError', ...statuses.map(s => 'badges.'+s)];

test('update center dynamic status and badge keys have complete RU/EN copy', () => {
  for (const suffix of keys) {
    for (const dict of [ru,en]) {
      assert.ok(dict[prefix+suffix]?.trim(), prefix+suffix);
    }
  }
  for (const dict of [ru,en]) {
    for (const suffix of ['available','current','ahead']) {
      assert.ok(dict[prefix+suffix].includes('{version}'));
    }
    for (const suffix of ['published','lastChecked']) {
      assert.ok(dict[prefix+suffix].includes('{when}'));
    }
  }
});

test('release metadata, manual download and unsigned status remain distinct', () => {
  assert.match(ru[prefix+'verification'], /не доказывает безопасность/);
  assert.match(ru[prefix+'verification'], /неподписанный файл/);
  assert.match(en[prefix+'verification'], /does not establish safety/);
  assert.match(en[prefix+'verification'], /unsigned file/);
  assert.match(ru[prefix+'manual'], /вручную/);
  assert.match(en[prefix+'manual'], /manual/);
  assert.match(ru[prefix+'ahead'], /новее опубликованного/);
  assert.match(en[prefix+'ahead'], /newer than the published/);
  assert.match(ru[prefix+'unreachable'], /GitHub/);
  assert.match(en[prefix+'unreachable'], /GitHub/);
});
