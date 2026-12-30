import test from 'node:test';
import assert from 'node:assert/strict';
import {ordinaryDeparture,createWindowSurface,ENTRY_MS,CINEMATIC_ENTRY_MS,
  RESTORE_MS,CAPTION_EXIT_MS,CINEMATIC_EXIT_MS} from '../ui/js/window-lifecycle.js';
import {createCaptionDeparture} from '../ui/js/caption-departure.js';

const fresh=(state='SETUP')=>({statusReceivedAt:1000,policyFresh:true,
  policy:{mode:'bubble',bubbles:[{enabled:true,apps:[{path:'Fixture.exe'}]}]},
  status:{mode:'bubble',state,dryRun:false,rules:{set:'off',filters:0}}});
const ordinary=(s,id)=>ordinaryDeparture(s,id,1200,90);
const changed=(s,path,value)=>{
  const copy=structuredClone(s);let at=copy;
  const parts=path.split('.');
  for(const key of parts.slice(0,-1))at=at[key];at[parts.at(-1)]=value;return copy;
};
test('only explicit recently known idle states can take a visual window dismissal interval',()=>{
  const setup=fresh();
  assert.equal(ordinary(setup,'setup'),true);assert.equal(ordinary(setup,'released'),true);
  assert.equal(ordinary(fresh('PAUSED'),'paused'),true);
  for(const state of ['OFF','DOWN']){
    const down=fresh(state);assert.equal(ordinary(down,'down'),false,'armed scope');
    down.policy.bubbles[0].enabled=false;assert.equal(ordinary(down,'down'),true);
    down.policy.mode=down.status.mode='whole';assert.equal(ordinary(down,'down'),false);
  }
  for(const [field,value] of [
    ['offline',true],['forbidden',true],['policyPending',true],['policyFresh',false],
    ['status.busy','recovering'],['status.lastFailure','fixture failure'],
    ['status.canary',{leaked:true}],['status.dryRun',true],['status.rules.filters',1],
    ['status.rules.set','normal'],['statusReceivedAt',null],['statusReceivedAt',NaN],
    ['statusReceivedAt',1300],['policy.mode','whole'],['status.mode','unknown'],
    ['policy.bubbles',null],['status',null],['policy',null],
  ])assert.equal(ordinary(changed(setup,field,value),'setup'),false,field);
  for(const id of ['checking','unknown','lockdown','error','breach','partial','down','active'])
    assert.equal(ordinary(setup,id),false,id);
  assert.equal(ordinaryDeparture(setup,'setup',4001,90),false,'aged service snapshot');
});
test('active and compatibility require a current positive local check; never infer from OK alone',()=>{
  const s=fresh('OK');Object.assign(s.status,{checksEnabled:true,lastCheck:{ok:true,viaTunnel:true,agoS:0},rules:{set:'normal',filters:7,verified:true}});
  for(const id of ['active','compat']){
    assert.equal(ordinary(s,id),true);
    for(const [field,value] of [['status.checksEnabled',false],['status.lastCheck.agoS',90],
      ['status.lastCheck.agoS',-1],['status.lastCheck.viaTunnel',false],['status.lastCheck.ok',false],
      ['status.lastCheck',null],['status.state','SETUP']])
      assert.equal(ordinary(changed(s,field,value),id),false,field);
  }
});
function clock(){
  let now=0,id=0;const jobs=new Map();
  const add=(fn,after)=>{const key=++id;jobs.set(key,{at:now+after,fn});return key;};
  const rm=k=>jobs.delete(k);
  const advance=ms=>{
    const end=now+ms;
    for(;;){const pair=[...jobs].sort((a,b)=>a[1].at-b[1].at)[0];if(!pair||pair[1].at>end)break;
      jobs.delete(pair[0]);now=pair[1].at;pair[1].fn(now);}
    now=end;
  };
  return {setTimeout:add,clearTimeout:rm,requestAnimationFrame:f=>add(f,16),
    cancelAnimationFrame:rm,performance:{now:()=>now},advance,get count(){return jobs.size;}};
}
const flush=()=>new Promise(r=>setImmediate(r));
function scene({native,quiet=false,rich=false,assets=true}={}){
  const win=clock(),nodes=new Map(),events=[],effects=[];
  win.getComputedStyle=()=>({getPropertyValue:()=> assets?'1':''});
  const make=key=>({dataset:{},hidden:false,attrs:{},style:{setProperty(){}},
    animate(frames,opts){const animation={target:key,frames,opts,finished:new Promise(()=>{}),stopped:false,
      cancel(){this.stopped=true;}};effects.push(animation);return animation;},
    getBoundingClientRect(){return {left:9,top:12,width:180,height:180};},
    setAttribute(k,v){this.attrs[k]=v;},querySelector(key){return nodes.get(key);}});
  const veil=make('veil');veil.dataset.phase='boot';
  for(const key of ['.window-skin','.window-rim','.window-lockup','.window-motion-line'])nodes.set(key,make(key));
  const doc={defaultView:win,documentElement:{dataset:{}},hidden:false,
    getElementById:id=>id==='window-veil'?veil:null,querySelector:()=>make('hero'),dispatchEvent:e=>events.push(e.type)};
  let permitted=!quiet;
  const unit=createWindowSurface(doc,{canMove:()=>permitted,cinematic:()=>rich,isShown:native});
  return {win,doc,unit,veil,effects,events,deny(){permitted=false;unit.sync();}};
}
test('real cold sheet is visible before mount; whole-window entry is finite, nonblocking and not a gallery cue',()=>{
  for(const rich of [false,true]){
    const f=scene({rich});assert.equal(f.veil.hidden,false);
    f.unit.mount();assert.deepEqual(f.events,['nullora:shell-mounted']);
    f.win.advance(16);assert.equal(f.veil.dataset.phase,'boot');
    f.win.advance(16);assert.equal(f.veil.dataset.phase,'enter');assert.equal(f.veil.attrs['aria-hidden'],'true');
    const ms=rich?CINEMATIC_ENTRY_MS:ENTRY_MS;
    assert.equal(f.effects.length,4);assert.ok(f.effects.some(e=>e.opts.duration===ms));
    f.win.advance(ms+16);assert.equal(f.veil.dataset.phase,'idle');assert.equal(f.win.count,0);
    assert.ok(f.effects.every(x=>x.stopped));
  }
});
test('native startup waits for a visible host even when its cold event predates module execution',async()=>{
  let shown=false;
  const f=scene({native:()=>shown});f.doc.documentElement.dataset.windowPresentation='cold';
  f.unit.mount();await flush();f.win.advance(180);assert.equal(f.veil.dataset.phase,'boot');assert.equal(f.effects.length,0);
  shown=true;f.unit.present('cold');f.win.advance(34);assert.equal(f.veil.dataset.phase,'enter');
});
test('native missing/hidden startup cannot trap UI; later native foreground gets one bounded entrance',async()=>{
  const f=scene({native:()=>false});f.doc.hidden=true;f.unit.mount();await flush();
  f.win.advance(220);assert.equal(f.veil.hidden,true);assert.equal(f.effects.length,0);
  f.doc.hidden=false;f.unit.present('cold');assert.equal(f.veil.dataset.phase,'enter');
  f.unit.present('cold');assert.equal(f.effects.length,4);f.win.advance(ENTRY_MS+16);
  f.unit.present('restore');assert.equal(f.veil.dataset.phase,'restore');const n=f.effects.length;
  f.unit.present('visible');assert.equal(f.effects.length,n,'coalesce native + browser restore');
  f.win.advance(RESTORE_MS+16);assert.equal(f.veil.hidden,true);
});
test('reduced mode is always functional with zero surfaces scheduled; new intent cancels immediately',()=>{
  const low=scene({quiet:true});low.unit.mount();low.win.advance(1000);low.unit.present('restore');
  assert.equal(low.unit.drawExit(270,'hide'),null);assert.equal(low.effects.length,0);assert.ok(low.veil.hidden);
  const normal=scene();normal.unit.mount();normal.win.advance(32);normal.deny();assert.ok(normal.veil.hidden);
  assert.ok(normal.effects.every(x=>x.stopped));assert.equal(normal.win.count,0);
});
test('cinema caption exact deadline; a queued native ACK must not uncover Home until actual hide or watchdog',async()=>{
  const win=clock();let called=0,cleared=0,allowed=true;let reject;
  const x=createCaptionDeparture({eligible:()=>allowed,duration:()=>CINEMATIC_EXIT_MS,
    draw:(ms,k)=>{assert.equal(ms,390);assert.equal(k,'hide');return ()=>cleared++;},clock:win,now:win.performance.now});
  x.request(()=>{called++;return Promise.resolve();},'hide');win.advance(389);assert.equal(called,0);
  win.advance(1);await flush();assert.equal(called,1);assert.equal(cleared,0);assert.ok(x.holding);
  win.advance(200);x.request(()=>{called++;return Promise.resolve();},'hide');
  assert.equal(called,1,'late repeat after debounce cannot send while the prior command is held');
  win.advance(199);assert.ok(x.holding);win.advance(1);assert.equal(cleared,1);
  x.request(()=>{called++;return new Promise((_,r)=>{reject=r;});},'hide');
  win.advance(390);reject(Error('native denied'));await flush();assert.equal(cleared,2);assert.equal(win.count,0);
  win.advance(200);x.request(()=>Promise.resolve(),'hide');win.advance(390);allowed=false;x.sync();
  assert.equal(cleared,3);assert.equal(win.count,0);
});
test('OS/pointer cancel never dispatches pending Quit; repeated immediate clicks do not send two commands',()=>{
  const win=clock();let count=0,safe=true;
  const x=createCaptionDeparture({eligible:()=>safe,draw:()=>()=>{},clock:win,now:win.performance.now});
  x.request(()=>{count++;});win.advance(40);x.cancel();win.advance(CAPTION_EXIT_MS);assert.equal(count,0);
  safe=false;x.request(()=>count++);x.request(()=>count++);assert.equal(count,1);assert.equal(win.count,0);
});

test('a missing decorative stylesheet cannot retain the boot sheet or reserve caption time',()=>{
  const f=scene({assets:false});assert.equal(f.veil.dataset.phase,'boot');
  f.unit.mount();assert.equal(f.veil.hidden,true);assert.equal(f.win.count,0);
  f.unit.present('restore');assert.equal(f.unit.drawExit(CAPTION_EXIT_MS,'exit'),null);
  assert.equal(f.effects.length,0);
});
