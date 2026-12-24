import {
  TYPOGRAPHY_ROLES, TYPOGRAPHY_SCALES, defaultTypography, normalizeTypography, fontWeights,
} from '../typography-policy.js';
import { fontRuntime } from '../font-runtime.js';
import { t } from '../i18n.js';
import { icon } from '../icons.js';
import { dialog, el, esc } from '../ui.js';

const clone=value=>structuredClone(value);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const roleText=role=>t(`typography.role.${role}`);
const modeText=mode=>t(`typography.mode.${mode}`);
const glyphSample='Aa Бб Ёё № 0123';
const optional=entry=>entry?.mode==='optional';
const knownStatus=new Set(['ready','missing','corrupt','cacheError','cacheLimit','invalid','busy','unreachable','timeout','httpError','tooLarge','sizeMismatch','hashMismatch','format','unsupported','loadError','error','loading','unavailable','system','legacy','available','cached','downloading']);
const statusOf=value=>{
  const status=typeof value==='string'?value:value?.status;
  return knownStatus.has(status)?status:'unavailable';
};
const listOf=catalog=>Array.isArray(catalog)?catalog:Array.isArray(catalog?.fonts)?catalog.fonts:Array.isArray(catalog?.entries)?catalog.entries:[];
function runtimeStatus(entry,result){
  if(result?.status==='loaded'&&result.verified===true&&result.sha256===entry.sha256)return 'ready';
  if(entry.mode==='system'&&result?.status==='system')return 'system';
  if(result?.status==='loaded'||result?.status==='ready')return 'unavailable';
  return statusOf(result);
}
function option(value,label){return `<option value="${esc(value)}">${esc(label)}</option>`;}
function formatSize(bytes){
  if(!Number.isSafeInteger(bytes)||bytes<=0)return t('typography.sizeUnknown');
  const kb=Math.ceil(bytes/1024);
  return t('typography.sizeKb',{n:new Intl.NumberFormat(document.documentElement.lang||'en').format(kb)});
}
function sourceText(entry){
  if(entry.mode==='system')return t('typography.sourceSystem');
  if(entry.mode==='legacy')return t('typography.sourceLegacy');
  // Manifest sources are static provenance; never consume a user URL or path.
  const source=entry.mode==='optional'?entry.url:entry.sourceUrl;
  if(typeof source==='string'&&source.length<=512&&!/[\r\n]/.test(source)){
    try{
      const url=new URL(source);
      if(url.protocol==='https:'&&['raw.githubusercontent.com','github.com'].includes(url.hostname))return url.hostname;
    }catch{}
  }
  return t('typography.sourcePinned');
}
function cardSource(entry){
  const source=sourceText(entry);
  return ['raw.githubusercontent.com','github.com'].includes(source)?'GitHub':source;
}
function licenseText(entry){
  return entry.mode==='system'||entry.mode==='legacy'?t('typography.licenseSystem'):t('typography.licenseOfl');
}
function statusText(status){
  const key=`typography.status.${status}`;
  const value=t(key);
  return value===key?t('typography.status.unavailable'):value;
}

export async function showTypographyLab({value,legacy='inter',isCurrent=()=>true}={}){
  let catalog=null, entries=[], entryMap=new Map(), baseline=null, draft=null;
  let role='body', closed=false, generation=0, loading=true, catalogError=false;
  const statuses=new Map(), inFlight=new Set(), downloads=new Set();
  const body=el(`<div class="typography-lab" data-typography-loading="true">
    <p class="typography-lab-lead"><span class="typography-lead-wide">${esc(t('typography.lead'))}</span><span class="typography-lead-compact">${esc(t('typography.leadCompact'))}</span></p>
    <div class="typography-toolbar">
      <label class="typography-enable"><input type="checkbox" data-typography-enabled disabled><span><strong>${esc(t('typography.enable'))}</strong><span>${esc(t('typography.enableHint'))}</span></span></label>
      <button type="button" class="btn quiet" data-typography-reset disabled>${esc(t('typography.reset'))}</button>
    </div>
    <div class="typography-fields">
      <label class="typography-field"><span>${esc(t('typography.roleLabel'))}</span><select class="field" data-typography-role disabled>${TYPOGRAPHY_ROLES.map(r=>option(r,roleText(r))).join('')}</select></label>
      <label class="typography-field"><span>${esc(t('typography.search'))}</span><input type="search" class="field" data-font-search placeholder="${esc(t('typography.searchShort'))}" disabled></label>
      <label class="typography-field"><span>${esc(t('typography.weight'))}</span><select class="field" data-font-weight disabled>${option('',t('typography.weightAuto'))}</select></label>
      <label class="typography-field"><span>${esc(t('typography.scale'))}</span><select class="field" data-font-scale disabled>${TYPOGRAPHY_SCALES.map(n=>option(String(n),n+'%')).join('')}</select></label>
    </div>
    <p class="typography-role-note" data-typography-role-note></p>
    <p class="typography-state" role="status" data-typography-dirty></p>
    <div class="typography-layout">
      <section class="typography-catalog" aria-label="${esc(t('typography.catalog'))}">
        <div class="typography-catalog-head"><h3>${esc(t('typography.catalog'))}</h3><span data-font-count></span></div>
        <div class="typography-filterbar">
          <label class="typography-field"><span>${esc(t('typography.filter'))}</span><select class="field" data-font-filter disabled>${option('all',t('typography.filter.all'))}${option('ready',t('typography.filter.ready'))}${option('optional',t('typography.filter.optional'))}</select></label>
        </div>
        <button type="button" class="btn quiet typography-preview-jump" data-typography-show-preview>${esc(t('typography.compare'))}</button>
        <p class="typography-catalog-status" role="status" data-font-catalog-status>${esc(t('typography.loadingCatalog'))}</p>
        <div class="typography-font-list" role="group" aria-label="${esc(t('typography.catalog'))}"></div>
      </section>
      <section class="typography-comparison" data-preview-side="draft" aria-label="${esc(t('typography.compare'))}">
        <h3 tabindex="-1">${esc(t('typography.compare'))}</h3>
        <p class="typography-sample-note">${esc(t('typography.sampleNote'))}</p>
        <div class="typography-compare-tabs" role="group" aria-label="${esc(t('typography.compare'))}">
          <button type="button" class="btn" data-typography-side="current" aria-pressed="false">${esc(t('typography.current'))}</button>
          <button type="button" class="btn" data-typography-side="draft" aria-pressed="true">${esc(t('typography.draft'))}</button>
        </div>
        <div class="typography-specimens"></div>
      </section>
    </div>
  </div>`);
  const q=selector=>body.querySelector(selector);
  const enable=q('[data-typography-enabled]'), reset=q('[data-typography-reset]');
  const roleSelect=q('[data-typography-role]'), weightSelect=q('[data-font-weight]'), scaleSelect=q('[data-font-scale]');
  const search=q('[data-font-search]'), filter=q('[data-font-filter]'), list=q('.typography-font-list');
  const count=q('[data-font-count]'), catalogStatus=q('[data-font-catalog-status]'), dirtyLine=q('[data-typography-dirty]');
  const comparison=q('.typography-comparison'), specimens=q('.typography-specimens');
  const live=()=>!closed&&body.isConnected&&isCurrent();
  const sync=()=>body.dispatchEvent(new Event('change',{bubbles:true}));
  const state=id=>id==='legacy'?'legacy':statuses.get(id)||'unavailable';
  const ready=id=>['ready','system','legacy'].includes(state(id));
  const choiceName=id=>{
    if(id==='legacy')return t('typography.inherit');
    if(id==='system')return t('typography.system');
    return entryMap.get(id)?.family||entryMap.get(id)?.name||t('typography.unknownFont');
  };
  const entryFor=id=>id==='legacy'?{id:'legacy',name:t('typography.inherit'),mode:'legacy',roles:TYPOGRAPHY_ROLES}:entryMap.get(id);
  const changed=()=>Boolean(baseline&&draft&&!same(baseline,draft));
  const reapply=()=>{
    if(!draft?.enabled||changed()||!TYPOGRAPHY_ROLES.every(key=>ready(draft.roles[key].id)))return false;
    const effective=fontRuntime.snapshot().effective;
    if(effective?.status==='fallback')return true;
    return effective?.status==='partial'&&TYPOGRAPHY_ROLES.some(key=>{
      const requested=draft.roles[key].id,active=effective.roles?.[key];
      return requested!=='legacy'&&active?.requestedId===requested&&active.effectiveId!==requested;
    });
  };
  const canApply=()=>live()&&!loading&&(changed()||reapply())&&(!draft.enabled||TYPOGRAPHY_ROLES.every(key=>ready(draft.roles[key].id)));

  function setStatus(id,status){
    statuses.set(id,statusOf(status));
    if(live())render();
  }
  function patchRole(changes){
    if(!draft||!catalog)return;
    const value={...draft,enabled:true,roles:{...draft.roles,[role]:{...draft.roles[role],...changes}}};
    draft=normalizeTypography(value,catalog);
    render();
  }

  function visibleEntries(){
    const query=search.value.trim().toLocaleLowerCase();
    const selected=[entryFor('legacy'),...entries].filter(entry=>entry?.roles?.includes(role));
    return selected.filter(entry=>{
      const s=state(entry.id);
      if(filter.value==='ready'&&!ready(entry.id))return false;
      if(filter.value==='optional'&&!optional(entry))return false;
      if(!query)return true;
      return `${choiceName(entry.id)} ${modeText(entry.mode)} ${entry.id}`.toLocaleLowerCase().includes(query);
    });
  }

  function renderCatalog(){
    const focused=list.contains(document.activeElement)?document.activeElement:null;
    const focusedId=focused?.closest('[data-font-id]')?.dataset.fontId;
    const focusedAction=focused?.hasAttribute('data-font-download')?'download':focused?.hasAttribute('data-font-license')?'license':'select';
    list.replaceChildren();
    const found=visibleEntries();
    count.textContent=t('typography.catalogCount',{shown:found.length,total:entries.filter(e=>e.roles?.includes(role)).length+1});
    if(!found.length){
      list.append(el(`<p class="typography-empty">${esc(t('typography.noResults'))}</p>`));
      return;
    }
    for(const entry of found){
      const id=entry.id,s=state(id),selected=draft?.roles[role]?.id===id;
      const isOptional=optional(entry);
      const card=el(`<article class="typography-font-card" data-font-id="${esc(id)}" data-font-status="${esc(s)}">
        <button type="button" class="typography-font-choice" data-font-select aria-pressed="${selected?'true':'false'}">
          <span class="typography-font-name">${esc(choiceName(id))}</span>
          <span class="typography-font-sample"></span>
          <span class="typography-font-status">${esc(statusText(s))}</span>
        </button>
        <p class="typography-font-meta">${id==='legacy'?esc(t('typography.inheritMeta')):esc(modeText(entry.mode))+' · '+esc(licenseText(entry))+(entry.size?' · '+esc(formatSize(entry.size)):'')+' · '+esc(cardSource(entry))}</p>
        <div class="typography-font-actions"></div>
      </article>`);
      const choose=card.querySelector('[data-font-select]'),sample=card.querySelector('.typography-font-sample');
      const actual=ready(id);
      if(actual){
        sample.textContent=glyphSample;
        const effectiveId=id==='legacy'?(role==='mono'?'legacy':legacy):id;
        sample.style.fontFamily=fontRuntime.fontStack(effectiveId,role);
        const weights=fontWeights(entry,role).filter(n=>Number.isFinite(n));
        if(weights.length)sample.style.fontWeight=String(weights.find(n=>n===500)||weights.find(n=>n===400)||weights[0]);
      }else{
        // Never paint a fallback under an unavailable font's specimen name.
        sample.textContent=t('typography.sampleUnavailable');
        sample.classList.add('sample-unavailable');
      }
      choose.disabled=!actual||loading;
      choose.addEventListener('click',event=>{
        if(!ready(id)||!live())return;
        const weights=fontWeights(entry,role);
        const old=draft.roles[role];
        const preferred=role==='heading'?600:400;
        if(!weights.length)return;
        patchRole({id,weight:weights.includes(old.weight)?old.weight:weights.includes(preferred)?preferred:weights[0],scale:id==='legacy'?100:old.scale});
        if(event.detail>0&&comparison.getBoundingClientRect().top>body.closest('.dialog-body').getBoundingClientRect().bottom){
          // The compact comparison is one scroll away; pointer selection
          // reveals it, while native keyboard navigation keeps row focus.
          comparison.querySelector('h3').focus({preventScroll:true});
          comparison.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});
        }
      });
      const actionRow=card.querySelector('.typography-font-actions');
      if(isOptional&&!actual){
        const button=el(`<button type="button" class="btn" data-font-download>${esc(downloads.has(id)?t('typography.downloading'):s==='missing'||s==='unavailable'?t('typography.download'):t('typography.retry'))}</button>`);
        button.disabled=downloads.has(id)||inFlight.has(id)||['busy','loading','unsupported'].includes(s)||loading;
        button.addEventListener('click',()=>void download(entry));
        actionRow.append(button);
      }
      if(entry.licenseFilename){
        const button=el(`<button type="button" class="btn quiet" data-font-license>${esc(t('typography.license'))}</button>`);
        button.addEventListener('click',()=>void showLicense(entry));
        actionRow.append(button);
      }
      if(!actionRow.children.length)actionRow.hidden=true;
      list.append(card);
    }
    if(focusedId){
      const match=[...list.querySelectorAll('[data-font-id]')].find(card=>card.dataset.fontId===focusedId);
      const next=match?.querySelector(`[data-font-${focusedAction}]`);
      if(next&&!next.disabled)next.focus({preventScroll:true});
    }
  }

  function specimen(config,key){
    const sample=el(`<section class="typography-specimen" data-typography-specimen="${key}" data-specimen="${key}">
      <h4>${esc(t(`typography.${key}`))}</h4>
      <div class="typography-specimen-surface" aria-label="${esc(t('typography.sampleLabel'))}">
        <div class="typography-specimen-status" data-specimen-role="body"><span class="typography-specimen-dot" aria-hidden="true"></span>${esc(t('typography.sampleStatus'))}</div>
        <div class="typography-specimen-heading" data-specimen-role="heading">${esc(t('typography.sampleHeading'))}</div>
        <p class="typography-specimen-body" data-specimen-role="body"><span data-specimen-script="ru">Интерфейс · Ёё №</span><span data-specimen-script="en">Interface · Aa 0123</span></p>
        <div class="typography-specimen-buttons" aria-hidden="true"><span data-specimen-role="body" data-specimen-control>${esc(t('typography.sampleCheck'))}</span><span data-specimen-role="body" data-specimen-control>${esc(t('typography.sampleCancel'))}</span></div>
        <p class="typography-specimen-reader" data-specimen-role="reader">${esc(t('typography.sampleReader'))}</p>
        <code data-specimen-role="mono">C:\\Demo\\Program.exe · Aa Бб Ёё № 012345</code>
      </div>
      <p class="typography-specimen-caption"></p>
    </section>`);
    const used=[];
    for(const role of TYPOGRAPHY_ROLES){
      const pick=config?.enabled?config.roles[role]:{id:'legacy',weight:null,scale:100};
      const inherited=pick?.id==='legacy';
      const id=inherited?(role==='mono'?'legacy':legacy):pick.id;
      const effective=ready(id)||id==='system'?id:'legacy';
      const actual=effective===id;
      let caption=`${roleText(role)}: ${choiceName(id)}`;
      if(!actual)caption+=' '+t('typography.fallback');
      used.push(caption);
      for(const node of sample.querySelectorAll(`[data-specimen-role="${role}"]`)){
        node.style.fontFamily=fontRuntime.fontStack(effective,role);
        if(Number.isFinite(pick.weight)&&actual&&!node.hasAttribute('data-specimen-control'))node.style.fontWeight=String(pick.weight);
        const base=role==='heading'?20:role==='reader'?13:role==='mono'?12:13;
        const scale=node.hasAttribute('data-specimen-control')?100:pick.scale||100;
        node.style.fontSize=`${base*scale/100}px`;
      }
    }
    sample.querySelector('.typography-specimen-caption').textContent=used.join(' · ');
    return sample;
  }
  function render(){
    if(!draft||!baseline)return;
    enable.checked=draft.enabled;
    reset.disabled=loading;
    enable.disabled=roleSelect.disabled=search.disabled=filter.disabled=loading||catalogError;
    roleSelect.value=role;
    q('[data-typography-role-note]').textContent=t(`typography.roleHint.${role}`);
    const selected=draft.roles[role],entry=entryFor(selected.id);
    const weights=fontWeights(entry,role);
    weightSelect.replaceChildren(...weights.map(n=>el(option(n===null?'':String(n),n===null?t('typography.weightAuto'):String(n)))));
    weightSelect.value=selected.weight===null?'':String(selected.weight);
    weightSelect.disabled=loading||catalogError||selected.id==='legacy'||weights.length<=1;
    scaleSelect.value=String(selected.scale);
    scaleSelect.disabled=loading||catalogError||selected.id==='legacy';
    dirtyLine.textContent=changed()?t('typography.unsaved'):reapply()?t('typography.readyReapply'):t('typography.saved');
    body.dataset.typographyDirty=String(changed()||reapply());
    if(!loading){
      catalogStatus.textContent=catalogError?t('typography.catalogUnavailable'):'';
      if(catalogError){list.replaceChildren();count.textContent='';}else renderCatalog();
      specimens.replaceChildren(specimen(baseline,'current'),specimen(draft,'draft'));
    }
    sync();
  }

  async function ensureEntry(entry){
    const id=entry.id;
    if(inFlight.has(id)||downloads.has(id))return;
    inFlight.add(id);setStatus(id,'loading');
    try{
      // Missing optional IDs are checked by the app-owned cache status API
      // first. Only a verified cached or already loaded file is read/decoded.
      let result;
      if(optional(entry)){
        const cached=await fontRuntime.check(id);
        if(!live())return;
        if(!['cached','loaded','ready'].includes(cached?.status)){
          setStatus(id,runtimeStatus(entry,cached));return;
        }
        result=cached.status==='loaded'?cached:await fontRuntime.ensure(id);
      }else result=await fontRuntime.ensure(id);
      if(!live())return;
      setStatus(id,runtimeStatus(entry,result));
    }catch{if(live())setStatus(id,'unavailable');}
    finally{inFlight.delete(id);if(live())render();}
  }

  async function showLicense(entry){
    const filename=entry.licenseFilename;
    if(!live()||typeof filename!=='string'||!/^[A-Za-z0-9._-]+-OFL\.txt$/.test(filename)||!Number.isSafeInteger(entry.licenseSize)||entry.licenseSize<1||entry.licenseSize>16384)return;
    const detail=el(`<div class="typography-license-detail"><p><strong>${esc(choiceName(entry.id))}</strong> · ${esc(licenseText(entry))}</p><p>${esc(t('typography.sourceLabel'))}: ${esc(entry.sourceUrl||sourceText(entry))}</p><p>${esc(t('typography.versionLabel'))}: ${esc(entry.version||'')}</p><p>${esc(t('typography.assetHash'))}: <code>${esc(entry.sha256||'')}</code></p><pre class="typography-license-text" tabindex="0">${esc(t('typography.licenseLoading'))}</pre></div>`);
    const text=detail.querySelector('pre');
    const shown=dialog({title:t('typography.licenseTitle'),body:detail,wide:true,actions:[{label:t('typography.done'),value:true,initialFocus:true}]});
    try{
      const url=new URL('fonts/'+encodeURIComponent(filename),document.baseURI);
      if(url.origin!==location.origin)throw Error('origin');
      const response=await fetch(url,{cache:'no-store',credentials:'same-origin',redirect:'error'});
      if(!response.ok)throw Error('asset');
      const bytes=await response.arrayBuffer();
      if(bytes.byteLength!==entry.licenseSize)throw Error('size');
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
      if(hash!==entry.licenseSha256)throw Error('hash');
      if(detail.isConnected)text.textContent=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    }catch{if(detail.isConnected)text.textContent=t('typography.licenseUnavailable');}
    await shown;
  }
  async function download(entry){
    if(!optional(entry)||downloads.has(entry.id)||inFlight.has(entry.id)||!live())return;
    const confirm=el(`<div class="typography-download-confirm">
      <p><strong>${esc(entry.family||entry.name||choiceName(entry.id))}</strong> · ${esc(formatSize(entry.size))}</p>
      <p>${esc(t('typography.sourceLabel'))}: ${esc(sourceText(entry))}</p>
      <p>${esc(t('typography.licenseLabel'))}: ${esc(licenseText(entry))}</p>
      <p>${esc(t('typography.downloadPrivacy'))}</p>
    </div>`);
    const accepted=await dialog({title:t('typography.downloadTitle'),body:confirm,
      actions:[{label:t('typography.cancel'),value:false,initialFocus:true},{label:t('typography.download'),value:true,kind:'solid'}]});
    if(!accepted||!live()||downloads.has(entry.id))return;
    const id=entry.id;downloads.add(id);setStatus(id,'busy');
    try {
      const result=await fontRuntime.download(id);
      if(live())setStatus(id,runtimeStatus(entry,result));
    }catch{if(live())setStatus(id,'unreachable');}
    finally{downloads.delete(id);if(live())render();}
  }
  enable.addEventListener('change',()=>{if(draft&&catalog){draft=normalizeTypography({...draft,enabled:enable.checked},catalog);render();}});
  reset.addEventListener('click',()=>{if(baseline){draft=defaultTypography();render();}});
  roleSelect.addEventListener('change',()=>{if(TYPOGRAPHY_ROLES.includes(roleSelect.value)){role=roleSelect.value;render();}});
  weightSelect.addEventListener('change',()=>patchRole({weight:weightSelect.value===''?null:Number(weightSelect.value)}));
  scaleSelect.addEventListener('change',()=>patchRole({scale:Number(scaleSelect.value)}));
  search.addEventListener('input',()=>{if(!loading)renderCatalog();});
  filter.addEventListener('change',()=>{if(!loading)renderCatalog();});
  q('[data-typography-show-preview]').addEventListener('click',()=>{comparison.querySelector('h3').focus({preventScroll:true});comparison.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});});
  for(const button of body.querySelectorAll('[data-typography-side]')){
    button.addEventListener('click',()=>{
      comparison.dataset.previewSide=button.dataset.typographySide;
      for(const other of body.querySelectorAll('[data-typography-side]'))other.setAttribute('aria-pressed',String(other===button));
    });
  }
  let acceptedDraft=null;
  const decision=dialog({title:t('typography.title'),body,wide:true,
    actions:[{label:t('typography.cancel'),value:false,initialFocus:true},{label:t('typography.apply'),value:true,kind:'solid',enabled:canApply,validate:()=>{
      if(!canApply())return false;
      acceptedDraft={config:clone(draft),catalog};
      return true;
    }}]});
  const session=++generation;
  void (async()=>{
    try{
      const result=await fontRuntime.catalog();
      if(!live()||session!==generation)return;
      catalog=result;entries=listOf(result);entryMap=new Map(entries.map(entry=>[entry.id,entry]));
      baseline=normalizeTypography(value,catalog);draft=clone(baseline);
      loading=false;body.dataset.typographyLoading='false';
      for(const entry of entries)statuses.set(entry.id,'loading');
      render();
      // Catalog opening is an explicit local preview. Only known app assets
      // and cached bytes are checked; ensure never downloads a font.
      await Promise.allSettled(entries.map(ensureEntry));
    }catch{
      if(!live()||session!==generation)return;
      catalogError=true;loading=false;body.dataset.typographyLoading='false';
      baseline=normalizeTypography(value);draft=clone(baseline);
      render();
    }
  })();
  const accepted=await decision;
  const result=accepted===true&&isCurrent()?acceptedDraft:null;
  closed=true;++generation;
  return result;
}
