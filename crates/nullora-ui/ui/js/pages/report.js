import { t } from '../i18n.js';
import { store } from '../store.js';
import { dialog, el, esc, toast } from '../ui.js';

import { reportText } from '../report-text.js';

function copyContext(input) {
  const snapshot = {};
  if (!input || typeof input !== 'object') return snapshot;
  for (const key of ['diagnostic','previousDiagnostic','diagnosticAt','comparison','incident']) {
    if (!Object.hasOwn(input,key)) continue;
    try { snapshot[key]=structuredClone(input[key]); } catch { snapshot[key]=null; }
  }
  return snapshot;
}

export async function openReport(input) {
  const context = copyContext(input);
  const body = el(`<div class="support-report">
    <div class="chips" role="group" aria-label="${esc(t('report.heading'))}">
      <button class="chip" type="button" aria-pressed="true">${esc(t('report.shortChoice'))}</button>
      <button class="chip" type="button" aria-pressed="false">${esc(t('report.fullChoice'))}</button>
    </div>
    <textarea class="field report-preview" readonly rows="11" aria-label="${esc(t('report.preview'))}"></textarea>
  </div>`);
  const preview = body.querySelector('textarea');
  const choices = [...body.querySelectorAll('button')];
  const snapshot = structuredClone({ status: store.status, offline: store.offline, policy: store.policy, policyPending: store.policyPending, policyFresh: store.policyFresh, forbidden: store.forbidden, log: store.log });
  const now = Date.now();
  function show(full) {
    preview.value = reportText(full, snapshot, now, context);
    choices.forEach((choice, index) => choice.setAttribute('aria-pressed', String(index === Number(full))));
  }
  choices[0].addEventListener('click', () => show(false));
  choices[1].addEventListener('click', () => show(true));
  show(false);
  const copy = await dialog({
    title: t('report.heading'),
    lead: t('report.lead'),
    wide: true,
    body,
    actions: [
      { label: t('btn.done'), value: false, initialFocus: true },
      { label: t('set.copy'), value: true, kind: 'solid' },
    ],
  });
  if (!copy) return;
  try {
    await navigator.clipboard.writeText(preview.value);
    toast(t('set.copied'), 'ok');
  } catch {
    toast(t('report.copyError'), 'warn');
  }
}
