import { ruleEvidence } from './verdict.js';

// A service state is not a receipt for enforced Windows filtering.
export function alarmRuleNote(id, status, scopePending) {
  if (!['down', 'lockdown'].includes(id)) return null;
  if (status?.dryRun === true) return 'home.brief.dry';
  if (scopePending !== false || ruleEvidence(status).state !== 'ok' || status?.rules?.set === 'portal' ||
      (id === 'lockdown' && status?.rules?.set !== 'lockdown')) {
    return 'home.brief.rulesUnknown';
  }
  // Filter readback is not a live per-app traffic or leak test.
  return 'home.brief.rulesReported';
}
