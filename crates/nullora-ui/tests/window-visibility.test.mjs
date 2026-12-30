import test from 'node:test';
import assert from 'node:assert/strict';

// A captured native response can resolve after the user has hidden the HWND;
// model that exact ordering while document.hidden deliberately remains false.
const doc=new EventTarget();doc.hidden=false;doc.documentElement={dataset:{}};
globalThis.document=doc;
const reduce=new EventTarget();reduce.matches=false;
globalThis.matchMedia=()=>reduce;globalThis.window={};
globalThis.requestAnimationFrame=()=>1;
globalThis.cancelAnimationFrame=()=>{};
const {fx}=await import('../ui/js/fx.js');

test('native OS hide invalidates a captured positive restore reply; only a fresh native observation wakes',async()=>{
  let release,read=0;const changes=[];
  const off=fx.on(what=>{if(what==='visibility')changes.push(fx.active());});
  const win={isVisible:()=>{if(++read===1)return new Promise(r=>{release=r;});return Promise.resolve(true);},
    isMinimized:async()=>false};
  const pending=fx.refreshWindow(win);
  fx.dismissWindow();assert.equal(fx.active(),false);assert.equal(fx.tier(),0);
  release(true);await pending;
  assert.equal(doc.hidden,false);assert.equal(fx.active(),false);
  assert.deepEqual(changes,[false],'old native RPC must not trigger restore decoration or status polls');
  // Failure after OS hide must not treat a still-visible DOM as a visible window.
  await fx.refreshWindow({isVisible:async()=>{throw Error('fixture unavailable');},isMinimized:async()=>false});
  assert.equal(fx.active(),false);assert.deepEqual(changes,[false]);
  await fx.refreshWindow(win);assert.equal(fx.active(),true);assert.deepEqual(changes,[false,true]);off();
});

test('coalesced focus and restore wait for the newest actual visibility sample',async()=>{
  let release,reads=0;
  const win={isVisible:()=>++reads===1?new Promise(r=>{release=r;}):Promise.resolve(false),isMinimized:async()=>false};
  const old=fx.refreshWindow(win),newer=fx.refreshWindow(win);
  release(true);await Promise.all([old,newer]);assert.equal(reads,2);assert.equal(fx.active(),false);
});

test('restoring OS motion cannot strand the tier at zero when a WebView drops the media event',async()=>{
  await fx.refreshWindow({isVisible:async()=>true,isMinimized:async()=>false});
  fx.init('max');assert.ok(fx.tier()>0);
  reduce.matches=true;reduce.dispatchEvent(new Event('change'));
  assert.equal(fx.tier(),0);assert.equal(fx.snapshot().ceiling,0);
  reduce.matches=false; // no change delivery from this synthetic stopped WebView.
  const snapshot=fx.snapshot();assert.ok(snapshot.tier>0);assert.ok(snapshot.ceiling>0);
  assert.equal(snapshot.reducedMotion,false);
});
