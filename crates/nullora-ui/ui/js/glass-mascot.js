import { fx } from './fx.js';
import { motion } from './motion-lab.js';
import { SHIELD } from './symbol.js';
import { createMascotReading } from './mascot-state.js';

// Every path below is authored here. No service- or user-provided string is
// interpolated into SVG. Only the active expression exists in the face mask.
const line = (d, w = 3.5) => '<path d="'+d+'" fill="none" stroke="black" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>';
const dot = (x,y,r=2.3) => '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="black"/>';
const eyes = (body) => '<g class="visor-eyes">'+body+'</g>';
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
const scenes = Object.freeze({ missing:'visor-search', lost:'visor-break', checking:'visor-search', stale:'visor-fade',
  unknown:'visor-fade', recovering:'status-quiet' });
const quiet = new Set(['lost','down','failed','breach','lockdown','error','stale','unknown']);
const notes = Object.freeze({
  missing:['No VPN adapter was observed.','VPN-адаптер не обнаружен.'],
  lost:['The previously observed VPN adapter is no longer visible.','Ранее обнаруженный VPN-адаптер больше не виден.'],
  stale:['No recent result is available.','Нет свежего результата проверки.'],
  failed:['The route check did not pass.','Проверка маршрута не пройдена.']
});
export function mascotNote(pose, lang) { return notes[pose]?.[lang === 'ru' ? 1 : 0] || ''; }
const accents=Object.freeze({
  missing:'M10 23q0-7 8-8 M46 15q8 1 8 8', lost:'M11 38q0 7 6 9 M47 47q6-2 6-9',
  stale:'M17 53q5 4 10 1 M37 54q5 3 10-1', checking:'M12 26q0-9 8-11 M44 15q8 2 8 11',
  active:'M14 18q9-1 18-5 9 4 18 5'
});
const fromAdverse=new Set(['lost','missing','down','failed','recovering','error','unknown','stale']);
let uid = 0;

export function createGlassMascot(host) {
  const id='live-shield-'+(++uid), scope=Symbol('live-shield');
  const el=document.createElement('span');
  el.className='symbol glass-pearl live-mascot';
  el.innerHTML='<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><defs>'+
    '<linearGradient id="'+id+'-g" x1="0" y1="0" x2=".86" y2="1"><stop offset="0" class="sym-top"/><stop offset=".26" class="sym-pearl-a"/><stop offset=".43" class="sym-pearl-b"/><stop offset=".60" class="sym-pearl-c"/><stop offset=".81" class="sym-pearl-d"/><stop offset="1" class="sym-bottom"/></linearGradient>'+
    '<mask id="'+id+'-f" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><rect width="64" height="64" fill="white"/><g data-visor-cut></g></mask></defs>'+
    '<g class="visor-body" mask="url(#'+id+'-f)"><path class="shield" d="'+SHIELD+'" fill="url(#'+id+'-g)"/>'+
    '<path class="visor-facet" d="M16 18.4q10-1.7 16-4.8 6 3.1 16 4.8" fill="none" stroke="currentColor" stroke-width=".85" stroke-linecap="round"/></g>'+
    '<path class="visor-cutline" fill="none" stroke="currentColor" stroke-width=".95" stroke-linecap="round" pathLength="1" opacity="0"/></svg>';
  el.style.setProperty('--visor-fill','url(#'+id+'-g)');
  host.append(el);
  const read=createMascotReading(), slot=el.querySelector('[data-visor-cut]');
  let pose='', inView=false, prefs=null, glimmer=null;
  const cutline=el.querySelector('.visor-cutline');
  const media=matchMedia('(prefers-contrast: more), (forced-colors: active), (prefers-reduced-motion: reduce)');
  function gate(){
    const tier=fx.tier(), rich=prefs?.motionLab?.enabled && prefs.motionLab.cinematic;
    const permitted=inView && !media.matches && fx.active() && !prefs?.contrast && tier>=2;
    if(!permitted && glimmer) {glimmer.cancel();glimmer=null;}
    const next=permitted && !quiet.has(pose)
      ? rich && tier===3 ? 'expressive' : 'standard' : 'still';
    if(el.dataset.life!==next) el.dataset.life=next;
  }
  function engrave(next){
    glimmer?.cancel();glimmer=null;
    if(!inView || media.matches || prefs?.contrast || !fx.active() || fx.tier()<2 ||
       !Object.hasOwn(accents,next) || !cutline?.animate) return;
    // One finite, low-contrast reflection outside the eyes. Never fade or
    // delay the verdict, never rotate the reported state out of view.
    cutline.setAttribute('d',accents[next]);
    const rich=fx.tier()===3 && prefs.motionLab?.enabled && prefs.motionLab?.cinematic;
    glimmer=cutline.animate([{opacity:0,strokeDasharray:'0 1',strokeDashoffset:0},
      {opacity:.42,strokeDasharray:'.72 1',strokeDashoffset:0,offset:.52},
      {opacity:0,strokeDasharray:'.24 1',strokeDashoffset:-.76}],{duration:rich?1160:430,easing:'ease-in-out'});
    const occurrence=glimmer;
    Promise.resolve(occurrence.finished).catch(()=>{}).finally(()=>{if(glimmer===occurrence)glimmer=null;});
  }
  const off=fx.on(gate);
  media.addEventListener('change',gate);
  const io=new IntersectionObserver(entries=>{inView=entries.some(entry=>entry.isIntersecting);gate();});
  io.observe(host);
  return {
    update(v, sample, pipe, nextPrefs) {
      prefs=nextPrefs;
      const next=read(v,sample,pipe), previous=pose; pose=next;
      if (next!==previous) {
        // Install the final pose synchronously. No old glyph can persist
        // throughout a tween, even under a rapid series of service updates.
        motion?.cancelScope(scope);
        slot.innerHTML=poses[next] ?? poses.unknown;
        el.dataset.reading=next;
        el.dataset.face=v.face;
        el.dataset.tone=v.tone;
        if(previous) {
          try { engrave(next); } catch { /* optional graphics degrade to the final pose */ }
          const best = ['active','compat'].includes(next) ? (fromAdverse.has(previous) ? 'status-recovery' :
            next === 'active' ? 'shield-halo' : 'status-quiet') : scenes[next];
          if(best && !['breach','lockdown','error'].includes(next)) {
            try { motion?.play(el,best,{scope}); } catch { /* decoration only */ }
          }
        }
      } else {
        // Verdict may change even when two states share one expression.
        el.dataset.face=v.face; el.dataset.tone=v.tone;
      }
      gate();
      return next;
    },
    destroy(){glimmer?.cancel();off();io.disconnect();media.removeEventListener('change',gate);motion?.cancelScope(scope);el.remove();}
  };
}
