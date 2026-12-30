import test from 'node:test';
import assert from 'node:assert/strict';
import {createCaptionDeparture,CAPTION_EXIT_MS} from '../ui/js/caption-departure.js';
function setup(drawOverride){
  const tasks=new Map();let now=0,clean=0,dispatch=0,installed=false,eligible=true;
  const unit=createCaptionDeparture({eligible:()=>eligible,draw:drawOverride??(ms=>{
    assert.ok(installed&&ms===270);return ()=>{clean++;};
  }),now:()=>now,clock:{setTimeout(f,ms){installed=true;const key=tasks.size+1;tasks.set(key,{f,ms});return key;},clearTimeout(key){tasks.delete(key);}}});
  return {unit,tasks,get count(){return dispatch;},get clean(){return clean;},go(){unit.request(()=>{dispatch++;});},
    tick(ms){now+=ms;for(const [,v] of [...tasks])if(v.ms<=ms)v.f();},deny(){eligible=false;unit.sync();}};
}
test('caption close dispatches once at 270ms independent of animation completion',()=>{
 const f=setup();f.go();assert.equal(f.count,0);assert.equal(f.tasks.size,1);assert.equal(f.unit.waiting,true);f.tick(CAPTION_EXIT_MS);assert.equal(f.count,1);assert.equal(f.clean,1);
 f.go();assert.equal(f.count,1);assert.equal(f.tasks.size,0);f.tick(200);f.go();assert.equal(f.unit.waiting,true);
});
test('fast second activation flushes once and removes every timer and ornament',()=>{
 const f=setup();f.go();f.go();f.go();assert.equal(f.count,1);assert.equal(f.clean,1);assert.equal(f.tasks.size,0);f.tick(1000);assert.equal(f.count,1);
});
test('unsafe/reduced configuration bypasses; unsafe transition completes without wait',()=>{
 const f=setup();f.go();f.deny();assert.equal(f.count,1);assert.equal(f.clean,1);
 const g=setup();g.deny();g.go();assert.equal(g.count,1);assert.equal(g.tasks.size,0);
});
test('newer input cancels pending close and leaves the critical command to its own handler',()=>{
 const f=setup();f.go();f.unit.cancel();assert.equal(f.count,0);assert.equal(f.tasks.size,0);assert.equal(f.clean,1);f.tick(1000);assert.equal(f.count,0);
});
test('missing WAAPI or graphics failure can never trap the window',()=>{
 for(const bad of [()=>null,()=>{throw Error('renderer off');}]){const f=setup(bad);f.go();assert.equal(f.count,1);assert.equal(f.tasks.size,0);}
});
