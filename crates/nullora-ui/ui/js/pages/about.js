import { buildInfo, checkForUpdates, exitApp, openUpdateRelease } from '../api.js';
import { t } from '../i18n.js';
import { icon } from '../icons.js';
import { openDoc } from '../legal.js';
import { go, legalFooter } from '../main.js';
import { Stage } from '../stage.js';
import { copyIcon, copyText, esc, toast } from '../ui.js';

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

async function showBuild(section) {
  const build = await buildInfo().catch(() => null);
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

function showUpdates(section) {
  const check = section.querySelector('[data-about="check-updates"]');
  const open = section.querySelector('[data-about="open-release"]');
  const result = section.querySelector('[role=status]');
  let release;
  check.addEventListener('click', async () => {
    release = null;
    check.disabled = true;
    open.hidden = true;
    result.textContent = t('about.updates.checking');
    try {
      const { status, tag } = await checkForUpdates();
      const known = ['unconfigured', 'unpublished', 'current', 'available'].includes(status);
      result.textContent = t(`about.updates.${known ? status : 'error'}`, { version: tag });
      if (status === 'available' && tag) {
        release = tag;
        open.hidden = false;
      }
    } catch (error) {
      result.textContent = t(String(error) === 'unavailable' ? 'about.updates.unavailable' : 'about.updates.error');
    } finally {
      check.disabled = false;
    }
  });
  open.addEventListener('click', () => {
    if (release) openUpdateRelease(release).catch(() => toast(t('about.updates.error'), 'warn'));
  });
}

export function mount(root) {
  root.innerHTML = `<div class="page-inner about-page enter">
    <header class="about-summary about-hero" style="--i:0">
      <div class="about-mark" aria-hidden="true"></div>
      <div class="about-identity">
        <div><h1>Nullora</h1><span class="about-version" hidden></span></div>
        <p class="about-product">${esc(t('team.product'))}</p>
        <p>${esc(t('team.intro'))}</p>
      </div>
    </header>
    <section class="group" aria-labelledby="team-heading" style="--i:1">
      <div class="about-section-head">
        <h2 id="team-heading">${esc(t('team.heading'))}</h2>
        <button class="btn quiet" type="button" data-about="authors">${esc(t('team.readMore'))}</button>
      </div>
      <div class="team-grid">${TEAM.map(memberCard).join('')}</div>
    </section>
    <section class="group about-summary about-updates" aria-labelledby="about-update-heading">
      <h2 id="about-update-heading">${esc(t('about.updates.title'))}</h2>
      <p role="status">${esc(t('about.updates.lead'))}</p>
      <div class="actions">
        <button class="btn" type="button" data-about="check-updates">${esc(t('about.updates.action'))}</button>
        <button class="btn solid" type="button" data-about="open-release" hidden>${esc(t('about.updates.open'))}</button>
      </div>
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
  const mark = new Stage(root.querySelector('.about-mark'), { variant: 'mini', intro: true });
  mark.set({ id: 'active' });
  root.querySelector('.about-footer').append(legalFooter());
  root.querySelector('[data-about="authors"]').addEventListener('click', () => openDoc('AUTHORS.md'));
  root.querySelector('[data-about="safety"]').addEventListener('click', () => go('safety'));
  root.querySelector('[data-about="exit"]').addEventListener('click', exitApp);
  showBuild(root.querySelector('.about-build'));
  showUpdates(root.querySelector('.about-updates'));
  return () => mark.destroy();
}
