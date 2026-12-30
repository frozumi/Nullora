import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { MOTION_RECIPES, recipeFor, GLASS_SCENES, MOTION_PACES, MOTION_MARKS } from '../ui/js/motion-recipes.js';

// Reference outputs obtained from the exact prior public source tags:
// 1.13.1 d514c389, Beta1 1b47ed63, Beta2 5d21bb388.
// Hash only the motion-relevant fields (not newly added descriptive metadata).
// For review, see docs/testing/beta4-motion-reference.md.
const BASE_STYLES=['fluid','elastic','orbital','aperture','cinematic'];
const GLASS_STYLES=[...BASE_STYLES,'ripple','ribbon','lens'];
const LEVELS=['subtle','expressive','showcase'];
const project=r=>({
  id:r.id,family:r.family,anchor:r.anchor,kind:r.kind,axis:r.axis,gesture:r.gesture,
  style:r.style,intensity:r.intensity,shape:r.shape,thickness:r.thickness,frames:r.frames,options:r.options,
});

const prior = [
  [32, BASE_STYLES,[1,-1],['edge'],960,'6b396080fcee133799342f684dffdf253b850e85aed8198f942dbff4dff2cba9'],
  [48, GLASS_STYLES,['forward','reverse','across'],['edge','prism'],6912,'464eebc26d68e1f44653477b03bef44742258421aa3f81edbd43e3595e8b010a'],
  [53, GLASS_STYLES,['forward','reverse','across'],['edge','prism'],7632,'a13457d37d5e084b0779c0e2bd886e34601ee74ce04348c63c8ec1ceb4bf8cb5'],
];
for(const [recipes,styles,directions,finishes,n,expected] of prior){
  test('Prior '+recipes+'-recipe standard choreography is byte-exact over '+n+' parameter selections',()=>{
    const hash=createHash('sha256');hash.update('[');
    let count=0;
    for(const {id} of MOTION_RECIPES.slice(0,recipes))for(const style of styles)for(const intensity of LEVELS)
      for(const direction of directions)for(const finish of finishes){
        if(count++)hash.update(',');
        hash.update(JSON.stringify(project(recipeFor(id,{style,intensity},{direction,finish}))));
      }
    hash.update(']');
    assert.equal(count,n);
    assert.equal(hash.digest('hex'),expected);
  });
}

test('Every prior Glass signature retains exact primary and secondary tracks',()=>{
  const ids=['glass-awaken','glass-glide','glass-focus','glass-seal','glass-release'];
  const paces=['ease','spring','drift','snap','float','settling','flow','swell'];
  const marks=['rim','caustic','meniscus','doublet','droplet','tide','lens','prism'];
  assert.ok(ids.every(id=>Object.hasOwn(GLASS_SCENES,id)));
  assert.deepEqual(MOTION_PACES.slice(0,8),paces);
  assert.deepEqual(MOTION_MARKS.slice(0,8),marks);
  const hash=createHash('sha256');
  let count=0;
  for(const id of ids)for(const style of GLASS_STYLES)for(const intensity of LEVELS)
    for(const direction of ['forward','reverse','across'])for(const finish of ['edge','prism'])
    for(const pace of paces)for(const mark of marks)for(const cinematic of [true,false]){
      const r=recipeFor(id,{style,intensity},{direction,finish,pace,mark,cinematic});
      hash.update(JSON.stringify({...project(r),ornament:r.ornament})+'\n');count++;
    }
  assert.equal(count,92160);
  assert.equal(hash.digest('hex'),'a0a8b4b8a487b70b6f60db72f7eb5a8e870ca28398aa5661c61ea9f5f46dded0');
});
