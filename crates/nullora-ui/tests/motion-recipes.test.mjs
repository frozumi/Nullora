import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOTION_RECIPES, MOTION_DIRECTIONS, MOTION_FINISHES, motionCatalogSize, recipeFor } from '../ui/js/motion-recipes.js';
import { MOTION_FAMILIES, MOTION_STYLES, MOTION_INTENSITIES } from '../ui/js/motion-policy.js';

test('77 named recipes, six real families, eight visibly distinct shapes and trajectories per recipe', () => {
  assert.equal(new Set(MOTION_RECIPES.map(r=>r.id)).size, MOTION_RECIPES.length);
  assert.equal(MOTION_RECIPES.length, 77);
  assert.deepEqual(new Set(MOTION_RECIPES.map(r=>r.family)), new Set(MOTION_FAMILIES));
  for (const recipe of MOTION_RECIPES) {
    const variants=MOTION_STYLES.map(style=>recipeFor(recipe.id,{style,intensity:'showcase'}));
    assert.equal(new Set(variants.map(v=>v.shape)).size, MOTION_STYLES.length,recipe.id);
    assert.equal(new Set(variants.map(v=>JSON.stringify(v.frames))).size,MOTION_STYLES.length,recipe.id);
    for (const style of MOTION_STYLES) {
      const levels=MOTION_INTENSITIES.map(intensity=>recipeFor(recipe.id,{style,intensity}));
      assert.equal(new Set(levels.map(v=>JSON.stringify(v.frames))).size,3,`${recipe.id}/${style}`);
      assert.ok(levels[0].options.duration<levels[1].options.duration && levels[1].options.duration<levels[2].options.duration,recipe.id);
    }
  }
});

test('all 1848 recipe/style/intensity selections are finite composite keyframes with bounded times',()=>{
  const caps={subtle:180,expressive:340,showcase:520};
  let count=0;
  for(const recipe of MOTION_RECIPES)for(const style of MOTION_STYLES)for(const intensity of MOTION_INTENSITIES){
    const v=recipeFor(recipe.id,{style,intensity});
    assert.ok(v.options.duration>=75&&v.options.duration<=caps[intensity],recipe.id);
    assert.equal(v.options.iterations,1);assert.equal(v.options.fill,'none');
    assert.equal(v.frames[0].offset,0);assert.equal(v.frames.at(-1).offset,1);assert.equal(v.frames.at(-1).opacity,0);
    for(const [i,frame] of v.frames.entries()){
      assert.deepEqual(Object.keys(frame).sort(),['offset','opacity','transform']);
      assert.ok(frame.opacity>=0&&frame.opacity<=1&&Number.isFinite(frame.opacity));
      assert.ok(i===0||frame.offset>v.frames[i-1].offset);
      assert.match(frame.transform,/^translate3d\([-\d.]+px,[-\d.]+px,0\) rotate\([-\d.]+deg\) skewX\([-\d.]+deg\) scale\([-\d.]+,[-\d.]+\)$/);
      assert.doesNotMatch(frame.transform,/NaN|Infinity|filter|blur/);
    }
    count++;
  }
  assert.equal(count,1848);
});

test('directions are real geometry changes; unknown/prototype identifiers cannot select a recipe',()=>{
  for(const style of MOTION_STYLES){
    const config={style,intensity:'showcase'};
    assert.notDeepEqual(recipeFor('route-enter',config,{direction:1}).frames,recipeFor('route-enter',config,{direction:-1}).frames,style);
  }
  for(const id of ['unknown','__proto__','constructor'])assert.equal(recipeFor(id,{style:'fluid',intensity:'subtle'}),null);
  for(const style of ['unknown','__proto__','constructor'])assert.equal(recipeFor('route-enter',{style,intensity:'subtle'}),null);
  assert.equal(recipeFor('route-enter',{style:'fluid',intensity:'__proto__'}),null);
});

test('gallery paths produce three real trajectories for every cue/style/strength, and only two supported finishes',()=>{
  let count=0;
  for(const r of MOTION_RECIPES)for(const style of MOTION_STYLES)for(const intensity of MOTION_INTENSITIES){
    const trajectories=new Set();
    for(const direction of MOTION_DIRECTIONS) {
      const result=recipeFor(r.id,{style,intensity},{direction});
      trajectories.add(JSON.stringify([result.axis,result.frames]));
      for(const finish of MOTION_FINISHES){assert.equal(recipeFor(r.id,{style,intensity},{direction,finish}).finish,finish);count++;}
    }
    assert.equal(trajectories.size,3,r.id+'/'+style+'/'+intensity);
    assert.equal(recipeFor(r.id,{style,intensity},{finish:'private'}),null);
  }
  assert.deepEqual(motionCatalogSize(),{recipes:77,motions:354816,effects:709632});assert.equal(count,11088);
});
