import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { RU2, EN2 } from '../ui/js/strings.js';
import { TYPOGRAPHY_ROLES, TYPOGRAPHY_SCALES, fontWeights } from '../ui/js/typography-policy.js';

test('Typography catalog roles, states and mode labels are localized and selectable weights are real', async()=>{
  const catalog=JSON.parse(await readFile(new URL('../ui/fonts/catalog.json',import.meta.url),'utf8'));
  const keys=[
    ...TYPOGRAPHY_ROLES.flatMap(role=>[`typography.role.${role}`,`typography.roleHint.${role}`]),
    ...['legacy','system','bundled','optional'].map(mode=>`typography.mode.${mode}`),
    ...['ready','missing','corrupt','cacheError','cacheLimit','invalid','busy','unreachable','timeout','httpError','tooLarge','sizeMismatch','hashMismatch','format','unsupported','loadError','error','loading','unavailable','system','legacy','available','cached','downloading'].map(state=>`typography.status.${state}`),
  ];
  for(const key of keys){
    assert.ok(RU2[key],`Missing Russian ${key}`);
    assert.ok(EN2[key],`Missing English ${key}`);
  }
  assert.equal(new Set(catalog.fonts.map(f=>f.id)).size,catalog.fonts.length);
  assert.deepEqual(TYPOGRAPHY_SCALES,[100,105,110,115,120]);
  for(const entry of catalog.fonts){
    for(const role of entry.roles){
      const weights=fontWeights(entry,role);
      assert.ok(weights.length,`No supported weight for ${entry.id}/${role}`);
      if(entry.mode==='system')assert.deepEqual(weights,[null]);
      else assert.ok(weights.every(w=>Number.isFinite(w)&&w>=entry.weightMin&&w<=entry.weightMax));
    }
  }
});
