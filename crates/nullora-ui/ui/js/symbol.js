import { fx } from './fx.js';

export const SHIELD =
  'M14 17Q24 15.5 30 12.2Q32 11 34 12.2Q40 15.5 50 17V50.5C50 54 47 55.4 44 55.4C41 55.4 38.8 54 37.8 52.3C36.8 54 34.8 55.4 32 55.4C29.2 55.4 27.2 54 26.3 52.3C25.2 54 23 55.4 20 55.4C17 55.4 14 54 14 50.5Z';

const EYES = '<g class="eyes"><circle cx="26.5" cy="26.2" r="3"/><circle cx="37.5" cy="26.2" r="3"/></g>';
const STROKE = 'fill="none" stroke-linecap="round" stroke-linejoin="round" pathLength="1"';

const FACES = {
  ok: `${EYES}<path ${STROKE} stroke-width="5.4" d="M26.5 44.5V34.5L37.5 44.5V34.5"/>`,
  checking: `${EYES}<g class="dots"><circle cx="26.5" cy="41" r="2.5"/><circle cx="32" cy="41" r="2.5"/><circle cx="37.5" cy="41" r="2.5"/></g>`,
  down: `<path ${STROKE} stroke-width="2.8" d="M23.5 23.2L29.5 29.2M29.5 23.2L23.5 29.2M34.5 23.2L40.5 29.2M40.5 23.2L34.5 29.2"/><path ${STROKE} stroke-width="4.6" d="M25 41H39"/>`,
  paused: `<path ${STROKE} stroke-width="5.6" d="M26.5 25V44M37.5 25V44"/>`,
  warn: `${EYES}<path ${STROKE} stroke-width="4.6" d="M32 34V41"/><circle cx="32" cy="47" r="2.5"/>`,
  lockdown: `<path ${STROKE} stroke-width="3.8" d="M26.5 33V28.5Q26.5 21 32 21Q37.5 21 37.5 28.5V33"/><rect x="23" y="32" width="18" height="14" rx="3.2"/>`,
  breach: `<path ${STROKE} stroke-width="3.4" d="M11 22L26 29L21 35L37 41L31 47L53 52"/>`,
};

export const FACE_NAMES = [...Object.keys(FACES), 'off'];

let uid = 0;

export function createSymbol({ face = 'ok', tone = 'calm', idle = false, material = 'plain', tier = () => fx.tier(), faceSet = FACES, extraCriticalFaces = [], facet = '', faceForMotion = name => name } = {}) {
  const id = `sy${++uid}`;
  const el = document.createElement('span');
  const pearl = material === 'pearl';
  el.className = pearl ? 'symbol glass-pearl' : 'symbol';
  el.dataset.tone = tone;
  const faces = Object.entries(faceSet)
    .map(([name, body]) => `<g class="f" data-face="${name}">${body}</g>`)
    .join('');
  el.innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="${id}g" x1="0" y1="0" x2="${pearl ? 0.86 : 0}" y2="1"><stop offset="0" class="sym-top"/>${pearl ? '<stop offset=".26" class="sym-pearl-a"/><stop offset=".43" class="sym-pearl-b"/><stop offset=".6" class="sym-pearl-c"/><stop offset=".81" class="sym-pearl-d"/>' : ''}<stop offset="1" class="sym-bottom"/></linearGradient>
      <linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".5" class="sym-glint"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
      <clipPath id="${id}c"><path d="${SHIELD}"/></clipPath>
      <mask id="${id}m"><rect width="64" height="64" fill="#fff"/><g fill="#000" stroke="#000">${faces}</g></mask>
    </defs>
    <g class="body">
      <g class="solid">
        <path class="shield" d="${SHIELD}" fill="url(#${id}g)" mask="url(#${id}m)"/>
        ${facet}
        <g clip-path="url(#${id}c)" mask="url(#${id}m)"><rect class="glint" x="-30" y="4" width="26" height="60" fill="url(#${id}s)" transform="skewX(-14)"/></g>
      </g>
      <g class="outline">
        <path class="rim" d="${SHIELD}" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"/>
        <circle cx="26.5" cy="26.2" r="3.4" fill="currentColor"/><circle cx="37.5" cy="26.2" r="3.4" fill="currentColor"/>
      </g>
      <path class="draw" d="${SHIELD}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" pathLength="1"/>
    </g>
  </svg>`;
  const svg = el.querySelector('svg');
  el.querySelectorAll('.f').forEach((g) => g.querySelectorAll('path, circle, rect').forEach((n, i) => n.style.setProperty('--k', i)));
  const groups = new Map([...el.querySelectorAll('.f')].map((g) => [g.dataset.face, g]));
  const glint = el.querySelector('.glint');
  const timers = new Map();
  const running = new Map();
  const criticalFaces = new Set(['down','warn','lockdown','breach','off',...extraCriticalFaces]);
  let current = '';
  let visible = true;
  let idleActive = false;
  let destroyed = false;

  function canAnimate(minimum = 2) {
    return !destroyed && visible && fx.active() && tier() >= minimum && el.isConnected &&
      el.dataset.tone !== 'alarm' && !criticalFaces.has(current);
  }

  function cancelAnimations() {
    for (const animation of running.values()) animation.cancel();
    running.clear();
  }

  function clearIdle() {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
  }

  function animate(channel, target, keyframes, options, minimum = 2) {
    if (!canAnimate(minimum) || typeof target?.animate !== 'function') return null;
    running.get(channel)?.cancel();
    let animation;
    try { animation = target.animate(keyframes, options); } catch { return null; }
    running.set(channel, animation);
    // WAAPI cancellation rejects finished. The completion is only cleanup;
    // it never gates state, focus, window actions or an actual operation.
    Promise.resolve(animation.finished).catch(() => {}).finally(() => {
      if (running.get(channel) === animation) running.delete(channel);
    });
    return animation;
  }

  function syncInstant() {
    const instant = criticalFaces.has(current) || el.dataset.tone === 'alarm' || tier() === 0 || !visible || !fx.active();
    el.classList.toggle('symbol-instant', instant);
    if (instant) cancelAnimations();
  }

  function later(channel, fn, ms) {
    if (timers.has(channel) || !idle || !idleActive || !canAnimate()) return;
    const timer=setTimeout(() => {
      timers.delete(channel);
      if (!idleActive || !canAnimate()) return;
      fn();
      syncIdle();
    }, ms);
    timers.set(channel,timer);
  }
  function syncIdle() {
    if (!idle || !idleActive || !canAnimate()) { clearIdle(); return; }
    later('blink',blink,2600+Math.random()*4200);
    later('glint',sweepGlint,7000+Math.random()*5000);
  }
  function setVisible(value) {
    const next=Boolean(value);
    if (visible===next) { syncInstant(); syncIdle(); return; }
    visible=next;
    if (!visible) { clearIdle(); cancelAnimations(); }
    syncInstant(); syncIdle();
  }
  function setIdleActive(value) {
    const next=Boolean(value);
    if (idleActive===next) return;
    idleActive=next;syncIdle();
  }

  function setFace(name) {
    if (name === current) return;
    const sameMotion = faceForMotion(current) === faceForMotion(name);
    current = name;
    el.dataset.face = name;
    const outline = name === 'off' || faceForMotion(name) === 'off';
    syncInstant();
    if(sameMotion)el.classList.add('symbol-instant');
    for (const [key, g] of groups) g.classList.toggle('on', name !== 'off' && key === name);
    el.classList.toggle('is-outline', outline);
    if(sameMotion){
      // Refined artwork may distinguish two readings that shared a legacy
      // face. Preserve the original no-op motion: switch masks synchronously.
      void el.offsetWidth;syncInstant();
    }else if (canAnimate()) bounce();
    syncIdle();
  }

  function setTone(next) {
    el.dataset.tone = next;
    syncInstant();syncIdle();
  }

  function sleep(amount) {
    svg.style.setProperty('--sleep', String(tier()===0 ? 1 : Math.max(0.08, 1 - amount * 0.92)));
  }

  function glitch() {
    // A restrained decorative movement only. Critical faces and alarm state
    // never flash, clip or shake; their evidence stays visible immediately.
    animate('body',el,[{transform:'translateX(0)'},{transform:'translateX(-3px)',offset:.3},{transform:'translateX(3px)',offset:.6},{transform:'translateX(0)'}],{duration:180,easing:'ease-out'});
  }

  function look(dx, dy) {
    svg.style.setProperty('--ex', `${(dx * 1.6).toFixed(2)}px`);
    svg.style.setProperty('--ey', `${(dy * 1.2).toFixed(2)}px`);
  }

  function bounce() {
    animate('body',svg,[{ transform:'scale(.96)' },{transform:'scale(1.035)',offset:.55},{transform:'scale(1)'}],{duration:260,easing:'cubic-bezier(.2,.8,.2,1)'});
  }
  function shake() {
    animate('body',el,[{transform:'translateX(0)'},{transform:'translateX(-3px)',offset:.2},{transform:'translateX(3px)',offset:.45},{transform:'translateX(0)'}],{duration:240,easing:'ease-out'});
  }
  function blink() {
    const eyes=groups.get(current)?.querySelector('.eyes');
    if (!eyes) return;
    animate('eyes',eyes,[{transform:'scaleY(1)'},{transform:'scaleY(.08)',offset:.45},{transform:'scaleY(1)'}],{duration:170,easing:'ease-in-out'});
  }
  function sweepGlint() {
    animate('glint',glint,[{transform:'translateX(0) skewX(-14deg)'},{transform:'translateX(130px) skewX(-14deg)'}],{duration:650,easing:'cubic-bezier(.4,.1,.3,1)'});
  }
  function intro() {
    const animation=animate('body',svg,[{transform:'scale(.95)'},{transform:'scale(1)'}],{duration:220,easing:'ease-out'},1);
    return Promise.resolve(animation?.finished).catch(()=>{});
  }

  setFace(face);
  const stopStart=fx.on(()=>{
    syncInstant();
    if (!canAnimate()) { clearIdle(); cancelAnimations(); }
    else syncIdle();
  });

  return {
    el, setFace, setTone, look, sleep, glitch, blink, shake, bounce, intro,
    glint:sweepGlint, setVisible, setIdleActive,
    destroy() {
      destroyed=true;stopStart();clearIdle();cancelAnimations();
    },
  };
}

export function symbolMarkup(face = 'ok', cls = '') {
  const s = createSymbol({ face });
  if (cls) s.el.classList.add(cls);
  s.destroy();
  return s.el.outerHTML;
}
