import { buildInfo, checkForUpdates, openUpdateRelease, previewUpdateVersion } from '../api.js';
import { getLang, t } from '../i18n.js';
import { icon } from '../icons.js';
import { openDoc } from '../legal.js';
import { go, legalFooter, requestWindowQuit } from '../main.js';
import { createSecondaryStage } from '../glass-mascot.js';
import { copyIcon, copyText, esc, toast } from '../ui.js';
import { createUpdateCenter } from '../update-center.js';

const updates = createUpdateCenter({ check: checkForUpdates, open: openUpdateRelease });

const TEAM = [
  { id: 'veyl', name: 'Veyl Github', skills: ['Rust', 'UI/UX', 'Motion Design'] },
  { id: 'foreveryoung', name: 'foreveryoung', skills: ['Rust', 'WFP'] },
  { id: 'west1k', name: 'west1k', skills: ['UI/UX', 'Motion Design'] },
];

function memberCard({ id, name, skills }) {
  return `<article class="team-card team-${id}">
    <div class="team-person">
      <div><h3>${esc(name)}</h3><p class="team-role">${esc(t(`team.${id}.role`))}</p></div>
    </div>
    <p class="team-bio">${esc(t(`team.${id}.bio`))}</p>
    <ul class="team-skills" aria-label="${esc(t('team.specialties'))}">
      ${skills.map((skill) => `<li>${esc(skill)}</li>`).join('')}
    </ul>
  </article>`;
}

async function showBuild(section, buildPromise) {
  const build = await buildPromise;
  if (!section.isConnected) return;
  const status = section.querySelector('.about-build-status');
  if (!build) {
    status.textContent = t('security.noFingerprint');
    return;
  }
  const signature = (key) => t(`security.signature.${key ?? 'missing'}`);
  const entries = [
    [t('about.buildVersion'), build.version],
    [t('about.buildDate'), build.date || t('about.buildUnknown')],
    [t('about.buildCommit'), build.commit || t('about.localBuild')],
    [t('legal.license'), build.license],
    [t('security.signatureApp'), signature(build.signature)],
  ];
  if (build.sourceModified) entries.push([t('about.buildSource'), t('about.modifiedBuild')]);
  if (build.serviceSignature) entries.push([t('security.signatureSvc'), signature(build.serviceSignature)]);
  entries.push([t('security.fingerprint'), build.sha256]);
  const list = section.querySelector('dl');
  list.innerHTML = entries.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('');
  const version = section.closest('.about-page').querySelector('.about-version');
  version.textContent = build.version;
  version.hidden = false;
  status.hidden = true;
  list.hidden = false;
  const button = section.querySelector('[data-about="copy-build"]');
  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      await copyText(['Nullora', ...entries.map(([label, value]) => `${label}  ${value}`)].join('\n'), button);
      toast(t('set.copied'), 'ok');
    } catch {
      toast(t('about.buildCopyError'), 'warn');
    }
  });
}

function updateMarkup() {
  const x = key => esc(t(`about.updates.${key}`));
  return `<section class="group about-summary about-updates update-center" data-update-state="idle" aria-labelledby="about-update-heading">
    <div class="update-head"><div><h2 id="about-update-heading" tabindex="-1">${x('title')}</h2>
      <p class="update-source">${x('source')}</p></div><span class="update-badge" aria-hidden="true">${x('badges.idle')}</span></div>
    <dl class="update-versions">
      <div class="update-version"><dt>${x('installed')}</dt><dd class="update-version-value" data-update-installed>${x('unknown')}</dd></div>
      <div class="update-version"><dt>${x('latest')}</dt><dd class="update-version-value" data-update-latest>${x('unknown')}</dd></div>
    </dl>
    <p class="update-status" role="status" aria-live="polite" aria-atomic="true">${x('lead')}</p>
    <p class="update-checked">${x('never')}</p>
    <div class="update-safety" id="update-safety"><p class="update-manual">${x('manual')}</p><p class="update-verification">${x('verification')}</p></div>
    <div class="actions update-actions">
      <button class="btn" type="button" data-about="check-updates">${x('action')}</button>
      <button class="btn solid" type="button" data-about="open-release" aria-describedby="update-safety" hidden>${x('open')}</button>
    </div>
    <p class="update-open-error" role="status" hidden></p>
    <details class="update-notes" hidden><summary>${x('notesTitle')}</summary>
      <p class="update-release-name" hidden></p><p class="update-published" hidden></p>
      <div class="update-notes-copy"></div><p class="update-notes-limit" hidden>${x('notesTruncated')}</p>
    </details>
  </section>`;
}

function formatUpdateTime(value) {
  return new Date(value).toLocaleString(getLang() === 'ru' ? 'ru-RU' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' });
}

function showUpdates(section, buildPromise) {
  const check = section.querySelector('[data-about="check-updates"]');
  const open = section.querySelector('[data-about="open-release"]');
  const result = section.querySelector('.update-status');
  const badge = section.querySelector('.update-badge');
  const checked = section.querySelector('.update-checked');
  const details = section.querySelector('.update-notes');
  const notes = section.querySelector('.update-notes-copy');
  const releaseName = section.querySelector('.update-release-name');
  const published = section.querySelector('.update-published');
  const limited = section.querySelector('.update-notes-limit');
  const openError = section.querySelector('.update-open-error');
  let shownTag = null;
  let shownRelease = null;

  const off = updates.subscribe(state => {
    section.dataset.updateState = state.status;
    section.querySelector('[data-update-installed]').textContent = state.installed || t('about.updates.unknown');
    section.querySelector('[data-update-latest]').textContent = state.latest || t('about.updates.unknown');
    badge.textContent = t(`about.updates.badges.${state.status}`);
    result.textContent = t(`about.updates.${state.status === 'idle' ? 'lead' : state.status}`, { version: state.latest || '' });
    checked.textContent = state.checkedAt ? t('about.updates.lastChecked', { when: formatUpdateTime(state.checkedAt) }) : t('about.updates.never');
    check.disabled = state.status === 'checking' || state.opening;
    check.setAttribute('aria-busy', String(state.status === 'checking'));
    open.hidden = !state.release;
    open.disabled = state.opening;
    open.setAttribute('aria-busy', String(state.opening));
    openError.hidden = !state.openError;
    openError.textContent = state.openError ? t('about.updates.openError') : '';
    details.hidden = !state.release;
    if (shownTag !== state.release?.tag) {
      shownTag = state.release?.tag || null;
      details.open = Boolean(state.release && state.status === 'available');
    }
    if (shownRelease === state.release) return;
    shownRelease = state.release;
    releaseName.hidden = !state.release?.name;
    releaseName.textContent = state.release?.name || '';
    published.hidden = !state.release?.publishedAt;
    published.textContent = state.release?.publishedAt
      ? t('about.updates.published', { when: formatUpdateTime(state.release.publishedAt) }) : '';
    // Treat release content as remote, untrusted text; never interpret HTML or links.
    notes.textContent = state.release ? (state.release.notes || t('about.updates.notesEmpty')) : '';
    limited.hidden = !state.release?.notesTruncated;
  });

  buildPromise.then(async build => {
    const version = build?.version || await previewUpdateVersion().catch(() => null);
    updates.setInstalled(version);
  });

  const withFocus = (button, run) => async () => {
    const focused = document.activeElement === button;
    await run();
    if (focused && button.isConnected && !button.hidden && !button.disabled && document.activeElement === document.body) {
      button.focus({ preventScroll: true });
    }
  };
  check.addEventListener('click', withFocus(check, () => updates.checkNow()));
  open.addEventListener('click', withFocus(open, () => updates.openRelease()));
  return off;
}

export function mount(root, params = {}) {
  root.innerHTML = `<div class="page-inner about-page enter">
    <header class="about-summary about-hero" style="--i:0">
      <div class="about-mark" aria-hidden="true"></div>
      <div class="about-identity">
        <div><h1>Nullora</h1><span class="about-version" hidden></span></div>
        <p class="about-product">${esc(t('team.product'))}</p>
        <p>${esc(t('team.intro'))}</p>
      </div>
    </header>
    ${updateMarkup()}
    <section class="group" aria-labelledby="team-heading" style="--i:1">
      <div class="about-section-head">
        <h2 id="team-heading">${esc(t('team.heading'))}</h2>
        <button class="btn quiet" type="button" data-about="authors">${esc(t('team.readMore'))}</button>
      </div>
      <div class="team-grid">${TEAM.map(memberCard).join('')}</div>
    </section>
    <section class="group about-summary about-build" aria-labelledby="about-build-heading">
      <h2 id="about-build-heading">${esc(t('security.integrity'))}</h2>
      <p class="about-build-status" role="status">${esc(t('security.reading'))}</p>
      <dl class="about-build-values" hidden></dl>
      <button class="btn" type="button" data-about="copy-build" hidden>${copyIcon()} ${esc(t('about.copyBuild'))}</button>
    </section>
    <section class="group about-summary" aria-labelledby="about-guide-heading">
      <h2 id="about-guide-heading">${esc(t('team.guideHeading'))}</h2>
      <p>${esc(t('team.guide'))}</p>
      <button class="btn" type="button" data-about="safety">${icon('shield')} ${esc(t('security.heading'))}</button>
    </section>
    <section class="group"><div class="rows">
      <div class="row"><div class="text"><div class="title">${esc(t('about.exit'))}</div>
      <div class="desc">${esc(t('about.exitDesc'))}</div></div>
      <button class="btn" type="button" data-about="exit">${esc(t('about.exit'))}</button></div>
    </div></section>
    <div class="about-footer"></div>
  </div>`;
  const mark = createSecondaryStage(root.querySelector('.about-mark'), { variant: 'mini', intro: true });
  mark.set({ id: 'active' });
  root.querySelector('.about-footer').append(legalFooter());
  root.querySelector('[data-about="authors"]').addEventListener('click', () => openDoc('AUTHORS.md'));
  root.querySelector('[data-about="safety"]').addEventListener('click', () => go('safety'));
  root.querySelector('[data-about="exit"]').addEventListener('click', requestWindowQuit);
  const buildPromise = buildInfo().catch(() => null);
  showBuild(root.querySelector('.about-build'), buildPromise);
  const closeUpdates = showUpdates(root.querySelector('.about-updates'), buildPromise);
  if (params.updates) requestAnimationFrame(() => {
    const heading = root.querySelector('#about-update-heading');
    if (!heading?.isConnected) return;
    heading.scrollIntoView({ block: 'start' });
    heading.focus({ preventScroll: true });
  });
  return () => { closeUpdates(); mark.destroy(); };
}
