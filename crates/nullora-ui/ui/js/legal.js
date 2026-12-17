import { getLang, t } from './i18n.js';
import { documentMarkup, esc } from './markdown.js';
import { dialog } from './ui.js';

export const DOCS = [
  { file: 'LICENSE', key: 'license', short: 'legal.license' },
  { file: 'DISCLAIMER.md', key: 'terms', short: 'legal.terms' },
  { file: 'PRIVACY.md', key: 'privacy', short: 'legal.privacy' },
  { file: 'THIRD_PARTY_NOTICES.md', key: 'thirdParty', short: 'legal.thirdParty' },
  { file: 'TRADEMARK.md', key: 'trademark', short: 'legal.trademark' },
  { file: 'THREAT_MODEL.md', key: 'threat' },
  { file: 'DATA_FLOW.md', key: 'data' },
  { file: 'RECOVERY.md', key: 'recovery' },
  { file: 'SECURITY.md', key: 'report' },
  { file: 'AUTHORS.md', key: 'authors' },
];

export async function openDoc(file) {
  const doc = DOCS.find((d) => d.file === file);
  if (!doc) return;
  let html = `<p>${esc(t('about.missing'))}</p>`;
  try {
    const res = await fetch(`legal/${file}`);
    if (res.ok) {
      html = documentMarkup(file, await res.text(), getLang());
    }
  } catch {
    html = `<p>${esc(t('about.missing'))}</p>`;
  }
  dialog({ title: t(`about.docs.${doc.key}`), body: `<div class="reader">${html}</div>`, wide: true, actions: [{ label: t('btn.done'), value: true, kind: 'solid' }] });
}
