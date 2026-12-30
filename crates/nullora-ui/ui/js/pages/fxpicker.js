import { fx, MODES, TIERS } from '../fx.js';
import { t } from '../i18n.js';
import { icon } from '../icons.js';
import { createPearlSymbol, PEARL_REDUCE_MEDIA } from '../glass-mascot.js';
import { Stage } from '../stage.js';
import { dialog, el, esc } from '../ui.js';

const FEATURES = { adaptive: 3, max: 6, balanced: 5, minimal: 3, static: 3 };
const DEMO = [['active',600],['down',950],['recovering',850],['active',650]];

export async function confirmMax() {
  return dialog({
    title: t('fx.maxWarnTitle'),
    lead: t('fx.maxWarn'),
    actions: [
      { label: t('ob.back'), value: false, initialFocus: true },
      { label: t('fx.maxEnable'), value: true, kind: 'solid' },
    ],
  });
}

function tierOf(mode) {
  return mode === 'adaptive' ? fx.tier() : fx.previewTier(TIERS.indexOf(mode));
}

export function fxPicker({ value, onPick }) {
  let selected = value;
  let previewMode = value;
  let demoIndex = 0;
  let demoTimer = 0;
  let playing = false;
  let disposed = false;
  let featureMode = null;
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
  const glass=document.documentElement.dataset.lookStyle==='glass';
  const host=root.querySelector('.fxp-stage');
  const reduced=glass?matchMedia(PEARL_REDUCE_MEDIA):null;
  const allowedTier=mode=>glass&&(reduced.matches||document.documentElement.dataset.contrast==='high')?0:tierOf(mode);
  if(glass)host.classList.add('glass-preview-stage');
  const stage = new Stage(host, { variant: 'hero', tier: 0, retainWhenDetached:true,
    ...(glass?{symbolFactory:createPearlSymbol,alarmPalette:false}:{}) });
  const display=(id,extra={})=>stage.set({id,...extra,...(glass?{face:id}:{})});
  display('active',{icons:[]});

  const features = () => {
    const ul = root.querySelector('.fxp-feat');
    if(featureMode!==previewMode){
      featureMode=previewMode;
      ul.replaceChildren(...Array.from({ length: FEATURES[previewMode] }, (_, i) => el(`<li>${icon('ok')}${esc(t(`fx.feat.${previewMode}.${i + 1}`))}</li>`)));
    }
    const now = root.querySelector('[data-now]');
    const effective=TIERS[allowedTier(previewMode)];
    now.textContent = previewMode === 'adaptive'
      ? t('fx.nowAdaptive', { tier:t(`fx.${effective}`), why:t(`fx.reason.${fx.reason()}`) })
      : effective!==previewMode ? t('fx.nowLimited',{requested:t(`fx.${previewMode}`),tier:t(`fx.${effective}`)})
      : t('fx.nowFixed',{tier:t(`fx.${previewMode}`)});
  };

  const demo = root.querySelector('[data-demo]');
  const meter = () => {
    root.querySelector('[data-fps]').textContent = !fx.active() ? t('fx.paused') : playing&&fx.fps()>0
      ? t('fx.fps',{n:fx.fps()}) : t('fx.previewReady');
  };
  const paintDemo=()=>{
    demo.innerHTML=`${icon(playing?'pause':'play')}${esc(t(playing?'fx.demoStop':'fx.demo'))}`;
    demo.setAttribute('aria-pressed',String(playing));
  };
  const stop = () => {
    clearTimeout(demoTimer);demoTimer=0;demoIndex=0;playing=false;
    stage.setTier(0);display('active');paintDemo();meter();
  };
  const showTier = mode => {
    if (previewMode!==mode) stop();
    previewMode=mode;features();meter();
  };
  const play = () => {
    demoTimer=0;
    if(disposed||!playing||!root.isConnected||!fx.active()||allowedTier(previewMode)===0||demoIndex>=DEMO.length){stop();return;}
    const [id,ms]=DEMO[demoIndex++];
    stage.setTier(allowedTier(previewMode));display(id);
    if(id==='active'&&demoIndex>1)stage.pulse(true);
    demoTimer=setTimeout(play,ms);
  };
  const start = () => {
    if(playing){stop();return;}
    if(disposed||!root.isConnected||!fx.active())return;
    playing=true;demoIndex=0;paintDemo();
    // With Reduced Motion/static, offer a static sample only on explicit
    // click. No timed state sequence, no forced high tier or meter loop.
    if(allowedTier(previewMode)===0){stage.setTier(0);display('down');meter();return;}
    play();meter();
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

  demo.addEventListener('click',start);
  const viewer=new IntersectionObserver(entries=>{
    if(playing&&!entries.some(e=>e.isIntersecting))stop();
  });viewer.observe(root);
  const off=fx.on(()=>{
    if(playing&&(!fx.active()||(demoTimer&&allowedTier(previewMode)===0)))stop();
    else if(playing&&demoTimer)stage.setTier(allowedTier(previewMode));
    features();meter();
  });
  const gate=()=>{if(playing&&allowedTier(previewMode)===0)stop();features();meter();};
  reduced?.addEventListener('change',gate);
  function setValue(mode){
    if(!MODES.includes(mode)||selected===mode)return;
    stop();selected=mode;previewMode=mode;
    list.querySelectorAll('.fxp-card').forEach(c=>c.setAttribute('aria-checked',String(c.dataset.mode===selected)));
    features();meter();
  }
  features();meter();paintDemo();
  // No automatic demo, no continuous meter and no live Stage while idle.
  return {
    el:root, stop, setValue,
    destroy(){disposed=true;stop();viewer.disconnect();off();reduced?.removeEventListener('change',gate);stage.destroy();},
  };
}
