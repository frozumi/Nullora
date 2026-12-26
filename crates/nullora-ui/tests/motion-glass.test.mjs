import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {MOTION_RECIPES,MOTION_DIRECTIONS,MOTION_FINISHES,MOTION_PACES,MOTION_MARKS,GLASS_SCENES,motionCatalogSize,recipeFor} from '../ui/js/motion-recipes.js';
import {MOTION_STYLES,MOTION_INTENSITIES} from '../ui/js/motion-policy.js';
test('full gallery counts are reachable, paced output and optical geometry genuinely differ per base selection',()=>{
  let n=0,fx=0;
  const css=fs.readFileSync(new URL('../ui/css/motion-lab.css',import.meta.url),'utf8');
  const motifs=MOTION_MARKS.map(mark=>css.match(new RegExp('\\[data-mark="'+mark+'"\\] \\{([^}]+)\\}'))?.[1]);
  assert.ok(motifs.every(Boolean));
  assert.equal(new Set(motifs).size,8);
  for(const r of MOTION_RECIPES)for(const style of MOTION_STYLES)for(const intensity of MOTION_INTENSITIES)for(const direction of MOTION_DIRECTIONS){
    const variants=new Set();
    for(const pace of MOTION_PACES)for(const mark of MOTION_MARKS){
      const props={pace,mark,direction,finish:'edge'};
      const v=recipeFor(r.id,{style,intensity},props);
      assert.ok(v);
      assert.equal(v.ornament.primary.mark,mark);
      const frames=v.ornament.primary.frames;assert.equal(frames.at(-1).opacity,0);
      assert.equal(frames[0].offset,0);assert.equal(frames.at(-1).offset,1);
      assert.ok(frames.slice(1).every((frame,i)=>frame.offset>frames[i].offset));
      // Fingerprint actual rendered geometry and WAAPI frames, no preset names.
      variants.add(JSON.stringify([v.frames,motifs[MOTION_MARKS.indexOf(mark)],frames]));
      const alternate=recipeFor(r.id,{style,intensity},{...props,finish:'prism'});
      assert.equal(alternate.finish,'prism');assert.deepEqual(alternate.frames,v.frames);
      n++;fx+=2;
    }
    assert.equal(variants.size,64,r.id+'/'+style+'/'+intensity+'/'+direction);
  }
  assert.deepEqual(motionCatalogSize(),{recipes:53,motions:n,effects:fx});
  assert.equal(n,244224);assert.equal(fx,488448);
});
test('five signature scenes use their own layered composition and long duration; no other event receives a long duration',()=>{
  const traces=new Set();
  for(const r of MOTION_RECIPES){
    const cinematic=recipeFor(r.id,{style:'cinematic',intensity:'showcase'},{cinematic:true});
    const signature=Object.hasOwn(GLASS_SCENES,r.id);
    if(signature){
      assert.ok(cinematic.options.duration>=1200&&cinematic.options.duration<=3600);
      assert.ok(cinematic.ornament.primary&&cinematic.ornament.counter);
      traces.add(JSON.stringify([cinematic.ornament.primary,cinematic.ornament.counter]));
    }else assert.ok(cinematic.options.duration<=520);
  }
  assert.equal(traces.size,5);
  const f={style:'fluid',intensity:'showcase'};
  assert.equal(recipeFor('glass-awaken',f,{pace:'unknown'}),null);
  assert.equal(recipeFor('glass-awaken',f,{mark:'__proto__'}),null);
  assert.equal(recipeFor('glass-awaken',f,{direction:'unknown'}),null);
});
