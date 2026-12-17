import { fx } from './fx.js';

const SHIELD =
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

export function createSymbol({ face = 'ok', tone = 'calm' } = {}) {
  const id = `sy${++uid}`;
  const el = document.createElement('span');
  el.className = 'symbol';
  el.dataset.tone = tone;
  const faces = Object.entries(FACES)
    .map(([name, body]) => `<g class="f" data-face="${name}">${body}</g>`)
    .join('');
  el.innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="sym-top"/><stop offset="1" class="sym-bottom"/></linearGradient>
      <linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".5" class="sym-glint"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
      <clipPath id="${id}c"><path d="${SHIELD}"/></clipPath>
      <mask id="${id}m"><rect width="64" height="64" fill="#fff"/><g fill="#000" stroke="#000">${faces}</g></mask>
    </defs>
    <g class="body">
      <g class="solid">
        <path class="shield" d="${SHIELD}" fill="url(#${id}g)" mask="url(#${id}m)"/>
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
  const timers = new Set();
  let current = '';
  let glintAnim = null;

  const later = (fn, ms) => {
    const t = setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
  };

  function setFace(name) {
    if (name === current) return;
    current = name;
    el.dataset.face = name;
    const outline = name === 'off';
    for (const [key, g] of groups) g.classList.toggle('on', !outline && key === name);
    el.classList.toggle('is-outline', outline);
    if (fx.tier() >= 2) bounce();
  }

  function setTone(next) {
    el.dataset.tone = next;
  }

  function sleep(amount) {
    svg.style.setProperty('--sleep', String(Math.max(0.08, 1 - amount * 0.92)));
  }

  function glitch() {
    if (fx.tier() < 2 || !el.isConnected) return;
    el.animate(
      [
        { clipPath: 'inset(0 0 0 0)', transform: 'translate(0)' },
        { clipPath: 'inset(8% 0 64% 0)', transform: 'translate(-7px, 0)', offset: 0.16 },
        { clipPath: 'inset(46% 0 22% 0)', transform: 'translate(8px, 0)', offset: 0.34 },
        { clipPath: 'inset(72% 0 3% 0)', transform: 'translate(-4px, 0)', offset: 0.52 },
        { clipPath: 'inset(20% 0 52% 0)', transform: 'translate(5px, 0)', offset: 0.7 },
        { clipPath: 'inset(0 0 0 0)', transform: 'translate(0)' },
      ],
      { duration: 460, easing: 'steps(7, end)' },
    );
  }

  function look(dx, dy) {
    svg.style.setProperty('--ex', `${(dx * 1.6).toFixed(2)}px`);
    svg.style.setProperty('--ey', `${(dy * 1.2).toFixed(2)}px`);
  }

  function bounce() {
    if (fx.tier() < 2 || !el.isConnected) return;
    svg.animate(
      [{ transform: 'scale(0.9)' }, { transform: 'scale(1.045)', offset: 0.55 }, { transform: 'scale(1)' }],
      { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  function shake() {
    if (fx.tier() < 2 || !el.isConnected) return;
    el.animate(
      [
        { transform: 'translateX(0)' },
        { transform: 'translateX(-5px) rotate(-2deg)', offset: 0.14 },
        { transform: 'translateX(4px) rotate(1.6deg)', offset: 0.3 },
        { transform: 'translateX(-3px) rotate(-1deg)', offset: 0.46 },
        { transform: 'translateX(2px)', offset: 0.64 },
        { transform: 'translateX(0)' },
      ],
      { duration: 560, easing: 'cubic-bezier(.3,.6,.3,1)' },
    );
  }

  function blink() {
    if (fx.tier() < 2 || !el.isConnected) return;
    const g = groups.get(current);
    const eyes = g?.querySelector('.eyes');
    if (!eyes) return;
    eyes.animate(
      [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0.08)', offset: 0.45 }, { transform: 'scaleY(1)' }],
      { duration: 190, easing: 'ease-in-out' },
    );
  }

  function scheduleBlink() {
    later(() => {
      if (fx.active()) blink();
      scheduleBlink();
    }, 2600 + Math.random() * 4200);
  }

  function sweepGlint() {
    if (fx.tier() < 2 || !el.isConnected || !fx.active()) return;
    glintAnim?.cancel();
    glintAnim = glint.animate(
      [{ transform: 'translateX(0) skewX(-14deg)' }, { transform: 'translateX(130px) skewX(-14deg)' }],
      { duration: 1500, easing: 'cubic-bezier(.4,.1,.3,1)' },
    );
  }

  function scheduleGlint() {
    later(() => {
      sweepGlint();
      scheduleGlint();
    }, 7000 + Math.random() * 5000);
  }

  function intro() {
    const t = fx.tier();
    if (t === 0) return Promise.resolve();
    const draw = el.querySelector('.draw');
    const solid = el.querySelector('.solid');
    if (t === 1) {
      return solid.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' }).finished.catch(() => {});
    }
    solid.style.opacity = '0';
    draw.style.strokeDasharray = '1';
    const stroke = draw.animate([{ strokeDashoffset: 1, opacity: 1 }, { strokeDashoffset: 0, opacity: 1 }], {
      duration: 900,
      easing: 'cubic-bezier(.5,0,.2,1)',
      fill: 'forwards',
    });
    return stroke.finished
      .then(() => {
        solid.style.opacity = '';
        solid.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'scale(1)' }], {
          duration: 520,
          easing: 'cubic-bezier(.2,.8,.2,1)',
        });
        draw.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, fill: 'forwards' });
        bounce();
      })
      .catch(() => {
        solid.style.opacity = '';
      });
  }

  function destroy() {
    for (const t of timers) clearTimeout(t);
    timers.clear();
    glintAnim?.cancel();
  }

  setFace(face);
  const stopStart = fx.on(() => {
    if (fx.tier() < 2) glintAnim?.cancel();
  });
  scheduleBlink();
  scheduleGlint();

  return {
    el,
    setFace,
    setTone,
    look,
    sleep,
    glitch,
    blink,
    shake,
    bounce,
    intro,
    glint: sweepGlint,
    destroy() {
      stopStart();
      destroy();
    },
  };
}

export function symbolMarkup(face = 'ok', cls = '') {
  const s = createSymbol({ face });
  if (cls) s.el.classList.add(cls);
  s.destroy();
  return s.el.outerHTML;
}
