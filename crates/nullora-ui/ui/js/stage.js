import { fx } from './fx.js';
import { createSymbol } from './symbol.js';
import { sceneFor } from './stage-states.js';

const TAU = Math.PI * 2;
const GATE = -Math.PI / 4;
const KEYS = ['gate', 'frost', 'open', 'lock', 'dry', 'dim', 'sweep', 'crack', 'invite', 'alarm'];
const FPS_CAP = [0, 20, 30, 60];
const PARTICLE_CAP = [0, 0, 48, 150];
const SETTLE = 0.002;
const SPRING = { gate: [70, 11], open: [60, 10], lock: [120, 12], crack: [90, 12], default: [38, 12.5] };
const UP = new Set(['active', 'compat', 'partial', 'checking']);
const RECOVER_FROM = new Set(['down', 'recovering', 'paused', 'setup', 'unknown', 'released', 'error']);

const all = new Set();
let raf = 0;
let palette = null;
const pointer = { x: 0, y: 0, has: false, t: performance.now() };

const IDLE_MS = 45000;
const wake = new Set();

addEventListener('pointermove', (e) => {
  const idle = performance.now() - pointer.t > IDLE_MS;
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  pointer.has = true;
  pointer.t = performance.now();
  if (idle) wake.forEach((fn) => fn());
}, { passive: true });
addEventListener('keydown', () => {
  const idle = performance.now() - pointer.t > IDLE_MS;
  pointer.t = performance.now();
  if (idle) wake.forEach((fn) => fn());
}, { passive: true });
document.addEventListener('nullora:wake', () => wake.forEach((fn) => fn()));
document.addEventListener('pointerleave', () => (pointer.has = false));

export const allStages = () => [...all];

export function refreshPalette() {
  palette = null;
  all.forEach((s) => (s.dirty = true, s.frostImg = null));
  kick();
}

function colors() {
  if (!palette) {
    const cs = getComputedStyle(document.documentElement);
    const ink = (cs.getPropertyValue('--ink-rgb') || '244,248,255').split(',').map((n) => +n.trim());
    const light = document.documentElement.dataset.theme === 'light';
    palette = { ink, signal: light ? [212, 24, 28] : [255, 59, 59], light };
  }
  return palette;
}

const mixRgb = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const clamp01 = (x) => Math.max(0, Math.min(1, x));

function frostImage(S, ink) {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.strokeStyle = `rgba(${ink.join(',')},0.55)`;
  g.lineCap = 'round';
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const branch = (x, y, len, ang, depth) => {
    if (depth === 0 || len < 1.5) return;
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    g.lineWidth = Math.max(0.4, depth * 0.32);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x2, y2);
    g.stroke();
    branch(x2, y2, len * 0.72, ang + 0.5 + rnd() * 0.3, depth - 1);
    branch(x2, y2, len * 0.72, ang - 0.5 - rnd() * 0.3, depth - 1);
    if (rnd() > 0.55) branch(x2, y2, len * 0.6, ang, depth - 1);
  };
  for (let i = 0; i < 30; i++) {
    const a = rnd() * TAU;
    const r = S * (0.3 + rnd() * 0.12);
    branch(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, S * (0.04 + rnd() * 0.05), a + Math.PI + (rnd() - 0.5), 5);
  }
  return c;
}

function crackLines(S) {
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const lines = [];
  for (let i = 0; i < 7; i++) {
    const a = rnd() * TAU;
    let r = S * 0.33;
    let ang = a;
    const pts = [];
    for (let k = 0; k < 9; k++) {
      pts.push([S / 2 + Math.cos(ang) * r, S / 2 + Math.sin(ang) * r]);
      r += S * (0.02 + rnd() * 0.02) * (k < 4 ? -1 : 1);
      ang += (rnd() - 0.5) * 0.22;
    }
    lines.push(pts);
  }
  return lines;
}

export class Stage {
  constructor(host, { variant = 'hero', tier = null, intro = false, retainWhenDetached = false, symbolFactory = createSymbol, alarmPalette = true, tinyOrnaments = false, peerRadius = .255, peerScale = 1, faceFromScene = (_id,face)=>face, guardMedia = null } = {}) {
    this.host = host;
    this.variant = variant;
    this.forced = tier;
    this.hero = variant === 'hero';
    this.retainWhenDetached = retainWhenDetached;
    this.alarmPalette=alarmPalette;
    this.tinyOrnaments=tinyOrnaments;
    this.peerRadius=peerRadius;this.peerScale=peerScale;
    this.faceFromScene=faceFromScene;this.guardMedia=guardMedia;
    host.classList.add('stage', `stage-${variant}`);
    this.wrap = document.createElement('div');
    this.wrap.className = 'stage-3d';
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-hidden', 'true');
    this.ctx = this.canvas.getContext('2d');
    this.symbol = symbolFactory({ face: 'ok', idle: this.hero, tier: () => this.tier() });
    this.symbol.el.classList.add('stage-sym');
    this.wrap.append(this.canvas, this.symbol.el);
    host.append(this.wrap);
    this.v = Object.fromEntries(KEYS.map((k) => [k, { x: 0, v: 0 }]));
    this.target = Object.fromEntries(KEYS.map((k) => [k, 0]));
    this.icons = [];
    this.iconsSig = '';
    this.id = null;
    this.size = 0;
    this.dpr = 1;
    this.spin = Math.random() * TAU;
    this.sweepAngle = 0;
    this.particles = [];
    this.pulses = [];
    this.ripples = [];
    this.flash = 0;
    this.settled = false;
    this.tilt = { x: 0, y: 0, vx: 0, vy: 0 };
    this.look = { x: 0, y: 0 };
    this.last = 0;
    this.dirty = true;
    this.inView = true;
    this.frostImg = null;
    this.cracks = null;
    this.dustClock = 0;
    this.spinVel = 0;
    this.drag = null;
    this.boxes = [];
    this.hover = -1;
    this.hoverScale = [];
    this.progress = null;
    this.progressShown = 0;
    this.beat = 0;
    this.sleepAmount = 0;
    this.stats = { ms: 0, frames: 0 };
    this.tip = document.createElement('div');
    this.tip.className = 'stage-tip';
    this.tip.hidden = true;
    host.append(this.tip);
    this.onWake = () => this.wakeUp();
    wake.add(this.onWake);
    all.add(this);

    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(host);
    if(this.tinyOrnaments)this.resizer.observe(this.symbol.el);
    this.viewer = new IntersectionObserver((entries) => {
      this.inView = entries.some((e) => e.isIntersecting);
      this.symbol.setVisible(this.inView && fx.active());
      if (this.inView) { this.dirty = true; kick(); }
    });
    this.viewer.observe(host);
    this.unsubscribe = fx.on((what) => {
      const tier = this.tier();
      if (what !== 'visibility' && tier === this.effectiveTier) return;
      this.dirty = true;
      this.applyTierClass();
      this.resize();
      this.symbol.setVisible(this.inView && fx.active() && tier > 0);
      if (tier === 0 || !fx.active()) this.stopEffects();
      if (!fx.active()) {
        if (this.drag) try { this.host.releasePointerCapture?.(this.drag.id); } catch {}
        this.drag=null;this.hover=-1;this.tip.hidden=true;this.host.style.cursor='';this.lastDraw=0;
      }
      kick();
    });
    this.applyTierClass();
    this.resize();
    this.symbol.setVisible(this.inView && fx.active() && this.tier() > 0);
    // Real state and the canvas appear immediately. The optional intro is a
    // short decorative gesture, never a promise that gates the canvas.
    if (intro && this.tier() > 0) void this.symbol.intro();
    this.guardChanged=()=>this.setTier(this.forced);
    this.guardMedia?.addEventListener('change',this.guardChanged);
    this.events = new AbortController();
    const options={signal:this.events.signal};
    host.addEventListener('pointerdown', (e) => this.pointerDown(e), options);
    host.addEventListener('pointermove', (e) => this.pointerMove(e), options);
    host.addEventListener('pointerup', (e) => this.pointerUp(e), options);
    host.addEventListener('pointercancel', (e) => this.pointerUp(e, true), options);
    host.addEventListener('pointerleave', () => this.setHover(-1), options);
    kick();
  }

  local(e) {
    const r = this.host.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * this.size, ((e.clientY - r.top) / r.height) * this.size];
  }

  hit(x, y) {
    let best = -1;
    let dist = Infinity;
    this.boxes.forEach((b, i) => {
      const d = Math.hypot(b.x - x, b.y - y);
      if (d < b.half * 1.35 && d < dist) {
        best = i;
        dist = d;
      }
    });
    return best;
  }

  setHover(i) {
    if (i === this.hover) return;
    this.hover = i;
    const box = this.boxes[i];
    if (box) {
      this.tip.textContent = box.name;
      this.tip.hidden = false;
      this.tip.style.left = `${(box.x / this.size) * 100}%`;
      this.tip.style.top = `${((box.y - box.half) / this.size) * 100}%`;
    } else this.tip.hidden = true;
    this.host.style.cursor = box ? 'pointer' : '';
    this.dirty = true;
    kick();
  }

  pointerDown(e) {
    if (e.button !== 0 || e.target.closest('button, a')) return;
    const [x, y] = this.local(e);
    this.drag = { id: e.pointerId, x, y, moved: false, last: performance.now(), angle: Math.atan2(y - this.size / 2, x - this.size / 2), hit: this.hit(x, y) };
  }

  pointerMove(e) {
    if (!this.hero) return;
    const [x, y] = this.local(e);
    const d = this.drag;
    if (!d) return this.setHover(this.hit(x, y));
    if (!d.moved && Math.hypot(x - d.x, y - d.y) > 5) {
      d.moved = true;
      this.host.setPointerCapture?.(e.pointerId);
      this.host.style.cursor = 'grabbing';
      this.setHover(-1);
    }
    if (!d.moved || this.tier() < 2) return;
    const angle = Math.atan2(y - this.size / 2, x - this.size / 2);
    let delta = angle - d.angle;
    if (delta > Math.PI) delta -= TAU;
    if (delta < -Math.PI) delta += TAU;
    const now = performance.now();
    const dt = Math.max(0.008, (now - d.last) / 1000);
    this.spin += delta;
    this.spinVel = Math.max(-9, Math.min(9, this.spinVel * 0.6 + (delta / dt) * 0.4));
    d.angle = angle;
    d.last = now;
    this.dirty = true;
    kick();
  }

  pointerUp(e, cancelled = false) {
    const d = this.drag;
    this.drag = null;
    this.host.style.cursor = '';
    if (!d || cancelled) return;
    if (!d.moved) {
      if (d.hit >= 0 && this.boxes[d.hit]) {
        this.host.dispatchEvent(new CustomEvent('stage:icon', { bubbles: true, detail: this.boxes[d.hit] }));
        this.ripple(0.5);
      } else {
        this.symbol.blink();
        this.symbol.bounce();
        this.ripple(0.7);
      }
    }
    kick();
  }

  wakeUp() {
    if (!this.host.isConnected || !fx.active() || !this.inView) return;
    this.symbol.blink();
    this.ripple(0.6);
    this.symbol.glint();
    this.dirty = true;
    kick();
  }

  tier() {
    if(this.guardMedia&&(this.guardMedia.matches||document.documentElement.dataset.contrast==='high'))return 0;
    return this.forced == null ? fx.tier() : fx.previewTier(this.forced);
  }

  applyTierClass() {
    this.effectiveTier = this.tier();
    this.host.dataset.tier = String(this.effectiveTier);
  }

  setTier(tier) {
    if(this.forced===tier&&this.effectiveTier===this.tier())return;
    this.forced = tier;
    this.applyTierClass();
    this.resize();
    if (this.tier() === 0) this.stopEffects();
    this.symbol.setVisible(this.inView && fx.active() && this.tier() > 0);
    this.dirty = true;
    kick();
  }

  resize() {
    const rect = this.host.getBoundingClientRect();
    const size = Math.round(Math.min(rect.width, rect.height));
    const dpr = Math.min(devicePixelRatio || 1, this.tier() >= 3 ? 2 : 1.5);
    if(this.tinyOrnaments){
      const sparse=size<132||this.symbol.el.offsetWidth>.62*this.host.offsetWidth;
      if(sparse!==this.suppressPeerStamps){this.suppressPeerStamps=sparse;this.dirty=true;kick();}
    }
    if (!size || (size === this.size && dpr === this.dpr)) return;
    this.size = size;
    this.dpr = dpr;
    this.canvas.width = this.canvas.height = Math.round(size * dpr);
    this.frostImg = null;
    this.cracks = null;
    this.dirty = true;
    kick();
  }

  set({ id, icons, progress, face, tone }) {
    let changed = false;
    if (icons) {
      const signature = JSON.stringify(icons.map(item=>[item.key,item.name,item.dim,Boolean(item.img)]));
      changed ||= signature !== this.iconsSig;
      this.iconsSig = signature;
      this.icons = icons;
      if(this.tinyOrnaments)this.host.dataset.peerDensity=icons.length>10?'dense':'regular';
    }
    if (progress !== undefined && progress !== this.progress) { this.progress = progress; changed = true; }
    if (id && id !== this.id) {
      changed = true;
      const prev = this.id;
      const scene = sceneFor(id);
      for (const k of KEYS) if (k !== 'alarm' && k in scene) this.target[k] = scene[k];
      this.target.alarm = scene.tone === 'alarm' ? 1 : 0;
      this.symbol.setFace(face ?? this.faceFromScene(id,scene.face));
      this.symbol.setTone(tone ?? scene.tone);
      this.host.dataset.verdict = id;
      this.id = id;
      if (prev) this.moment(prev, id);
      if (this.tier() === 0) this.snap();
    }else if(id===this.id&&face!==undefined){
      // Custom shield artwork can distinguish readings with the same
      // historical scene; the old Stage state/sequence is not restarted.
      this.symbol.setFace(face);
      if(tone!==undefined)this.symbol.setTone(tone);
    }
    if (changed) { this.dirty = true; kick(); }
  }

  snap() {
    for (const k of KEYS) {
      this.v[k].x = this.target[k];
      this.v[k].v = 0;
    }
  }

  stopEffects() {
    this.snap();
    this.particles = [];
    this.pulses = [];
    this.ripples = [];
    this.flash = this.beat = this.spinVel = this.sleepAmount = this.dustClock = 0;
    this.progressShown = this.progress ?? 0;
    this.tilt = {x:0,y:0,vx:0,vy:0};
    this.look = {x:0,y:0};
    this.wrap.style.transform = '';
    this.symbol.look(0,0);
    this.symbol.sleep(0);
    this.symbol.setIdleActive(false);
    this.settled = true;
  }

  moment(prev, id) {
    const t = this.tier();
    const gate = this.gatePoint();
    if (id === 'down' && UP.has(prev)) {
      this.symbol.shake();
      this.burst('shatter', gate);
      this.ripple(0.9);
    } else if ((id === 'active' || id === 'compat') && RECOVER_FROM.has(prev)) {
      this.burst('inhale', gate);
      this.ripple(1);
      this.symbol.blink();
      this.symbol.glint();
    } else if (id === 'lockdown' || id === 'breach' || id === 'error') {
      // Real alarm evidence becomes visible immediately; no glitch, flash,
      // delayed wave or animation can obscure it.
      this.stopEffects();
    } else if (id === 'paused') {
      this.ripple(0.5);
    } else if (t > 0) {
      this.ripple(0.4);
    }
  }

  ripple(power = 1) {
    if (this.tier() < 1) return;
    this.ripples.push({ p: 0, power });
    if (this.ripples.length > 5) this.ripples.shift();
  }

  pulse(ok = true) {
    if (this.tier() < 1 || !this.hero) return;
    this.pulses.push({ t: 0, fail: !ok, sparked: false });
    this.beat = 1;
    if (this.pulses.length > 4) this.pulses.shift();
    kick();
  }

  gatePoint() {
    const S = this.size;
    const Rb = this.ringRadius();
    return [S / 2 + Math.cos(GATE) * Rb, S / 2 + Math.sin(GATE) * Rb];
  }

  ringRadius() {
    const S = this.size;
    const base = S * (this.hero ? 0.36 : 0.4);
    return base * (1 - 0.1 * this.v.lock.x + 0.04 * this.v.open.x + 0.014 * this.beat);
  }

  bez(t) {
    const S = this.size;
    const p0 = this.gatePoint();
    const p2 = [S * 1.0, S * 0.1];
    const p1 = [p0[0] + S * 0.1, p0[1] - S * 0.04];
    const u = 1 - t;
    return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]];
  }

  burst(kind, at) {
    const cap = PARTICLE_CAP[this.tier()];
    if (!cap) return;
    const S = this.size;
    const [gx, gy] = at || [S / 2, S / 2];
    const add = (p) => this.particles.length < cap && this.particles.push(p);
    const n = kind === 'lock' ? 28 : 24;
    for (let i = 0; i < n; i++) {
      const a = kind === 'shatter' ? GATE + (Math.random() - 0.5) * 2.4 : (i / n) * TAU;
      const sp = S * (0.06 + Math.random() * 0.2);
      if (kind === 'shatter') add({ x: gx, y: gy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: S * 0.35, life: 1.4, max: 1.4, s: 1.4 + Math.random() * 1.8 });
      if (kind === 'inhale') add({ x: S * (0.9 + Math.random() * 0.1), y: S * (Math.random() * 0.2), vx: (gx - S) * 0.6, vy: (gy) * 0.4, g: 0, life: 0.9, max: 0.9, s: 1.6, to: [gx, gy] });
      if (kind === 'lock') add({ x: S / 2 + Math.cos(a) * S * 0.46, y: S / 2 + Math.sin(a) * S * 0.46, vx: -Math.cos(a) * S * 0.3, vy: -Math.sin(a) * S * 0.3, g: 0, life: 0.8, max: 0.8, s: 2 });
      if (kind === 'shards') add({ x: S / 2 + Math.cos(a) * S * 0.34, y: S / 2 + Math.sin(a) * S * 0.34, vx: Math.cos(a) * sp * 1.4, vy: Math.sin(a) * sp * 1.4, g: S * 0.1, life: 1, max: 1, s: 2.2, red: true });
    }
  }

  spend(dt, now) {
    const t = this.tier();
    if (t === 0) { this.stopEffects(); return false; }
    let moving = false;
    for (const k of KEYS) {
      const st = this.v[k];
      const goal = this.target[k];
      if (t === 0) {
        st.x = goal;
        st.v = 0;
        continue;
      }
      if (t === 1) {
        st.x += (goal - st.x) * Math.min(1, dt * 9);
        if (Math.abs(goal - st.x) < SETTLE) st.x = goal;
        else moving = true;
        continue;
      }
      const [k1, c1] = SPRING[k] || SPRING.default;
      const sub = Math.min(dt, 0.032);
      st.v += (k1 * (goal - st.x) - c1 * st.v) * sub;
      st.x += st.v * sub;
      if (Math.abs(goal - st.x) < SETTLE && Math.abs(st.v) < SETTLE) {
        st.x = goal;
        st.v = 0;
      } else moving = true;
    }
    const calm = this.v.frost.x < 0.5 && this.v.lock.x < 0.5;
    const idle = performance.now() - pointer.t > IDLE_MS && !this.drag;
    const goal = idle && t >= 2 && (this.id === 'active' || this.id === 'compat') ? 1 : 0;
    this.sleepAmount += (goal - this.sleepAmount) * Math.min(1, dt * (goal ? 0.8 : 6));
    if (Math.abs(goal - this.sleepAmount) < 0.002) this.sleepAmount = goal;
    const sleepMoving = this.sleepAmount !== goal;
    this.symbol.sleep(this.sleepAmount);
    this.beat = Math.max(0, this.beat - dt * 1.6);
    this.progressShown += ((this.progress ?? 0) - this.progressShown) * Math.min(1, dt * 6);
    this.spinVel *= Math.exp(-dt * 1.5);
    if (Math.abs(this.spinVel) < 0.004) this.spinVel = 0;
    if (t >= 2 && !idle && !this.drag?.moved) {
      const base = (t === 3 ? 0.14 : 0.09) * (calm ? 1 : 0.15) * (1 - this.sleepAmount * 0.8);
      this.spin += dt * (base + this.spinVel);
    }
    let hoverMoving = false;
    this.boxes.forEach((_, i) => {
      const h = (this.hoverScale[i] ||= { x: 0, v: 0 });
      const target = i === this.hover ? 1 : 0;
      const sub = Math.min(dt, 0.032);
      h.v += (220 * (target - h.x) - 17 * h.v) * sub;
      h.x += h.v * sub;
      if (Math.abs(target - h.x) > 0.002 || Math.abs(h.v) > 0.002) hoverMoving = true;
      else h.x = target;
    });
    if (t >= 2 && this.v.sweep.x > 0.02) this.sweepAngle += dt * 2.6;
    for (const r of this.ripples) r.p += dt * 0.9;
    this.ripples = this.ripples.filter((r) => r.p < 1);
    for (const p of this.pulses) {
      p.t += dt * (p.fail ? 0.7 : 0.95);
      if (p.fail && p.t > 0.42 && !p.sparked) {
        p.sparked = true;
        this.burst('shatter', this.bez(0.42));
      }
    }
    this.pulses = this.pulses.filter((p) => p.t < (p.fail ? 0.6 : 1.05));
    this.flash = Math.max(0, this.flash - dt * 2.2);
    for (const q of this.particles) {
      q.life -= dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vy += (q.g || 0) * dt;
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    if (t === 3 && this.hero && !idle && this.v.frost.x < 0.4 && this.v.lock.x < 0.4) {
      this.dustClock += dt;
      if (this.dustClock > 0.16 && this.particles.length < PARTICLE_CAP[3] * 0.6) {
        this.dustClock = 0;
        const a = Math.random() * TAU;
        const r = this.size * 0.3 * Math.sqrt(Math.random());
        this.particles.push({ x: this.size / 2 + Math.cos(a) * r, y: this.size / 2 + Math.sin(a) * r, vx: (Math.random() - 0.5) * 6, vy: -4 - Math.random() * 6, g: 0, life: 5, max: 5, s: 1, dust: true });
      }
    }
    return moving || hoverMoving || Math.abs(this.spinVel) > 0.01 || this.beat > 0 || sleepMoving || this.ripples.length > 0 || this.pulses.length > 0 || this.particles.length > 0 || this.flash > 0 || Math.abs((this.progress ?? 0) - this.progressShown) > 0.002;
  }

  pointerEffects(dt) {
    const t = this.tier();
    if (t < 2) { this.wrap.style.transform = ''; this.symbol.look(0,0); return; }
    const rect = this.host.getBoundingClientRect();
    const symRect = this.symbol.el.getBoundingClientRect();
    if (pointer.has) {
      const cx = symRect.left + symRect.width / 2;
      const cy = symRect.top + symRect.height / 2;
      const reach = Math.max(rect.width, 420);
      const dx = Math.max(-1, Math.min(1, (pointer.x - cx) / reach));
      const dy = Math.max(-1, Math.min(1, (pointer.y - cy) / reach));
      this.look.x += (dx * 2 - this.look.x) * Math.min(1, dt * 8);
      this.look.y += (dy * 2 - this.look.y) * Math.min(1, dt * 8);
    } else {
      this.look.x *= 0.92;
      this.look.y *= 0.92;
    }
    this.symbol.look(this.look.x, this.look.y);
    if (t === 3 && this.hero) {
      const inside = pointer.has && pointer.x > rect.left && pointer.x < rect.right && pointer.y > rect.top && pointer.y < rect.bottom;
      const tx = inside ? ((pointer.y - rect.top) / rect.height - 0.5) * -10 : 0;
      const ty = inside ? ((pointer.x - rect.left) / rect.width - 0.5) * 12 : 0;
      const k = 120;
      const c = 15;
      const sub = Math.min(dt, 0.032);
      this.tilt.vx += (k * (tx - this.tilt.x) - c * this.tilt.vx) * sub;
      this.tilt.vy += (k * (ty - this.tilt.y) - c * this.tilt.vy) * sub;
      this.tilt.x += this.tilt.vx * sub;
      this.tilt.y += this.tilt.vy * sub;
      this.wrap.style.transform = `perspective(1100px) rotateX(${this.tilt.x.toFixed(2)}deg) rotateY(${this.tilt.y.toFixed(2)}deg)`;
    } else if (this.wrap.style.transform) {
      this.wrap.style.transform = '';
    }
  }

  draw(now) {
    const S = this.size;
    if (!S) return;
    const t = this.tier();
    const g = this.ctx;
    const p = colors();
    const pal=this.alarmPalette?p:{...p,signal:p.ink};
    const dpr = this.dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, S, S);
    const v = (k) => this.v[k].x;
    const alarm = clamp01(v('alarm'));
    const rgb = mixRgb(pal.ink, pal.signal, alarm);
    const col = (a) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
    const ink = (a) => `rgba(${pal.ink.join(',')},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
    const cx = S / 2;
    const cy = S / 2;
    const dim = clamp01(v('dim'));
    const gate = clamp01(v('gate'));
    const open = v('open');
    const frost = clamp01(v('frost'));
    const lock = clamp01(v('lock'));
    const dry = clamp01(v('dry'));
    const Rb = this.ringRadius();

    const glow = g.createRadialGradient(cx, cy, S * 0.04, cx, cy, S * 0.52);
    glow.addColorStop(0, col((pal.light ? 0.07 : 0.11) * (1 - dim * 0.6)));
    glow.addColorStop(1, col(0));
    g.fillStyle = glow;
    g.fillRect(0, 0, S, S);

    if (t === 3 && pointer.has && this.hero) {
      const r = this.host.getBoundingClientRect();
      const px = ((pointer.x - r.left) / r.width) * S;
      const py = ((pointer.y - r.top) / r.height) * S;
      if (px > -40 && py > -40 && px < S + 40 && py < S + 40) {
        const spot = g.createRadialGradient(px, py, 0, px, py, S * 0.28);
        spot.addColorStop(0, ink(0.07));
        spot.addColorStop(1, ink(0));
        g.fillStyle = spot;
        g.fillRect(0, 0, S, S);
      }
    }

    g.save();
    g.globalCompositeOperation = 'destination-in';
    const feather = g.createRadialGradient(cx, cy, S * 0.41, cx, cy, S * 0.5);
    feather.addColorStop(0, '#fff');
    feather.addColorStop(1, 'transparent');
    g.fillStyle = feather;
    g.fillRect(0, 0, S, S);
    g.restore();

    const dashed = open > 0.3 || dry > 0.5 || (this.id === 'unknown');
    const gap = 0.2 * gate + 0.9 * clamp01(open) + (this.id === 'setup' ? 0.35 : 0);
    g.lineCap = 'round';
    g.lineWidth = Math.max(1, S * (this.hero ? 0.0046 : 0.016));
    const invite = clamp01(v('invite'));
    const breathe = invite ? 0.5 + 0.5 * Math.sin(now / 520) : 0;
    g.strokeStyle = col((0.88 - dim * 0.55) * (1 + breathe * 0.25));
    g.setLineDash(dashed ? [S * 0.022, S * 0.016] : []);
    g.beginPath();
    g.arc(cx, cy, Rb, GATE + gap / 2, GATE + TAU - gap / 2);
    g.stroke();
    g.setLineDash([]);

    if (lock > 0.02) {
      g.strokeStyle = col(0.55 * lock);
      g.lineWidth = Math.max(1, S * 0.003);
      g.beginPath();
      g.arc(cx, cy, Rb * 0.9, 0, TAU);
      g.stroke();
    }

    const tickR = Rb + S * (this.hero ? 0.026 : 0.05);
    const count = this.hero ? (this.tinyOrnaments&&S<108?Math.max(16,Math.min(48,Math.floor(S/2/8)*8)):96) : 48;
    const long = new Path2D();
    const short = new Path2D();
    for (let i = 0; i < count; i++) {
      const a = (i * TAU) / count + this.spin * (this.hero ? 1 : 0);
      const isLong = i % 8 === 0;
      const len = S * (isLong ? 0.016 : 0.007) * (this.hero ? 1 : 1.4);
      const path = isLong ? long : short;
      path.moveTo(cx + Math.cos(a) * tickR, cy + Math.sin(a) * tickR);
      path.lineTo(cx + Math.cos(a) * (tickR + len), cy + Math.sin(a) * (tickR + len));
    }
    g.lineWidth = Math.max(0.8, S * 0.0025);
    g.strokeStyle = col(0.42 * (1 - dim * 0.6) + 0.3 * this.beat);
    g.stroke(long);
    g.strokeStyle = col(0.2 * (1 - dim * 0.6));
    g.stroke(short);

    if (this.progress != null && this.hero) {
      const R3 = tickR + S * 0.052;
      g.lineCap = 'round';
      g.lineWidth = Math.max(1.5, S * 0.006);
      g.strokeStyle = col(0.12);
      g.beginPath();
      g.arc(cx, cy, R3, 0, TAU);
      g.stroke();
      g.strokeStyle = col(0.85);
      g.beginPath();
      g.arc(cx, cy, R3, -Math.PI / 2, -Math.PI / 2 + TAU * clamp01(this.progressShown));
      g.stroke();
    }

    const sweep = clamp01(v('sweep'));
    if (sweep > 0.02) {
      const ang = t >= 2 ? this.sweepAngle : -0.6;
      if (g.createConicGradient) {
        const cone = g.createConicGradient(ang - TAU * 0.28, cx, cy);
        cone.addColorStop(0, col(0));
        cone.addColorStop(0.28, col(0.26 * sweep));
        cone.addColorStop(0.2801, col(0));
        cone.addColorStop(1, col(0));
        g.save();
        g.beginPath();
        g.arc(cx, cy, Rb * 0.98, 0, TAU);
        g.clip();
        g.fillStyle = cone;
        g.fillRect(0, 0, S, S);
        g.restore();
      }
      g.strokeStyle = col(0.7 * sweep);
      g.lineWidth = Math.max(1, S * 0.003);
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(ang) * Rb, cy + Math.sin(ang) * Rb);
      g.stroke();
    }

    if (this.hero) this.drawTunnel(g, col, gate, dry, t);
    if (this.hero && (!this.tinyOrnaments||!this.suppressPeerStamps)) this.drawIcons(g, col, ink, Rb, { dim, frost, open, lock, dry, t, S, cx, cy });
    else if(this.tinyOrnaments&&this.boxes.length){this.setHover(-1);this.boxes=[];}
    // Tiny or tall-compact layouts must keep the approved large, readable shield. Keep the exact orbit
    // state/timing, but omit unreadable peer stamps; drawing returns on resize.


    if (frost > 0.02) {
      if (!this.frostImg) this.frostImg = frostImage(Math.round(S), pal.ink);
      const inner = Math.max(0, Rb * (1 - frost * 0.94));
      g.save();
      g.beginPath();
      g.arc(cx, cy, Rb, 0, TAU);
      g.arc(cx, cy, inner, 0, TAU);
      g.clip('evenodd');
      g.globalAlpha = Math.min(1, frost * 1.6) * (this.hero ? 0.85 : 0.55);
      g.drawImage(this.frostImg, 0, 0, S, S);
      const veil = g.createRadialGradient(cx, cy, inner, cx, cy, Rb);
      veil.addColorStop(0, ink(0.0));
      veil.addColorStop(1, ink(0.2 * frost));
      g.globalAlpha = 1;
      g.fillStyle = veil;
      g.fillRect(0, 0, S, S);
      g.restore();
      if (frost > 0.04 && frost < 0.98 && this.hero) {
        g.strokeStyle = ink(0.55 * Math.sin(frost * Math.PI));
        g.lineWidth = Math.max(1, S * 0.003);
        g.beginPath();
        g.arc(cx, cy, inner, 0, TAU);
        g.stroke();
      }
    }

    const crack = clamp01(v('crack'));
    if (crack > 0.02) {
      this.cracks ||= crackLines(S);
      g.strokeStyle = `rgba(${pal.signal.join(',')},${(0.9 * crack).toFixed(3)})`;
      g.lineWidth = Math.max(1, S * 0.004);
      g.lineJoin = 'round';
      for (const line of this.cracks) {
        const upto = Math.max(2, Math.round(line.length * crack));
        g.beginPath();
        g.moveTo(line[0][0], line[0][1]);
        for (let i = 1; i < upto; i++) g.lineTo(line[i][0], line[i][1]);
        g.stroke();
      }
    }

    for (const r of this.ripples) {
      const p = 1 - (1 - r.p) ** 3;
      g.strokeStyle = col((1 - r.p) * 0.55 * r.power);
      g.lineWidth = Math.max(0.8, S * 0.004 * (1 - r.p));
      g.beginPath();
      g.arc(cx, cy, S * (0.17 + p * 0.38 * r.power), 0, TAU);
      g.stroke();
    }

    if (this.particles.length) {
      for (const q of this.particles) {
        const a = Math.max(0, q.life / q.max);
        const base = q.dust ? 0.18 : 0.8;
        g.fillStyle = q.red ? `rgba(${pal.signal.join(',')},${(a * 0.9).toFixed(3)})` : col(a * base);
        g.fillRect(q.x - q.s / 2, q.y - q.s / 2, q.s, q.s);
      }
    }

    if (this.flash > 0.01) {
      const veil = g.createRadialGradient(S / 2, S / 2, S * 0.08, S / 2, S / 2, S * 0.5);
      veil.addColorStop(0, `rgba(${pal.signal.join(',')},${(this.flash * 0.3).toFixed(3)})`);
      veil.addColorStop(1, `rgba(${pal.signal.join(',')},0)`);
      g.fillStyle = veil;
      g.fillRect(0, 0, S, S);
    }
  }

  drawTunnel(g, col, gate, dry, t) {
    const S = this.size;
    if (gate < 0.02) {
      const [gx, gy] = this.gatePoint();
      g.fillStyle = col(0.7);
      g.beginPath();
      g.arc(gx, gy, S * 0.006, 0, TAU);
      g.fill();
      return;
    }
    const upto = gate;
    const steps = 44;
    const line = g.createLinearGradient(...this.gatePoint(), S, S * 0.1);
    line.addColorStop(0, col(0.75));
    line.addColorStop(1, col(0.14));
    g.strokeStyle = line;
    g.lineWidth = Math.max(1, S * 0.004);
    g.setLineDash(dry > 0.5 ? [S * 0.014, S * 0.012] : []);
    g.beginPath();
    for (let i = 0; i <= steps; i++) {
      const [x, y] = this.bez((i / steps) * upto);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    g.setLineDash([]);
    const [hx, hy] = this.bez(upto);
    g.fillStyle = col(0.9);
    g.beginPath();
    g.arc(hx, hy, S * 0.0055, 0, TAU);
    g.fill();
    const [ax, ay] = this.gatePoint();
    g.strokeStyle = col(0.9);
    g.lineWidth = Math.max(1, S * 0.004);
    g.beginPath();
    g.moveTo(ax + Math.cos(GATE + 1.57) * S * 0.014, ay + Math.sin(GATE + 1.57) * S * 0.014);
    g.lineTo(ax - Math.cos(GATE + 1.57) * S * 0.014, ay - Math.sin(GATE + 1.57) * S * 0.014);
    g.stroke();
    if (t === 0) return;
    for (const p of this.pulses) {
      const at = Math.min(p.t, p.fail ? 0.42 : 1) * upto;
      const [x, y] = this.bez(at);
      const a = p.fail ? Math.max(0, 1 - p.t / 0.6) : Math.max(0, 1 - Math.max(0, p.t - 0.85) * 5);
      if (t === 3) {
        const halo = g.createRadialGradient(x, y, 0, x, y, S * 0.03);
        halo.addColorStop(0, col(0.9 * a));
        halo.addColorStop(1, col(0));
        g.fillStyle = halo;
        g.beginPath();
        g.arc(x, y, S * 0.03, 0, TAU);
        g.fill();
      }
      g.fillStyle = col(a);
      g.beginPath();
      g.arc(x, y, S * 0.0065, 0, TAU);
      g.fill();
      g.strokeStyle = col(0.5 * a);
      g.lineWidth = Math.max(1, S * 0.003);
      g.beginPath();
      for (let i = 0; i <= 10; i++) {
        const [px, py] = this.bez(Math.max(0, at - (0.14 * (10 - i)) / 10));
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.stroke();
    }
  }

  drawIcons(g, col, ink, Rb, { dim, frost, open, lock, dry, t, S, cx, cy }) {
    const list = this.icons;
    if (!list.length) return;
    const n = list.length;
    const first = Math.min(n, 10);
    const size = S * (n <= 3 ? 0.098 : n <= 6 ? 0.086 : 0.074) * this.peerScale;
    const Ro = S * this.peerRadius * (1 + 0.22 * open - 0.12 * lock);
    g.strokeStyle = ink(0.07);
    g.lineWidth = Math.max(0.8, S * 0.002);
    g.beginPath();
    g.arc(cx, cy, Ro, 0, TAU);
    g.stroke();
    const alpha = (1 - dim * 0.55) * (1 - frost * 0.35) * (dry > 0.5 ? 0.7 : 1);
    const boxes = [];
    list.slice(0, 16).forEach((icon, i) => {
      const ring = i < first ? 0 : 1;
      const index = ring ? i - first : i;
      const per = ring ? Math.min(n - first, 6) : first;
      const R = ring ? Ro * 0.62 : Ro;
      const dir = ring ? -1 : 1;
      const a = dir * this.spin + (index * TAU) / per + (ring ? 0.5 : 0);
      const x = cx + Math.cos(a) * R;
      const y = cy + Math.sin(a) * R;
      if (t === 3 && frost < 0.3 && !ring) {
        g.strokeStyle = col(0.12);
        g.lineWidth = Math.max(0.8, S * 0.0026);
        g.beginPath();
        g.arc(cx, cy, R, a - 0.3 * dir, a, dir < 0);
        g.stroke();
      }
      const hs = this.hoverScale[i]?.x ?? 0;
      const half = (size * (1 + 0.42 * hs)) / 2;
      boxes[i] = { x, y, half: size / 2, name: icon.name, path: icon.path };
      g.save();
      g.globalAlpha = Math.min(1, alpha + 0.4 * hs);
      g.fillStyle = ink(0.1);
      g.strokeStyle = ink(0.16);
      g.lineWidth = 1;
      g.beginPath();
      g.roundRect(x - half, y - half, half * 2, half * 2, half * 0.42);
      g.fill();
      g.stroke();
      if (icon.img) {
        const p = half * 0.72;
        g.drawImage(icon.img, x - p, y - p, p * 2, p * 2);
      } else {
        g.fillStyle = ink(0.85);
        g.font = `600 ${Math.round(half * 0.95)}px "Segoe UI Variable Display", "Segoe UI", sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(icon.letter || '?', x, y + half * 0.04);
      }
      if (frost > 0.05) {
        g.globalAlpha = 0.4 * frost;
        g.fillStyle = ink(0.5);
        g.beginPath();
        g.roundRect(x - half, y - half, half * 2, half * 2, half * 0.42);
        g.fill();
      }
      g.restore();
    });
    this.boxes = boxes;
    const hb = boxes[this.hover];
    if (hb) {
      this.tip.style.left = `${(hb.x / S) * 100}%`;
      this.tip.style.top = `${((hb.y - hb.half * 1.6) / S) * 100}%`;
    }
    if (n > 16) {
      g.fillStyle = ink(0.6);
      g.font = `600 ${Math.round(S * 0.03)}px "Segoe UI Variable Text", "Segoe UI", sans-serif`;
      g.textAlign = 'center';
      g.fillText(`+${n - 16}`, cx, cy + Ro + size);
    }
  }

  destroy() {
    all.delete(this);
    this.events?.abort();
    this.guardMedia?.removeEventListener('change',this.guardChanged);
    this.resizer.disconnect();
    this.viewer.disconnect();
    this.unsubscribe();
    wake.delete(this.onWake);
    this.symbol.destroy();
  }
}

function kick() {
  if (!raf && fx.active() && all.size) raf = requestAnimationFrame(loop);
}

function loop(now) {
  raf = 0;
  let again = false;
  for (const s of all) {
    if (!s.host.isConnected) {
      if (s.retainWhenDetached) { s.symbol.setVisible(false); s.stopEffects(); }
      else s.destroy();
      continue;
    }
    if (!fx.active() || !s.inView) { s.symbol.setIdleActive(false); continue; }
    const t = s.tier();
    const live = t >= 2 && s.hero && (performance.now() - pointer.t <= IDLE_MS || s.drag);
    s.symbol.setIdleActive(Boolean(live));
    // A settled card/mini has no periodic redraw. An idle hero settles and
    // wakes only on real interaction/state/visibility, never a repeating timer.
    if (!s.dirty && s.settled && !live) continue;
    const interval = 1000 / (s.sleepAmount > 0.9 ? 12 : FPS_CAP[t] || 60);
    if (!s.dirty && s.lastDraw && now - s.lastDraw < interval - 2) {
      again = again || Boolean(live) || !s.settled;
      continue;
    }
    const step = s.lastDraw ? Math.min(0.1, (now - s.lastDraw) / 1000) : 0.016;
    s.lastDraw = now;
    const moving = s.spend(step, now);
    s.settled = !moving;
    s.pointerEffects(step);
    const t0 = performance.now();
    s.draw(now);
    s.stats.ms = s.stats.ms * 0.9 + (performance.now() - t0) * 0.1;
    s.stats.frames += 1;
    s.dirty = false;
    again = again || Boolean(live) || moving;
  }
  if (again) raf = requestAnimationFrame(loop);
}

fx.on((what) => {
  if (!fx.active()) { cancelAnimationFrame(raf); raf=0; }
  if (what === 'visibility' || what === 'tier') kick();
});
