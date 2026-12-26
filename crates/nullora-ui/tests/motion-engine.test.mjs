import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultMotionLab, MOTION_FAMILIES } from '../ui/js/motion-policy.js';

// fx.js reads these browser globals at module evaluation. Leave window absent so
// the browser singleton is not created; the tests use an injected isolated clock.
globalThis.document={hidden:false};
globalThis.matchMedia=()=>({matches:false});
const {createMotionEngine,motionGeometry}=await import('../ui/js/motion-lab.js');
delete globalThis.document;delete globalThis.matchMedia;

class FakeElement {
  constructor(doc,rect={left:10,top:15,right:110,bottom:70}){
    this.ownerDocument=doc;this.rect=rect;this.children=[];this.parentElement=null;
    this.attrs={};this.dataset={};this.style={setProperty(k,v){this[k]=v;}};this.critical=false;
  }
  get isConnected(){return this===this.ownerDocument.body||Boolean(this.parentElement?.isConnected);}
  getBoundingClientRect(){return this.rect;}
  setAttribute(k,v){this.attrs[k]=v;}
  closest(selector){return this.critical&&selector.includes('.hold-confirm')?this:null;}
  matches(){return false;}
  append(node){this.children.push(node);node.parentElement=this;}
  remove(){if(this.parentElement){this.parentElement.children=this.parentElement.children.filter(n=>n!==this);this.parentElement=null;}}
  animate(frames,options){
    let resolve,reject;const finished=new Promise((yes,no)=>{resolve=yes;reject=no;});
    return {frames,options,finished,cancel:()=>reject(new Error('cancelled')),finish:resolve};
  }
}
function fixture(){
  const doc={documentElement:{dataset:{}},addEventListener(){},removeEventListener(){}};
  doc.body=new FakeElement(doc);doc.createElement=()=>new FakeElement(doc);
  const timers=new Map();let sequence=0, sync;
  const eventsByType=new Map();
  const win={innerWidth:380,innerHeight:320,addEventListener(name,fn){eventsByType.set(name,fn);},removeEventListener(name){eventsByType.delete(name);},dispatch(name){eventsByType.get(name)?.();},setTimeout(fn,ms){timers.set(++sequence,{fn,ms});return sequence;},clearTimeout(id){timers.delete(id);}};
  const env={tier:3,ceiling:3,visible:true,reducedMotion:false,supported:true};
  const events=[];
  const engine=createMotionEngine({doc,win,environment:()=>env,observeEnvironment(fn){sync=fn;return ()=>{};}});
  engine.on(event=>events.push(event));
  const host=()=>{const node=new FakeElement(doc);doc.body.append(node);return node;};
  const config=defaultMotionLab();config.enabled=true;
  for(const family of MOTION_FAMILIES)config.families[family]={style:'fluid',intensity:'subtle'};
  return {engine,doc,win,env,sync:()=>sync(),events,timers,host,config};
}
const drain=()=>Promise.resolve().then(()=>Promise.resolve());

test('default off, explicit disabled-draft preview, malformed/critical/hidden/offscreen blocked, cleanup idempotent',async()=>{
  const f=fixture(), target=f.host();
  assert.equal(f.engine.play(target,'route-enter'),null);
  const results=[];
  const stop=f.engine.preview(target,'route-enter',defaultMotionLab(),{onFinish:x=>results.push(x.status)});
  assert.equal(f.engine.snapshot().activeCount,1);
  assert.equal(f.engine.snapshot().enabled,false);
  const root=f.doc.body.children.find(n=>n.className==='motion-lab-overlay');assert.ok(root);
  assert.equal(root.attrs['aria-hidden'],'true');
  stop();await drain();assert.deepEqual(results,['cancelled']);assert.equal(f.timers.size,0);
  assert.ok(!f.doc.body.children.includes(root));
  f.engine.preview(target,'route-enter',{enabled:true},{onFinish:x=>results.push(x.status)});await drain();assert.equal(results.at(-1),'unavailable');
  f.engine.setConfig(f.config);target.critical=true;assert.equal(f.engine.play(target,'button-press'),null);target.critical=false;
  target.rect={left:800,top:800,right:900,bottom:900};assert.equal(f.engine.play(target,'route-enter'),null);
  target.rect={left:10,top:10,right:100,bottom:60};f.env.visible=false;f.sync();assert.equal(f.engine.play(target,'route-enter'),null);
  f.engine.destroy();
});

test('real registry budget is instantaneous; lower tier trims subtle transients, reduced/alarm settle all',async()=>{
  const f=fixture();f.engine.setConfig(f.config);
  const targets=Array.from({length:4},()=>f.host());
  for(let i=0;i<3;i++)assert.ok(f.engine.play(targets[i],'button-press'));
  assert.equal(f.engine.play(targets[3],'button-press'),null);assert.equal(f.engine.snapshot().activeCount,3);
  f.env.tier=1;f.sync();await drain();assert.equal(f.engine.snapshot().activeCount,1);
  assert.equal(f.engine.play(targets[3],'button-press'),null);
  f.env.reducedMotion=true;f.sync();await drain();assert.equal(f.engine.snapshot().activeCount,0);assert.equal(f.timers.size,0);
  f.env.reducedMotion=false;f.env.tier=3;f.sync();assert.ok(f.engine.play(targets[0],'card-enter'));
  f.doc.documentElement.dataset.stateTone='alarm';f.sync();assert.equal(f.engine.snapshot().activeCount,0);
  assert.equal(f.engine.play(targets[1],'button-press'),null);f.engine.destroy();
});

test('scope supersession, natural finish and detached-target reconciliation leave zero visual nodes/timers',async()=>{
  const f=fixture();f.engine.setConfig(f.config);const t=f.host();
  const a=f.engine.play(t,'card-enter',{scope:'page'});assert.ok(a);
  const b=f.engine.play(t,'card-enter',{scope:'page'});assert.ok(b);assert.notEqual(a,b);assert.equal(f.engine.snapshot().activeCount,1);
  b.finish();await drain();assert.equal(f.engine.snapshot().activeCount,0);assert.equal(f.timers.size,0);
  assert.ok(f.events.some(e=>e.type==='finished'&&e.recipeId==='card-enter'));
  assert.ok(f.engine.play(t,'button-press'));t.remove();f.sync();await drain();assert.equal(f.engine.snapshot().activeCount,0);
  assert.equal(f.doc.body.children.length,0);f.engine.destroy();
});

test('decoration geometries stay inside compact and wide clipped targets',()=>{
  for(const kind of ['rail','frame','marker','halo'])for(const anchor of ['start','end','top','bottom','center','frame'])for(const shape of ['silk','tension','orbit','gate','seam'])for(const [w,h] of [[8,8],[28,22],[380,320],[1100,720]]){
    const b=motionGeometry({kind,anchor,shape,span:.66,thickness:2.5},w,h);
    assert.ok(b.left>=0&&b.top>=0&&b.width>0&&b.height>0&&b.left+b.width<=w&&b.top+b.height<=h,[b,w,h]);
  }
});

test('cinematic opt-in is Glass-only, bounded to three nodes, real input cancels, and critical controls stay short',async()=>{
  const f=fixture(),target=f.host();f.doc.documentElement.dataset.lookStyle='classic';
  const config={...f.config,cinematic:true};
  f.engine.setConfig(config);
  const classic=f.engine.play(target,'shell-reveal');assert.ok(classic);assert.ok(classic.options.duration<=180);
  f.engine.cancelAll();
  f.doc.documentElement.dataset.lookStyle='glass';f.sync();
  const a=f.engine.play(target,'shell-reveal');assert.ok(a);assert.ok(a.options.duration>=1200&&a.options.duration<=3600);
  assert.equal(f.engine.snapshot().activeRecipes[0].id,'glass-awaken');
  const plate=f.doc.body.children.find(n=>n.className==='motion-lab-overlay').children[0];
  assert.equal(plate.children.length,3);
  assert.equal(plate.children.filter(n=>n.className==='motion-glass-mark').length,2);
  assert.equal(f.engine.play(target,'button-press'),null,'a secondary automatic cue never competes with cinematic layers');
  f.win.dispatch('pointerdown');await drain();assert.equal(f.engine.snapshot().activeCount,0);assert.equal(f.timers.size,0);
  const press=f.engine.play(target,'button-press');assert.ok(press);assert.ok(press.options.duration<=180);f.engine.cancelAll();
  target.critical=true;assert.equal(f.engine.play(target,'shell-reveal'),null);target.critical=false;
  assert.ok(f.engine.play(target,'route-enter'));f.env.tier=2;f.sync();await drain();
  assert.equal(f.engine.snapshot().activeCount,0);
  const limited=f.engine.play(target,'route-enter');assert.ok(limited);assert.ok(limited.options.duration<=180);
  f.engine.cancelAll();f.env.tier=3;f.sync();assert.ok(f.engine.play(target,'route-enter'));
  f.doc.documentElement.dataset.lookStyle='classic';f.sync();await drain();assert.equal(f.engine.snapshot().activeCount,0);
  f.engine.destroy();
});
test('long gallery replay requires its explicit parameter and remains an inert preview',async()=>{
  const f=fixture(),host=f.host(),cfg=f.config;cfg.enabled=false;
  const result=[];
  const stop=f.engine.preview(host,'glass-focus',cfg,{pace:'swell',mark:'doublet',immersive:true,onFinish:x=>result.push(x.status)});
  const root=f.doc.body.children.find(n=>n.className==='motion-lab-overlay');assert.equal(root.children[0].children.length,3);
  assert.equal(f.engine.snapshot().enabled,false);
  assert.equal(f.engine.snapshot().activeRecipes[0].long,true);
  stop();await drain();assert.deepEqual(result,['cancelled']);
  f.env.reducedMotion=true;f.sync();
  f.engine.preview(host,'glass-awaken',cfg,{immersive:true,onFinish:x=>result.push(x.status)});
  await drain();assert.equal(result.at(-1),'unavailable');assert.equal(f.engine.snapshot().activeCount,0);
  f.engine.destroy();
});
