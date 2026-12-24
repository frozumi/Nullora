// Nullora Motion Lab: original, finite decorative recipes. A style changes
// shape, trajectory and timing; intensity changes travel/duration/visibility.
// Every recipe describes an existing UI event, never a service operation.
const define = (id, family, anchor, kind, axis, gesture, ms, travel, span) =>
  Object.freeze({ id, family, anchor, kind, axis, gesture, ms, travel, span });

export const MOTION_RECIPES = Object.freeze([
  define('route-enter', 'navigation', 'top', 'rail', 'x', 'glide', 300, 1.35, .63),
  define('nav-marker', 'navigation', 'start', 'rail', 'y', 'settle', 240, .82, .72),
  define('segment-select', 'navigation', 'bottom', 'rail', 'x', 'settle', 210, .78, .82),
  define('section-jump', 'navigation', 'start', 'rail', 'y', 'reveal', 270, 1.05, .46),
  define('nav-count', 'navigation', 'end', 'marker', 'y', 'pulse', 195, .38, .52),

  define('card-enter', 'surfaces', 'frame', 'frame', 'y', 'reveal', 300, .8, .88),
  define('row-add', 'surfaces', 'start', 'rail', 'y', 'glide', 230, .7, .74),
  define('disclosure-open', 'surfaces', 'bottom', 'rail', 'x', 'reveal', 250, .85, .58),
  define('dialog-enter', 'surfaces', 'frame', 'frame', 'y', 'settle', 310, .88, .94),
  define('dialog-exit', 'surfaces', 'frame', 'frame', 'y', 'depart', 200, .64, .86),
  define('menu-enter', 'surfaces', 'top', 'rail', 'x', 'reveal', 220, .66, .76),

  define('button-press', 'controls', 'frame', 'frame', 'y', 'burst', 145, .38, .82),
  define('button-hover', 'controls', 'top', 'rail', 'x', 'glide', 175, .54, .62),
  define('icon-action', 'controls', 'center', 'marker', 'x', 'burst', 155, .46, .71),
  define('form-check', 'controls', 'start', 'marker', 'y', 'settle', 165, .4, .55),
  define('switch-toggle', 'controls', 'frame', 'frame', 'x', 'glide', 195, .64, .96),

  define('status-quiet', 'state', 'top', 'rail', 'x', 'breathe', 245, .45, .55),
  define('status-recovery', 'state', 'frame', 'frame', 'y', 'reveal', 300, .75, .9),
  define('badge-count', 'state', 'end', 'marker', 'y', 'settle', 185, .36, .64),
  define('shield-halo', 'state', 'center', 'halo', 'y', 'pulse', 320, .75, .86),
  define('notice-change', 'state', 'start', 'rail', 'y', 'glide', 225, .55, .66),

  define('loading-start', 'loading', 'bottom', 'rail', 'x', 'sweep', 280, 1, .7),
  define('loading-step', 'loading', 'top', 'rail', 'x', 'tick', 195, .62, .48),
  define('loading-success', 'loading', 'end', 'halo', 'y', 'settle', 275, .66, .7),
  define('loading-failure', 'loading', 'start', 'rail', 'y', 'breathe', 225, .42, .62),
  define('loading-cancel', 'loading', 'bottom', 'rail', 'x', 'depart', 180, .48, .55),

  define('toast-enter', 'feedbackLifecycle', 'start', 'rail', 'y', 'reveal', 235, .72, .78),
  define('toast-exit', 'feedbackLifecycle', 'end', 'rail', 'y', 'depart', 160, .52, .48),
  define('copy-success', 'feedbackLifecycle', 'center', 'marker', 'y', 'tick', 205, .48, .6),
  define('shell-reveal', 'feedbackLifecycle', 'top', 'rail', 'x', 'sweep', 320, 1.15, .78),
  define('shell-wake', 'feedbackLifecycle', 'frame', 'frame', 'y', 'breathe', 270, .68, .94),
  define('exit-cue', 'feedbackLifecycle', 'frame', 'frame', 'x', 'depart', 145, .38, .72),
]);

const byId = new Map(MOTION_RECIPES.map((recipe) => [recipe.id, recipe]));
const INTENSITY = Object.freeze({
  subtle: { duration: .64, cap: 180, amplitude: 5, opacity: .46, thickness: 1.5 },
  expressive: { duration: 1, cap: 340, amplitude: 10, opacity: .68, thickness: 2 },
  showcase: { duration: 1.42, cap: 520, amplitude: 16, opacity: .88, thickness: 2.5 },
});

const STYLE = Object.freeze({
  fluid: { shape: 'silk', speed: 1, easing: 'cubic-bezier(.22,.7,.22,1)' },
  elastic: { shape: 'tension', speed: 1.12, easing: 'cubic-bezier(.2,.72,.28,1.08)' },
  orbital: { shape: 'orbit', speed: 1.09, easing: 'cubic-bezier(.28,.65,.3,1)' },
  aperture: { shape: 'gate', speed: .92, easing: 'cubic-bezier(.32,.08,.2,1)' },
  cinematic: { shape: 'seam', speed: 1.14, easing: 'cubic-bezier(.15,.55,.3,1)' },
});

const GESTURE = Object.freeze({
  glide: { drift: 1, grow: .04, peak: .44, turn: 1 },
  settle: { drift: .64, grow: .13, peak: .56, turn: .72 },
  reveal: { drift: .85, grow: .07, peak: .48, turn: .84 },
  pulse: { drift: .12, grow: .15, peak: .42, turn: .58 },
  burst: { drift: .28, grow: .18, peak: .30, turn: .48 },
  breathe: { drift: .18, grow: .06, peak: .55, turn: .4 },
  sweep: { drift: 1.12, grow: .04, peak: .50, turn: 1.1 },
  tick: { drift: .32, grow: .11, peak: .36, turn: .65 },
  depart: { drift: .8, grow: .03, peak: .12, turn: .8 },
});

const rnd = (v) => Number(v.toFixed(3));
const transform = (x, y, sx, sy, rotate = 0, skew = 0) =>
  `translate3d(${rnd(x)}px,${rnd(y)}px,0) rotate(${rnd(rotate)}deg) skewX(${rnd(skew)}deg) scale(${rnd(sx)},${rnd(sy)})`;

// One animated decorative node, no text blur/filter, no layout properties.
// Relative directions alter only visual travel; the real destination has already
// been committed by the caller. All effects return to invisible and are removed.
export function recipeFor(id, { style, intensity } = {}, { direction = 1 } = {}) {
  const recipe = byId.get(id);
  if (!Object.hasOwn(STYLE, style) || !Object.hasOwn(INTENSITY, intensity)) return null;
  const profile = STYLE[style];
  const level = INTENSITY[intensity];
  if (!recipe || !profile || !level) return null;
  const g = GESTURE[recipe.gesture];
  const sign = direction === -1 ? -1 : 1;
  const amount = Math.min(20, level.amplitude * recipe.travel) * g.drift;
  const growth = g.grow * (level.amplitude / 16);
  const x = recipe.axis === 'x' ? amount * sign : 0;
  const y = recipe.axis === 'y' ? amount * sign : 0;
  const o = level.opacity;
  const depart = recipe.gesture === 'depart';
  const pulse = recipe.gesture === 'pulse' || recipe.gesture === 'burst' || recipe.gesture === 'breathe';
  // A perimeter line must remain at the perimeter: on big cards a seemingly
  // small 0.85 scale would move the outline into text. Ornament rails/arcs can
  // travel more; frames use the same style trajectory with tiny bounded travel.
  const perimeter = recipe.kind === 'frame' && style !== 'orbital';
  const k = (offset, opacity, tx, ty, sx = 1, sy = 1, angle = 0, skew = 0) => ({
    offset, opacity: rnd(opacity), transform: perimeter
      ? transform(tx * .16, ty * .16, 1 + (sx - 1) * .045, 1 + (sy - 1) * .045)
      : transform(tx, ty, sx, sy, angle, skew),
  });
  let frames;
  if (style === 'fluid') {
    frames = [k(0, depart ? o * .82 : 0, depart ? 0 : -x, depart ? 0 : -y, 1 - growth, 1 - growth),
      k(g.peak, o, 0, 0, 1, 1), k(1, 0, pulse ? 0 : x * .58, pulse ? 0 : y * .58, 1 + growth * .6, 1 + growth * .6)];
  } else if (style === 'elastic') {
    frames = [k(0, depart ? o : 0, -x * .72, -y * .72, .86, .86),
      k(.34, o, x * .15, y * .15, 1 + growth + .055, 1 - growth * .45),
      k(.62, o * .84, -x * .12, -y * .12, 1 - growth * .22, 1 + growth * .12),
      k(1, 0, depart ? x : 0, depart ? y : 0, depart ? .76 : 1.025, depart ? .76 : 1.025)];
  } else if (style === 'orbital') {
    const turn = (36 + level.amplitude * 4.5) * g.turn * sign;
    frames = [k(0, depart ? o : 0, 0, 0, .7, .7, -turn * .48),
      k(g.peak, o, x * .22, y * .22, 1 + growth, 1 + growth, turn * .35),
      k(1, 0, 0, 0, depart ? .64 : 1.13, depart ? .64 : 1.13, turn)];
  } else if (style === 'aperture') {
    const horizontal = recipe.axis === 'x';
    const narrow = Math.max(.18, .46 - level.amplitude / 70);
    const open = horizontal ? [1.04, .84] : [.84, 1.04];
    const closed = horizontal ? [narrow, 1] : [1, narrow];
    frames = [k(0, depart ? o : 0, -x * .25, -y * .25, ...closed),
      k(g.peak, o, 0, 0, ...open), k(1, 0, x * .25, y * .25, ...closed)];
  } else {
    frames = [k(0, depart ? o * .86 : 0, -x * 1.25, -y * 1.25, .92, .9, 0, recipe.kind === 'rail' ? -9 * sign : 0),
      k(.30, o * .82, -x * .27, -y * .27, 1.035, 1.015),
      k(.68, o, x * .25, y * .25, 1 + growth * .18, 1 + growth * .18),
      k(1, 0, pulse ? 0 : x * .85, pulse ? 0 : y * .85, depart ? .87 : 1.05, depart ? .87 : 1.05, 0, recipe.kind === 'rail' ? 7 * sign : 0)];
  }
  const duration = Math.min(level.cap, Math.max(75, Math.round(recipe.ms * level.duration * profile.speed)));
  return {
    ...recipe, style, intensity, shape: profile.shape, thickness: level.thickness,
    frames, options: { duration, easing: profile.easing, iterations: 1, fill: 'none' },
  };
}
