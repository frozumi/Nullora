import { holdDuration } from '../hold.js';
import { t } from '../i18n.js';
import { store } from '../store.js';
import { dialog, el, esc } from '../ui.js';

export function confirmRecovery(practice = false) {
  return dialog({
    title: t('home.recovery'),
    lead: t(practice ? 'ob.rec.practiceLead' : 'home.recovery.lead'),
    body: el(`<p class="recovery-warning">${esc(t('home.recovery.warning'))}</p>`),
    actions: [
      { label: t('home.recovery.cancel'), value: false },
      { label: t('home.recovery.hold'), value: true, kind: 'solid emergency-hold', hold: holdDuration(store.policy?.holdMs) },
    ],
  });
}
