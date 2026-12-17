export const TIERS = ['static', 'minimal', 'balanced', 'max'];
export const MODES = ['adaptive', 'max', 'balanced', 'minimal', 'static'];

const WINDOW_MS = 2000;
const BAD_FPS = 44;
const GOOD_FPS = 56;
const BAD_WINDOWS = 2;
const GOOD_WINDOWS_TO_RISE = 15;
const MIN_HOLD_MS = 20000;
const RISE_HOLD_MS = 90000;
const FLAP_WINDOW_MS = 600000;
const LONGTASK_MS = 200;
const LONGTASKS_BAD = 3;
const HEAP_PRESSURE = 0.85;

const listeners = new Set();
const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');

export function allowsMotion() {
  return fx.tier() >= 2 && fx.active() && !mqReduce.matches;
}

const s = {
  mode: 'adaptive',
  auto: 3,
  ceiling: 3,
  tier: 3,
  reason: 'start',
  visible: !document.hidden,
  fps: 0,
  changedAt: 0,
  degrades: [],
  locked: false,
  battery: null,
};

let sampler = 0;
let frames = 0;
let windowStart = 0;
let bad = 0;
let good = 0;
let longTasks = [];

export const fx = {
  tier: () => s.tier,
  name: () => TIERS[s.tier],
  mode: () => s.mode,
  reason: () => s.reason,
  ceiling: () => s.ceiling,
  fps: () => s.fps,
  active: () => s.visible,
  on(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  setMode,
  init,
  snapshot: () => ({ mode: s.mode, tier: s.tier, ceiling: s.ceiling, reason: s.reason, fps: s.fps, visible: s.visible, locked: s.locked }),
};

function emit(what) {
  listeners.forEach((fn) => fn(what));
}

function apply(reason) {
  const next = s.mode === 'adaptive' ? Math.min(s.auto, s.ceiling) : TIERS.indexOf(s.mode);
  const changed = next !== s.tier;
  s.tier = next;
  s.reason = s.mode === 'adaptive' ? reason || s.reason : 'manual';
  document.documentElement.dataset.fx = TIERS[s.tier];
  document.documentElement.dataset.fxMode = s.mode;
  if (changed) s.changedAt = performance.now();
  emit(changed ? 'tier' : 'info');
  restartSampler();
}

function computeCeiling() {
  let ceiling = 3;
  let reason = 'device';
  const lower = (value, why) => {
    if (value < ceiling) {
      ceiling = value;
      reason = why;
    }
  };
  if (mqReduce.matches) lower(0, 'reduceMotion');
  if (s.battery && !s.battery.charging && s.battery.level < 0.2) lower(1, 'batteryLow');
  else if (s.battery && !s.battery.charging) lower(2, 'battery');
  const mem = navigator.deviceMemory;
  if (mem && mem <= 2) lower(1, 'lowMemory');
  else if (mem && mem <= 4) lower(2, 'lowMemory');
  const cores = navigator.hardwareConcurrency || 8;
  if (cores <= 2) lower(1, 'slowCpu');
  else if (cores <= 4) lower(2, 'slowCpu');
  const heap = performance.memory;
  if (heap && heap.usedJSHeapSize / heap.jsHeapSizeLimit > HEAP_PRESSURE) lower(1, 'memoryPressure');
  return { ceiling, reason };
}

function recompute(why) {
  const { ceiling, reason } = computeCeiling();
  s.ceiling = ceiling;
  if (s.mode === 'adaptive' && s.auto >= ceiling && ceiling < 3) apply(reason);
  else apply(why || s.reason);
}

function setMode(mode) {
  if (!MODES.includes(mode)) return;
  s.mode = mode;
  if (mode === 'adaptive') {
    s.auto = 3;
    s.locked = false;
    s.degrades = [];
  }
  apply('manual');
}

function stepDown(reason) {
  const now = performance.now();
  if (now - s.changedAt < MIN_HOLD_MS || Math.min(s.auto, s.ceiling) <= 1) return;
  s.auto = Math.min(s.auto, s.ceiling) - 1;
  s.degrades = s.degrades.filter((t) => now - t < FLAP_WINDOW_MS).concat(now);
  if (s.degrades.length >= 2) s.locked = true;
  bad = 0;
  good = 0;
  apply(reason);
}

function stepUp() {
  const now = performance.now();
  if (s.locked || s.auto >= s.ceiling || now - s.changedAt < RISE_HOLD_MS) return;
  s.auto += 1;
  good = 0;
  apply('recovered');
}

function judge(fps, longCount) {
  s.fps = Math.round(fps);
  const heap = performance.memory;
  if (heap && heap.usedJSHeapSize / heap.jsHeapSizeLimit > HEAP_PRESSURE) {
    s.ceiling = Math.min(s.ceiling, 1);
    if (s.auto > 1) {
      s.auto = 1;
      apply('memoryPressure');
      return;
    }
  }
  if (fps < BAD_FPS || longCount >= LONGTASKS_BAD) {
    bad += 1;
    good = 0;
    if (bad >= BAD_WINDOWS) stepDown(longCount >= LONGTASKS_BAD ? 'cpuLoad' : 'lowFps');
  } else {
    bad = 0;
    if (fps >= GOOD_FPS && (good += 1) >= GOOD_WINDOWS_TO_RISE) stepUp();
  }
  emit('info');
}

function tick(now) {
  sampler = 0;
  if (!(s.mode === 'adaptive' && s.visible && s.tier >= 1)) return;
  if (!windowStart) windowStart = now;
  frames += 1;
  if (now - windowStart >= WINDOW_MS) {
    const fps = (frames * 1000) / (now - windowStart);
    const cutoff = now - 6000;
    longTasks = longTasks.filter((t) => t > cutoff);
    judge(fps, longTasks.length);
    frames = 0;
    windowStart = now;
  }
  sampler = requestAnimationFrame(tick);
}

function restartSampler() {
  cancelAnimationFrame(sampler);
  sampler = 0;
  frames = 0;
  windowStart = 0;
  if (s.mode === 'adaptive' && s.visible && s.tier >= 1) sampler = requestAnimationFrame(tick);
}

function setVisible(visible) {
  if (visible === s.visible) return;
  s.visible = visible;
  emit('visibility');
  if (visible) document.dispatchEvent(new CustomEvent('nullora:wake'));
  restartSampler();
}

async function pollWindow(win) {
  try {
    const [shown, minimized] = await Promise.all([win.isVisible(), win.isMinimized()]);
    setVisible(!document.hidden && shown && !minimized);
  } catch {
    setVisible(!document.hidden);
  }
}

function init(initialMode, win = null) {
  s.mode = MODES.includes(initialMode) ? initialMode : 'adaptive';
  if (s.mode === 'adaptive') s.auto = 3;
  document.addEventListener('visibilitychange', () => setVisible(!document.hidden));
  mqReduce.addEventListener('change', () => recompute('reduceMotion'));
  if (win) setInterval(() => pollWindow(win), 2500);
  if (window.PerformanceObserver?.supportedEntryTypes?.includes('longtask')) {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (e.duration >= LONGTASK_MS) longTasks.push(performance.now());
    }).observe({ entryTypes: ['longtask'] });
  }
  if (navigator.getBattery) {
    navigator
      .getBattery()
      .then((b) => {
        s.battery = b;
        const update = () => recompute();
        b.addEventListener('chargingchange', update);
        b.addEventListener('levelchange', update);
        update();
      })
      .catch(() => {});
  }
  recompute('start');
}
