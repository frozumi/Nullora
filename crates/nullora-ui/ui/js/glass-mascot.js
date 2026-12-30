import { fx } from './fx.js';
import { createSymbol } from './symbol.js';
import { Stage } from './stage.js';
import { createMascotReading } from './mascot-state.js';

// Every path below is authored here. No service- or user-provided string is
// interpolated into SVG. The shared historical mask contains every locally
// authored face; only the current face group is on, with an immediate snap
// for critical evidence and the original transition for ordinary changes.
const line = (d, w = 3.5) => '<path pathLength="1" d="'+d+'" fill="none" stroke="black" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>';
const dot = (x,y,r=2.3) => '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="black"/>';
const eyes = (body) => '<g class="visor-eyes eyes">'+body+'</g>';
const open = eyes(dot(25,26,2.8)+dot(39,26,2.8));
const narrow = eyes(line('M22.8 27h5M36.4 27h5',2.8));
const worried = eyes(line('m22.8 26 5-2.6m8.6 0 5 2.6',3.1));
const poses = Object.freeze({
  active: open+line('M26.5 44.5v-10l11 10v-10',4.6),
  compat: open+line('M24 40h6m4 0h6',3.6),
  checking: eyes(line('M23 26.8q2.6-4 5.3 0m7.4 0q2.6-4 5.3 0'))+dot(25,40,2.1)+dot(32,40,2.1)+dot(39,40,2.1),
  recovering: open+line('M26 42a6.5 6.5 0 1 1 11 1m-5.4.8 5.5.2.5-5.3',2.8),
  missing: eyes(line('M23 28q2-5 5-5m8 0q3 0 5 3',3.2))+line('M25 38a5 5 0 1 1 10 0 5 5 0 1 1-10 0m9 4 5 5',3.5),
  lost: worried+line('m24 42 4-4m1 7 4-4m0-3 4-4m1 7 4-4',2.6)+line('m24 34 15 13',2.9),
  down: eyes(line('m23 24 5 5m0-5-5 5m13-5 5 5m0-5-5 5',2.6))+line('M26 41h12',3.7),
  stale: narrow+line('M26 34h12m-12 12h12m-11-11c0 3 4 4 5 5-1 1-5 2-5 5m10-10c0 3-4 4-5 5 1 1 5 2 5 5',2.6),
  failed: worried+line('m27.5 36 9 9m0-9-9 9',3.4),
  unknown: eyes(dot(25,26,2.5)+line('m37 26 4-1.2',2.8))+line('M27.5 37a4.8 4.8 0 0 1 9.4 1.1c0 2.8-4.6 3.1-4.6 5',3)+dot(32.3,47.1,1.6),
  partial: open+line('M32 35v6.4',3.9)+dot(32,46.3,2.1),
  paused: narrow+line('M27.5 35v10m9-10v10',4),
  lockdown: narrow+line('M27.5 37v-2.8a4.5 4.5 0 1 1 9 0V37',2.8)+'<rect x="24.8" y="36.5" width="14.4" height="10.5" rx="2.5" fill="black"/>',
  breach: worried+line('m18 34 12 3-3.5 5 11 1-3.5 5 12 2',3.6),
  error: eyes(line('m23 29 5-6m8 6 5-6',3))+line('M32 34v6.6',3.7)+dot(32,45.8),
  dry: narrow+line('M25 39c2.5-4 4.5 4 7 0s4.5 4 7 0',2.8),
  released: open+line('M24 40h15m-4-4 4 4-4 4',3),
  setup: open+line('M26 40h12m-6-6v12',3.2),
});
const notes = Object.freeze({
  missing:['No VPN adapter was observed.','VPN-адаптер не обнаружен.'],
  lost:['The previously observed VPN adapter is no longer visible.','Ранее обнаруженный VPN-адаптер больше не виден.'],
  stale:['No recent result is available.','Нет свежего результата проверки.'],
  failed:['The route check did not pass.','Проверка маршрута не пройдена.']
});
export function mascotNote(pose, lang) { return notes[pose]?.[lang === 'ru' ? 1 : 0] || ''; }
// Adapt only the static glyphs and palette. This factory invokes the real
// symbol.js choreography (body spring, blink, glint, intro, idle, eye tracking)
// and Stage owns its exact historical physics, loop, pulses, gate, ripples,
// peer icons, shatter/inhale and wake behavior. No substitute JS or CSS loops.
// Old off/down/lock/pause silhouettes had no animated eye group. Keep the
// newly drawn eyes readable in those poses, but don't invent a new blink or
// gaze channel for a state whose historical symbol had none.
const stillEyeFaces=new Set(['paused','dry','released','lost','down','failed','lockdown','breach']);
const historicalFaces=Object.freeze(Object.fromEntries(Object.entries(poses).map(([id,svg])=>
  [id,stillEyeFaces.has(id)?svg.replace('class="visor-eyes eyes"','class="visor-eyes"'):svg])));
const motionIdentity=Object.freeze({
  active:'ok',compat:'ok',checking:'checking',recovering:'checking',missing:'warn',lost:'down',down:'down',
  stale:'warn',failed:'down',unknown:'warn',partial:'warn',paused:'paused',lockdown:'lockdown',
  breach:'breach',error:'warn',dry:'off',released:'off',setup:'warn'
});
const instantFaces = ['partial','missing','lost','stale','failed','unknown','setup','dry','released','error'];
export const PEARL_REDUCE_MEDIA='(prefers-contrast: more), (forced-colors: active), (prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce)';
const conservativeScene=(reading,verdictId)=>{
  if(reading==='stale')return 'unknown';
  if(reading==='lost'||reading==='failed')return 'down';
  if(reading==='missing'&&verdictId==='partial')return 'down';
  if(reading==='unknown')return 'unknown';
  return verdictId;
};
export function createPearlSymbol(options,{initialReading='unknown'}={}){
  const sym=createSymbol({...options,face:initialReading,material:'pearl',
    faceSet:historicalFaces,extraCriticalFaces:instantFaces,faceForMotion:name=>motionIdentity[name]??name,
    facet:'<path class="visor-facet" d="M16 18.4q10-1.7 16-4.8 6 3.1 16 4.8" fill="none" stroke="currentColor" stroke-width=".85" stroke-linecap="round"/>'});
  sym.el.classList.add('live-mascot');
  sym.el.style.setProperty('--visor-fill',sym.el.querySelector('.shield').getAttribute('fill'));
  return sym;
}
// Secondary surfaces retain their own actual Stage scene id (or explicit
// wizard/branding sample). Only paint the same pearl material/artwork over
// that historic engine. Every caller sets its initial scene synchronously
// during mount, before the browser can paint; the old ok-equivalent initial
// symbol preserves the real constructor intro and same-face behavior.
export function createSecondaryStage(host,options={}){
  if(document.documentElement.dataset.lookStyle!=='glass')return new Stage(host,options);
  host.classList.add('pearl-secondary-stage');
  return new Stage(host,{...options,alarmPalette:false,
    symbolFactory:opts=>createPearlSymbol(opts,{initialReading:'active'}),
    faceFromScene:id=>id==='diagnosing'?'checking':Object.hasOwn(historicalFaces,id)?id:'unknown',
    guardMedia:matchMedia(PEARL_REDUCE_MEDIA)});
}
export function createGlassMascot(host,{intro=false}={}) {
  let prefs=null,historical=false;
  const media=matchMedia(PEARL_REDUCE_MEDIA);
  const cap=()=>media.matches||prefs?.contrast||historical?0:null;
  const stage=new Stage(host,{
    variant:'hero',intro:false,tier:cap(),alarmPalette:false,tinyOrnaments:true,peerRadius:.315,peerScale:.84,
    symbolFactory:createPearlSymbol
  });
  host.classList.add('historical-glass-stage');
  const el=stage.symbol.el,read=createMascotReading();
  let last=null,pendingIntro=Boolean(intro),introTimer=0;
  const introUntil=performance.now()+4000;
  const safeIntro=new Set(['active','compat','checking','recovering','paused']);
  function cancelIntro(){
    clearTimeout(introTimer);introTimer=0;
  }
  function queueIntro(){
    if(!pendingIntro||introTimer||!safeIntro.has(last))return;
    const possible=()=>pendingIntro&&performance.now()<=introUntil&&safeIntro.has(last)&&
      !media.matches&&!prefs?.contrast&&stage.tier()>0&&fx.active()&&stage.inView;
    if(!possible())return;
    // The original controller starts a 260ms bounce when the first real
    // reading replaces startup unknown. Do not replace or cut that cue:
    // let it settle, then invoke the original 220ms intro once, still inside
    // the startup window. This never holds a service command or route.
    introTimer=setTimeout(()=>{
      introTimer=0;
      if(!possible())return;
      pendingIntro=false;void stage.symbol.intro();
    },280);
  }
  function gate(){
    stage.setTier(cap());
    const t=stage.tier();
    if(t===0||!fx.active()||media.matches||prefs?.contrast||performance.now()>introUntil){
      pendingIntro=false;cancelIntro();
    }
    el.dataset.life=stage.inView&&fx.active()&&t>=2&&!instantFaces.includes(last)&&
      !['breach','lockdown','down'].includes(last)?(t===3&&prefs?.motionLab?.enabled&&prefs.motionLab.cinematic?'expressive':'standard'):'still';
  }
  const introInputs=new AbortController();
  const skipIntro=()=>{pendingIntro=false;cancelIntro();};
  for(const kind of ['pointerdown','keydown'])window.addEventListener(kind,skipIntro,
    {capture:true,passive:true,signal:introInputs.signal});
  const off=fx.on(gate);
  media.addEventListener('change',gate);
  gate();
  return {
    el, stage,
    update(v, sample, pipe, nextPrefs, progress) {
      prefs=nextPrefs;historical=Boolean(sample.lastAlarm);gate();
      const next=read(v,sample,pipe);
      if(last!==next)cancelIntro();
      last=next;
      // Truthful new poses are selected synchronously; critical .f groups use
      // the original symbol-instant rule. Only the ornamental scene is mapped.
      el.dataset.reading=next;
      stage.set({id:conservativeScene(next,v.id),face:next,tone:v.tone,progress});
      gate();queueIntro();return next;
    },
    pulse(ok){stage.pulse(ok);},
    destroy(){pendingIntro=false;cancelIntro();introInputs.abort();off();media.removeEventListener('change',gate);stage.destroy();stage.wrap.remove();stage.tip.remove();}
  };
}
