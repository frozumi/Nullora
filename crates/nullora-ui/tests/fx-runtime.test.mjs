import assert from 'node:assert/strict';
import { test } from 'node:test';

// Exercise the actual fx.js runtime, not the pure policy in isolation. All
// visibility, reduced-motion, battery, clock and frame inputs are synthetic.
let fixture=0;
async function boot({reduced=false,battery=null,memory=8,cores=8,mode='max'}={}) {
  const query=new EventTarget(); query.matches=reduced;
  const doc=new EventTarget(); doc.hidden=false;doc.documentElement={dataset:{}};
  const queue=new Map();let sequence=0,now=100;
  Object.defineProperty(globalThis,'document',{value:doc,configurable:true,writable:true});
  Object.defineProperty(globalThis,'window',{value:{},configurable:true,writable:true});
  Object.defineProperty(globalThis,'navigator',{value:{deviceMemory:memory,hardwareConcurrency:cores,...(battery?{getBattery:async()=>battery}:{})},configurable:true});
  Object.defineProperty(globalThis,'performance',{value:{now:()=>now},configurable:true});
  globalThis.matchMedia=()=>query;
  globalThis.requestAnimationFrame=cb=>{const id=++sequence;queue.set(id,cb);return id;};
  globalThis.cancelAnimationFrame=id=>queue.delete(id);
  const {fx,allowsMotion}=await import('../ui/js/fx.js?fixture='+ ++fixture);
  fx.init(mode);
  await Promise.resolve();await Promise.resolve();
  return {fx,allowsMotion,doc,query,queue,step(ms){now+=ms;const q=[...queue];queue.clear();for(const [,cb]of q)cb(now);}};
}

test('manual maximum and forced preview cannot override OS reduced motion',async()=>{
  const h=await boot({reduced:true});
  assert.equal(h.fx.snapshot().requestedTier,3);assert.equal(h.fx.tier(),0);assert.equal(h.fx.reason(),'reduceMotion');
  assert.equal(h.fx.previewTier(3),0);assert.equal(h.allowsMotion(),false);assert.equal(h.queue.size,0);
  h.fx.setMode('max');assert.equal(h.fx.tier(),0);assert.equal(h.queue.size,0);
  h.query.matches=false;h.query.dispatchEvent(new Event('change'));assert.equal(h.fx.tier(),3);
  h.query.matches=true;h.query.dispatchEvent(new Event('change'));assert.equal(h.fx.previewTier(3),0);assert.equal(h.queue.size,0);
});

test('hidden or static window stops the runtime frame source and forced preview',async()=>{
  const h=await boot();assert.equal(h.queue.size,1);
  h.doc.hidden=true;h.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(h.fx.active(),false);assert.equal(h.fx.tier(),0);assert.equal(h.fx.previewTier(3),0);assert.equal(h.queue.size,0);
  h.doc.hidden=false;h.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(h.fx.active(),true);assert.equal(h.fx.tier(),3);assert.equal(h.queue.size,1);
  h.fx.setMode('static');assert.equal(h.fx.tier(),0);assert.equal(h.queue.size,0);
  // Explicit preview may request higher legacy tier, but uses the same safety cap.
  assert.equal(h.fx.previewTier(3),3);
});

test('battery and small device caps apply to manual max and the preview',async()=>{
  const battery=new EventTarget();battery.charging=false;battery.level=.15;
  const h=await boot({battery});assert.equal(h.fx.tier(),1);assert.equal(h.fx.previewTier(3),1);assert.equal(h.fx.reason(),'batteryLow');
  battery.charging=true;battery.dispatchEvent(new Event('chargingchange'));assert.equal(h.fx.tier(),3);
  const small=await boot({memory:2,cores:2});assert.equal(small.fx.tier(),1);assert.equal(small.fx.previewTier(3),1);
});

test('manual max reuses one sampler and adapts to sustained low frame rate',async()=>{
  const h=await boot();
  for(let i=0;i<180;i++){h.step(50);assert.ok(h.queue.size<=1,'duplicate rAF sampler');}
  assert.ok(h.fx.tier()<3,'manual mode must not bypass sustained load ceiling');
  assert.ok(h.fx.previewTier(3)<3,'preview respects measured fallback');
  h.fx.setMode('static');assert.equal(h.queue.size,0);
});


test('hard live gate wins even before a delayed reduced-motion event arrives',async()=>{
  const h=await boot();assert.equal(h.fx.tier(),3);assert.equal(h.queue.size,1);
  h.query.matches=true; // Deliberately do not dispatch the change event.
  assert.equal(h.fx.tier(),0);assert.equal(h.fx.snapshot().tier,0);assert.equal(h.fx.ceiling(),0);
  assert.equal(h.fx.reason(),'reduceMotion');assert.equal(h.fx.previewTier(3),0);assert.equal(h.allowsMotion(),false);
  h.step(16);assert.equal(h.queue.size,0);assert.equal(h.doc.documentElement.dataset.fx,'static');
  h.query.dispatchEvent(new Event('change'));assert.equal(h.queue.size,0);
  h.query.matches=false;h.query.dispatchEvent(new Event('change'));assert.equal(h.fx.tier(),3);assert.equal(h.queue.size,1);
});
