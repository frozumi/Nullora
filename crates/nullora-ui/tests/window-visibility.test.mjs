import test from 'node:test';
import assert from 'node:assert/strict';

// A captured native response can resolve after the user has hidden the HWND;
// model that exact ordering while document.hidden deliberately remains false.
const doc=new EventTarget();doc.hidden=false;doc.documentElement={dataset:{}};
globalThis.document=doc;
globalThis.matchMedia=()=>({matches:false});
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
