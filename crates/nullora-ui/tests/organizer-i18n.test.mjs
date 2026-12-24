import test from 'node:test';
import assert from 'node:assert/strict';
import { RU2, EN2 } from '../ui/js/strings.js';

// Dynamic state and outcome keys do not appear in the literal-key scanner.
test('Organizer decisions, configured bindings, observations, and transaction outcomes are localized',()=>{
  const keys=[
    ...['copied','moved','skipped','skippedCount','kept','keepDuplicate','enabled','disabled','auto','pinned','stale','limit','size','pinConflict','reserved','reservedPossible','invalid','newNameInvalid','sourceEmpty','bindingChanged','scopeChange','whole','pending','unknown','notApplied','applied','busy','offline','kindEnv','kindUnknown'].map(k=>`org.${k}`),
    ...['auto','pinned','unknown'].map(k=>`binding.config.${k}`),
    ...['tunnel','reported','waiting','notReported','unknown','disabled','whole','test'].map(k=>`binding.observed.${k}`),
    ...['disabled','whole','offline','busy','stale'].map(k=>`binding.readonly.${k}`),
    ...['idle','loading','empty','results','partial','error','truncated'].map(k=>`binding.scan.${k}`),
    ...['applied','pending','cancelled','stale','busy','offline','unknown','notApplied','candidateChanged','readonly'].map(k=>`binding.outcome.${k}`),
    ...['reservedWarning','size','candidate'].map(k=>`binding.${k}`),
  ];
  for(const key of keys){
    assert.ok(RU2[key],`Missing Russian ${key}`);
    assert.ok(EN2[key],`Missing English ${key}`);
  }
  assert.notEqual(RU2['binding.config.auto'],RU2['binding.observed.tunnel']);
  assert.notEqual(EN2['binding.config.auto'],EN2['binding.observed.tunnel']);
  assert.notEqual(EN2['binding.scan.empty'],EN2['binding.scan.error']);
  assert.match(EN2['binding.outcome.pending'],/pending/i);
  assert.match(EN2['org.skipped'],/source kept/i);
  assert.match(EN2['org.noPeerCopy'],/Disabled and Auto/i);
});
