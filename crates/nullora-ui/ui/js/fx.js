import { effectiveFxTier } from './motion-policy.js';

export const TIERS = ['static', 'minimal', 'balanced', 'max'];
export const MODES = ['adaptive', 'max', 'balanced', 'minimal', 'static'];

const WINDOW_MS = 2000;
const BAD_FPS = 44;
const GOOD_FPS = 56;
const BAD_WINDOWS = 2;
const GOOD_WINDOWS_TO_RISE = 15;
const MIN_HOLD_MS = 5000;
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
  ceilingReason: 'device',
  performanceReason: 'start',
  requestedTier: 3,
  tier: mqReduce.matches || document.hidden ? 0 : 3,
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
let initialized = false;
let polling = null;
let resampleWindow = false;
let nativeEpoch = 0;
let nativeDismissed = false;
let appliedReduce = mqReduce.matches;

// Read the hard safety gate live. A delayed media/visibility event cannot
// advertise an active tier or schedule another decorative frame.
function liveTier(){
  // WebView2 can coalesce a media change while all decorative RAFs are
  // stopped. Read the preference at use time so a disabled tier never sticks
  // after the user turns Reduce Motion off. No new timer or hidden sampler.
  if(initialized && appliedReduce!==mqReduce.matches)recompute('start');
  return mqReduce.matches||document.hidden||!s.visible?0:s.tier;
}
const liveReason = () => document.hidden || !s.visible ? 'hidden' : mqReduce.matches ? 'reduceMotion' : s.reason;
const liveCeiling = () => mqReduce.matches ? 0 : s.ceiling;

export const fx = {
  tier: liveTier,
  name: () => TIERS[liveTier()],
  mode: () => s.mode,
  reason: liveReason,
  ceiling: liveCeiling,
  fps: () => liveTier() ? s.fps : 0,
  active: () => s.visible && !document.hidden,
  previewTier,
  refreshWindow: pollWindow,
  dismissWindow,
  on(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  setMode,
  init,
  snapshot: () => ({
    mode: s.mode, tier: liveTier(), requestedTier: s.requestedTier, ceiling: liveCeiling(),
    performanceTier: s.auto, reason: liveReason(), fps: liveTier() ? s.fps : 0,
    visible: s.visible && !document.hidden, locked: s.locked,
    reducedMotion: mqReduce.matches,
    onBattery: s.battery ? !s.battery.charging : null,
    charging: s.battery?.charging ?? null, batteryLevel: s.battery?.level ?? null,
    batteryLow: Boolean(s.battery && !s.battery.charging && s.battery.level < .2),
  }),
};

function emit(what) {
  listeners.forEach((fn) => fn(what));
}

function environment() {
  return {
    visible: s.visible && !document.hidden,
    reducedMotion: mqReduce.matches,
    onBattery: s.battery ? !s.battery.charging : null,
    charging: s.battery?.charging ?? null, batteryLevel: s.battery?.level ?? null,
    batteryLow: Boolean(s.battery && !s.battery.charging && s.battery.level < .2),
    performanceTier: s.auto, reason: s.ceilingReason,
  };
}

// A forced demonstration can request a tier, but can never bypass the same
// visibility, accessibility, power, device and measured load ceiling.
function previewTier(requested) {
  const mode = TIERS[Number.isInteger(requested) ? Math.min(3, Math.max(0, requested)) : 0];
  return effectiveFxTier(mode, s.auto, s.ceiling, environment()).tier;
}

function apply(reason) {
  const env = environment();
  const result = effectiveFxTier(s.mode, s.auto, s.ceiling, env);
  const changed = result.tier !== s.tier;
  s.tier = result.tier;
  s.requestedTier = result.requestedTier;
  if (!env.visible) s.reason = 'hidden';
  else if (env.reducedMotion) s.reason = 'reduceMotion';
  else if (s.ceiling < result.requestedTier && s.ceiling <= s.auto) s.reason = s.ceilingReason;
  else if (s.auto < result.requestedTier || (s.mode === 'adaptive' && s.auto < s.ceiling)) s.reason = s.performanceReason;
  else s.reason = s.mode === 'adaptive' ? reason || s.ceilingReason : 'manual';
  document.documentElement.dataset.fx = TIERS[s.tier];
  document.documentElement.dataset.fxMode = s.mode;
  if (changed) s.changedAt = performance.now();
  emit(changed ? 'tier' : 'info');
  if (changed || !sampler || !shouldSample()) restartSampler();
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
  appliedReduce=mqReduce.matches; // Before notifying listeners that can query the tier.
  const { ceiling, reason } = computeCeiling();
  s.ceiling = ceiling;
  s.ceilingReason = reason;
  apply(why || reason);
}

function setMode(mode) {
  if (!MODES.includes(mode)) return;
  s.mode = mode;
  if (mode === 'adaptive') {
    s.auto = 3;
    s.locked = false;
    s.degrades = [];
    s.performanceReason = 'start';
  }
  recompute('manual');
}

function stepDown(reason) {
  const now = performance.now();
  if (now - s.changedAt < MIN_HOLD_MS || s.tier <= 1) return;
  s.auto = Math.min(s.auto, s.tier - 1);
  s.performanceReason = reason;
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
  s.performanceReason = 'recovered';
  good = 0;
  apply('recovered');
}

function judge(fps, longCount) {
  s.fps = Math.round(fps);
  const heap = performance.memory;
  if (heap && heap.usedJSHeapSize / heap.jsHeapSizeLimit > HEAP_PRESSURE) {
    s.ceiling = Math.min(s.ceiling, 1);
    s.ceilingReason = 'memoryPressure';
    if (s.tier > 1) {
      s.auto = Math.min(s.auto, 1);
      s.performanceReason = 'memoryPressure';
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

function shouldSample() {
  // Reuse the existing frame sampler for manual high tiers too; there is never
  // a background sampler or a second animation-frame chain for Motion Lab.
  return liveTier() >= 1 && (s.mode === 'adaptive' || s.requestedTier >= 2);
}

function tick(now) {
  sampler = 0;
  if (!shouldSample()) {
    // Synchronize the CSS/observers on the last already-scheduled frame even
    // if the browser delivered the media/visibility event late.
    if (s.tier && (mqReduce.matches || document.hidden || !s.visible)) recompute(liveReason());
    return;
  }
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
  if (!sampler && shouldSample()) sampler = requestAnimationFrame(tick);
}

function restartSampler() {
  cancelAnimationFrame(sampler);
  sampler = 0;
  frames = 0;
  windowStart = 0;
  if (shouldSample()) sampler = requestAnimationFrame(tick);
  else s.fps = 0;
}

function setVisible(visible) {
  if (visible === s.visible) return;
  s.visible = visible;
  if (!visible) longTasks = [];
  recompute(visible ? 'start' : 'hidden');
  emit('visibility');
  if (visible) document.dispatchEvent(new CustomEvent('nullora:wake'));
}

function dismissWindow() {
  // A Windows CloseRequested already hid this HWND. Invalidate captured
  // isVisible replies even when WebView2 still reports a visible document.
  nativeEpoch++;nativeDismissed=true;setVisible(false);
}

function pollWindow(win) {
  // A real native restore may overtake an older isVisible reply. Queue one
  // follow-up observation rather than letting that older result eat the wake.
  if (polling) {resampleWindow=true;return polling;}
  const run=async()=>{
    do {
      resampleWindow=false;
      const epoch=nativeEpoch;
      try {
        const [shown,minimized]=await Promise.all([win.isVisible(),win.isMinimized()]);
        if(!resampleWindow&&epoch===nativeEpoch){
          const visible=!document.hidden&&shown&&!minimized;
          if(visible)nativeDismissed=false;
          setVisible(visible);
        }
      } catch {if(!resampleWindow&&epoch===nativeEpoch)setVisible(!document.hidden&&!nativeDismissed);}
    } while(resampleWindow);
  };
  polling=run().finally(()=>{polling=null;});
  return polling;
}

function init(initialMode, win = null) {
  if (initialized) { setMode(initialMode); return; }
  initialized = true;
  s.mode = MODES.includes(initialMode) ? initialMode : 'adaptive';
  if (s.mode === 'adaptive') s.auto = 3;
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){nativeEpoch++;setVisible(false);}
    else if(win)void pollWindow(win); // A visible document is not a visible HWND.
    else setVisible(true);
  });
  mqReduce.addEventListener('change',()=>recompute(mqReduce.matches?'reduceMotion':'start'));
  if (win) {
    pollWindow(win); setInterval(() => pollWindow(win), 2500);
    // WebView2 visibility can catch up one native focus event after show/unminimize.
    window.addEventListener('focus',()=>pollWindow(win));
  }
  if (window.PerformanceObserver?.supportedEntryTypes?.includes('longtask')) {
    new PerformanceObserver((list) => {
      if (!fx.active()) return;
      for (const e of list.getEntries()) if (e.duration >= LONGTASK_MS) longTasks.push(performance.now());
      longTasks = longTasks.slice(-64);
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
