import { catalogue, emphasisMode, GROUPS, label as findLabel, rankFind } from '../settings-finder.js';
import { bindResultKeys, resultButton } from './find-view.js';
import { dockSettingsRows } from './dock-settings.js';
import { runsAtLogin, setRunAtLogin, setWindowSize, svc } from '../api.js';
import { fx, MODES } from '../fx.js';
import { t } from '../i18n.js';
import { icon } from '../icons.js';
import { copyHistory, customColor, loadPolicy, on, resetPrefs, savePolicy, saveProfilePolicy, setPref, setPrefs, setMotionLab, beginTypographyApply, commitTypographyApply, cancelTypographyApply, store, verifyProfileBaseline } from '../store.js';
import { samePolicy } from '../policy-review.js';
import { MAX_PROFILE_BYTES, buildProfileExport, describeProfileImport, parseProfileText, planProfileImport } from '../profile-transfer.js';
import { showImportReview } from '../profile-import-dialog.js';
import { dialog, el, esc, switchEl, toast } from '../ui.js';
import { applyColors, applyPrefs, changeWindowSize, go, legalFooter, SIZES } from '../main.js';
import { openReport } from './report.js';
import { parseProbeTargets } from '../probe-targets.js';
import { fxPicker } from './fxpicker.js';
import { motionLabView } from './motion-lab-view.js';
import { showTypographyLab } from './typography-lab-view.js';
import { fontRuntime } from '../font-runtime.js';
import { sameTypographyConfig } from '../typography-policy.js';
import { startOnboarding } from './onboarding.js';
import { configureWholePc } from './wholepc.js';

const LEVELS = { basic: 0, plus: 1, dev: 2 };
const SECTIONS = GROUPS.flatMap(([, ids]) => ids);
let currentFind = null;
export function revealSetting(entry) { if (!currentFind) return false; currentFind(entry); return true; }

const APPEARANCE_FORMAT = 'nullora-appearance';
const APPEARANCE_VERSION = 1;
const FONTS = ['inter', 'golos', 'onest', 'manrope', 'system'];

function appearanceFrom(prefs) {
  return {
    lookStyle: prefs.lookStyle === 'classic' ? 'classic' : 'glass',
    theme: ['system', 'dark', 'light'].includes(prefs.theme) ? prefs.theme : 'system',
    font: FONTS.includes(prefs.font) ? prefs.font : 'inter',
    accent: customColor(prefs.accent),
    windowTint: customColor(prefs.windowTint),
    zoom: [90, 100, 115, 130].includes(prefs.zoom) ? prefs.zoom : 100,
    contrast: prefs.contrast === true,
    textEmphasis: emphasisMode(prefs),
    fxMode: MODES.includes(prefs.fxMode) ? prefs.fxMode : 'adaptive',
  };
}

function downloadJson(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function appearanceFromFile(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(t('set.lookImportError'));
  const settings = { font: store.prefs.font, lookStyle:store.prefs.lookStyle, textEmphasis:emphasisMode(store.prefs), ...value };
  const safe = appearanceFrom(settings);
  if (Object.entries(safe).some(([key, field]) => settings[key] !== field)) throw new Error(t('set.lookImportError'));
  return safe;
}

function applyAppearance(prefs) {
  setPrefs(prefs);
  fx.setMode(prefs.fxMode);
  applyPrefs();
}

function appearanceTransfer() {
  const controls = el(`<div class="appearance-transfer">
    <button class="btn" type="button" data-look="export">${esc(t('set.lookExport'))}</button>
    <button class="btn" type="button" data-look="import">${esc(t('set.lookImport'))}</button>
    <input type="file" accept=".json,application/json" hidden>
  </div>`);
  const fileInput = controls.querySelector('input');
  controls.querySelector('[data-look=export]').addEventListener('click', () => {
    const data = { format: APPEARANCE_FORMAT, version: APPEARANCE_VERSION, appearance: appearanceFrom(store.prefs) };
    downloadJson('Nullora-appearance.json', data);
  });
  controls.querySelector('[data-look=import]').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    try {
      if (file.size > 16384) throw new Error('size');
      const { format, version, appearance } = JSON.parse(await file.text());
      if (format !== APPEARANCE_FORMAT || version !== APPEARANCE_VERSION || !appearance) throw new Error('format');
      const safe = appearanceFromFile(appearance);
      if (!controls.isConnected) return;
      const confirmed = await dialog({
        title: t('set.lookImport'),
        lead: t('set.lookImportConfirm'),
        actions: [
          { label: t('home.recovery.cancel'), value: false },
          { label: t('set.lookImport'), value: true, kind: 'solid' },
        ],
      });
      if (!confirmed) return;
      applyAppearance(safe);
      toast(t('set.lookImported'), 'ok');
    } catch {
      toast(t('set.lookImportError'), 'warn');
    }
  });
  return controls;
}

async function exportProfile() {
  const policy = store.policy == null ? null : structuredClone(store.policy);
  const prefs = structuredClone(store.prefs);
  const bubbles = policy?.bubbles || [];
  const body = el(`<div class="profile-choices">
    <label><input type="checkbox" name="bubbles" ${bubbles.length ? 'checked' : 'disabled'}>
      <span>${esc(t('set.profileBubbles'))}</span></label>
    <fieldset class="profile-bubbles" aria-label="${esc(t('set.profileBubbles'))}">
      ${bubbles.map((bubble, index) => `<label><input type="checkbox" value="${index}" checked><span>${esc(bubble.name)}</span></label>`).join('')}
    </fieldset>
    <label><input type="checkbox" name="settings" ${policy ? '' : 'disabled'}><span>${esc(t('set.profileSettings'))}</span></label>
    <label><input type="checkbox" name="appearance"><span>${esc(t('set.profileAppearance'))}</span></label>
  </div>`);
  const master = body.querySelector('[name=bubbles]');
  const fieldset = body.querySelector('fieldset');
  const chosenBubbles = () => master.checked ? [...fieldset.querySelectorAll('input:checked')].map((input) => bubbles[Number(input.value)]) : [];
  fieldset.hidden = !bubbles.length;
  master.addEventListener('change', () => { fieldset.disabled = !master.checked; });
  const settings = body.querySelector('[name=settings]');
  const appearance = body.querySelector('[name=appearance]');
  const accepted = await dialog({
    title: t('set.profileExport'),
    lead: t('set.profileExportLead'),
    body,
    actions: [
      { label: t('home.recovery.cancel'), value: false },
      { label: t('set.profileSave'), value: true, kind: 'solid', validate: () => {
        if (chosenBubbles().length || settings.checked || appearance.checked) return true;
        toast(t('set.profileEmpty'));
        return false;
      } },
    ],
  });
  if (!accepted) return;
  try {
    const data = buildProfileExport(policy, prefs, {
      bubbles: chosenBubbles().length > 0,
      bubbleIds: chosenBubbles().map(bubble => bubble.id),
      settings: settings.checked,
      appearance: appearance.checked,
    });
    if (!parseProfileText(JSON.stringify(data, null, 2)).ok) {
      toast(t('import.invalid'), 'warn');
      return;
    }
    downloadJson('Nullora-profile.json', data);
  } catch {
    toast(t('import.invalid'), 'warn');
  }
}

// File contents stay in memory and filenames/paths never appear in the review
// or error messages. Only one source can be selected at a time.
async function readProfileSource() {
  const body = el(`<div class="profile-import-source">
    <button class="btn profile-import-file" type="button" data-profile-file>${esc(t('import.sourceFile'))}</button>
    <input type="file" accept=".json,application/json" hidden>
    <p class="profile-import-file-state" role="status"></p>
    <label class="profile-import-paste">${esc(t('import.sourcePaste'))}
      <textarea class="field" rows="8" spellcheck="false"></textarea>
    </label>
    <p class="profile-import-source-error" role="status"></p>
  </div>`);
  const fileInput = body.querySelector('input');
  const area = body.querySelector('textarea');
  const fileState = body.querySelector('.profile-import-file-state');
  const error = body.querySelector('.profile-import-source-error');
  body.querySelector('[data-profile-file]').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    error.textContent = '';
    if (fileInput.files[0]) area.value = '';
    fileState.textContent = fileInput.files[0] ? t('import.fileSelected') : '';
    if (fileInput.files[0]?.size > MAX_PROFILE_BYTES) error.textContent = t('import.tooLarge');
  });
  area.addEventListener('input', () => {
    fileInput.value = '';
    fileState.textContent = '';
    error.textContent = '';
  });
  const selected = await dialog({
    title: t('import.sourceTitle'),
    lead: t('import.sourceLead'),
    body,
    wide: true,
    actions: [
      { label: t('home.recovery.cancel'), value: false },
      { label: t('import.preview'), value: true, kind: 'solid', validate: () => {
        const file = fileInput.files[0];
        if (!file && !area.value.trim()) {
          error.textContent = t('import.invalid');
          return false;
        }
        if (file?.size > MAX_PROFILE_BYTES || area.value.length > MAX_PROFILE_BYTES ||
            new TextEncoder().encode(area.value).length > MAX_PROFILE_BYTES) {
          error.textContent = t('import.tooLarge');
          return false;
        }
        return true;
      } },
    ],
  });
  if (!selected) return null;
  return fileInput.files[0] ? await fileInput.files[0].text() : area.value;
}

const ICONS = { general: 'settings', appearance: 'type', motion: 'spark', access: 'info', apps: 'bubble', connection: 'globe', security: 'lock', service: 'shield', notify: 'help', privacy: 'unlock', logging: 'history', diag: 'check', emergency: 'warn', backup: 'copy', reset: 'trash' };
const PRESET_KEYS = {
  connection: ['speed', 'ownVds', 'checkTargets', 'privateAddr', 'ipv6'],
  security: ['bubbleAction', 'autoQuarantineS', 'interpByPath'],
};

function control(kind, spec) {
  if (kind === 'seg') {
    const box = el('<div class="seg" role="group"></div>');
    for (const [value, label] of spec.options) {
      const b = el(`<button aria-pressed="${String(value) === String(spec.value)}">${esc(label)}</button>`);
      b.addEventListener('click', () => {
        if (!spec.waitForSave) box.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        spec.on(value);
      });
      box.append(b);
    }
    return box;
  }
  if (kind === 'toggle') {
    const b = el(switchEl(spec.value, spec.label));
    b.addEventListener('click', () => {
      const next = b.getAttribute('aria-checked') !== 'true';
      b.setAttribute('aria-checked', String(next));
      spec.on(next);
    });
    return b;
  }
  if (kind === 'select') {
    const s = el(`<select aria-label="${esc(spec.label)}"></select>`);
    for (const [value, label] of spec.options) s.append(new Option(label, value, false, String(value) === String(spec.value)));
    s.addEventListener('change', () => spec.on(s.value));
    return s;
  }
  const b = el(`<button class="btn ${spec.kind || ''}">${spec.icon ? icon(spec.icon) : ''}${esc(spec.label)}</button>`);
  b.addEventListener('click', spec.on);
  return b;
}

const copy = (text) => navigator.clipboard.writeText(text).then(() => toast(t('set.copied'), 'ok'));


function colorControl(key, label, baseColor) {
  const value = customColor(store.prefs[key]);
  const box = el(`<div class="color-control">
    <button class="btn color-edit" type="button" aria-haspopup="dialog">
      <span class="color-sample" aria-hidden="true"></span>${esc(t('set.colorEdit'))}
    </button>
    <button class="btn quiet">${esc(t('set.colorDefault'))}</button>
  </div>`);
  const [edit, reset] = box.querySelectorAll('button');
  const fallback = getComputedStyle(document.documentElement).getPropertyValue(baseColor).trim();
  edit.querySelector('.color-sample').style.background = value || fallback;
  reset.disabled = !value;
  const set = (color) => {
    setPref(key, color);
    applyPrefs({ rerender: false });
  };
  edit.addEventListener('click', async () => {
    const body = el(`<div class="palette-editor">
      <label>${esc(label)} <input type="color"></label>
      <div class="palette-preview">
        <strong>${esc(t('set.colorPreview'))}</strong>
        <span>${esc(t('set.colorPreviewText'))}</span>
        <span class="palette-preview-action">${esc(t('set.colorPreviewButton'))}</span>
      </div>
    </div>`);
    const input = body.querySelector('input');
    input.value = value || fallback;
    const preview = body.querySelector('.palette-preview');
    const update = () => applyColors({ ...store.prefs, [key]: input.value }, preview);
    input.addEventListener('input', update);
    update();
    const accepted = await dialog({
      title: label,
      body,
      actions: [
        { label: t('home.recovery.cancel'), value: false },
        { label: t('set.save'), value: true, kind: 'solid' },
      ],
    });
    if (accepted) set(input.value);
  });
  reset.addEventListener('click', () => set(''));
  return box;
}

export function mount(root, { section, find } = {}) {
  let query = '';
  let picker = null;
  let pickerLang = '';
  let lab = null;
  let labLang = '';
  let typographyOpen = false;
  let typographyRequest = null;
  let disposed = false;
  let matches = [];
  let revealed = null;
  let entries = [];
  let importing = false;
  root.innerHTML = `<div class="page-inner settings">
    <header class="page-head"><div><h1>${esc(t('nav.settings'))}</h1></div>
      <div class="actions"><div class="search set-search">${icon('search')}<input type="search" maxlength="160" placeholder="${esc(t('set.search'))}" aria-label="${esc(t('set.search'))}"></div><select class="field set-compact-nav" aria-label="${esc(t('set.compactSection'))}"></select></div></header>
    <div class="set-layout">
      <nav class="set-nav" aria-label="${esc(t('nav.settings'))}"></nav>
      <div class="set-scroll" tabindex="0" aria-label="${esc(t('nav.settings'))}">
        <div class="settings-listing"><div class="set-body"></div><div class="page-footer"></div></div>
        <div class="settings-results" hidden><p class="find-count" role="status" aria-live="polite"></p><div class="set-find-results"></div><button type="button" class="btn quiet" data-find-clear></button></div>
      </div>
    </div></div>`;
  root.querySelector('.page-footer').append(legalFooter());
  const nav = root.querySelector('.set-nav');
  const body = root.querySelector('.set-body');
  const scroller = root.querySelector('.set-scroll');
  const input = root.querySelector('input[type=search]');
  const compactNav = root.querySelector('.set-compact-nav');
  const listing=root.querySelector('.settings-listing'),panel=root.querySelector('.settings-results');
  const hitList=panel.querySelector('.set-find-results'), resultCount=panel.querySelector('.find-count');
  const clearButton=panel.querySelector('[data-find-clear]');
  clearButton.textContent=findLabel('clear');input.setAttribute('aria-label',findLabel('search'));
  const compactMedia = matchMedia('(max-height: 430px) and (max-width: 560px)');
  const updateSearchPlaceholder = () => { input.placeholder = findLabel(compactMedia.matches ? 'compact' : 'search'); };
  compactMedia.addEventListener('change', updateSearchPlaceholder);
  updateSearchPlaceholder();
  const startup = el(`<button type="button" class="btn" id="run-at-login" disabled>${esc(t('set.startupEnable'))}</button>`);
  let startupEnabled = false;
  const setStartupButton = (enabled) => {
    startupEnabled = enabled;
    startup.textContent = t(enabled ? 'set.startupDisable' : 'set.startupEnable');
    startup.disabled = false;
  };
  runsAtLogin().then(setStartupButton).catch(() => { startup.title = t('set.startupError'); });
  startup.addEventListener('click', async () => {
    startup.disabled = true;
    try {
      setStartupButton(await setRunAtLogin(!startupEnabled));
    } catch {
      if (!disposed) toast(t('set.startupError'), 'warn');
    } finally {
      startup.disabled = false;
    }
  });
  let activeSection = null;
  let scrollFrame = 0;

  function markSection(id) {
    compactNav.value = id || '';
    compactNav.title = id ? t(`set.s.${id}`) : t('set.compactSection');
    if (activeSection === id && nav.querySelector('[aria-current="location"]')) return;
    activeSection = id;
    for (const item of nav.querySelectorAll('.set-nav-item')) {
      if (item.dataset.id === id) item.setAttribute('aria-current', 'location');
      else item.removeAttribute('aria-current');
    }
    const active = nav.querySelector('[aria-current="location"]');
    if (!active || compactMedia.matches) return;
    const menu = nav.getBoundingClientRect();
    const entry = active.getBoundingClientRect();
    if (entry.left < menu.left) nav.scrollLeft += entry.left - menu.left;
    if (entry.right > menu.right) nav.scrollLeft += entry.right - menu.right;
    if (entry.top < menu.top) nav.scrollTop += entry.top - menu.top;
    if (entry.bottom > menu.bottom) nav.scrollTop += entry.bottom - menu.bottom;
  }

  function syncSection() {
    if(query.trim())return;
    const sections = [...body.querySelectorAll('.group')];
    if (!sections.length) return markSection(null);
    const top = scroller.getBoundingClientRect().top + 24;
    const bottom = scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 3;
    const shown = bottom ? sections.at(-1) : sections.findLast((item) => item.getBoundingClientRect().top <= top) || sections[0];
    markSection(shown.id.slice(4));
  }

  function sectionOffset(target) {
    return (target.getBoundingClientRect().top - scroller.getBoundingClientRect().top) / (scroller.currentCSSZoom || 1);
  }

  function jump(id) {
    if(query.trim()){input.value=query='';paintFind();}
    const target = body.querySelector(`#set-${id}`);
    if (!target) return;
    scroller.scrollTop += sectionOffset(target) - 4;
    markSection(id);
  }

  compactNav.addEventListener('change', () => { if (compactNav.value) jump(compactNav.value); });
  scroller.addEventListener('scroll', () => {
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(() => { scrollFrame = 0; syncSection(); });
  }, { passive: true });

  const level = () => LEVELS[store.prefs.level] ?? 0;
  const row = (title, desc, ctl, { lvl = 0, keys = '', danger = false } = {}) => {
    const r = el(`<div class="row ${danger ? 'danger' : ''}" data-lvl="${lvl}" data-keys="${esc(`${title} ${desc} ${keys}`.toLowerCase())}"><div class="text"><div class="title">${esc(title)}</div>${desc ? `<div class="desc">${esc(desc)}</div>` : ''}</div></div>`);
    if (ctl) r.append(ctl);
    return r;
  };
  const setPolicy = (patch) =>
    store.policy &&
    savePolicy({ ...store.policy, ...patch }).then((saved) => {
      if (!saved) build_();
      return saved;
    });
  const pol = () => store.policy || {};

  async function changeScope(mode) {
    if (store.policyPending || !store.policy) return;
    if (mode === 'whole') {
      await configureWholePc({ isOpen: () => !disposed });
    } else if (pol().mode === 'whole') {
      await setPolicy({ mode });
    }
    build_();
  }

  async function resetPolicyKeys(keys) {
    try {
      const defaults = (await svc({ cmd: 'policyDefault' })).data;
      const patch = Object.fromEntries(keys.map((k) => [k, defaults[k]]));
      await savePolicy({ ...store.policy, ...patch });
    } catch {
      toast(t('err.offline'), 'alarm');
    }
  }

  const resetBtn = (id, run) => {
    const b = el(`<button class="btn quiet">${icon('spin')}${esc(t('set.resetSection'))}</button>`);
    b.addEventListener('click', async () => {
      const ok = await dialog({ title: t('set.resetTitle'), lead: t(`set.reset.${id}`), actions: [{ label: t('ob.back'), value: false }, { label: t('set.resetDo'), value: true, kind: 'solid' }] });
      if (ok) run();
    });
    return b;
  };

  async function release() {
    const warning = el(`<div class="release-warning">
      <strong>${esc(t('set.releaseRiskTitle'))}</strong>
      <p>${esc(t('set.releaseRisk'))}</p>
    </div>`);
    const ok = await dialog({
      title: t('set.releaseTitle'),
      lead: t('set.releaseText'),
      body: warning,
      actions: [
        { label: t('set.releaseCancel'), value: false },
        { label: t('set.releaseDo'), value: true, kind: 'solid' },
      ],
    });
    if (!ok) return;
    try {
      await svc({ cmd: 'release' });
      toast(t('set.released'), 'ok');
    } catch (e) {
      toast(String(e), 'alarm');
    }
  }

  const releaseRow = () => row(t('set.releaseRow'), t('set.releaseRowDesc'), control('btn', {
    label: t('set.releaseDo'), kind: 'danger', on: release,
  }), { danger: true, keys: 'emergency recovery release remove rules снять правила аварийное восстановление' });

  function typographyDescription() {
    if (!store.prefs.typography?.enabled) return t('typography.settingsOff');
    const status = fontRuntime.snapshot().effective?.status;
    return t(status === 'active' ? 'typography.settingsActive' :
      status === 'loading' || status === 'legacy' ? 'typography.settingsLoading' : 'typography.settingsPartial');
  }

  async function openTypography() {
    if (disposed || typographyOpen) return;
    typographyOpen = true;
    const initial = structuredClone(store.prefs.typography), legacy = store.prefs.font;
    try {
      const selection = await showTypographyLab({ value: initial, legacy, isCurrent: () => !disposed });
      if (!selection || disposed) return;
      if (!sameTypographyConfig(initial, store.prefs.typography) || legacy !== store.prefs.font) {
        toast(t('typography.stale'), 'warn'); return;
      }
      const started = beginTypographyApply(selection.config, selection.catalog);
      if (!started.ok) { toast(t('typography.applyError'), 'warn'); return; }
      typographyRequest = started.request;
      const proof = await fontRuntime.verify(typographyRequest);
      if (disposed || typographyRequest !== started.request) { cancelTypographyApply(started.request); return; }
      const result = commitTypographyApply(started.request, proof);
      typographyRequest = null;
      if (!result.ok) {
        toast(t(result.code === 'STALE' ? 'typography.stale' : 'typography.applyError'), 'warn'); return;
      }
      // Changed preferences already start the deduplicated runtime through
      // main's subscriber; unchanged fallback revalidation is explicit.
      const effective = await fontRuntime.apply(result.config, {
        legacyFont: store.prefs.font, force: sameTypographyConfig(initial, result.config),
      });
      if (disposed) return;
      if (!sameTypographyConfig(result.config, store.prefs.typography) || legacy !== store.prefs.font) {
        toast(t('typography.stale'), 'warn'); return;
      }
      const actual = effective || fontRuntime.snapshot().effective;
      const verified = result.config.enabled ? actual?.status === 'active' : actual?.status === 'legacy';
      toast(t(verified ? 'typography.applied' : 'typography.appliedFallback'), verified ? 'ok' : 'warn');
    } catch {
      if (typographyRequest) cancelTypographyApply(typographyRequest);
      typographyRequest = null;
      if (!disposed) toast(t('typography.applyError'), 'warn');
    } finally { typographyOpen = false; }
  }

  function typographyControl() {
    const button = el(`<button class="btn" type="button" data-typography-open>${icon('type')}${esc(t('typography.open'))}</button>`);
    button.addEventListener('click', () => void openTypography());
    return button;
  }

  function centerLink(dest, label) {
    const b=control('btn',{label:t(label),on:()=>go(dest)});
    b.setAttribute('data-open-'+dest,'');
    return b;
  }
  function appearanceStyle(pref) {
    const c=control('seg',{options:[['glass',t('set.lookGlass')],['classic',t('set.lookClassic')]],value:pref,
      on:value=>{
        if(store.prefs.lookStyle===value)return;
        setPref('lookStyle',value);applyPrefs({rerender:false});build_();
        const active=body.querySelector('[data-look-style] [aria-pressed=true]');
        active?.focus({preventScroll:true});
      }});
    c.setAttribute('data-look-style','');c.setAttribute('aria-label',t('set.lookStyle'));return c;
  }
  function build() {
    const p = store.prefs;
    const s = store.status;
    const out = {};
    out.general = [
      row(t('set.lang'), '', control('seg', { options: [['en', 'English'], ['ru', 'Русский']], value: p.lang, on: (v) => { setPref('lang', v); applyPrefs(); } }), { keys: 'language язык' }),
      row(t('set.level'), t('set.levelDesc'), control('seg', { options: [['basic', t('set.level.basic')], ['plus', t('set.level.plus')], ['dev', t('set.level.dev')]], value: p.level, on: (v) => { setPref('level', v); applyPrefs(); } }), { keys: 'advanced расширенные' }),
      row(t('set.closeTray'), t('set.closeTrayDesc'), control('toggle', { value: p.closeToTray !== false, label: t('set.closeTray'), on: (v) => setPref('closeToTray', v) }), { keys: 'tray трей закрыть' }),
      row(t('set.startup'), t('set.startupDesc'), startup, { keys: 'autostart startup автозапуск' }),
      row(t('about.updates.title'), t('about.updates.lead'), control('btn', { label: t('about.updates.go'), on: () => go('about', { updates: true }) }), { keys: 'update release version' }),
      row(t('set.wizard'), t('set.wizardDesc'), control('btn', { label: t('act.wizard'), icon: 'spark', on: () => startOnboarding({ rerun: true }) }), { keys: 'wizard мастер первоначальная' }),
    ];
    // Classic keeps all eight original sidebar destinations and can reach the
    // new workspaces without changing its layout or guard behavior.
    out.general.push(row(t('nav.connections'),'',centerLink('connections','set.openConnections'),{keys:'vpn connections'}),
      row(t('nav.privacy'),'',centerLink('privacy','set.openPrivacy'),{keys:'privacy automation'}));
    out.appearance = [
      row(t('set.lookStyle'),t('set.lookStyleHint'),appearanceStyle(p.lookStyle),{keys:'glass classic design layout'}),
      row(t('set.theme'), t('set.themeDesc'), control('seg', { options: [['system', t('set.theme.system')], ['dark', t('set.theme.dark')], ['light', t('set.theme.light')]], value: p.theme, on: (v) => { setPref('theme', v); applyPrefs({ rerender: false }); } }), { keys: 'theme dark light тема' }),
      row(t('set.accent'), t('set.accentDesc'), colorControl('accent', t('set.accent'), '--ink'), { keys: 'accent custom color цвет акцент' }),
      row(t('set.tint'), t('set.tintDesc'), colorControl('windowTint', t('set.tint'), '--paper'), { keys: 'background custom color фон цвет' }),
      row(t('set.font'), t('typography.legacyLead'), control('seg', { options: [['inter', 'Inter'], ['golos', 'Golos Text'], ['onest', 'Onest'], ['manrope', 'Manrope'], ['system', t('set.font.system')]], value: p.font, on: (v) => { setPref('font', v); applyPrefs({ rerender: false }); } }), { keys: 'font шрифт' }),
      row(t('typography.title'), typographyDescription(), typographyControl(), { keys: 'typography font catalog preview typography lab шрифты каталог типографика начертание предпросмотр' }),
      row(t('set.lookTransfer'), t('set.lookTransferDesc'), appearanceTransfer(), { keys: 'export import theme цвет json оформление' }),
      row(t('set.size'), '', control('seg', { options: [['mini', t('set.size.mini')], ['compact', t('set.size.compact')], ['normal', t('set.size.normal')], ['large', t('set.size.large')]], value: p.size, on: changeWindowSize }), { keys: 'window size размер окна' }),
      row(t('set.zoom'), t('set.zoomDesc'), control('seg', { options: [['90', '90%'], ['100', '100%'], ['115', '115%'], ['130', '130%']], value: String(p.zoom || 100), on: (v) => { setPref('zoom', Number(v)); applyPrefs({ rerender: false }); } }), { keys: 'zoom text size масштаб' }),
    ];
    const emphasis = control('toggle', {value:emphasisMode(p)==='strong',label:findLabel('important'),on:value=>{
      setPref('textEmphasis',value?'strong':'standard');applyPrefs({rerender:false});
    }});
    emphasis.dataset.importanceWeight='';
    const importantRow=row(findLabel('important'),findLabel('importantHint'),emphasis,{keys:'bold main text headline weight strong жирный жирным главное заголовки толщина'});
    importantRow.dataset.settingId='emphasis';
    out.appearance.splice(2,0,importantRow,...dockSettingsRows({row,control}));
    out.motion = [];
    out.access = [
      row(t('set.contrast'), t('set.contrastDesc'), control('toggle', { value: !!p.contrast, label: t('set.contrast'), on: (v) => { setPref('contrast', v); applyPrefs({ rerender: false }); } }), { keys: 'contrast контраст' }),
      row(t('set.reduce'), t('set.reduceDesc'), control('btn', { label: t('set.reduceDo'), on: () => { setPref('fxMode', 'static'); fx.setMode('static'); applyPrefs({ rerender: false }); build_(); } }), { keys: 'reduce motion движение анимации' }),
      row(t('set.keys'), t('set.keysDesc'), null, { keys: 'keyboard клавиатура hotkeys' }),
    ];
    out.apps = [
      row(t('set.appsRow'), t('set.appsRowDesc', { n: (pol().bubbles || []).filter((b) => b.enabled).length }), control('btn', { label: t('set.appsOpen'), icon: 'bubble', on: () => go('bubbles') }), { keys: 'bubbles пузыри программы' }),
      row(t('set.interp'), t('set.interpDesc'), pol().bubbles ? control('toggle', { value: !!pol().interpByPath, label: t('set.interp'), on: (v) => setPolicy({ interpByPath: v }) }) : null, { lvl: 1, keys: 'python node interpreters' }),
    ];
    const whole = (s?.mode || pol().mode) === 'whole';
    const scope = control('seg', {
      options: [['bubble', t('set.scopeApps')], ['whole', t('set.scopeWhole')]],
      value: whole ? 'whole' : 'bubble', on: changeScope,
    });
    if (store.policyPending) scope.querySelectorAll('button').forEach((button) => { button.disabled = true; });
    out.connection = pol().speed
      ? [
          row(t('set.scope'), t(store.policyPending ? 'set.scopeApplying' : whole ? 'set.scopeWholeHint' : 'set.scopeAppsHint'), scope, { keys: 'whole pc kill switch scope vpn весь компьютер блокировка' }),
          row(t('set.speed'), t('set.speedDesc'), control('select', { options: ['instant', 'fast', 'balance', 'eco'].map((v) => [v, t(`set.speed.${v}`)]), value: pol().speed, label: t('set.speed'), on: (v) => setPolicy({ speed: v }) }), { keys: 'speed check interval' }),
          row(t('set.lan'), t(whole ? 'set.lanWhole' : 'set.lanDesc'), whole ? null : control('toggle', { value: pol().privateAddr === 'all', label: t('set.lan'), on: (v) => setPolicy({ privateAddr: v ? 'all' : 'none' }) }), { keys: 'lan network printer' }),
          row(t('set.ipv6'), t(whole ? 'set.ipv6Whole' : 'set.ipv6Desc'), whole ? null : control('seg', { options: [['disable', t('set.ipv6.disable')], ['block', t('set.ipv6.block')]], value: pol().ipv6, on: (v) => setPolicy({ ipv6: v }) }), { lvl: 1, keys: 'ipv6' }),
          row(t('security.netOption'), t('security.netOptionText'), control('toggle', {
            value: Boolean(pol().checkTargets?.length), label: t('security.netOption'),
            on: async (on) => {
              const defaults = on ? await svc({ cmd: 'policyDefault' }).catch(() => null) : null;
              if (!on || defaults?.data?.checkTargets) await setPolicy({ checkTargets: defaults?.data?.checkTargets || [] });
              build_();
            },
          }), { keys: 'network checks privacy проверки запросы' }),
          row(t('set.ownVds'), t('set.ownVdsDesc'), control('toggle', { value: !!pol().ownVds, label: t('set.ownVds'), on: (v) => setPolicy({ ownVds: v }) }), { lvl: 1, keys: 'vds server' }),
          row(t('set.targets'), t('set.targetsDesc'), (() => {
            const box = el('<div class="targets"></div>');
            const area = el('<textarea class="field" rows="3" spellcheck="false"></textarea>');
            area.setAttribute('aria-label', t('set.targets'));
            area.value = (pol().checkTargets || []).join('\n');
            const save = el(`<button class="btn">${esc(t('set.save'))}</button>`);
            area.addEventListener('input', () => area.removeAttribute('aria-invalid'));
            save.addEventListener('click', async () => {
              const parsed = parseProbeTargets(area.value);
              if (!parsed.ok) {
                area.setAttribute('aria-invalid', 'true');
                area.focus();
                toast(t(parsed.code === 'TOO_MANY' ? 'set.checkTooMany' : 'set.checkTargetSyntax'), 'warn');
                return;
              }
              save.disabled = true;
              try { await setPolicy({ checkTargets: parsed.targets }); }
              finally { save.disabled = false; }
            });
            box.append(area, save);
            return box;
          })(), { lvl: 2, keys: 'targets urls check' }),
          row('', '', resetBtn('connection', () => resetPolicyKeys(PRESET_KEYS.connection))),
        ]
      : [row(t('set.offlinePolicy'), t('set.offlinePolicyDesc'), null)];
    out.security = pol().bubbleAction
      ? [
          row(t('set.action'), t('set.actionDesc'), control('seg', { options: [['freeze', t('set.action.freeze')], ['kill', t('set.action.kill')]], value: pol().bubbleAction === 'kill' ? 'kill' : 'freeze', waitForSave: true, on: (v) => { if (v !== pol().bubbleAction) setPolicy({ bubbleAction: v }); } }), { keys: 'freeze kill drop' }),
          row(t('set.autoq'), t('set.autoqDesc'), control('select', { options: [[0, t('set.autoq.off')], [10, t('set.autoq.sec', { n: 10 })], [30, t('set.autoq.sec', { n: 30 })], [60, t('set.autoq.sec', { n: 60 })], [180, t('set.autoq.sec', { n: 180 })]], value: pol().autoQuarantineS, label: t('set.autoq'), on: (v) => setPolicy({ autoQuarantineS: Number(v) }) }), { keys: 'quarantine карантин' }),
          row(t('set.confirmWeak'), t('set.confirmWeakDesc'), null, { keys: 'weaken confirmation' }),
          row('', '', resetBtn('security', () => resetPolicyKeys(PRESET_KEYS.security))),
        ]
      : [];
    out.service = [
      row(t('set.svcState'), s ? t('set.svcStateOk', { v: s.version, mode: s.dryRun ? t('set.svcDry') : t('set.svcLive') }) : t('set.svcStateOff'), null, { keys: 'service служба' }),
      releaseRow(),
    ];
    out.notify = [row(t('set.notify'), t('set.notifyDesc'), control('toggle', { value: p.notify !== false, label: t('set.notify'), on: (v) => setPref('notify', v) }), { keys: 'toast notifications уведомления' })];
    out.privacy = [
      row(t('set.privNone'), t('set.privNoneDesc'), null, { keys: 'privacy telemetry' }),
      row(t('set.privWhere'), t('set.privWhereDesc'), null, { lvl: 1, keys: 'data folder' }),
      row(t('set.privClear'), t('set.privClearDesc'), control('btn', { label: t('set.privClearDo'), kind: 'danger', on: async () => {
        const ok = await dialog({ title: t('set.resetTitle'), lead: t('set.reset.window'), actions: [{ label: t('ob.back'), value: false }, { label: t('set.resetDo'), value: true, kind: 'solid' }] });
        if (ok) {
          localStorage.clear();
          resetPrefs();
          applyPrefs();
        }
      } }), { keys: 'clear data' }),
    ];
    out.logging = [
      row(t('set.logCopy'), t('set.logCopyDesc', { n: store.log.length }), control('btn', { label: t('set.copy'), icon: 'copy', on: () => copyHistory(store.log) }), { keys: 'log журнал' }),
      row(t('set.logWhere'), t('set.logWhereDesc'), null, { lvl: 1, keys: 'log file path' }),
    ];
    out.diag = [
      row(t('set.diagRun'), t('set.diagRunDesc'), control('btn', { label: t('act.checkAll'), icon: 'check', on: () => go('check', { autorun: true }) }), { keys: 'check diagnostics проверка' }),
      row(t('set.diagReport'), t('report.lead'), control('btn', { label: t('report.preview'), icon: 'file', on: openReport }), { lvl: 1, keys: 'report отчёт' }),
    ];
    const way = (n, cmd) => row(t(`ob.rec.w${n}`), t(`ob.rec.w${n}d`), cmd ? control('btn', { label: t('set.copy'), icon: 'copy', on: () => copy(cmd) }) : null, { keys: 'emergency recovery аварийное восстановление panic' });
    out.emergency = [releaseRow(), way(2, 'nlr panic-release --confirm'), way(3), way(4)];
    out.backup = [
      row(t('set.profileExport'), t('set.profileExportDesc'), control('btn', { label: t('set.profileExport'), icon: 'copy', on: exportProfile }), { keys: 'profile export backup профиль экспорт' }),
      row(t('set.export'), t('set.exportDesc'), control('btn', { label: t('set.copy'), icon: 'copy', on: () => store.policy && copy(JSON.stringify(store.policy, null, 2)) }), { keys: 'export json backup' }),
      row(t('import.sourceTitle'), t('import.sourceLead'), control('btn', { label: t('import.sourceTitle'), on: importPolicy }), { keys: 'import json profile settings' }),
    ];
    out.reset = [
      row(t('set.resetLook'), t('set.reset.look'), control('btn', { label: t('set.resetDo'), on: async () => { resetPrefs(); applyPrefs(); } }), { keys: 'reset appearance' }),
      row(t('set.resetPolicy'), t('set.reset.policy'), control('btn', { label: t('set.resetDo'), kind: 'danger', on: async () => {
        const ok = await dialog({ title: t('set.resetTitle'), lead: t('set.reset.policy'), actions: [{ label: t('ob.back'), value: false }, { label: t('set.resetDo'), value: true, kind: 'solid danger' }] });
        if (!ok) return;
        try {
          const defaults = (await svc({ cmd: 'policyDefault' })).data;
          await savePolicy(defaults);
        } catch {
          toast(t('err.offline'), 'alarm');
        }
      } }), { lvl: 1, keys: 'reset policy defaults' }),
    ];
    return out;
  }

  async function importPolicy() {
    if (importing || disposed) return;
    importing = true;
    let attempted = false;
    try {
      const source = await readProfileSource();
      if (source === null || disposed) return;
      const parsed = parseProfileText(source);
      if (!parsed.ok) {
        toast(t(parsed.code === 'SIZE' ? 'import.tooLarge' : 'import.invalid'), 'warn');
        return;
      }
      const profile = parsed.profile;
      // Build the preview against the most recent policy we can observe.
      // Pure interface/appearance imports do not need a service connection.
      if ((profile.kind === 'legacy' || profile.bubbles || profile.protection) &&
          !store.offline && !store.forbidden && !store.policyPending && !store.status?.busy) {
        await loadPolicy();
      }
      if (disposed) return;
      const baselinePolicy = store.policyFresh && !store.offline && !store.forbidden &&
        !store.policyPending && !store.status?.busy && store.policy ? structuredClone(store.policy) : null;
      const baselinePrefs = structuredClone(store.prefs);
      const baselinePipe = store.pipe;
      const selection = await showImportReview(describeProfileImport(profile, baselinePolicy));
      if (!selection || disposed) return;

      const planned = planProfileImport(profile, baselinePolicy, selection);
      if (!planned.ok) {
        toast(t(planned.code === 'OFFLINE' ? 'import.offline' :
          planned.code === 'SIZE' ? 'import.tooLarge' :
          planned.code === 'SELECTION' ? 'import.noChanges' : 'import.invalid'), 'warn');
        return;
      }
      const plan = planned.plan;
      const stillCurrent = () => !disposed && Object.keys(plan.prefsPatch).every(key =>
        Object.hasOwn(baselinePrefs, key) === Object.hasOwn(store.prefs, key) &&
        Object.is(baselinePrefs[key], store.prefs[key])) && (!plan.requiresPolicy || baselinePipe === store.pipe);
      if (!stillCurrent()) {
        toast(t('import.stale'), 'warn');
        return;
      }
      const hasPrefs = Object.entries(plan.prefsPatch).some(([key, value]) => store.prefs[key] !== value);
      if (plan.requiresPolicy) {
        if (!samePolicy(baselinePolicy, store.policy)) {
          toast(t('import.stale'), 'warn');
          return;
        }
        attempted = Boolean(plan.nextPolicy);
        const result = plan.nextPolicy
          ? await saveProfilePolicy(plan.nextPolicy, { baseline: baselinePolicy, isCurrent: stillCurrent })
          : await verifyProfileBaseline(baselinePolicy, stillCurrent);
        if (result !== 'applied') {
          const key = ({ stale: 'import.stale', busy: 'import.busy', offline: 'import.offline',
            pending: 'import.pending' })[result] || 'import.notApplied';
          toast(t(key) + (hasPrefs ? ' ' + t('import.prefsNotApplied') : ''), 'warn');
          return;
        }
        // No local preferences are applied if the backend outcome became
        // unknown or the reviewed settings changed during an async transition.
        if (!stillCurrent() || store.offline || store.forbidden || store.policyPending || store.status?.busy ||
            !samePolicy(plan.nextPolicy || baselinePolicy, store.policy) ||
            (plan.nextPolicy && !store.policyFresh)) {
          toast(t('import.notApplied') + (hasPrefs ? ' ' + t('import.prefsNotApplied') : ''), 'warn');
          return;
        }
      }
      if (!stillCurrent()) {
        toast(t('import.stale'), 'warn');
        return;
      }
      if (!plan.nextPolicy && !hasPrefs) {
        toast(t('import.noChanges'));
        return;
      }
      if (hasPrefs) {
        attempted = true;
        try {
          // A single localStorage update after an accepted, settled policy.
          setPrefs(plan.prefsPatch);
        } catch {
          toast(t('import.prefsNotApplied'), 'warn');
          return;
        }
        applyPrefs();
      }
      toast(t('import.success'), 'ok');
    } catch {
      // Parser, file, and IPC errors may contain private content. Never echo it.
      toast(t(attempted ? 'import.notApplied' : 'import.invalid'), 'warn');
    } finally {
      importing = false;
    }
  }

  function ensurePicker() {
    if (picker && pickerLang === store.prefs.lang) return picker;
    picker?.destroy();
    pickerLang = store.prefs.lang;
    picker = fxPicker({
      value: store.prefs.fxMode,
      onPick: (mode) => {
        setPref('fxMode', mode);
        fx.setMode(mode);
        applyPrefs({ rerender: false });
      },
    });
    return picker;
  }

  function ensureLab() {
    if (lab && labLang === store.prefs.lang) return lab;
    lab?.destroy();
    labLang = store.prefs.lang;
    lab = motionLabView({ value: store.prefs.motionLab, baseMode: store.prefs.fxMode,
      onApply: (config, options) => {
        if (disposed || !setMotionLab(config, options)) return false;
        applyPrefs({ rerender: false });
        return { config: store.prefs.motionLab };
      },
    });
    return lab;
  }

  function build_() {
    if (disposed) return;
    const labFocus = lab?.el.contains(document.activeElement) ? document.activeElement : null;
    const focusKey = body.contains(document.activeElement) ? document.activeElement.closest('.row')?.dataset.keys : null;
    const anchor = body.querySelector(`#set-${activeSection}`);
    const anchorOffset = anchor ? sectionOffset(anchor) : 0;
    const sections = build();
    const index=catalogue();
    entries=index.filter(e=>e.route||e.selector);
    const frag = [];
    const hidden = { n: 0 };
    const shortcuts = [];
    for (const id of SECTIONS) {
      const sec = el(`<section class="group" id="set-${id}"><h2>${esc(t(`set.s.${id}`))}</h2>${t(`set.h.${id}`) !== `set.h.${id}` ? `<p class="hint">${esc(t(`set.h.${id}`))}</p>` : ''}<div class="rows"></div></section>`);
      const rows = sec.querySelector('.rows');
      if(id==='general'&&store.prefs.lookStyle!=='classic'){
        // High-frequency visual controls are visible without a search query
        // or a change of detail level. No control value is changed here.
        const quick=el('<div class="set-quick-links" role="group"></div>');quick.setAttribute('aria-label',findLabel('quick'));
        for(const [key,labelKey] of [['dock-edge','quickDock'],['gallery','quickMotion'],['emphasis','quickText']]){
          const shortcut=el('<button type="button" class="set-quick-link"></button>');shortcut.dataset.quickSetting=key;
          shortcut.textContent=findLabel(labelKey);shortcut.title=index.find(x=>x.id===key)?.title||shortcut.textContent;
          shortcut.addEventListener('click',()=>selectFound(index.find(x=>x.id===key)));quick.append(shortcut);
        }
        rows.before(quick);
      }
      if (id === 'motion') {
        const matchesMotion=true, matchesLab=true;
        if (matchesLab) {
          const slot = el('<div class="row motion-lab-row" data-keys="motionlab"></div>');
          slot.append(ensureLab().el);
          rows.append(slot);
        } else lab?.stopPreview();
        if (matchesMotion) {
          const slot = el('<div class="row fxrow"></div>');
          slot.append(ensurePicker().el);
          rows.append(slot);
        }
      }
      for (const [ordinal,r] of (sections[id] || []).entries()) {
        const title=r.querySelector('.title')?.textContent.trim();
        const known=index.find(e=>e.section===id && (r.dataset.settingId ? e.id===r.dataset.settingId : e.title===title));
        const rid=known?.id||r.dataset.settingId||id+':'+ordinal;
        r.dataset.findRow=rid;
        if(title)entries.push({...(known||{}),id:rid,title,section:id,group:t(`set.s.${id}`),
          description:r.querySelector('.desc')?.textContent||'',keywords:(known?.keywords||'')+' '+(r.dataset.keys||'')});
        const lvl = Number(r.dataset.lvl);
        if (lvl > level() && rid!==revealed) {
          hidden.n += 1;
          continue;
        }
        if(lvl>level()) r.dataset.advanced=findLabel('level');
        rows.append(r);
      }
      if (rows.children.length) {
        frag.push(sec);
        const label = t(`set.s.${id}`);
        const b = el(`<button class="set-nav-item" type="button" data-id="${id}">${icon(ICONS[id])}<span>${esc(label)}</span></button>`);
        b.addEventListener('click', () => jump(id));
        shortcuts.push(b);
      }
    }
    if (!frag.length) frag.push(el(`<div class="empty">${esc(t('set.nothing'))}</div>`));
    if (hidden.n) {
      const more = el(`<div class="set-more"><button class="btn quiet">${icon('down')}${esc(t('set.showAdvanced', { n: hidden.n }))}</button></div>`);
      more.querySelector('button').addEventListener('click', () => {
        setPref('level', level()===0?'plus':'dev');
        applyPrefs({ rerender: false });
        build_();
      });
      frag.push(more);
    }
    body.replaceChildren(...frag);
    nav.replaceChildren(...GROUPS.flatMap(([group,ids])=>{
      const groupButtons=shortcuts.filter(b=>ids.includes(b.dataset.id));
      if(!groupButtons.length)return [];
      const heading=el('<span class="set-category-label"></span>');heading.textContent=findLabel(group);
      return [heading,...groupButtons];
    }));
    compactNav.replaceChildren(...GROUPS.flatMap(([group,ids])=>{
      const optgroup=document.createElement('optgroup');optgroup.label=findLabel(group);
      for(const b of shortcuts.filter(b=>ids.includes(b.dataset.id))){
        const option=document.createElement('option');option.value=b.dataset.id;
        option.textContent=t(`set.compact.${b.dataset.id}`);option.title=t(`set.s.${b.dataset.id}`);optgroup.append(option);
      }
      return optgroup.children.length?[optgroup]:[];
    }));
    if (!shortcuts.length) compactNav.append(el(`<option value="">${esc(t('set.nothing'))}</option>`));
    compactNav.disabled = !shortcuts.length;
    const restored = anchor && body.querySelector(`#${anchor.id}`);
    if (restored) scroller.scrollTop += sectionOffset(restored) - anchorOffset;
    syncSection();
    paintFind();
    if (labFocus?.isConnected) {labFocus.focus({ preventScroll: true });return;}
    if (!focusKey) return;
    const again = [...body.querySelectorAll('.row')].find((r) => r.dataset.keys === focusKey);
    again?.querySelector('button, select, input, [role="switch"]')?.focus({ preventScroll: true });
  }

  function paintFind() {
    const searching=Boolean(query.trim());
    const focused=hitList.contains(document.activeElement)?document.activeElement?.dataset.findResult:null;
    listing.hidden=searching;panel.hidden=!searching;
    if(!searching){hitList.replaceChildren();return;}
    matches=rankFind(entries,query);
    resultCount.textContent=matches.length?findLabel('result')+': '+matches.length:findLabel('none')+'. '+findLabel('hint');
    hitList.replaceChildren(...matches.map(entry=>resultButton(entry,()=>selectFound(entry))));
    if(focused)[...hitList.children].find(b=>b.dataset.findResult===focused)?.focus({preventScroll:true});
  }
  function selectFound(entry) {
    if(disposed||!entry)return;
    if(entry.query){input.value=query=String(entry.query).slice(0,160);scroller.scrollTop=0;paintFind();input.focus();return;}
    if(entry.route){go(entry.route);return;}
    input.value=query='';paintFind();
    const findRow=()=>[...body.querySelectorAll('[data-find-row]')].find(r=>r.dataset.findRow===entry.id);
    if(!entry.selector&&!findRow()&&entries.some(e=>e.id===entry.id)){
      revealed=entry.id;build_();
    }
    const region=body.querySelector('#set-'+entry.section);
    if(!region){toast(findLabel('missing'));input.focus();return;}
    const rowNode=entry.selector?region.querySelector(entry.selector):findRow();
    if(!rowNode){jump(entry.section);toast(findLabel('missing'));input.focus();return;}
    let dest=entry.selector?rowNode:rowNode.querySelector('button:not([disabled]),select:not([disabled]),input:not([disabled]),textarea:not([disabled]),[role=switch]:not([disabled])')||rowNode;
    if(dest.disabled){dest=dest.closest('label')||rowNode;dest.tabIndex=-1;}
    if(dest===rowNode&&!entry.selector)dest.tabIndex=-1;
    scroller.scrollTop+=sectionOffset(rowNode)-8;
    markSection(entry.section);
    dest.focus({preventScroll:true});
    // A wrapped description can be taller than the mini viewport. Keep the
    // action (not merely the beginning of its row) inside the actual scroll
    // pane; zoomed DOMRects use viewport px rather than scrollTop units.
    function keepTargetVisible(){
      if(disposed||!dest.isConnected||document.activeElement!==dest)return;
      const r=dest.getBoundingClientRect(), v=scroller.getBoundingClientRect();
      const z=scroller.currentCSSZoom||v.height/scroller.offsetHeight||1;
      const gap=Math.min(4,Math.max(0,(v.height-r.height)/2));
      const delta=r.height>v.height ? (r.top+r.bottom-v.top-v.bottom)/2 :
        r.bottom>v.bottom-gap ? r.bottom-v.bottom+gap : r.top<v.top+gap ? r.top-v.top-gap : 0;
      scroller.scrollTop+=delta/z;
    }
    keepTargetVisible();requestAnimationFrame(keepTargetVisible);
    if(entry.id==='gallery')dest.click();
  }
  currentFind=selectFound;
  input.addEventListener('input',()=>{query=input.value;scroller.scrollTop=0;paintFind();});
  function clearFind(){query=input.value='';paintFind();input.focus();syncSection();}
  clearButton.addEventListener('click',clearFind);
  root.addEventListener('keydown',key);
  function key(e){if(e.key==='Escape'&&query&&(panel.contains(e.target)||e.target===input)){e.preventDefault();clearFind();}}
  bindResultKeys(input,hitList);
  build_();
  if(find)requestAnimationFrame(()=>selectFound(find));
  else if (SECTIONS.includes(section)) requestAnimationFrame(() => jump(section));
  loadPolicy();
  const signature = () => JSON.stringify([store.policy, { ...store.prefs, fxMode: 0, motionLab: 0, dockLayout: 0 }]);
  let last = signature();
  const offTypography = fontRuntime.on(event => {
    if (disposed || event?.type !== 'effective') return;
    const description = body.querySelector('[data-typography-open]')?.closest('.row')?.querySelector('.desc');
    if (description) description.textContent = typographyDescription();
  });
  const off = on((what) => {
    if (what !== 'policy' && what !== 'prefs') return;
    if (what === 'prefs') {
      lab?.update(store.prefs.motionLab, { baseMode: store.prefs.fxMode });
      picker?.setValue?.(store.prefs.fxMode);
    }
    const now = signature();
    if (now === last) return;
    last = now;
    build_();
  });
  return () => {
    disposed = true;
    if(currentFind===selectFound)currentFind=null;
    root.removeEventListener('keydown',key);
    cancelAnimationFrame(scrollFrame);
    compactMedia.removeEventListener('change', updateSearchPlaceholder);
    off();
    offTypography?.();
    if (typographyRequest) cancelTypographyApply(typographyRequest);
    typographyRequest = null;
    picker?.destroy();
    lab?.destroy();
  };
}
