import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localizedFaq, searchFaq } from '../ui/js/faq-data.js';
import { __dictionaries } from '../ui/js/i18n.js';

function faq(lang, phrase) {
  const match = localizedFaq(lang).find(row => row.q.includes(phrase));
  assert.ok(match, phrase);
  return match.a;
}
test('emergency and outage help require close/verification, not automatic success', () => {
  assert.match(faq('ru', 'Где открыть её снова'), /подтвержден[аио] защит|подтверждения защиты/i);
  assert.match(faq('en', 'reopen an app'), /protection is (also )?confirmed/i);
  assert.match(faq('ru', 'Аварийное отключение»?'), /не удалось закрыть|не закрыл/i);
  assert.match(faq('en', 'Emergency release?'), /restrictions (stay|remain)/i);
});
test('journal period and repeated-events instructions are searchable in both languages', () => {
  const ru = searchFaq(localizedFaq('ru'), 'период журнал').items;
  const en = searchFaq(localizedFaq('en'), 'journal date range').items;
  assert.ok(ru.some(row => row.a.includes('период')));
  assert.ok(en.some(row => row.a.includes('date range')));
});
test('visible journal labels, including dynamic keys, have real text in both languages', () => {
  const {ru,en} = __dictionaries();
  const keys=['history.period','history.period.all','history.period.today','history.period.yesterday',
    'history.period.7d','history.period.30d','history.repeat','history.vpnGroup',
    'set.checkTargetSyntax','set.checkTooMany','pick.copyError','err.policyTooLarge'];
  for (const key of keys) {
    assert.ok(ru[key] && en[key], key);
  }
  assert.notEqual(ru['history.copy'], ru['history.copyError']);
  assert.match(ru['home.outage.ready'], /подтверждена защита/i);
  assert.match(en['home.outage.ready'], /protection is confirmed/i);
});
