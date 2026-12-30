import { studioShot, drawStudioPath } from './motion-studio.js';
import { fx } from './fx.js';
import { effectiveMotionLab, isMotionLabConfig, normalizeMotionLab } from './motion-policy.js';
import { MOTION_RECIPES, GLASS_SCENES, recipeFor } from './motion-recipes.js';

const HARD_LIMIT = 6;
const PREVIEW_SCOPE = Symbol('motion-lab-preview');
const byId = new Map(MOTION_RECIPES.map((recipe) => [recipe.id, recipe]));
const CRITICAL = '.hold-confirm,.emergency-hold,[data-motion-critical],.toast.alarm,[data-tone="alarm"]';
const SIGNATURE = Object.freeze({'shell-reveal':'glass-awaken','route-enter':'glass-glide','inspector-reveal':'glass-focus','disclosure-open':'glass-focus','catalog-save':'glass-seal','exit-cue':'glass-release'});
const FAMILY_OPTICS=Object.freeze({
  navigation:['flow','droplet'],surfaces:['swell','rim'],controls:['snap','caustic'],
  state:['ease','lens'],loading:['spring','meniscus'],feedbackLifecycle:['settling','tide']
});
const isGlass=id=>Object.hasOwn(GLASS_SCENES,id);
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

function intersect(a, b) {
  const left = Math.max(a.left, b.left), top = Math.max(a.top, b.top);
  const right = Math.min(a.right, b.right), bottom = Math.min(a.bottom, b.bottom);
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

// Measure only once per explicit event. The decoration has its own clip; it
// never changes an interactive element's transform, box, opacity or content.
function visibleRect(target, win) {
  const viewport = { left: 0, top: 0, right: win.innerWidth, bottom: win.innerHeight };
  let box = intersect(target.getBoundingClientRect(), viewport);
  for (let ancestor = target.parentElement; ancestor; ancestor = ancestor.parentElement) {
    if (ancestor === target.ownerDocument?.body) break;
    if (ancestor.matches?.('#page,#nav,.set-scroll,.dialog-body,.drawer-body,.picker-results,.appchooser-results')) {
      box = intersect(box, ancestor.getBoundingClientRect());
      if (box.width < 8 || box.height < 8) return null;
    }
  }
  return Object.values(box).every(Number.isFinite) && box.width >= 8 && box.height >= 8 ? box : null;
}

// Geometries are original, local ornaments. Large hosts get an edge or outline,
// never a filled panel over text. Orbits are localized arcs, not full-page spins.
export function motionGeometry(recipe, width, height) {
  const pad = Math.min(3, width / 8, height / 8);
  const availableW = width - 2 * pad, availableH = height - 2 * pad;
  const anchor = recipe.anchor;
  const orbit = recipe.shape === 'orbit';
  let kind = recipe.kind;
  if (orbit) kind = kind === 'halo' ? 'halo' : 'marker';
  let w, h, left, top;
  if (kind === 'frame') {
    w = availableW; h = availableH;
    left = pad; top = pad;
  } else if (kind === 'marker' || kind === 'halo') {
    const wanted = kind === 'halo' ? 66 : 30;
    const d = Math.min(availableW, availableH, wanted * (.64 + recipe.span * .42));
    w = h = d;
    left = anchor === 'start' ? pad : (anchor === 'end' || anchor === 'frame' || (orbit && width > 90 && (anchor === 'top' || anchor === 'bottom'))) ? width - pad - d : (width - d) / 2;
    top = anchor === 'top' || anchor === 'frame' ? pad : anchor === 'bottom' ? height - pad - d : (height - d) / 2;
  } else {
    const vertical = anchor === 'start' || anchor === 'end';
    const thickness = Math.min(8, Math.max(3, recipe.thickness * 2.4));
    w = vertical ? Math.min(availableW, thickness) : Math.max(1, Math.min(availableW, 250, availableW * recipe.span));
    h = vertical ? Math.max(1, Math.min(availableH, 180, availableH * recipe.span)) : Math.min(availableH, thickness);
    left = anchor === 'start' ? pad : anchor === 'end' ? width - pad - w : (width - w) / 2;
    top = anchor === 'top' ? pad : anchor === 'bottom' ? height - pad - h : (height - h) / 2;
  }
  return { kind, left, top, width: w, height: h, radius: kind === 'frame' ? clamp(Math.min(w, h) * .17, 3, 14) : kind === 'rail' ? 4 : Math.min(w, h) / 2 };
}

const boxStyle = (node, box) => Object.assign(node.style, {
  left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`,
});

/** Injectable browser-only effect controller. No service, IPC, timers for real
 *  actions, raw DOM clones, external assets or continuous animation loops. */
export function createMotionEngine({ doc, win, environment, observeEnvironment = () => () => {} }) {
  let config = normalizeMotionLab(null);
  let overlay = null;
  let removalObserver = null;
  let destroyed = false;
  let cancelling = false;
  const records = new Set();
  const listeners = new Set();
  const emit = (event) => {
    for (const listener of listeners) {
      // A consumer of decorative events must never interrupt a real UI action.
      try { listener(event); } catch { /* decorative only */ }
    }
  };

  function gate(override = config, { preview = false, budget = false } = {}) {
    const env = environment();
    return effectiveMotionLab(override, {
      ...env, preview, activeCount: budget ? records.size : 0,
      fallback: doc.documentElement?.dataset?.stateTone === 'alarm' || doc.documentElement?.dataset?.historicalAlarm==='true' || Boolean(env.fallback),
    });
  }

  function snapshot(override = config, { preview = false } = {}) {
    const normalized = normalizeMotionLab(override);
    return { ...gate(override, { preview }), config: normalized,
      activeCount: records.size,
      cinematicActive: [...records].some(record=>record.long),
      activeRecipes: [...records].map(({ id, family, style, intensity, preview, long }) => ({ id, family, style, intensity, preview, long })),
    };
  }

  function ensureOverlay() {
    if (overlay?.isConnected) return overlay;
    overlay = doc.createElement('div');
    overlay.className = 'motion-lab-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    doc.body.append(overlay);
    return overlay;
  }

  function cleanup(record, status) {
    if (!records.delete(record)) return;
    win.clearTimeout(record.timer);
    for(const other of record.secondary)try{other.cancel();}catch{/* release both ornaments */}
    record.clip.remove();
    if (!records.size) { overlay?.remove(); overlay = null; removalObserver?.disconnect(); removalObserver = null; }
    emit({ type: status, recipeId: record.id, family: record.family, style: record.style, intensity: record.intensity, preview: record.preview });
    try { record.onFinish?.({ status }); } catch { /* preview cleanup must finish */ }
  }

  function cancel(record) {
    if (!records.has(record)) return;
    try { record.animation?.cancel(); } catch { /* still release the visual */ }
    cleanup(record, 'cancelled');
  }

  const isDeparture = (record) => ['dialog-exit', 'toast-exit', 'exit-cue','glass-release'].includes(record.id);
  function watchRemoval() {
    if (removalObserver || typeof win.MutationObserver !== 'function') return;
    // Observe only while finite cues exist. This is cancellation-only, never an
    // animation trigger, DOM clone or per-frame layout measurement. It prevents
    // a decorative mark from surviving an asynchronously removed/hidden host.
    removalObserver = new win.MutationObserver(() => {
      for (const record of [...records]) if (!isDeparture(record) &&
        (!record.target.isConnected || record.target.closest?.('[hidden],[inert]'))) cancel(record);
    });
    removalObserver.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'inert'] });
  }

  function cancelScope(scope) {
    for (const record of [...records]) if (record.scope === scope) cancel(record);
  }
  function cancelAll() {
    if (cancelling) return;
    cancelling = true;
    try { for (const record of [...records]) cancel(record); }
    finally { cancelling = false; }
  }

  const newLook=()=>doc.documentElement?.dataset?.lookStyle==='glass';
  function cancelCinematic(event){
    // The gallery Stop command must stay enabled through its real click/key
    // activation. That command cancels via its own handler; every other input
    // interrupts the scenery before normal app handling.
    const stop=event?.target?.closest?.('[data-motion-preview-stop]');
    if(stop&&(event.type==='pointerdown'||(event.type==='keydown'&&['Enter',' '].includes(event.key))))return;
    for(const record of [...records])if(record.long)cancel(record);
  }
  function play(target, id, options = {}) {
    const { direction = 1, finish = 'edge', scope = target, preview = false, config: override, onFinish, immersive=false } = options;
    let {pace=null,mark=null}=options;
    const selected = preview ? override ?? config : config;
    if(destroyed||cancelling||!target?.isConnected||target.closest?.(CRITICAL)||!isMotionLabConfig(selected))return null;
    const before=gate(selected,{preview});
    const capable=before.active&&before.tier===3;
    // On the new look only, explicit Apply enables long signatures. A gallery
    // Play action may preview a selected scene without saving a preference.
    const signature=!preview&&newLook()&&selected.enabled&&selected.cinematic===true&&capable&&Object.hasOwn(SIGNATURE,id)?SIGNATURE[id]:null;
    if(signature){
      id=signature;
      if(id==='glass-awaken')target=doc.querySelector?.('.glass-visual')||doc.querySelector?.('#nav')||target;
      if(id==='glass-glide'){
        const route=doc.querySelector?.('#nav [aria-current="page"]');
        if(route?.dataset?.page==='safety')return null;
        target=route||doc.querySelector?.('#nav')||target;
      }
    }
    const long=isGlass(id)&&capable&&(preview?immersive===true:(newLook()&&selected.enabled&&selected.cinematic===true));
    // New directly hooked Studio shots also have a genuine short recipe in
    // ordinary Lab mode or under a device cap. Old cinema-only IDs keep their contract.
    if(!preview&&isGlass(id)&&!long&&!studioShot(id))return null;
    const recipe = byId.get(id);
    if (destroyed || cancelling || !recipe || !target?.isConnected || !doc.body || target.closest?.('[hidden],[inert]') || target.closest?.(CRITICAL)) return null;
    if (target.closest?.('.dialog')?.querySelector?.('.hold-confirm,.emergency-hold,[data-motion-critical]')) return null;
    if (recipe.family === 'controls' && target.closest?.(':disabled,[aria-disabled="true"]')) return null;
    // The long sequence is a single composition, never queued behind other
    // ornaments; keep at most three decorative layers during it.
    if(long)cancelAll();
    else if([...records].some(v=>v.long))return null;
    if(!preview&&capable&&newLook()&&selected.cinematic===true&&!isGlass(id)){
      [pace,mark]=FAMILY_OPTICS[recipe.family];
    }
    // A constrained device gets the original short one-node fallback, even
    // if a richer gallery selection was requested.
    if(!capable){pace=null;mark=null;}
    // At most one occurrence of the same family+target/scope; another action may
    // replace it, but a full unrelated budget simply drops an optional effect.
    const prior = [...records].find((record) => record.scope === scope && record.id === id);
    if (prior) cancel(prior);
    const effective = gate(selected, { preview, budget: true });
    const family = effective.families?.[recipe.family];
    if (!effective.active || !family?.active || records.size >= Math.min(HARD_LIMIT, effective.maxConcurrent)) return null;
    const planned = recipeFor(id, family, { direction, finish, pace, mark, cinematic:long });
    if (!planned) return null;
    const box = visibleRect(target, win);
    if (!box) return null;
    const geometry = motionGeometry(planned, box.width, box.height);
    if (geometry.width < 1 || geometry.height < 1) return null;
    const clip = doc.createElement('div');
    clip.className = 'motion-lab-clip';
    boxStyle(clip, box);
    const shot=capable&&(preview||newLook())&&studioShot(id);
    if(shot){
      clip.dataset.studio=preview?'preview':'live';clip.dataset.chapter=shot.chapter;
      if(!preview&&target.matches?.('.glass-visual'))clip.dataset.stage='hero';
      if(!preview&&target.matches?.('#titlebar .spacer'))clip.dataset.stage='caption';
    }
    const art = doc.createElement('div');
    art.className = 'motion-lab-effect';
    art.dataset.recipe = id;
    art.dataset.family = recipe.family;
    art.dataset.style = planned.style;
    art.dataset.intensity = planned.intensity;
    art.dataset.kind = geometry.kind;
    art.dataset.shape = planned.shape;
    art.dataset.finish = planned.finish;
    art.dataset.axis = planned.axis;
    if (preview) art.dataset.preview = 'true';
    art.setAttribute('aria-hidden', 'true');
    boxStyle(art, geometry);
    art.style.setProperty('--lab-radius', `${geometry.radius}px`);
    art.style.setProperty('--lab-stroke', `${planned.thickness}px`);
    clip.append(art);
    ensureOverlay().append(clip);
    if (typeof art.animate !== 'function') {
      clip.remove(); if (!records.size) { overlay?.remove(); overlay = null; }
      return null;
    }
    let animation;
    const duration = long ? Math.min(3600,planned.options.duration) : Math.min(effective.maxDurationMs, family.maxDurationMs ?? effective.maxDurationMs, planned.options.duration);
    const secondary=[];
    try {
      animation = art.animate(planned.frames, { ...planned.options, duration });
      // Reflections remain in a very narrow perimeter band, away from the
      // semantic contents. Only complete, distinct layers are painted.
      if(capable&&planned.ornament){
        for(const [index,etch] of [planned.ornament.primary,planned.ornament.counter].entries()){
          if(!etch)continue;
          const plate=doc.createElement('div');
          plate.className='motion-glass-mark';
          plate.dataset.mark=etch.mark;
          plate.dataset.pace=planned.ornament.pace;
          plate.dataset.axis=index===0?planned.axis:(planned.axis==='x'?'y':'x');
          plate.dataset.edge=index===0?'first':'counter';
          plate.dataset.scene=id;
          plate.setAttribute('aria-hidden','true');
          if(shot){plate.dataset.studioPath=index===0?'body':'echo';drawStudioPath(plate,shot,index===1);}
          clip.append(plate);
          const track=plate.animate(etch.frames,{duration,iterations:1,fill:'none',easing:'linear'});
          track.finished.catch(()=>{});
          secondary.push(track);
        }
      }
    }
    catch {
      if(animation){animation.finished.catch(()=>{});animation.cancel();}
      for(const v of secondary)try{v.cancel();}catch{/* cleanup */}
      clip.remove(); if (!records.size) { overlay?.remove(); overlay = null; }
      return null;
    }
    const record = { id, family: recipe.family, style: planned.style, intensity: planned.intensity,
      preview, previewConfig: preview ? selected : undefined, scope, target, clip, animation, secondary, long, enriched:secondary.length>0, duration, onFinish, timer: 0 };
    records.add(record);
    watchRemoval();
    // Finished rejects on cancel; cleanup is idempotent and there is a bounded
    // backstop even if a detached/paused animation fails to report completion.
    Promise.resolve(animation.finished).then(() => cleanup(record, 'finished'), () => cleanup(record, 'cancelled'));
    record.timer = win.setTimeout(() => cancel(record), duration + 120);
    emit({ type: 'start', recipeId: record.id, family: record.family, style: record.style, intensity: record.intensity, preview });
    return animation;
  }

  let lastGate = '';
  function syncGate() {
    const live = snapshot();
    const fingerprint = JSON.stringify([live.active, live.tier, live.reason, live.families,newLook()]);
    // Check previews separately because intentionally disabled Lab can preview.
    let remainingLimit = HARD_LIMIT;
    for (const record of [...records]) {
      const current = gate(record.preview ? record.previewConfig ?? config : config, { preview: record.preview });
      const family = current.families?.[record.family];
      const departing = isDeparture(record);
      const cinemaInvalid=record.long&&(current.tier!==3||(!record.preview&&(!newLook()||config.cinematic!==true)));
      const cap=record.long?3600:Math.min(current.maxDurationMs,family?.maxDurationMs??current.maxDurationMs);
      if (cinemaInvalid||(record.enriched&&(current.tier!==3||!record.preview&&!newLook()))||!current.active || !family?.active || family.intensity !== record.intensity || family.style !== record.style ||
          record.duration > cap || (!departing && !record.target.isConnected)) cancel(record);
      else remainingLimit = Math.min(remainingLimit, current.maxConcurrent);
    }
    // On a budget reduction, retain the newest still-valid cue(s) only.
    for (const record of [...records].slice(0, Math.max(0, records.size - remainingLimit))) cancel(record);
    if (fingerprint !== lastGate) { lastGate = fingerprint; emit({ type: 'state' }); }
  }

  function setConfig(value) {
    const next = normalizeMotionLab(value);
    if (JSON.stringify(next) === JSON.stringify(config)) return;
    config = next; cancelAll();
    syncGate();
  }

  function preview(target, id, override, { onFinish, direction = 1, finish = 'edge', pace = null, mark = null, immersive = false } = {}) {
    cancelScope(PREVIEW_SCOPE);
    const selected = override ?? config;
    const animation = play(target, id, { direction, finish, pace, mark, immersive, scope: PREVIEW_SCOPE, preview: true, config: selected, onFinish });
    let stopped = false;
    if (!animation) queueMicrotask(() => { if (!stopped) try { onFinish?.({ status: 'unavailable' }); } catch { /* decorative only */ } });
    return () => { stopped = true; const record = [...records].find((item) => item.animation === animation); if (record) cancel(record); };
  }

  const off = observeEnvironment(syncGate);
  // Decorations are pinned to measured viewport coordinates. Scrolling/resizing
  // cancels them rather than continually measuring or leaving a stale overlay.
  win.addEventListener?.('scroll', cancelAll, { capture: true, passive: true });
  win.addEventListener?.('resize', cancelAll, { passive: true });
  win.addEventListener?.('pagehide', cancelAll);
  // Input always interrupts long scenery before the ordinary app listener.
  // These passive/capture listeners cannot consume a click or key.
  win.addEventListener?.('pointerdown',cancelCinematic,{capture:true,passive:true});
  win.addEventListener?.('keydown',cancelCinematic,{capture:true,passive:true});
  doc.addEventListener?.('visibilitychange', syncGate);
  syncGate();

  return {
    play, preview, snapshot, setConfig, cancelScope, cancelAll,
    isActive(family) { const state = snapshot(); return state.active && (!family || Boolean(state.families?.[family]?.active)); },
    on(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    syncGate,
    destroy() {
      destroyed = true; cancelAll(); off?.(); listeners.clear();
      win.removeEventListener?.('scroll', cancelAll, true);
      win.removeEventListener?.('resize', cancelAll);
      win.removeEventListener?.('pagehide', cancelAll);
      win.removeEventListener?.('pointerdown',cancelCinematic,true);
      win.removeEventListener?.('keydown',cancelCinematic,true);
      doc.removeEventListener?.('visibilitychange', syncGate);
    },
  };
}

function browserEngine() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const contrast = matchMedia('(forced-colors: active)');
  const transparency = matchMedia('(prefers-reduced-transparency: reduce)');
  const monitors = [reduced, contrast, transparency];
  const environment = () => {
    const status = fx.snapshot();
    return { tier: status.tier, ceiling: status.ceiling, reason: status.reason,
      visible: status.visible && !document.hidden, reducedMotion: reduced.matches,
      forcedColors: contrast.matches, reducedTransparency: transparency.matches,
      minimized: status.minimized, batteryLevel: status.batteryLevel, charging: status.charging,
      onBattery: status.onBattery, batteryLow: status.batteryLow,
      ...(Number.isSafeInteger(status.performanceTier) ? { performanceTier: status.performanceTier } : {}),
      lowPower: status.lowPower, fallback: status.fallback,
      supported: typeof document.documentElement?.animate === 'function',
    };
  };
  const observeEnvironment = (listener) => {
    const off = fx.on(listener);
    for (const query of monitors) {
      if (query.addEventListener) query.addEventListener('change', listener);
      else query.addListener?.(listener);
    }
    // The existing status chrome sets this attribute on true alarm. Cancel
    // optional effects immediately even if there is no fx tier change.
    const observer = typeof MutationObserver === 'function' && document.documentElement ? new MutationObserver(listener) : null;
    observer?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-state-tone','data-historical-alarm','data-look-style'] });
    return () => {
      off();
      for (const query of monitors) {
        if (query.removeEventListener) query.removeEventListener('change', listener);
        else query.removeListener?.(listener);
      }
      observer?.disconnect();
    };
  };
  return createMotionEngine({ doc: document, win: window, environment, observeEnvironment });
}

export const motion = typeof window === 'undefined' ? null : browserEngine();
export const previewMotion = (root, id, config, options) => motion.preview(root, id, config, options);
