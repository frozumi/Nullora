import { discover, inspectApp, runningApps } from '../api.js';
import { matchPresets, normalize, PRESETS, swapLayout } from '../catalog.js';
import { processes, t } from '../i18n.js';
import { appIcon, icon } from '../icons.js';
import { debounce, dialog, el, esc, toast } from '../ui.js';
import { foundPath, scanPresets } from './bubbles.js';

const PAGE = 40;
const FILTERS = ['all', 'recommended', 'running', 'system'];

const exeKey = (exe) => String(exe || '').toLowerCase();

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
  const inspected = new Map();

  const runningByExe = () => new Map(running.filter((r) => r.exe).map((r) => [exeKey(r.exe), r]));

  function build(query, extra) {
    const byExe = runningByExe();
    const items = [];
    const taken = new Set();
    const add = (item) => {
      const k = item.path ? item.path.toLowerCase() : `x:${item.key}`;
      if (taken.has(k)) return;
      taken.add(k);
      items.push(item);
    };
    const presetList = query ? matchPresets(query) : PRESETS;
    for (const p of presetList) {
      const live = p.exes.map((e) => byExe.get(exeKey(e))).find(Boolean);
      const path = live?.path || foundPath(p.id);
      if (!path && !live && !query) continue;
      add({ key: `p:${p.id}`, kind: 'preset', preset: p, name: p.name, path, exe: p.exes[0], recommended: true, running: !!live, instances: live?.instances || 0, children: live?.children || [], publisher: live?.publisher || null, system: false });
      p.exes.forEach((e) => taken.add(`x:${exeKey(e)}`));
      for (const e of p.exes) {
        const hit = byExe.get(exeKey(e));
        if (hit) taken.add(hit.path.toLowerCase());
      }
    }
    for (const r of running) {
      if (query && !(normalize(r.name).includes(normalize(query)) || normalize(r.exe).includes(normalize(query)))) continue;
      add({ key: `r:${r.path}`, kind: 'running', name: r.name, path: r.path, exe: r.exe, running: true, instances: r.instances, children: r.children, publisher: r.publisher, system: r.kind === 'system' });
    }
    for (const id of draft.presets) {
      const p = PRESETS.find((x) => x.id === id);
      if (p && !items.some((i) => i.preset?.id === id)) {
        add({ key: `p:${id}`, kind: 'preset', preset: p, name: p.name, path: foundPath(id), exe: p.exes[0], recommended: true, running: false, instances: 0, children: [], publisher: null, system: false });
      }
    }
    for (const c of draft.custom.values()) {
      if (!items.some((i) => i.path && i.path.toLowerCase() === c.path.toLowerCase())) {
        add({ key: `c:${c.path}`, kind: 'installed', name: c.name, path: c.path, exe: c.path.split(/[\\/]/).pop(), running: false, instances: 0, children: [], publisher: null, system: false });
      }
    }
    for (const c of extra) {
      add({ key: `i:${c.path}`, kind: 'installed', name: c.name, path: c.path, exe: c.exe, running: c.source === 'running', instances: 0, children: [], publisher: c.publisher || null, system: false });
    }
    return items;
  }

  function selected(item) {
    return item.preset ? draft.presets.has(item.preset.id) : item.path && draft.custom.has(item.path.toLowerCase());
  }

  async function toggle(item, row) {
    if (disposed || row.disabled) return;
    row.disabled = true;
    try {
      if (selected(item)) {
        if (item.preset) draft.presets.delete(item.preset.id);
        else draft.custom.delete(item.path.toLowerCase());
      } else {
        if (item.system) {
          const ok = await dialog({
            title: t('chooser.systemTitle'),
            lead: t('chooser.systemText'),
            actions: [{ label: t('ob.back'), value: false }, { label: t('chooser.addAnyway'), value: true, kind: 'solid danger' }],
          });
          if (!ok || disposed) return;
        }
        if (item.preset) draft.presets.add(item.preset.id);
        else if (item.path) draft.custom.set(item.path.toLowerCase(), { name: item.name, path: item.path });
        if (item.path && !inspected.has(item.path)) verify(item, row);
      }
      if (row.isConnected) paintRow(row, item);
      onChange(draft);
    } finally { row.disabled = false; }
  }

  async function verify(item, row) {
    const info = await inspectApp(item.path).catch(() => null);
    if (disposed) return;
    inspected.set(item.path, info);
    if (info?.signature === 'invalid') toast(t('chooser.badSignature', { name: item.name }), 'alarm');
    if (row.isConnected) paintRow(row, item);
  }

  function badges(item) {
    const out = [];
    if (item.running) out.push(`<span class="tag live">${esc(t('chooser.running'))}</span>`);
    if (item.system) out.push(`<span class="tag alarm">${esc(t('chooser.system'))}</span>`);
    const info = item.path ? inspected.get(item.path) : null;
    if (info?.signature === 'valid') out.push(`<span class="tag">${esc(t('chooser.signed'))}</span>`);
    if (info?.signature === 'unsigned') out.push(`<span class="tag">${esc(t('chooser.unsigned'))}</span>`);
    if (info?.signature === 'invalid') out.push(`<span class="tag alarm">${esc(t('chooser.invalid'))}</span>`);
    return out.join('');
  }

  function subText(item) {
    const bits = [];
    if (item.publisher) bits.push(item.publisher);
    if (item.instances > 1) bits.push(processes(item.instances));
    if (item.children?.length) bits.push(`${t('chooser.children')}: ${item.children.slice(0, 4).join(', ')}`);
    if (!bits.length && item.exe) bits.push(item.exe);
    return bits.join(' · ');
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
    row.prepend(appIcon(item.name, item.path));
    row.addEventListener('click', () => toggle(item, row));
    paintRow(row, item);
    return row;
  }

  async function render() {
    if (disposed) return;
    const my = ++seq;
    const query = input.value.trim();
    let extra = [];
    if (query.length >= 2) {
      extra = await discover(query).catch(() => []);
      if (!extra.length && /[а-яё]/i.test(query)) extra = await discover(swapLayout(normalize(query))).catch(() => []);
    }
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
    foot.textContent = hidden ? t('chooser.hidden', { n: hidden }) : t('chooser.local');
  }

  async function load() {
    if (disposed) return;
    const my = ++loadSeq;
    loading = true;
    render();
    const [apps] = await Promise.all([runningApps().catch(() => []), scanPresets()]);
    if (disposed || my !== loadSeq) return;
    running = apps.filter((a) => a.path);
    hidden = apps.find((a) => a.hidden != null)?.hidden || 0;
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

  return { el: root, refresh: load, destroy() { disposed = true; seq += 1; loadSeq += 1; } };
}
