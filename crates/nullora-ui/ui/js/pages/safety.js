import { verdict } from '../verdict.js';
import { buildInfo } from '../api.js';
import { DOCS, openDoc } from '../legal.js';
import { t } from '../i18n.js';
import { icon } from '../icons.js';
import { clearHistory, on, store } from '../store.js';
import { dialog, el, esc, toast } from '../ui.js';
import { go } from '../main.js';
import { openReport } from './report.js';

function button(key, action) {
  const control = el(`<button class="btn" type="button">${esc(t(key))}</button>`);
  control.addEventListener('click', action);
  return control;
}

function row(title, description, action) {
  const node = el(`<div class="row"><div class="text"><div class="title">${esc(t(title))}</div><div class="desc"></div></div></div>`);
  node.querySelector('.desc').textContent = description;
  if (action) node.append(action);
  return node;
}

function checkHost(target) {
  try { return new URL(target).hostname; } catch { return ''; }
}

async function eraseHistory() {
  const yes = await dialog({
    title: t('security.erase'),
    lead: t('security.eraseConfirm'),
    actions: [{ label: t('ob.back'), value: false }, { label: t('security.erase'), value: true, kind: 'solid danger' }],
  });
  if (yes && await clearHistory()) toast(t('security.erased'), 'ok');
}

export function mount(root) {
  root.innerHTML = `<div class="page-inner">
    <div class="about-head"><img src="assets/brand/appicon/nullora-appicon-ink.svg" alt="" width="84" height="84">
      <div><h1>${esc(t('security.heading'))}</h1><p>${esc(t('security.lead'))}</p></div></div>
    <section class="group"><h2>${esc(t('security.status'))}</h2><div class="rows security-status"></div></section>
    <section class="group"><h2>${esc(t('security.myData'))}</h2><div class="rows security-data"></div></section>
    <section class="group"><h2>${esc(t('security.integrity'))}</h2><div class="rows security-build" aria-live="polite"></div></section>
    <section class="group"><h2>${esc(t('about.legal'))}</h2><p class="hint notice">${esc(t('about.notice'))}</p><div class="rows docs"></div></section>
  </div>`;
  const statusBox = root.querySelector('.security-status');
  const dataBox = root.querySelector('.security-data');
  const buildBox = root.querySelector('.security-build');
  const protection = row('security.status', '', button('check.run', () => go('check', { autorun: true })));
  const activity = row('security.activity', '', button('security.manageChecks', () => go('settings', { section: 'connection' })));
  statusBox.append(protection, activity);
  const clear = button('security.erase', eraseHistory);
  dataBox.append(
    row('security.history', t('security.historyText'), button('security.openHistory', () => go('history'))),
    row('report.heading', t('report.lead'), button('report.heading', openReport)),
    row('security.erase', t('security.eraseText'), clear),
  );
  const release = row('security.fingerprint', t('security.reading'));
  buildBox.append(release);

  const update = () => {
    const status = store.offline ? null : store.status;
    const protectionKey = store.forbidden ? 'security.accessText' : 'v.' + verdict({ status, policy: store.policy, policyPending: store.policyPending, policyFresh: store.policyFresh, forbidden: store.forbidden }).id + '.title';
    const host = checkHost(status?.lastCheck?.target);
    protection.querySelector('.desc').textContent = t(protectionKey);
    activity.querySelector('.desc').textContent = !status ? t('security.unknown')
      : status.checksEnabled === false ? t('security.netOff') : host ? t('security.netHost', { host }) : t('security.netIdle');
    clear.disabled = !status;
  };
  update();
  const unsubscribe = on((what) => { if (what === 'status' || what === 'policy') update(); });
  buildInfo().then((build) => {
    if (!release.isConnected) return;
    if (!build) {
      release.querySelector('.desc').textContent = t('security.noFingerprint');
      return;
    }
    release.querySelector('.desc').textContent = t('security.fileVersion', { version: build.version });
    const hash = document.createElement('code');
    hash.className = 'fingerprint';
    hash.textContent = build.sha256;
    release.querySelector('.desc').append(hash);
    release.append(button('set.copy', () => navigator.clipboard.writeText(build.sha256)
      .then(() => toast(t('set.copied'), 'ok'), () => toast(t('security.noFingerprint'), 'alarm'))));
    const signature = (key) => t(`security.signature.${key ?? 'missing'}`);
    buildBox.append(row('security.signatureApp', signature(build.signature)));
    if (build.serviceSignature) buildBox.append(row('security.signatureSvc', signature(build.serviceSignature)));
  }).catch(() => {
    if (release.isConnected) release.querySelector('.desc').textContent = t('security.noFingerprint');
  });
  root.querySelector('.docs').append(
    ...DOCS.map((d) => {
      const r = el(`<button class="row" style="width:100%;border:0;background:transparent;text-align:left">${icon('file')}
        <span class="text"><span class="title">${esc(t(`about.docs.${d.key}`))}</span><span class="desc">${esc(t(`about.docs.desc.${d.key}`))}</span></span>${icon('chevron')}</button>`);
      r.addEventListener('click', () => openDoc(d.file));
      return r;
    }),
  );
  return unsubscribe;
}
