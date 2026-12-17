import { discover } from '../api.js';
import { exeNames, matchPresets, normalize, swapLayout } from '../catalog.js';
import { t } from '../i18n.js';
import { appIcon, icon } from '../icons.js';
import { savePolicy, store } from '../store.js';
import { debounce, dialog, el, esc, toast } from '../ui.js';
import { foundPath, scanPresets } from './bubbles.js';

const EXE = /^[\w][\w .()\-]{0,70}\.exe$/i;

function stem(name) {
  return name.replace(/\.exe$/i, '');
}

function addApps(bubbleId, apps) {
  const bubble = store.policy.bubbles.find((b) => b.id === bubbleId);
  if (!bubble) return Promise.resolve(false);
  const have = new Set(bubble.apps.map((a) => a.path.toLowerCase()));
  const fresh = apps
    .map((a) => ({ name: a.name.slice(0, 80), path: a.path.length <= 260 ? a.path : a.path.split(/[\\/]/).pop() }))
    .filter((a) => !have.has(a.path.toLowerCase()));
  if (!fresh.length) return Promise.resolve(true);
  const next = { ...bubble, apps: [...bubble.apps, ...fresh] };
  return savePolicy(
    { ...store.policy, bubbles: store.policy.bubbles.map((b) => (b.id === bubbleId ? next : b)) },
    { quiet: true },
  ).then((ok) => {
    if (ok) toast(t('pick.added', { name: fresh.map((a) => a.name).join(', ') }), 'ok');
    return ok;
  });
}

function result({ name, path, badge, sub }, onPick) {
  const detail = sub || path || '';
  const b = el(`<button class="pick" type="button"><span class="text"><span class="name">${esc(name)}</span><span class="path" title="${esc(detail)}">${esc(detail)}</span></span>
    <span class="tag ${badge === t('pick.running') ? 'live' : ''}">${esc(badge)}</span></button>`);
  b.prepend(appIcon(name, path));
  b.addEventListener('click', async () => {
    if (await onPick()) {
      b.classList.add('chosen');
      b.querySelector('.tag').textContent = t('pick.inBubble');
    }
  });
  return b;
}

export function openPicker(bubbleId) {
  const bubble = store.policy?.bubbles?.find((b) => b.id === bubbleId);
  if (!bubble) return;
  scanPresets();
  const body = el(`<div>
    <div class="search">${icon('search')}<input type="search" placeholder="${esc(t('pick.placeholder'))}" aria-label="${esc(t('pick.title'))}"></div>
    <div class="picker-results" role="group" aria-label="${esc(t('pick.title'))}"></div>
    <div class="alt-ways">
      <button class="btn" data-way="file">${icon('file')}${esc(t('pick.file'))}</button>
      <button class="btn" data-way="name">${icon('type')}${esc(t('pick.name'))}</button>
      <button class="btn" data-way="ai">${icon('spark')}${esc(t('pick.ai'))}</button>
    </div>
    <input type="file" accept=".exe" hidden>
    <div class="ai-box" hidden></div>
  </div>`);
  const input = body.querySelector('input[type="search"]');
  const list = body.querySelector('.picker-results');
  let seq = 0;

  const search = async () => {
    const q = input.value.trim();
    const my = ++seq;
    list.replaceChildren(el(`<div class="empty">${esc(t('pick.searching'))}</div>`));
    const presets = matchPresets(q);
    let found = await discover(q).catch(() => []);
    if (!found.length && /[а-яё]/i.test(q)) found = await discover(swapLayout(normalize(q))).catch(() => []);
    if (my !== seq) return;
    const nodes = [];
    const groups = new Map([
      ['running', []],
      ['installed', []],
      ['catalog', []],
    ]);
    for (const p of presets) {
      groups.get('catalog').push(
        result({ name: p.name, path: foundPath(p.id), badge: t('pick.catalog'), sub: p.exes.join(', ') }, () =>
          addApps(
            bubbleId,
            p.exes.map((exe, i) => ({ name: i ? stem(exe) : p.name, path: i === 0 && foundPath(p.id) ? foundPath(p.id) : exe })),
          ),
        ),
      );
    }
    const presetExes = new Set(presets.flatMap((p) => p.exes.map((e) => e.toLowerCase())));
    for (const c of found) {
      if (c.exe && presetExes.has(c.exe.toLowerCase())) continue;
      const source = c.source === 'running' ? 'running' : 'installed';
      groups.get(source).push(
        result(
          { name: c.name, path: c.path, badge: t(`pick.${source}`) },
          () => addApps(bubbleId, [{ name: c.name, path: c.path }]),
        ),
      );
    }
    for (const [source, results] of groups) {
      if (!results.length) continue;
      const label = source === 'running' ? 'pick.recent' : `pick.group.${source}`;
      nodes.push(el(`<div class="learn-note">${esc(t(label))}</div>`), ...results);
    }
    list.replaceChildren(...(nodes.length ? nodes : [el(`<div class="empty">${esc(t('pick.nothing'))}</div>`)]));
    list.scrollTop = 0;
  };

  input.addEventListener('input', debounce(search, 160));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      list.querySelector('.pick')?.focus();
    }
  });
  list.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...list.querySelectorAll('.pick')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' && i < items.length - 1) items[i + 1].focus();
    if (e.key === 'ArrowUp') (i > 0 ? items[i - 1] : input).focus();
  });

  const file = body.querySelector('input[type="file"]');
  file.addEventListener('change', () => {
    const f = file.files[0];
    if (f && EXE.test(f.name)) addApps(bubbleId, [{ name: stem(f.name), path: f.name }]);
    file.value = '';
  });

  const ai = body.querySelector('.ai-box');
  const showName = () => {
    ai.hidden = false;
    ai.innerHTML = `<b>${esc(t('pick.nameTitle'))}</b><p class="learn-note" style="margin:4px 0 0">${esc(t('pick.nameHint'))}</p>
      <div style="display:flex;gap:8px;margin-top:10px"><input class="field" style="flex:1" placeholder="Telegram.exe"><button class="btn solid">${esc(t('set.save'))}</button></div>`;
    const field = ai.querySelector('input');
    const save = () => {
      const v = field.value.trim();
      if (!EXE.test(v)) return toast(t('pick.badName'), 'alarm');
      addApps(bubbleId, [{ name: stem(v), path: v }]).then(() => (field.value = ''));
    };
    ai.querySelector('button').addEventListener('click', save);
    field.addEventListener('keydown', (e) => e.key === 'Enter' && save());
    field.focus();
  };
  const showAi = () => {
    ai.hidden = false;
    const prompt = t('pick.aiPrompt', { app: input.value.trim() || bubble.name });
    ai.innerHTML = `<b>${esc(t('pick.aiTitle'))}</b><p class="learn-note" style="margin:4px 0 0">${esc(t('pick.aiText'))}</p>
      <pre>${esc(prompt)}</pre><button class="btn" data-copy>${icon('copy')}${esc(t('pick.copy'))}</button>
      <textarea placeholder="${esc(t('pick.aiPaste'))}"></textarea>
      <div class="learn-note ai-state" style="margin:0 0 8px">${esc(t('pick.aiNone'))}</div><div class="chips"></div>
      <button class="btn solid" data-add hidden style="margin-top:10px">${esc(t('pick.addSelected'))}</button>`;
    ai.querySelector('[data-copy]').addEventListener('click', () =>
      navigator.clipboard.writeText(prompt).then(() => toast(t('pick.copied'), 'ok')),
    );
    const chips = ai.querySelector('.chips');
    const addBtn = ai.querySelector('[data-add]');
    ai.querySelector('textarea').addEventListener(
      'input',
      debounce((e) => {
        const names = exeNames(e.target.value).slice(0, 30);
        ai.querySelector('.ai-state').textContent = names.length ? t('pick.aiFound') : t('pick.aiNone');
        chips.replaceChildren(
          ...names.map((n) => {
            const c = el(`<button class="chip" aria-pressed="true">${esc(n)}</button>`);
            c.addEventListener('click', () => c.setAttribute('aria-pressed', String(c.getAttribute('aria-pressed') !== 'true')));
            return c;
          }),
        );
        addBtn.hidden = !names.length;
      }, 200),
    );
    addBtn.addEventListener('click', () => {
      const picked = [...chips.querySelectorAll('[aria-pressed="true"]')].map((c) => c.textContent);
      addApps(bubbleId, picked.map((n) => ({ name: stem(n), path: n })));
    });
  };
  body.querySelector('[data-way="file"]').addEventListener('click', () => file.click());
  body.querySelector('[data-way="name"]').addEventListener('click', showName);
  body.querySelector('[data-way="ai"]').addEventListener('click', showAi);

  search();
  dialog({
    title: t('pick.title'),
    lead: t('pick.into', { name: bubble.name }),
    body,
    wide: true,
    actions: [{ label: t('btn.done'), value: true, kind: 'solid' }],
  });
  setTimeout(() => input.focus(), 50);
}
