import { repairCandidates, runningApps } from '../api.js';
import { matchPresets, normalize, PRESETS, swapLayout } from '../catalog.js';
import { processes, t } from '../i18n.js';
import { icon } from '../icons.js';
import { appAvatar } from '../app-avatar.js';
import { motion } from '../motion-lab.js';
import { classifySelector, normalizeCandidate, planDraftAdditions, MAX_BUBBLE_APPS } from '../selector-plan.js';
import { pickerQuery, normalizePickerReply } from '../picker-search.js';
import { debounce, el, esc, toast } from '../ui.js';

const PAGE = 40;
const FILTERS = ['all', 'recommended', 'running', 'system'];

export function draftSelectorKey(path) { const parsed=classifySelector(path);return parsed.ok?parsed.key:`legacy:${path}`; }

export function emptyDraft() {
  return { presets: new Set(), custom: new Map() };
}

export function appChooser({ draft, onChange }) {
  const root = el(`<div class="chooser">
    <div class="chooser-bar">
      <div class="search">${icon('search')}<input type="search" placeholder="${esc(t('chooser.search'))}" aria-label="${esc(t('chooser.search'))}"></div>
      <button class="icon-btn" data-refresh title="${esc(t('chooser.refresh'))}" aria-label="${esc(t('chooser.refresh'))}">${icon('spin')}</button>
    </div>
    <div class="chips"></div>
    <div class="chooser-list" role="listbox" aria-multiselectable="true"></div>
    <p class="learn-note chooser-foot"></p>
  </div>`);
  const input = root.querySelector('input');
  const chips = root.querySelector('.chips');
  const list = root.querySelector('.chooser-list');
  const foot = root.querySelector('.chooser-foot');
  let filter = 'all';
  let running = [];
  let hidden = 0;
  let shown = PAGE;
  let loading = true;
  let seq = 0;
  let loadSeq = 0;
  let disposed = false;
  let runningFailed=false;

  function build(query,extra) {
    const items=[],taken=new Set();
    const add=item=>{if(!taken.has(item.key)){taken.add(item.key);items.push(item);}};
    const presetRow=p=>({key:`p:${p.id}`,kind:'preset',preset:p,name:p.name,path:null,exe:p.exes[0],recommended:true,running:false,system:false});
    const exactRow=(raw,source)=>{
      const normalized=normalizeCandidate(raw,source);
      if(!normalized.ok || ['missing','denied','unsupported'].includes(normalized.candidate.presence)) return null;
      const c=normalized.candidate;
      return {key:c.key,selectorKey:c.key,kind:c.source==='running'?'running':'installed',selectorKind:'exact',name:c.name,path:c.path,exe:c.basename,running:c.source==='running',system:c.system===true,publisher:c.publisher,instances:Number.isSafeInteger(raw.instances)?raw.instances:0};
    };
    // Presets are explicitly name-only templates and never stand in for an
    // exact local candidate, including matching helpers and same basenames.
    for(const p of (query?matchPresets(query):PRESETS)) add(presetRow(p));
    for(const r of running){const item=exactRow(r,'running');if(!item)continue;
      if(query&&!normalize(`${item.name} ${item.exe}`).includes(normalize(query)))continue;add(item);}
    for(const id of draft.presets){const p=PRESETS.find(x=>x.id===id);if(p)add(presetRow(p));}
    for(const c of draft.custom.values()) {
      const parsed=classifySelector(c.path),key=draftSelectorKey(c.path);
      add({key,selectorKey:key,kind:'installed',selectorKind:parsed.ok?parsed.kind:'unknown',name:c.name,path:c.path,exe:parsed.ok?parsed.basename:c.path,running:false,system:false});
    }
    for(const c of extra){const item=exactRow(c);if(item)add(item);}
    return items;
  }
  function selected(item){return item.preset?draft.presets.has(item.preset.id):draft.custom.has(item.selectorKey);}
  function toggle(item,row){
    if(disposed||row.disabled)return;
    if(selected(item)) {
      if(item.preset)draft.presets.delete(item.preset.id);else draft.custom.delete(item.selectorKey);
    } else if(item.preset) draft.presets.add(item.preset.id);
    else if(item.selectorKind==='exact'&&!item.system) {
      const addition={kind:'exact',name:item.name,path:item.path};
      const checked=planDraftAdditions([...draft.custom.values()],[addition]);
      if(!checked.ok){toast(t(checked.code==='LIMIT'?'pick.limit':'pick.notApplied',{max:MAX_BUBBLE_APPS}),'warn');return;}
      draft.custom.set(item.selectorKey,{name:item.name,path:item.path});
    } else return;
    if(row.isConnected){paintRow(row,item);try{motion.play(row,'segment-select',{direction:selected(item)?1:-1,scope:root});}catch{}}
    onChange(draft);
  }
  function badges(item) {
    const out=[];
    if(item.running)out.push(`<span class="tag live">${esc(t('chooser.running'))}</span>`);
    if(item.system)out.push(`<span class="tag alarm">${esc(t('chooser.system'))}</span>`);
    return out.join('');
  }
  function subText(item) {
    if(item.preset)return `${t('pick.broad')}: ${item.preset.exes.join(', ')}`;
    const label=item.selectorKind==='exact'?t('pick.exact'):item.selectorKind==='broad'?t('pick.broad'):t('pick.sourceUnknown');
    const parts=[label,item.path];
    if(item.publisher)parts.push(item.publisher);
    if(item.instances>1)parts.push(processes(item.instances));
    return parts.filter(Boolean).join(' · ');
  }

  function paintRow(row, item) {
    const on = !!selected(item);
    row.setAttribute('aria-selected', String(on));
    row.querySelector('.tick').classList.toggle('on', on);
    row.querySelector('.badges').innerHTML = badges(item);
    const reason = row.querySelector('.reason');
    if (reason) reason.hidden = false;
  }

  function rowFor(item) {
    const reason = item.preset ? t(`rec.${item.preset.group}`) : '';
    const row = el(`<button class="pick chooser-row" type="button" role="option" aria-selected="false" title="${esc(item.path || item.name)}">
      <span class="text"><span class="name"><span>${esc(item.name)}</span><span class="badges"></span></span>
      <span class="path">${esc(subText(item))}</span>${reason ? `<span class="reason">${esc(reason)}</span>` : ''}</span>
      <span class="tick">${icon('ok')}</span></button>`);
    row.dataset.choiceKey = item.key;
    row.prepend(appAvatar(item.name,item.path||item.exe));
    row.disabled=Boolean(item.system&&!selected(item));
    row.addEventListener('click', () => toggle(item, row));
    paintRow(row, item);
    return row;
  }

  async function render() {
    if (disposed) return;
    const my = ++seq;
    const query = input.value.trim();
    let extra=[],reply=null,alternate=false;
    const parsed=pickerQuery(query);
    const fetch=async q=>{try{return normalizePickerReply(await repairCandidates(q));}catch{return {status:'error',items:[],incomplete:false,truncated:false};}};
    if(parsed.status==='loading') {
      reply=await fetch(query);
      if(my!==seq||disposed)return;
      if(reply.status==='ok'&&!reply.items.length&&!reply.incomplete&&!reply.truncated&&/[\u0430-\u044f\u0451]/i.test(query)) {
        const alt=pickerQuery(swapLayout(normalize(query)));
        if(alt.status==='loading'&&alt.query!==query){alternate=true;reply=await fetch(alt.query);}
      }
      if(reply.status==='ok')extra=reply.items;
    } else if(parsed.status==='invalid')reply={status:'invalid',items:[]};
    if (my !== seq || disposed) return;
    let items = build(query, extra);
    if (filter === 'recommended') items = items.filter((i) => i.recommended);
    else if (filter === 'running') items = items.filter((i) => i.running && !i.system);
    else if (filter === 'system') items = items.filter((i) => i.system);
    else items = items.filter((i) => !i.system || query);
    items.sort((a, b) => Number(!!selected(b)) - Number(!!selected(a)) || Number(!!b.recommended) - Number(!!a.recommended) || Number(b.running) - Number(a.running));
    const page = items.slice(0, shown);
    const nodes = page.map(rowFor);
    if (loading) nodes.push(el('<div class="skeleton" style="height:52px"></div>'));
    if (!nodes.length) nodes.push(el(`<div class="empty">${esc(t(query ? 'chooser.nothing' : 'chooser.empty'))}</div>`));
    if (items.length > shown) {
      const more = el(`<button class="btn quiet" style="margin:6px auto">${esc(t('chooser.more', { n: items.length - shown }))}</button>`);
      more.addEventListener('click', () => {
        shown += PAGE;
        render();
      });
      nodes.push(more);
    }
    const focused = list.contains(document.activeElement) ? document.activeElement.dataset.choiceKey : null;
    list.replaceChildren(...nodes);
    if (focused) [...list.querySelectorAll('.chooser-row')].find((row) => row.dataset.choiceKey === focused)?.focus({ preventScroll: true });
    const notes=[hidden?t('chooser.hidden',{n:hidden}):t('chooser.local'),t('pick.metadataHint')];
    if(runningFailed||reply?.status==='error')notes.push(t('pick.searchFailed'));
    if(reply?.status==='invalid')notes.push(t('pick.searchInvalid'));
    if(reply?.incomplete)notes.push(t('pick.searchIncomplete'));
    if(reply?.truncated)notes.push(t('pick.searchTruncated'));
    if(alternate)notes.push(t('pick.layoutFallback'));
    foot.textContent=notes.join(' ');
  }

  async function load() {
    if (disposed) return;
    const my = ++loadSeq;
    loading = true;
    render();
    const found=await runningApps().catch(()=>null);
    const apps=Array.isArray(found)?found:[];
    runningFailed=!Array.isArray(found);
    if (disposed || my !== loadSeq) return;
    running = apps.filter(a=>a&&typeof a.path==='string');
    hidden = apps.find(a=>a?.hidden!=null)?.hidden || 0;
    loading = false;
    render();
  }

  chips.replaceChildren(
    ...FILTERS.map((f) => {
      const b = el(`<button class="chip" aria-pressed="${f === filter}">${esc(t(`chooser.f.${f}`))}</button>`);
      b.addEventListener('click', () => {
        filter = f;
        shown = PAGE;
        chips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
        render();
      });
      return b;
    }),
  );
  const delayedRender = debounce(() => { shown = PAGE; render(); }, 160);
  input.addEventListener('input', () => {
    seq += 1;
    list.replaceChildren();
    delayedRender();
  });
  list.addEventListener('keydown', (event) => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    const rows = [...list.querySelectorAll('.chooser-row:not(:disabled)')];
    const index = rows.indexOf(document.activeElement);
    if (index < 0) return;
    event.preventDefault();
    rows[index + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
  });
  root.querySelector('[data-refresh]').addEventListener('click', load);
  load();

  return { el: root, refresh: load, destroy() { disposed = true; seq += 1; loadSeq += 1; try{motion.cancelScope(root);}catch{} } };
}
