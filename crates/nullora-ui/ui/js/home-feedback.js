import { ruleEvidence } from './verdict.js';

// A service state is not a receipt for enforced Windows filtering.
export function unconfirmedBlockKey(id, status) {
  if (!['down', 'lockdown'].includes(id)) return null;
  if (status?.dryRun === true) return 'home.brief.dry';
  if (ruleEvidence(status).state !== 'ok' || (id === 'lockdown' && status?.rules?.set !== 'lockdown')) {
    return 'home.brief.rulesUnknown';
  }
  return null;
}
