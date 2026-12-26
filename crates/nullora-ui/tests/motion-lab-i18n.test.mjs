import test from 'node:test';
import assert from 'node:assert/strict';
import { RU2, EN2 } from '../ui/js/strings.js';
import {
  MOTION_FAMILIES, MOTION_STYLES, MOTION_INTENSITIES, MOTION_PACKS,
  MOTION_REASONS, MOTION_COMBINATIONS,
} from '../ui/js/motion-policy.js';
import { glassText } from '../ui/js/motion-glass-i18n.js';
import { MOTION_RECIPES, GLASS_SCENES, MOTION_PACES, MOTION_MARKS, recipeFor } from '../ui/js/motion-recipes.js';

test('every real catalog entry has a localized label and real configurable family/style/intensity', () => {
  const keys=[
    ...['general','appearance','motion','access','apps','connection','security','service','notify','privacy','logging','diag','emergency','backup','reset'].map(x=>`set.compact.${x}`),    ...MOTION_FAMILIES.map(x=>`motionLab.family.${x}`),
    ...MOTION_STYLES.map(x=>`motionLab.style.${x}`),
    ...MOTION_INTENSITIES.map(x=>`motionLab.intensity.${x}`),
    ...Object.keys(MOTION_PACKS).flatMap(x=>[`motionLab.pack.${x}`,`motionLab.packHint.${x}`]),
    ...MOTION_REASONS.map(x=>`motionLab.reason.${x}`),
    ...MOTION_RECIPES.filter(x=>!Object.hasOwn(GLASS_SCENES,x.id)).map(x=>`motionLab.recipe.${x.id}`),
  ];
  for (const key of keys) {
    assert.ok(RU2[key],`Missing Russian label ${key}`);
    assert.ok(EN2[key],`Missing English label ${key}`);
  }
  assert.equal(MOTION_COMBINATIONS,
    MOTION_FAMILIES.reduce(total=>total*MOTION_STYLES.length*MOTION_INTENSITIES.length,1));
  assert.equal(new Set(MOTION_RECIPES.map(r=>r.id)).size,MOTION_RECIPES.length);
  for(const family of MOTION_FAMILIES){
    assert.ok(MOTION_RECIPES.some(r=>r.family===family),`No gallery recipe for ${family}`);
    for(const recipe of MOTION_RECIPES.filter(r=>r.family===family))
      for(const style of MOTION_STYLES)
        for(const intensity of MOTION_INTENSITIES)
          assert.ok(recipeFor(recipe.id,{style,intensity}),`No recipe for ${recipe.id}/${style}/${intensity}`);
  }
});

test('each new scene, rhythm, optical reflection and opt-in label has localized text',()=>{
  for(const lang of ['en','ru'])for(const key of [...Object.keys(GLASS_SCENES).map(id=>'recipe.'+id),...MOTION_PACES.map(id=>'pace.'+id),...MOTION_MARKS.map(id=>'mark.'+id),'cinematic','cinematicHint','pace','mark','long','longHint','count'])assert.ok(glassText(key,lang),lang+'/'+key);
});
