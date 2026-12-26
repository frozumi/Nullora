import test from 'node:test';
import assert from 'node:assert/strict';
import { unconfirmedBlockKey as note } from '../ui/js/home-feedback.js';

test('an alarm describes enforced blocks only with matching real Windows rule evidence', () => {
  const rules={set:'lockdown',verified:true,filters:4};
  for (const id of ['down','lockdown']) {
    assert.equal(note(id,{state:'DOWN',dryRun:false,rules}),null);
    for(const bad of [null,{rules},{dryRun:false,rules:{...rules,filters:0}},{dryRun:false,rules:{...rules,verified:false}},{dryRun:false,lastFailure:'error',rules}])
      assert.equal(note(id,bad),'home.brief.rulesUnknown');
    assert.equal(note(id,{dryRun:true,rules}),'home.brief.dry');
  }
  assert.equal(note('lockdown',{dryRun:false,rules:{...rules,set:'normal'}}),'home.brief.rulesUnknown');
  assert.equal(note('partial',null),null);
});
