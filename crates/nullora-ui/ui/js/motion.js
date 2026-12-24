import { allowsMotion, fx } from './fx.js';

const TAU = Math.PI * 2;
const random = (min, max) => min + Math.random() * (max - min);

export function trackButtonLight(skip = () => false) {
  let active, frame = 0, pending = null;
  const reset = () => {
    cancelAnimationFrame(frame);
    frame=0;pending=null;
    active?.style.removeProperty('--light-x');
    active?.style.removeProperty('--light-y');
    active?.style.removeProperty('--magnet-x');
    active?.style.removeProperty('--magnet-y');
    active = null;
  };
  const draw = () => {
    frame=0;
    if (!pending || !allowsMotion() || skip()) return reset();
    const {button,x,y}=pending;
    pending=null;
    if (!button.isConnected || button.disabled) return reset();
    if (active && active !== button) {
      active.style.removeProperty('--light-x');active.style.removeProperty('--light-y');
      active.style.removeProperty('--magnet-x');active.style.removeProperty('--magnet-y');
    }
    const rect=button.getBoundingClientRect();
    if (!rect.width || !rect.height) return reset();
    active=button;
    const px=Math.max(0,Math.min(1,(x-rect.left)/rect.width));
    const py=Math.max(0,Math.min(1,(y-rect.top)/rect.height));
    button.style.setProperty('--light-x',`${px*100}%`);
    button.style.setProperty('--light-y',`${py*100}%`);
    if (fx.tier()===3) {
      button.style.setProperty('--magnet-x',`${(px-.5)*5}px`);
      button.style.setProperty('--magnet-y',`${(py-.5)*4}px`);
    } else {
      button.style.removeProperty('--magnet-x');button.style.removeProperty('--magnet-y');
    }
  };
  document.addEventListener('pointermove',event=>{
    const button=allowsMotion()&&!skip()&&event.pointerType!=='touch'
      ? event.target.closest?.('.btn.solid:not(.settings *, .hold-confirm, :disabled, [aria-disabled="true"])') : null;
    if (!button || button.closest('.motion-lab,.hold-confirm,.home-recovery,.recovery-warning,.danger,.toast.alarm,[data-act=emergency]')) return reset();
    pending={button,x:event.clientX,y:event.clientY};
    if (!frame) frame=requestAnimationFrame(draw);
  },{passive:true});
  document.documentElement.addEventListener('pointerleave',reset);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)reset();});
  fx.on(()=>{if(!allowsMotion()||skip())reset();});
}

export function updateStepTrack(track, total, current) {
  if (track.childElementCount !== total) {
    const steps = Array.from({ length: total }, () => {
      const step = document.createElement('span');
      const marker = document.createElement('i');
      marker.setAttribute('aria-hidden', 'true');
      step.append(marker);
      return step;
    });
    track.replaceChildren(...steps);
  }
  for (const [index, step] of Array.from(track.children).entries()) {
    step.classList.toggle('done', index < current);
    step.classList.toggle('current', index === current);
  }
}

export function mountParticles(canvas) {
  const context = canvas.getContext('2d');
  if (!context) return { setActive() {} };

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pointer = { x: 0, y: 0, inside: false };
  let particles = [];
  let width = 0;
  let height = 0;
  let focusX = 0;
  let focusY = 0;
  let time = 0;
  let last = 0;
  let frame = 0;
  let active = false;
  let color = '';
  const IDLE_MS=15000, FRAME_INTERVAL=1000/30;
  let lastActivity=performance.now(), pointerEvent=null;
  const events=new AbortController();

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    focusX = width / 2;
    focusY = height / 2;
    const count = Math.min(120, Math.round(width * height / 6000));
    particles = Array.from({ length: count }, () => ({
      x: random(0, width),
      y: random(0, height),
      vx: random(-0.12, 0.12),
      vy: random(-0.12, 0.12),
      radius: random(0.8, 1.6),
    }));
    sync();
  }

  const allowed=()=>active&&fx.active()&&!reduced.matches&&!document.hidden&&width>0&&height>0;
  const awake=()=>performance.now()-lastActivity<IDLE_MS;
  function tick(now) {
    frame=0;
    if(!allowed()||!awake()) { last=0; return; }
    if(last&&now-last<FRAME_INTERVAL-2) {frame=requestAnimationFrame(tick);return;}
    if(pointerEvent){
      const box=canvas.getBoundingClientRect();
      if(box.width&&box.height){
        pointer.x=((pointerEvent.x-box.left)/box.width)*width;
        pointer.y=((pointerEvent.y-box.top)/box.height)*height;
        pointer.inside=pointer.x>-80&&pointer.y>-80&&pointer.x<width+80&&pointer.y<height+80;
      }
      pointerEvent=null;
    }
    const dt = last ? Math.min((now - last) / 1000, 0.08) : 0;
    const step = dt * 60;
    const ease = 1 - 0.93 ** step;
    last = now;
    time += dt;
    const x = pointer.inside ? pointer.x : width * (0.5 + 0.3 * Math.sin(time * 0.23));
    const y = pointer.inside ? pointer.y : height * (0.5 + 0.3 * Math.sin(time * 0.31 + 1));
    focusX += (x - focusX) * ease;
    focusY += (y - focusY) * ease;
    context.clearRect(0, 0, width, height);
    context.fillStyle = color;
    for (const point of particles) {
      point.x += point.vx * step;
      point.y += point.vy * step;
      if (point.x < -20) point.x = width + 20;
      if (point.x > width + 20) point.x = -20;
      if (point.y < -20) point.y = height + 20;
      if (point.y > height + 20) point.y = -20;
      const dx = focusX - point.x;
      const dy = focusY - point.y;
      const distance = Math.hypot(dx, dy) || 1;
      const nearness = Math.max(0, 1 - distance / 170);
      const response = nearness * nearness * (3 - 2 * nearness);
      point.x += (dx / distance) * response * 0.18 * step;
      point.y += (dy / distance) * response * 0.18 * step;
      context.globalAlpha = 0.25 + 0.70 * response;
      context.beginPath();
      context.arc(point.x, point.y, point.radius + 2.2 * response, 0, TAU);
      context.fill();
    }
    context.globalAlpha = 1;
    if(allowed()&&awake())frame=requestAnimationFrame(tick);
  }

  function sync() {
    if(allowed()&&awake()) { if(!frame) frame=requestAnimationFrame(tick);return; }
    cancelAnimationFrame(frame);frame=0;last=0;
    // While idle a static decorative frame can remain. Hidden, disabled or
    // reduced-motion modes stop drawing and remove the effect immediately.
    if(!allowed())context.clearRect(0,0,width,height);
  }

  function recolor() {
    color = getComputedStyle(canvas).color;
  }

  window.addEventListener('pointermove', event=>{
    if(!allowed())return;
    pointerEvent={x:event.clientX,y:event.clientY};lastActivity=performance.now();sync();
  },{passive:true,signal:events.signal});
  window.addEventListener('keydown',()=>{if(allowed()){lastActivity=performance.now();sync();}},{passive:true,signal:events.signal});
  document.documentElement.addEventListener('pointerleave',()=>{pointer.inside=false;pointerEvent=null;},{signal:events.signal});
  document.addEventListener('visibilitychange',sync,{signal:events.signal});
  reduced.addEventListener('change',sync,{signal:events.signal});
  const resizeObserver=new ResizeObserver(resize);resizeObserver.observe(canvas);
  const themeObserver=new MutationObserver(()=>{recolor();if(allowed()){lastActivity=performance.now();sync();}});
  themeObserver.observe(document.documentElement,{attributeFilter:['data-theme']});
  recolor();resize();

  return {
    setActive(value) {
      if(active===Boolean(value))return;
      active=Boolean(value);
      if(active)lastActivity=performance.now();
      sync();
    },
    destroy(){active=false;sync();events.abort();resizeObserver.disconnect();themeObserver.disconnect();},
  };
}
