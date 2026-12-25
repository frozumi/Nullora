import { scanSystem, svc } from '../api.js';
import { PRESETS, slug } from '../catalog.js';
import { fx } from '../fx.js';
import { setLang, t } from '../i18n.js';
import { icon } from '../icons.js';
import { updateStepTrack } from '../motion.js';
import { createOnboardingScan, vpnScanStatus } from '../onboarding-scan.js';
import { feed } from '../scene.js';
import { Stage } from '../stage.js';
import { command, loadPolicy, refresh, savePolicy, setPref, store } from '../store.js';
import { copyIcon, copyText, dialog, el, esc, lockBackground, toast } from '../ui.js';
import { verdict } from '../verdict.js';
import { applyPrefs } from '../main.js';
import { appChooser, emptyDraft } from './appchooser.js';
import { presetBubble, scanPresets } from './bubbles.js';
import { fxPicker } from './fxpicker.js';
import { confirmRecovery } from './recovery.js';

const FULL = ['welcome', 'language', 'visual', 'scan', 'vpn', 'apps', 'drop', 'recovery', 'review', 'done'];
const QUICK = ['welcome', 'apps', 'review', 'done'];
const CUSTOM_ID = 'my-apps';
const LANGS = [
  ['ru', 'Русский', 'Russian'],
  ['en', 'English', 'Английский'],
];

const SETTLE_TRIES = 12;
const SETTLE_MS = 700;

let open = null;

export function startOnboarding({ rerun = false } = {}) {
  if (open) return;
  const ctx = {
    rerun,
    steps: FULL,
    step: 0,
    draft: emptyDraft(),
    action: store.policy?.bubbleAction === 'kill' ? 'kill' : 'freeze',
    autoQ: store.policy?.autoQuarantineS ?? 0,
    scan: createOnboardingScan({ check: scanSystem }),
    skipping: false,
    ack: false,
    result: null,
    applying: false,
  };
  for (const b of store.policy?.bubbles || []) if (b.enabled && b.preset) ctx.draft.presets.add(b.preset);
  for (const b of store.policy?.bubbles || []) {
    if (b.id === CUSTOM_ID && b.enabled) for (const a of b.apps) ctx.draft.custom.set(a.path.toLowerCase(), { name: a.name, path: a.path });
  }

  const root = el(`<div class="onboarding" role="dialog" aria-modal="true" aria-label="Nullora">
    <div class="ob-stage"><div class="ob-stage-host"></div></div>
    <div class="ob-main">
      <div class="ob-top">
        <div class="ob-steps step-track" role="progressbar" aria-valuemin="1"></div>
        <span class="ob-count"></span>
        <button type="button" class="btn quiet" data-skip></button>
      </div>
      <div class="ob-body"></div><div class="ob-nav"></div>
    </div></div>`);
  document.body.append(root);
  const unlock = lockBackground(root);
  open = root;
  const stage = new Stage(root.querySelector('.ob-stage-host'), { variant: 'hero', intro: true });
  const progress = root.querySelector('.ob-steps');
  const stepCount = root.querySelector('.ob-count');
  const skipButton = root.querySelector('[data-skip]');
  let chooser = null;
  let picker = null;

  const cleanupStep = () => {
    chooser?.destroy();
    picker?.destroy();
    chooser = picker = null;
  };
  const close = () => {
    if (open !== root) return;
    open = null;
    ctx.scan.abandon();
    document.removeEventListener('keydown', onKey, true);
    unlock({ closing: true });
    cleanupStep();
    stage.destroy();
    setTimeout(() => root.remove(), fx.tier() ? 260 : 0);
  };
  const skip = async () => {
    if (open !== root || ctx.applying || ctx.skipping || id() === 'done') return;
    ctx.skipping = true;
    try {
      const ok = await dialog({
        title: t('ob.skipTitle'),
        lead: t('ob.skipText'),
        actions: [{ label: t('ob.stay'), value: false }, { label: t('ob.skip'), value: true, kind: 'solid' }],
      });
      if (!ok || open !== root || ctx.applying) return;
      // Only the onboarding preference changes on Skip; never save the draft.
      setPref('onboarded', true);
      close();
    } finally {
      ctx.skipping = false;
    }
  };
  skipButton.addEventListener('click', skip);
  const onKey = (e) => {
    if (document.querySelector('.backdrop:not([inert])')) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (ctx.applying) return;
      if (id() === 'done') close();
      else skip();
    }
  };
  document.addEventListener('keydown', onKey, true);

  const id = () => ctx.steps[ctx.step];
  const apps = () => ({ count: ctx.draft.presets.size + ctx.draft.custom.size });
  const presetIds = () => [...ctx.draft.presets];

  function scene() {
    const scanScene = { loading: 'diagnosing', error: 'error' }[ctx.scan.get().status] || 'checking';
    const sceneId = { scan: scanScene, vpn: 'checking', drop: 'down', recovery: 'released', review: 'checking', done: ctx.result?.ok ? 'active' : ctx.result ? 'error' : 'checking' }[id()] || 'active';
    stage.set({ id: sceneId });
    const bubbles = [...ctx.draft.presets].map((pid) => {
      const p = PRESETS.find((x) => x.id === pid);
      return { id: pid, enabled: true, apps: p.exes.map((e, i) => ({ name: i ? e.replace(/\.exe$/i, '') : p.name, path: e })) };
    });
    if (ctx.draft.custom.size) bubbles.push({ id: CUSTOM_ID, enabled: true, apps: [...ctx.draft.custom.values()] });
    feed(stage, bubbles);
    root.classList.toggle('wide', id() === 'apps' || id() === 'review');
    root.classList.toggle('no-stage', id() === 'visual');
  }

  function top() {
    const total = ctx.steps.length;
    const count = `${t('ob.count', { n: ctx.step + 1, total })} · ${t(`ob.s.${id()}`)}`;
    updateStepTrack(progress, total, ctx.step);
    progress.setAttribute('aria-valuemax', String(total));
    progress.setAttribute('aria-valuenow', String(ctx.step + 1));
    progress.setAttribute('aria-valuetext', count);
    for (const [index, step] of ctx.steps.entries()) progress.children[index].title = t(`ob.s.${step}`);
    stepCount.textContent = count;
    skipButton.textContent = t('ob.skip');
    skipButton.hidden = id() === 'done';
  }

  function nav(next, { label = t('ob.next'), disabled = false, back = true, solidIcon = '' } = {}) {
    const row = root.querySelector('.ob-nav');
    row.innerHTML = `${back && ctx.step > 0 ? `<button class="btn quiet" data-back>${esc(t('ob.back'))}</button>` : ''}
      ${next ? `<button class="btn big solid" data-next ${disabled ? 'disabled' : ''}>${solidIcon}${esc(label)}</button>` : ''}`;
    row.querySelector('[data-back]')?.addEventListener('click', () => go(ctx.step - 1));
    row.querySelector('[data-next]')?.addEventListener('click', next);
  }

  function go(step) {
    if (id() === 'scan') ctx.scan.abandon();
    cleanupStep();
    ctx.step = Math.max(0, Math.min(ctx.steps.length - 1, step));
    const body = root.querySelector('.ob-body');
    body.classList.remove('in');
    body.replaceChildren();
    top();
    STEPS[id()](body);
    void body.offsetWidth;
    body.classList.add('in');
    scene();
    body.scrollTop = 0;
    (body.querySelector('[data-focus]') || body.querySelector('h1'))?.focus({ preventScroll: true });
  }

  const heading = (title, lead) => `<h1 tabindex="-1">${esc(title)}</h1>${lead ? `<p class="lead">${esc(lead)}</p>` : ''}`;
  const next = () => go(ctx.step + 1);

  function runScan(body) {
    return ctx.scan.run(() => {
      if (open === root && id() === 'scan') renderScan(body);
    });
  }

  function findingRow(f, i) {
    const level = f.level === 'good' ? 'ok' : f.level === 'info' ? 'unknown' : f.level === 'warn' ? 'warn' : 'bad';
    const g = level === 'ok' ? icon('ok') : level === 'bad' ? icon('bad') : level === 'warn' ? icon('warn') : '';
    const fix = t(`sf.${f.id}.fix`, { v: f.detail || '' });
    return `<div class="proof-row ${level} enter-row" style="--i:${i}"><span class="glyph">${g}</span>
      <span class="label wrap"><b>${esc(t(`sf.${f.id}.title`, { v: f.detail || '' }))}</b><br><span class="sub">${esc(t(`sf.${f.id}.text`, { v: f.detail || '' }))}${fix.startsWith('sf.') ? '' : ` ${esc(fix)}`}</span></span><span></span></div>`;
  }

  function renderScan(body) {
    const { status, data: s } = ctx.scan.get();
    const summary = body.querySelector('.scan-summary');
    const spinner = body.querySelector('[data-scan-spinner]');
    const statusLine = spinner.parentElement;
    summary.dataset.scanState = status;
    summary.textContent = t({
      idle: 'ob.scan.idle', loading: 'scan.running', error: 'scan.failed',
      empty: 'ob.scan.emptyStatus', success: 'ob.scan.successStatus',
    }[status], { n: s?.vpn.length ?? 0 });
    spinner.hidden = status !== 'loading';
    statusLine.classList.toggle('scan-wait', status === 'loading');
    const retry = body.querySelector('[data-rescan]');
    retry.disabled = status === 'loading';
    retry.setAttribute('aria-busy', String(status === 'loading'));
    const nextButton = root.querySelector('[data-next]');
    if (nextButton) nextButton.textContent = t(s ? 'ob.next' : 'ob.scan.without');
    let inner = status === 'error' ? `<p class="learn-note">${esc(t('ob.scan.errorHint'))}</p>` : '';
    if (s) {
      const order = { bad: 0, warn: 1, info: 2, good: 3 };
      const rows = [...s.findings].sort((a, b) => order[a.level] - order[b.level]);
      const adapters = s.adapters.map((a) => `<li class="${a.tunnel ? 'tun' : ''}"><b>${esc(a.alias)}</b> <span>${esc(a.description)}</span>${a.tunnel ? `<span class="tag live">${esc(t('scan.tunnel'))}</span>` : ''}${a.virtual_switch ? `<span class="tag">${esc(t('scan.virtual'))}</span>` : ''}</li>`).join('');
      const vpn = s.vpn.length
        ? s.vpn.map((v) => `<li><b>${esc(v.name)}</b><span class="tag ${v.compat === 'confirmed' ? 'live' : ''}">${esc(t(`compat.tag.${v.compat}`))}</span></li>`).join('')
        : `<li><span>${esc(t('scan.noVpn'))}</span></li>`;
      inner = `<div class="proof">${rows.map(findingRow).join('')}</div>
        <div class="scan-grid"><div><h3>${esc(t('scan.facts'))}</h3><ul class="plain"><li><b>${esc(s.windows.product)}</b> <span>${esc([s.windows.version, `build ${s.windows.build}`].filter(Boolean).join(', '))}</span></li>
        <li>${esc(t('scan.processes', { n: s.processCount }))}</li></ul>
        <h3>${esc(t('scan.vpn'))}</h3><ul class="plain">${vpn}</ul></div>
        <div><h3>${esc(t('scan.adapters'))}</h3><ul class="plain">${adapters}</ul></div></div>
        <p class="learn-note">${esc(t('scan.local'))}</p>`;
    }
    body.querySelector('.scan-detail').innerHTML = inner;
    scene();
  }

  async function review(body) {
    const out = body.querySelector('.review-out');
    let diag = null;
    try {
      diag = (await svc({ cmd: 'diagnose' })).data.items;
    } catch {
      diag = null;
    }
    if (id() !== 'review') return;
    const scanResult = ctx.scan.get();
    const acceptedScan = scanResult.data;
    const dry = store.pipe === 'nullora-dry' || acceptedScan?.dryRun || store.status?.dryRun;
    const ok = [];
    const attention = [];
    const unknown = [];
    const progs = apps().count;
    (progs ? ok : attention).push(progs ? t('rv.apps', { n: progs }) : t('rv.noApps'));
    ok.push(t(ctx.action === 'kill' ? 'rv.actionKill' : 'rv.actionFreeze'));
    for (const f of acceptedScan?.findings || []) {
      if (f.level === 'bad' || f.level === 'warn') attention.push(`${t(`sf.${f.id}.title`, { v: f.detail || '' })}`);
    }
    if (diag) {
      for (const d of diag) {
        if (d.ok === true) continue;
        const label = t(`ck.${d.id}`);
        (d.ok === null ? unknown : attention).push(label);
      }
      ok.push(t('rv.diagOk'));
    } else unknown.push(t('rv.noDiag'));
    if (acceptedScan?.vpn.some((v) => v.compat !== 'confirmed')) unknown.push(t('rv.compat'));
    if (!acceptedScan) unknown.push(t(scanResult.status === 'error' ? 'rv.scanFailed' : 'rv.noScan'));
    unknown.push(t('rv.wsl'));
    const list = (title, items, cls) => (items.length ? `<section class="rv ${cls}"><h3>${esc(title)}</h3><ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></section>` : '');
    out.innerHTML = `${dry ? `<div class="proof-note dry">${esc(t('rv.dry'))}</div>` : ''}
      <div class="rv-grid">${list(t('rv.ok'), ok, 'ok')}${list(t('rv.attention'), attention, 'warn')}${list(t('rv.unknown'), unknown, 'unknown')}
      ${list(t('rv.can'), [t('rv.can1'), t('rv.can2'), t('rv.can3')], 'ok')}${list(t('rv.limits'), [t('rv.l1'), t('rv.l2'), t('rv.l3'), t('rv.l4')], 'warn')}</div>`;
  }

  async function apply() {
    ctx.applying = true;
    ctx.result = null;
    go(ctx.steps.indexOf('done'));
    const policy = store.policy || (await loadPolicy());
    if (!policy) {
      ctx.result = { ok: false, text: t('done.noService') };
      ctx.applying = false;
      return finishDone();
    }
    const bubbles = policy.bubbles.map((b) => ({ ...b }));
    const taken = bubbles.map((b) => b.id);
    for (const p of PRESETS) {
      const existing = bubbles.find((b) => b.preset === p.id);
      if (ctx.draft.presets.has(p.id)) {
        if (existing) existing.enabled = true;
        else {
          const b = presetBubble(p, taken);
          taken.push(b.id);
          bubbles.push(b);
        }
      } else if (existing && ctx.rerun) existing.enabled = false;
    }
    if (ctx.draft.custom.size) {
      const apps2 = [...ctx.draft.custom.values()].map((a) => ({ name: a.name.slice(0, 80), path: a.path }));
      const mine = bubbles.find((b) => b.id === CUSTOM_ID);
      if (mine) Object.assign(mine, { enabled: true, apps: apps2 });
      else bubbles.push({ id: CUSTOM_ID, name: t('ob.customName'), enabled: true, preset: null, apps: apps2 });
    } else {
      const mine = bubbles.find((b) => b.id === CUSTOM_ID);
      if (mine && ctx.rerun) mine.enabled = false;
    }
    const saved = await savePolicy({ ...policy, bubbleAction: ctx.action, autoQuarantineS: ctx.autoQ, bubbles }, { quiet: true });
    if (!saved) {
      ctx.result = { ok: false, text: t('done.notSaved') };
      ctx.applying = false;
      return finishDone();
    }
    setPref('onboarded', true);
    if (store.status?.state === 'SETUP') await command({ cmd: 'setupDone' });
    const status = await settled();
    ctx.applying = false;
    const v = verdict({ status, offline: !status, policy: store.policy, policyPending: store.policyPending, policyFresh: store.policyFresh, forbidden: store.forbidden });
    ctx.result = {
      ok: ['active', 'compat'].includes(v.id),
      partial: ['partial', 'checking', 'dry'].includes(v.id),
      id: v.id,
      text: t(`v.${v.id}.text`, { tunnel: store.status?.tunnel?.alias || 'VPN' }),
    };
    finishDone();
  }

  async function settled() {
    for (let i = 0; i < SETTLE_TRIES && store.status?.state === 'CHECKING'; i++) {
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
      await refresh();
    }
    return store.offline ? null : store.status;
  }

  function finishDone() {
    if (id() !== 'done') return;
    go(ctx.step);
  }

  const STEPS = {
    welcome(body) {
      body.innerHTML = `<div class="welcome"><div class="slogan" aria-label="Nothing leaves.">${[...'Nothing leaves.'].map((c, i) => `<span style="--i:${i}">${c === ' ' ? '&nbsp;' : c}</span>`).join('')}</div>
        <p class="lead">${esc(t('ob.w.lead'))}</p>
        <ul class="points"><li>${icon('shield')}${esc(t('ob.w.p1'))}</li><li>${icon('lock')}${esc(t('ob.w.p2'))}</li><li>${icon('info')}${esc(t('ob.w.p3'))}</li></ul></div>`;
      const row = root.querySelector('.ob-nav');
      row.innerHTML = `<button class="btn big solid" data-focus data-start>${icon('play')}${esc(t('ob.w.start'))}</button><button class="btn" data-quick>${esc(t('ob.w.quick'))}</button>`;
      row.querySelector('[data-start]').addEventListener('click', () => {
        ctx.steps = FULL;
        go(1);
      });
      row.querySelector('[data-quick]').addEventListener('click', () => {
        ctx.steps = QUICK;
        go(1);
      });
      row.querySelector('[data-start]').focus();
    },
    language(body) {
      body.innerHTML = `${heading(t('ob.lang.title'), t('ob.lang.text'))}<div class="lang-cards" role="radiogroup"></div>`;
      const cards = body.querySelector('.lang-cards');
      for (const [code, name, other] of LANGS) {
        const b = el(`<button class="lang-card" role="radio" aria-checked="${store.prefs.lang === code}" data-focus><span class="big">${esc(name)}</span><span class="sub">${esc(other)}</span><span class="tick">${icon('ok')}</span></button>`);
        b.addEventListener('click', () => {
          setPref('lang', code);
          setLang(code);
          applyPrefs({ rerender: false });
          go(ctx.step);
        });
        cards.append(b);
      }
      nav(next);
    },
    visual(body) {
      body.innerHTML = `${heading(t('ob.fx.title'), t('ob.fx.text'))}<div class="fx-slot"></div>`;
      picker = fxPicker({
        value: store.prefs.fxMode,
        onPick: (mode) => {
          setPref('fxMode', mode);
          fx.setMode(mode);
        },
      });
      body.querySelector('.fx-slot').append(picker.el);
      nav(next);
    },
    scan(body) {
      body.innerHTML = `${heading(t('ob.scan.title'), t('ob.scan.text'))}<div class="scan-out">
        <div><span class="spinner" data-scan-spinner hidden aria-hidden="true"></span>
          <p class="scan-summary" role="status" aria-live="polite"></p></div>
        <button class="btn quiet" type="button" data-rescan>${icon('spin')}${esc(t('scan.again'))}</button>
        <div class="scan-detail"></div></div>
        <details class="why"><summary>${esc(t('ob.scan.whyTitle'))}</summary><p>${esc(t('ob.scan.why'))}</p></details>`;
      body.querySelector('[data-rescan]').addEventListener('click', () => runScan(body));
      nav(next);
      runScan(body);
    },
    vpn(body) {
      const { status, client: v } = vpnScanStatus(ctx.scan.get());
      body.innerHTML = `${heading(t('ob.vpn.title'), t('ob.vpn.text'))}
        <div class="rv-grid"><section class="rv ${status === 'confirmed' ? 'ok' : 'warn'}"><h3>${esc(t(`ob.vpn.s.${status}.title`, { v: v?.name || '' }))}</h3><p>${esc(t(`ob.vpn.s.${status}.text`, { v: v?.name || '' }))}</p></section>
        <section class="rv ok"><h3>${esc(t('ob.vpn.supported'))}</h3><ul><li>${esc(t('ob.vpn.y1'))}</li><li>${esc(t('ob.vpn.y2'))}</li></ul></section>
        <section class="rv warn"><h3>${esc(t('ob.vpn.not'))}</h3><ul><li>${esc(t('ob.vpn.n1'))}</li><li>${esc(t('ob.vpn.n2'))}</li></ul></section></div>
        <details class="why"><summary>${esc(t('ob.vpn.whyTitle'))}</summary><p>${esc(t('ob.vpn.why'))}</p></details>`;
      nav(next);
    },
    apps(body) {
      body.innerHTML = `${heading(t('ob.apps.title'), t('ob.apps.text'))}<div class="chooser-slot"></div><div class="apps-count" aria-live="polite"></div>`;
      const count = body.querySelector('.apps-count');
      const refreshCount = () => {
        count.textContent = t('ob.apps.count', { n: apps().count });
        scene();
        nav(next, { disabled: false, label: apps().count ? t('ob.next') : t('ob.apps.none') });
      };
      chooser = appChooser({ draft: ctx.draft, onChange: refreshCount });
      body.querySelector('.chooser-slot').append(chooser.el);
      refreshCount();
    },
    drop(body) {
      body.innerHTML = `${heading(t('ob.drop.title'), t('ob.drop.text'))}<div class="drop-cards"></div>
        <label class="row inline"><span class="text"><span class="title">${esc(t('set.autoq'))}</span><span class="desc">${esc(t('set.autoqDesc'))}</span></span>
        <select data-q>${[0, 30, 60, 180].map((s) => `<option value="${s}" ${ctx.autoQ === s ? 'selected' : ''}>${esc(s ? t('set.autoq.sec', { n: s }) : t('set.autoq.off'))}</option>`).join('')}</select></label>`;
      const box = body.querySelector('.drop-cards');
      for (const [idv, title, desc] of [['freeze', t('ob.drop.freeze'), t('ob.drop.freezeDesc')], ['kill', t('ob.drop.kill'), t('ob.drop.killDesc')]]) {
        const b = el(`<button class="fxp-card" role="radio" aria-checked="${ctx.action === idv}" ${idv === 'freeze' ? 'data-focus' : ''}><span class="name">${esc(title)}${idv === 'freeze' ? `<span class="tag">${esc(t('fx.recommended'))}</span>` : ''}</span><span class="desc">${esc(desc)}</span><span class="tick">${icon('ok')}</span></button>`);
        b.addEventListener('click', () => {
          ctx.action = idv;
          box.querySelectorAll('.fxp-card').forEach((c) => c.setAttribute('aria-checked', String(c === b)));
        });
        box.append(b);
      }
      body.querySelector('[data-q]').addEventListener('change', (e) => (ctx.autoQ = Number(e.target.value)));
      nav(next);
    },
    recovery(body) {
      const way = (n, cmd) => `<div class="way"><b>${esc(t(`ob.rec.w${n}`))}</b><p>${esc(t(`ob.rec.w${n}d`))}</p>${cmd ? `<div class="cmd"><code>${esc(cmd)}</code><button class="icon-btn" data-copy="${esc(cmd)}" aria-label="${esc(t('set.copy'))}">${copyIcon()}</button></div>` : ''}</div>`;
      body.innerHTML = `${heading(t('ob.rec.title'), t('ob.rec.text'))}<div class="ways">${way(1)}${way(2, 'nlr panic-release --confirm')}${way(3)}${way(4)}</div>
        <label class="ack"><input class="tick-box" type="checkbox" ${ctx.ack ? 'checked' : ''}><span>${esc(t('ob.rec.ack'))}</span></label>`;
      const practice = el(`<button type="button" class="btn practice-recovery">${esc(t('ob.rec.practice'))}</button>`);
      practice.addEventListener('click', async () => {
        if (await confirmRecovery(true)) toast(t('ob.rec.practiceDone'), 'ok');
      });
      body.querySelector('.way').append(practice);
      body.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => copyText(b.dataset.copy, b)
        .then(() => toast(t('set.copied'), 'ok'), () => toast(t('report.copyError'), 'warn'))));
      const box = body.querySelector('input');
      nav(next, { disabled: !ctx.ack });
      box.addEventListener('change', () => {
        ctx.ack = box.checked;
        root.querySelector('[data-next]').disabled = !ctx.ack;
      });
    },
    review(body) {
      body.innerHTML = `${heading(t('ob.rv.title'), t('ob.rv.text'))}<div class="review-out"><div class="scan-wait"><div class="spinner"></div><span>${esc(t('rv.checking'))}</span></div></div>`;
      const dry = store.pipe === 'nullora-dry' || store.status?.dryRun;
      nav(apply, { label: dry ? t('ob.rv.applyDry') : t('ob.start'), solidIcon: icon('shield') });
      review(body);
    },
    done(body) {
      if (ctx.applying || !ctx.result) {
        body.innerHTML = `${heading(t('done.working'), '')}<div class="scan-wait"><div class="spinner"></div></div>`;
        root.querySelector('.ob-nav').replaceChildren();
        return;
      }
      const r = ctx.result;
      const lines = [
        t('rv.apps', { n: apps().count }),
        t(ctx.action === 'kill' ? 'rv.actionKill' : 'rv.actionFreeze'),
        t('done.mode', { v: t(`fx.${store.prefs.fxMode}`) }),
      ];
      const title = r.ok ? t('done.title') : r.partial ? t('done.partialTitle') : t('done.failTitle');
      body.innerHTML = `<h1 class="${r.ok || r.partial ? '' : 'bad'}">${esc(title)}</h1>
        <p class="lead">${esc(r.text)}</p><div class="proof done-list">${lines.map((l) => `<div class="proof-row ok"><span class="glyph">${icon('ok')}</span><span class="label">${esc(l)}</span><span></span></div>`).join('')}</div>
        <p class="learn-note">${esc(t('done.again'))}</p>`;
      const row = root.querySelector('.ob-nav');
      row.innerHTML = `${r.ok ? '' : `<button class="btn" data-retry>${esc(t('act.retry'))}</button>`}<button class="btn big solid" data-focus data-done>${esc(t('done.close'))}</button>`;
      row.querySelector('[data-done]').addEventListener('click', close);
      row.querySelector('[data-retry]')?.addEventListener('click', () => go(ctx.steps.indexOf('review')));
      row.querySelector('[data-done]').focus();
      stage.ripple(1);
    },
  };

  scanPresets();
  go(0);
}
