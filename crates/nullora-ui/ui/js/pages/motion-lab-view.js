import { studioShot, drawStudioPath } from '../motion-studio.js';
import {
  MOTION_FAMILIES, MOTION_STYLES, MOTION_INTENSITIES, MOTION_PACKS,
  defaultMotionLab, normalizeMotionLab, motionLabPack,
} from '../motion-policy.js';
import { MOTION_RECIPES, MOTION_DIRECTIONS, MOTION_FINISHES, MOTION_PACES, MOTION_MARKS, GLASS_SCENES, motionCatalogSize } from '../motion-recipes.js';
import { motion, previewMotion } from '../motion-lab.js';
import { t } from '../i18n.js';
import { glassText } from '../motion-glass-i18n.js';
import { icon } from '../icons.js';
import { dialog, el, esc } from '../ui.js';

const ids = value => Array.isArray(value)
  ? value.map(item => typeof item === 'string' ? item : item.id)
  : Object.keys(value || {});
const families = ids(MOTION_FAMILIES);
const styles = ids(MOTION_STYLES);
const intensities = ids(MOTION_INTENSITIES);
const packs = ids(MOTION_PACKS);
const familyText = id => t(`motionLab.family.${id}`);
const styleText = id => t(`motionLab.style.${id}`);
const intensityText = id => t(`motionLab.intensity.${id}`);
const A=(key,args)=>glassText(key,document.documentElement.lang,args);
const K=key=>{
  const ru=document.documentElement.lang==='ru';
  const labels={search:['Find a movement','Найти движение'],chapter:['Collection','Коллекция'],all:['All scenes','Все сцены'],
    window:['Window','Окно'],dock:['Dock','Панель'],mascot:['Mascot','Талисман'],workspace:['Workspace','Рабочая область'],
    optical:['Glass originals','Стеклянные этюды'],classic:['Short cues','Короткие отклики'],empty:['No matching scenes','Совпадений нет'],
    previous:['Previous scene','Предыдущая сцена'],next:['Next scene','Следующая сцена'],results:['Scenes shown','Сцен показано'],
    intro:['Try the Window collection to compare opening, minimizing and closing on a sample, without changing the app.',
      'Попробуйте коллекцию «Окно»: сравните открытие, сворачивание и закрытие на образце, не закрывая приложение.']};
  return labels[key]?.[ru?1:0]??key;
};
const recipeText = id => A('recipe.'+id)||t(`motionLab.recipe.${id}`);
const clone = value => structuredClone(value);
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const configOf = value => normalizeMotionLab(value);

// Pack selection is only a shortcut for the same six actual family settings.
// Do not count named packs (which duplicate mixes) as additional combinations.
function formatted(n) {
  try { return new Intl.NumberFormat(document.documentElement.lang || 'en').format(n); }
  catch { return String(n); }
}
function option(value, label) {
  return `<option value="${esc(value)}">${esc(label)}</option>`;
}
const choices = (values, label) => values.map(id=>option(id,label(id))).join('');
const actualCombinations = () => families.reduce(total=>total*styles.length*intensities.length,1);

function effectiveState(config) {
  if (!config.enabled) return { state:'off', reason:null };
  const raw=motion.snapshot();
  const effective=raw.effective || raw;
  const reason=effective.reason || raw.reason || 'unavailable';
  // A busy animation budget is not the same as a disabled mode. Use the
  // effective tier and requested/effective family strengths, not an instant
  // occurrence slot, to avoid flickering the Settings status while playing.
  if(!Number.isFinite(effective.tier)||effective.tier===0)return {state:'paused',reason};
  const limited=effective.tier<3||Object.values(effective.families||{}).some(p=>p.intensity!==p.configuredIntensity);
  return {state:limited?'limited':'active',reason:limited&&reason==='budget'?'adaptive':reason};
}

function reasonText(reason) {
  const key='motionLab.reason.'+reason;
  const value=t(key);
  return value===key?t('motionLab.reason.unavailable'):value;
}

function packOf(config) {
  return packs.find(id => {
    try { return same(motionLabPack(id,config).families,config.families); }
    catch { return false; }
  }) || 'custom';
}

function stageFor(recipe) {
  const body=el(`<div class="motion-lab-preview-stage" aria-label="${esc(t('motionLab.sampleLabel'))}" role="img">
    <div class="motion-lab-specimen" aria-hidden="true">
      <span class="motion-lab-specimen-mark">${icon('spark')}</span>
      <span class="motion-lab-specimen-lines"><i></i><i></i><i></i></span>
      <span class="motion-lab-specimen-action">${icon('ok')}</span>
    </div>
    <div class="motion-lab-specimen-caption" aria-hidden="true">${esc(recipeText(recipe.id))}</div>
  </div>`);
  return body;
}

export function motionLabView({value,baseMode,onApply}) {
  let committed=configOf(value), draft=clone(committed);
  let currentBase=baseMode, returnAuto=false, disposed=false, applying=false;
  let activeGallery=null;
  const root=el(`<section class="motion-lab" aria-label="${esc(t('motionLab.title'))}">
    <header class="motion-lab-head">
      <div>
        <h3>${esc(t('motionLab.title'))}</h3>
        <p>${esc(t('motionLab.lead'))}</p>
      </div>
      <span class="motion-lab-state" data-motion-lab-effective role="status"></span>
    </header>
    <div class="motion-lab-topline">
      <label class="motion-lab-enable">
        <input type="checkbox" data-motion-lab-enabled>
        <span><strong>${esc(t('motionLab.enable'))}</strong><span>${esc(t('motionLab.enableHint'))}</span></span>
      </label>
      <button class="btn motion-lab-gallery-open" type="button" data-motion-lab-gallery data-motion-gallery>${icon('play')}${esc(t('motionLab.openGallery'))}</button>
    </div>
    <div class="motion-lab-settings">
      <label class="motion-lab-enable motion-lab-cinematic-toggle">
        <input type="checkbox" data-motion-lab-cinematic>
        <span><strong>${esc(A('cinematic'))}</strong><span>${esc(A('cinematicHint'))}</span></span>
      </label>
      <div class="motion-lab-presets">
        <label class="motion-lab-field">
          <span>${esc(t('motionLab.pack'))}</span>
          <select class="field" data-motion-lab-pack>${option('custom',t('motionLab.custom'))}${choices(packs,id=>t(`motionLab.pack.${id}`))}</select>
        </label>
        <label class="motion-lab-field">
          <span>${esc(t('motionLab.intensityAll'))}</span>
          <select class="field" data-motion-lab-intensity>${option('mixed',t('motionLab.mixed'))}${choices(intensities,intensityText)}</select>
        </label>
      </div>
      <p class="motion-lab-pack-note" data-motion-lab-pack-note></p>
      <details class="motion-lab-mix">
        <summary>${esc(t('motionLab.mix'))}</summary>
        <p class="motion-lab-hint">${esc(t('motionLab.mixHint'))}</p>
        <div class="motion-lab-family-list"></div>
      </details>
      <p class="motion-lab-hint motion-lab-combinations" data-motion-lab-combinations>${esc(t('motionLab.combinations',{n:formatted(actualCombinations())}))}</p>
      <p class="motion-lab-policy-note">${esc(t('motionLab.policyNote'))}</p>
    </div>
    <footer class="motion-lab-footer">
      <p class="motion-lab-dirty" role="status" data-motion-lab-dirty></p>
      <div class="motion-lab-actions">
        <button class="btn quiet" type="button" data-motion-lab-reset>${esc(t('motionLab.reset'))}</button>
        <button class="btn" type="button" data-motion-lab-cancel>${esc(t('motionLab.discard'))}</button>
        <button class="btn solid" type="button" data-motion-lab-apply>${esc(t('motionLab.apply'))}</button>
      </div>
    </footer>
  </section>`);
  const q=selector=>root.querySelector(selector);
  const check=q('[data-motion-lab-enabled]'), pack=q('[data-motion-lab-pack]');
  const cinematic=q('[data-motion-lab-cinematic]');
  const intensity=q('[data-motion-lab-intensity]'), mix=q('.motion-lab-family-list');
  const status=q('[data-motion-lab-effective]'), dirtyLine=q('[data-motion-lab-dirty]');
  const apply=q('[data-motion-lab-apply]'), discard=q('[data-motion-lab-cancel]');
  const reset=q('[data-motion-lab-reset]'), packNote=q('[data-motion-lab-pack-note]');
  dirtyLine.tabIndex=-1;
  pack.querySelector('[value=custom]').disabled=true;
  intensity.querySelector('[value=mixed]').disabled=true;

  const rows=new Map();
  for(const id of families){
    const row=el(`<div class="motion-lab-family" data-motion-family="${esc(id)}">
      <strong>${esc(familyText(id))}</strong>
      <label class="motion-lab-field">
        <span>${esc(t('motionLab.styleLabel'))}</span>
        <select class="field" data-motion-style aria-label="${esc(t('motionLab.familyStyle',{family:familyText(id)}))}">${choices(styles,styleText)}</select>
      </label>
      <label class="motion-lab-field">
        <span>${esc(t('motionLab.intensityLabel'))}</span>
        <select class="field" data-motion-intensity aria-label="${esc(t('motionLab.familyIntensity',{family:familyText(id)}))}">${choices(intensities,intensityText)}</select>
      </label>
    </div>`);
    const style=row.querySelector('[data-motion-style]'), strength=row.querySelector('[data-motion-intensity]');
    style.addEventListener('change',()=>edit({...draft,families:{...draft.families,[id]:{...draft.families[id],style:style.value}}}));
    strength.addEventListener('change',()=>edit({...draft,families:{...draft.families,[id]:{...draft.families[id],intensity:strength.value}}}));
    rows.set(id,{style,strength});
    mix.append(row);
  }

  const dirty=()=>!same(draft,committed)||(returnAuto&&currentBase!=='adaptive');
  function renderEffective(){
    const result=effectiveState(committed);
    status.dataset.motionLabEffective=result.state;
    const value=t(`motionLab.effective.${result.state}`);
    const text=['paused','limited'].includes(result.state)?value+' · '+reasonText(result.reason):value;
    if(status.textContent!==text) status.textContent=text;
  }
  function render(){
    check.checked=draft.enabled;
    cinematic.checked=draft.cinematic;
    cinematic.disabled=!draft.enabled;
    const id=packOf(draft);
    pack.value=id;
    packNote.textContent=t(id==='custom'?'motionLab.customHint':'motionLab.packHint.'+id);
    const strengths=new Set(families.map(id=>draft.families[id]?.intensity));
    intensity.value=strengths.size===1?[...strengths][0]:'mixed';
    for(const [id,controls] of rows){
      controls.style.value=draft.families[id].style;
      controls.strength.value=draft.families[id].intensity;
    }
    const changed=dirty();
    root.dataset.draftDirty=String(changed);
    apply.disabled=discard.disabled=!changed||applying;
    reset.disabled=applying;
    dirtyLine.textContent=returnAuto&&changed?t('motionLab.resetStaged'):changed?t('motionLab.unsaved'):t('motionLab.saved');
    renderEffective();
  }
  function edit(next){
    returnAuto=false;
    draft=configOf(next);
    render();
  }
  check.addEventListener('change',()=>edit({...draft,enabled:check.checked,cinematic:check.checked&&draft.cinematic}));
  cinematic.addEventListener('change',()=>edit({...draft,cinematic:draft.enabled&&cinematic.checked}));
  pack.addEventListener('change',()=>{if(packs.includes(pack.value))edit(motionLabPack(pack.value,draft));});
  intensity.addEventListener('change',()=>{
    if(!intensities.includes(intensity.value))return;
    edit({...draft,families:Object.fromEntries(families.map(id=>[id,{...draft.families[id],intensity:intensity.value}]))});
  });
  discard.addEventListener('click',()=>{
    const hadFocus=document.activeElement===discard;
    returnAuto=false;draft=clone(committed);render();
    if(hadFocus&&root.isConnected)dirtyLine.focus({preventScroll:true});
  });
  reset.addEventListener('click',()=>{returnAuto=true;draft=configOf(defaultMotionLab());render();});

  apply.addEventListener('click',async()=>{
    if(!dirty()||applying||disposed)return;
    const next=clone(draft), auto=returnAuto, hadFocus=document.activeElement===apply;
    applying=true;
    render();
    try{
      const result=await onApply(next,{returnAuto:auto});
      if(disposed)return;
      if(result===false)throw new Error('not saved');
      committed=configOf(result?.config||next);
      draft=clone(committed);
      if(auto)currentBase='adaptive';
      returnAuto=false;
      applying=false;
      render();
      dirtyLine.textContent=t('motionLab.applied');
      if(hadFocus&&root.isConnected&&(document.activeElement===apply||document.activeElement===document.body))dirtyLine.focus({preventScroll:true});
    }catch{
      if(disposed)return;
      applying=false;
      render();
      dirtyLine.textContent=t('motionLab.applyError');
      if(hadFocus&&root.isConnected&&document.activeElement===document.body)apply.focus({preventScroll:true});
    }
  });

  async function gallery(){
    if(disposed||activeGallery||!MOTION_RECIPES.length)return;
    const previewConfig=clone(draft);
    const recipeSelect=el(`<select class="field" data-motion-recipe aria-label="${esc(t('motionLab.galleryRecipe'))}"></select>`);
    const recipeMap=new Map(MOTION_RECIPES.map(recipe=>[recipe.id,recipe]));
    const first=recipeMap.get('window-arrival'), counts=motionCatalogSize();
    const stage=stageFor(first);
    const body=el(`<div class="motion-lab-gallery">
      <p class="motion-lab-gallery-note">${esc(t('motionLab.galleryLead',{n:formatted(MOTION_RECIPES.length)}))}</p>
      <div class="studio-index">
        <label class="motion-lab-field"><span>${esc(K('search'))}</span><input class="field" type="search" data-studio-search maxlength="80" autocomplete="off"></label>
        <label class="motion-lab-field"><span>${esc(K('chapter'))}</span><select class="field" data-studio-chapter>${choices(['all','window','dock','mascot','workspace','optical','classic'],K)}</select></label>
      </div>
      <p class="studio-scope" data-studio-count role="status"></p>
      <label class="motion-lab-field" data-motion-recipe-label><span>${esc(t('motionLab.galleryRecipe'))}</span></label>
      <p class="motion-lab-gallery-style" data-motion-preview-style></p>
      <details class="motion-lab-sample-options"><summary>${esc(t('motionLab.sampleOptions'))}</summary>
        <div class="motion-lab-sample-params">
          <label class="motion-lab-field"><span>${esc(t('motionLab.styleLabel'))}</span><select class="field" data-sample-style>${option('',t('motionLab.fromFamily'))}${choices(styles,styleText)}</select></label>
          <label class="motion-lab-field"><span>${esc(t('motionLab.intensityLabel'))}</span><select class="field" data-sample-strength>${option('',t('motionLab.fromFamily'))}${choices(intensities,intensityText)}</select></label>
          <label class="motion-lab-field"><span>${esc(t('motionLab.previewDirection'))}</span><select class="field" data-sample-direction>${choices(MOTION_DIRECTIONS,id=>t(`motionLab.direction.${id}`))}</select></label>
          <label class="motion-lab-field"><span>${esc(t('motionLab.previewFinish'))}</span><select class="field" data-sample-finish>${choices(MOTION_FINISHES,id=>t(`motionLab.finish.${id}`))}</select></label>
          <label class="motion-lab-field"><span>${esc(A('pace'))}</span><select class="field" data-sample-pace>${choices(MOTION_PACES,id=>A('pace.'+id))}</select></label>
          <label class="motion-lab-field"><span>${esc(A('mark'))}</span><select class="field" data-sample-mark>${choices(MOTION_MARKS,id=>A('mark.'+id))}</select></label>
        </div>

        <p class="motion-lab-hint">${esc(A('count',{recipes:formatted(counts.recipes),motions:formatted(counts.motions),effects:formatted(counts.effects)}))}</p>
      </details>
      <div class="motion-lab-gallery-slot"></div>
        <label class="motion-lab-enable"><input type="checkbox" data-sample-immersive checked><span><strong>${esc(A('long'))}</strong><span>${esc(A('longHint'))}</span></span></label>
      <div class="studio-stepper"><button class="btn quiet" type="button" data-studio-prev aria-label="${esc(K('previous'))}">←</button><span data-studio-page></span><button class="btn quiet" type="button" data-studio-next aria-label="${esc(K('next'))}">→</button></div>
      <div class="motion-lab-gallery-actions">
        <button class="btn solid" type="button" data-motion-preview-play>${icon('play')}${esc(t('motionLab.play'))}</button>
        <button class="btn" type="button" data-motion-preview-all>${esc(t('motionLab.playAll'))}</button>
        <button class="btn" type="button" data-motion-preview-stop disabled>${esc(t('motionLab.stop'))}</button>
      </div>
      <p class="motion-lab-gallery-status" role="status" data-motion-preview-status>${esc(t('motionLab.previewReady'))}</p>
    </div>`);
    body.querySelector('[data-motion-recipe-label]').append(recipeSelect);
    body.querySelector('.motion-lab-gallery-slot').append(stage);
    const sampleStyle=body.querySelector('[data-sample-style]'),sampleStrength=body.querySelector('[data-sample-strength]'),
      sampleDirection=body.querySelector('[data-sample-direction]'),sampleFinish=body.querySelector('[data-sample-finish]');
    const samplePace=body.querySelector('[data-sample-pace]'),sampleMark=body.querySelector('[data-sample-mark]'),
      sampleImmersive=body.querySelector('[data-sample-immersive]');
    const find=body.querySelector('[data-studio-search]'),chapter=body.querySelector('[data-studio-chapter]');
    const prev=body.querySelector('[data-studio-prev]'),nextBtn=body.querySelector('[data-studio-next]');
    const index=body.querySelector('[data-studio-page]'),matches=body.querySelector('[data-studio-count]');
    const chapterOf=id=>studioShot(id)?.chapter??(Object.hasOwn(GLASS_SCENES,id)?'optical':'classic');
    let visible=[];
    const fold=s=>s.toLocaleLowerCase().replace(/ё/g,'е').trim();
    const sampleConfig=family=>{
      const c=clone(previewConfig);
      if(sampleStyle.value)c.families[family].style=sampleStyle.value;
      if(sampleStrength.value)c.families[family].intensity=sampleStrength.value;
      return c;
    };
    const stageCaption=stage.querySelector('.motion-lab-specimen-caption');
    const styleLine=body.querySelector('[data-motion-preview-style]'), output=body.querySelector('[data-motion-preview-status]');
    const playBtn=body.querySelector('[data-motion-preview-play]'), allBtn=body.querySelector('[data-motion-preview-all]'), stopBtn=body.querySelector('[data-motion-preview-stop]');
    let galleryClosed=false, epoch=0, cancel=null, queuedFrame=0;
    const connected=()=>!galleryClosed&&!disposed&&body.isConnected;
    const session={stop:()=>stop(false)};
    activeGallery=session;
    const hidden=()=>{if(document.hidden)stop(false);};
    document.addEventListener('visibilitychange',hidden);
    const offGate=motion.on(event=>{
      if(event?.type==='state'&&queuedFrame&&motion.snapshot(previewConfig,{preview:true}).tier===0)stop(false);
    });
    session.dispose=()=>{
      if(galleryClosed)return;
      galleryClosed=true;stop(false);
      document.removeEventListener('visibilitychange',hidden);
      offGate?.();
    };

    function announce(key,args){
      output.textContent=t(key,args);
    }
    function setStopEnabled(enabled){
      const hadFocus=document.activeElement===stopBtn;
      stopBtn.disabled=!enabled;
      if(!enabled&&hadFocus&&connected())playBtn.focus({preventScroll:true});
    }
    function select(id){
      const recipe=recipeMap.get(id);
      if(!recipe)return;
      recipeSelect.value=id;
      sampleImmersive.disabled=!Object.hasOwn(GLASS_SCENES,id);
      stageCaption.textContent=recipeText(id);
      const shot=studioShot(id),specimen=stage.querySelector('.motion-lab-specimen');
      if(shot){
        if(!specimen.hasAttribute('data-studio-id'))specimen.dataset.original=specimen.innerHTML;
        specimen.dataset.studioId=id;specimen.replaceChildren();
        drawStudioPath(specimen,shot,false);drawStudioPath(specimen,shot,true);
      }else if(specimen.hasAttribute('data-studio-id')){
        specimen.innerHTML=specimen.dataset.original;delete specimen.dataset.studioId;delete specimen.dataset.original;
      }
      const n=visible.indexOf(id);index.textContent=n<0?'':`${n+1} / ${visible.length}`;
      prev.disabled=n<=0;nextBtn.disabled=n<0||n>=visible.length-1;
      const selected=sampleConfig(recipe.family).families[recipe.family];
      styleLine.textContent=t('motionLab.galleryStyle',{family:familyText(recipe.family),style:styleText(selected.style),intensity:intensityText(selected.intensity)});
    }
    function stop(announceStop=true){
      ++epoch;
      if(queuedFrame)cancelAnimationFrame(queuedFrame);
      queuedFrame=0;
      const previous=cancel;cancel=null;
      try{previous?.();}catch{}
      setStopEnabled(false);
      if(announceStop&&connected())announce('motionLab.previewStopped');
    }
    function start(list,waitForScroll=false){
      stop(false);
      if(!connected()||!list.length)return;
      const my=++epoch;
      setStopEnabled(true);
      announce(list.length>1?'motionLab.previewAll':'motionLab.previewPlaying');
      let i=0;
      const next=()=>{
        if(!connected()||epoch!==my)return;
        if(i>=list.length){
          cancel=null;setStopEnabled(false);
          announce('motionLab.previewFinished');return;
        }
        const id=list[i++];
        select(id);
        let finishedSynchronously=false;
        const finished=result=>{
          finishedSynchronously=true;
          if(!connected()||epoch!==my)return;
          cancel=null;
          const state=result?.status;
          if(state==='finished'){next();return;}
          setStopEnabled(false);
          if(state==='unavailable'){
            const snapshot=motion.snapshot(previewConfig,{preview:true});
            announce('motionLab.previewUnavailable',{reason:reasonText(snapshot.effective?.reason||snapshot.reason||'unavailable')});
          }else announce('motionLab.previewStopped');
        };
        let request;
        try{request=previewMotion(stage,id,sampleConfig(recipeMap.get(id).family),{onFinish:finished,direction:sampleDirection.value,finish:sampleFinish.value,pace:samplePace.value,mark:sampleMark.value,immersive:sampleImmersive.checked&&!sampleImmersive.disabled});}
        catch{finished({status:'unavailable'});}
        if(!finishedSynchronously&&typeof request==='function'&&epoch===my)cancel=request;
      };
      if(waitForScroll){
        // A scroll cancels pinned decorative geometry. Begin the optional
        // sample only after this explicit reveal has settled, never an app
        // action. Stop/close invalidates these finite queued frames.
        queuedFrame=requestAnimationFrame(()=>{queuedFrame=requestAnimationFrame(()=>{queuedFrame=0;next();});});
      }else next();
    }
    function reveal(){
      const area=body.closest('.dialog-body')?.getBoundingClientRect();
      const box=stage.getBoundingClientRect();
      if(!area||box.top>=area.top&&box.bottom<=area.bottom)return false;
      stage.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
      return true;
    }
    function filter(prefer=recipeSelect.value){
      stop(false);const q=fold(find.value),section=chapter.value;
      visible=MOTION_RECIPES.filter(r=>(section==='all'||chapterOf(r.id)===section)&&(!q||
        fold([r.id,recipeText(r.id),familyText(r.family),K(chapterOf(r.id))].join(' ')).includes(q))).map(r=>r.id);
      recipeSelect.replaceChildren();
      for(const family of families){
        const ids=visible.filter(id=>recipeMap.get(id).family===family);if(!ids.length)continue;
        const g=document.createElement('optgroup');g.label=familyText(family);
        for(const id of ids){const o=document.createElement('option');o.value=id;o.textContent=recipeText(id);g.append(o);}
        recipeSelect.append(g);
      }
      const empty=!visible.length;
      for(const ctl of [recipeSelect,playBtn,allBtn])ctl.disabled=empty;
      matches.textContent=empty?K('empty'):`${K('results')}: ${visible.length} / ${counts.recipes}`;
      stage.hidden=empty;
      if(empty){styleLine.textContent='';index.textContent='';prev.disabled=nextBtn.disabled=sampleImmersive.disabled=true;output.textContent='';}
      else{select(visible.includes(prefer)?prefer:visible[0]);announce('motionLab.previewReady');}
    }
    find.addEventListener('input',()=>filter());
    chapter.addEventListener('change',()=>filter());
    for(const [btn,step] of [[prev,-1],[nextBtn,1]])btn.addEventListener('click',()=>{
      const id=visible[visible.indexOf(recipeSelect.value)+step];
      if(id){stop(false);select(id);announce('motionLab.previewReady');if(btn.disabled)(step<0?nextBtn:prev).focus({preventScroll:true});}
    });
    filter(first.id);
    for(const choice of [sampleStyle,sampleStrength,sampleDirection,sampleFinish,samplePace,sampleMark,sampleImmersive])choice.addEventListener('change',()=>{stop(false);select(recipeSelect.value);announce('motionLab.previewReady');});
    recipeSelect.addEventListener('change',()=>{stop(false);select(recipeSelect.value);announce('motionLab.previewReady');});
    // Focusing/clicking a below-fold control can dispatch its automatic
    // scroll event after the click even when the stage is already visible.
    // Always give that event a finite two-frame settling window.
    playBtn.addEventListener('click',()=>{reveal();start([recipeSelect.value],true);});
    allBtn.addEventListener('click',()=>{reveal();start([...visible],true);});
    stopBtn.addEventListener('click',()=>stop());
    try{
      await dialog({title:t('motionLab.galleryTitle'),body,wide:true,
        actions:[{label:t('motionLab.done'),value:true,initialFocus:true}]});
    }finally{
      session.dispose();
      if(activeGallery===session)activeGallery=null;
    }
  }

  q('[data-motion-lab-gallery]').addEventListener('click',()=>void gallery());
  const off=motion.on(()=>{if(!disposed)renderEffective();});
  render();
  return {
    el:root,
    update(value,{baseMode}={}){
      if(disposed)return;
      const next=configOf(value);
      const baseChanged=baseMode!==undefined&&baseMode!==currentBase;
      if(baseMode!==undefined)currentBase=baseMode;
      if(!same(next,committed)){
        committed=next;draft=clone(next);returnAuto=false;
        activeGallery?.stop();
        render();
      }else if(baseChanged)render();
    },
    stopPreview(){activeGallery?.stop();},
    destroy(){disposed=true;activeGallery?.dispose();activeGallery=null;off?.();},
  };
}
