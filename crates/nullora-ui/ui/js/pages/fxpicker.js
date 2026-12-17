import { fx, MODES, TIERS } from '../fx.js';
import { t } from '../i18n.js';
import { icon } from '../icons.js';
import { Stage } from '../stage.js';
import { dialog, el, esc } from '../ui.js';

const FEATURES = { adaptive: 3, max: 6, balanced: 5, minimal: 3, static: 3 };
const DEMO = [
  ['active', 2600],
  ['down', 2400],
  ['recovering', 1500],
  ['active', 2800],
  ['lockdown', 2200],
  ['active', 2600],
];

export async function confirmMax() {
  return dialog({
    title: t('fx.maxWarnTitle'),
    lead: t('fx.maxWarn'),
    actions: [
      { label: t('ob.back'), value: false },
      { label: t('fx.maxEnable'), value: true, kind: 'solid' },
    ],
  });
}

function tierOf(mode) {
  return mode === 'adaptive' ? fx.tier() : TIERS.indexOf(mode);
}

export function fxPicker({ value, onPick }) {
  let selected = value;
  let previewMode = value;
  let demoIndex = 0;
  let demoTimer = 0;
  let meterRaf = 0;
  const root = el(`<div class="fxp">
    <div class="fxp-list" role="radiogroup" aria-label="${esc(t('fx.title'))}"></div>
    <div class="fxp-preview">
      <div class="fxp-stage"></div>
      <div class="fxp-meta"><span class="fx-live" data-fps></span><span class="fx-live" data-now></span></div>
      <ul class="fxp-feat"></ul>
      <div class="fxp-actions"><button class="btn" data-demo>${icon('play')}${esc(t('fx.demo'))}</button></div>
      <p class="fxp-note">${esc(t('fx.note'))}</p>
    </div>
  </div>`);
  const list = root.querySelector('.fxp-list');
  const stage = new Stage(root.querySelector('.fxp-stage'), { variant: 'hero', tier: tierOf(previewMode) });
  stage.set({ id: 'active', icons: [] });

  const features = () => {
    const ul = root.querySelector('.fxp-feat');
    ul.replaceChildren(...Array.from({ length: FEATURES[previewMode] }, (_, i) => el(`<li>${icon('ok')}${esc(t(`fx.feat.${previewMode}.${i + 1}`))}</li>`)));
    const now = root.querySelector('[data-now]');
    now.textContent =
      previewMode === 'adaptive'
        ? t('fx.nowAdaptive', { tier: t(`fx.${TIERS[fx.tier()]}`), why: t(`fx.reason.${fx.reason()}`) })
        : t('fx.nowFixed', { tier: t(`fx.${previewMode}`) });
  };

  const meter = () => {
    const out = root.querySelector('[data-fps]');
    let frames = 0;
    let start = performance.now();
    const tick = (now) => {
      if (!root.isConnected) return;
      frames += 1;
      if (now - start >= 1000) {
        out.textContent = fx.active() ? t('fx.fps', { n: Math.round((frames * 1000) / (now - start)) }) : t('fx.paused');
        frames = 0;
        start = now;
      }
      meterRaf = requestAnimationFrame(tick);
    };
    meterRaf = requestAnimationFrame(tick);
  };

  const showTier = (mode) => {
    previewMode = mode;
    stage.setTier(tierOf(mode));
    features();
  };

  const play = () => {
    clearTimeout(demoTimer);
    if (!root.isConnected) return;
    const [id, ms] = DEMO[demoIndex % DEMO.length];
    stage.set({ id });
    if (id === 'active' && demoIndex > 0) stage.pulse(true);
    demoIndex += 1;
    demoTimer = setTimeout(play, tierOf(previewMode) === 0 ? 4000 : ms);
  };

  for (const mode of MODES) {
    const card = el(`<button class="fxp-card" role="radio" aria-checked="${mode === selected}" data-mode="${mode}">
      <span class="name">${esc(t(`fx.${mode}`))}${mode === 'adaptive' ? `<span class="tag">${esc(t('fx.recommended'))}</span>` : ''}</span>
      <span class="desc">${esc(t(`fx.desc.${mode}`))}</span><span class="tick">${icon('ok')}</span></button>`);
    card.addEventListener('mouseenter', () => showTier(mode));
    card.addEventListener('focus', () => showTier(mode));
    card.addEventListener('mouseleave', () => showTier(selected));
    card.addEventListener('click', async () => {
      if (mode === 'max' && selected !== 'max' && !(await confirmMax())) return;
      selected = mode;
      list.querySelectorAll('.fxp-card').forEach((c) => c.setAttribute('aria-checked', String(c === card)));
      showTier(mode);
      onPick(mode);
    });
    list.append(card);
  }

  root.querySelector('[data-demo]').addEventListener('click', () => {
    demoIndex = 1;
    play();
  });

  const off = fx.on(() => {
    if (previewMode === 'adaptive') showTier('adaptive');
  });
  features();
  meter();
  demoIndex = 0;
  demoTimer = setTimeout(play, 600);

  return {
    el: root,
    destroy() {
      clearTimeout(demoTimer);
      cancelAnimationFrame(meterRaf);
      off();
      stage.destroy();
    },
  };
}
