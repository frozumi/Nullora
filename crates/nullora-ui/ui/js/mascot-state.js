import { FRESH_CHECK_S } from './coverage-evidence.js';

// Display-only. Never save an adapter identity, mutate a service snapshot or
// infer routing from a quick scan, command, animation, or previous frame.
export function homeObservation(store, now) {
  const raw = store.offline || store.forbidden ? null : store.status;
  const received = store.statusReceivedAt;
  if (!raw) return { status: null, expired: false, nextMs: null };
  const elapsed = now - received;
  if (!Number.isFinite(now) || !Number.isFinite(received) || elapsed < 0)
    return { status: null, expired: true, nextMs: null };
  if(elapsed >= (FRESH_CHECK_S + 1) * 1000){
    // An accepted old alarm remains a reason for caution, not proof it is
    // still current. Keep ONLY its historical label separately. Never feed
    // old alarm, route, rule, scope or probe fields into the live verdict.
    const lastAlarm=raw.state==='BREACH'?'breach':raw.state==='LOCKDOWN'?'lockdown':
      raw.state==='SETUP'&&raw.setupReason!=='released'&&(raw.setupReason==='noAdmin'||Boolean(raw.lastFailure))?'error':null;
    return {status:null,expired:true,nextMs:null,lastAlarm};
  }
  const seconds = Math.floor(elapsed / 1000);
  let nextMs = (FRESH_CHECK_S + 1) * 1000 - elapsed;
  const age = raw.lastCheck?.agoS;
  if (Number.isFinite(age) && age >= 0) {
    const end = (Math.floor(FRESH_CHECK_S - age) + 1) * 1000 - elapsed;
    if (end > 0 && raw.checksEnabled === true) nextMs = Math.min(nextMs, end);
    return { status: seconds ? { ...raw, lastCheck: { ...raw.lastCheck, agoS: age + seconds } } : raw, expired: false, nextMs };
  }
  return { status: raw, expired: false, nextMs };
}

const FIXED = Object.freeze({ breach:'breach', lockdown:'lockdown', error:'error', paused:'paused', dry:'dry',
  released:'released', checking:'checking', recovering:'recovering', diagnosing:'checking' });

export function createMascotReading() {
  let continuity = 'none', previousPipe;
  return function read(v, observation, pipe) {
    const s = observation.status;
    if (!s || v.id === 'unknown' || pipe !== previousPipe) continuity = 'none';
    previousPipe = pipe;
    if (!s || v.id === 'unknown') return observation.expired ? 'stale' : 'unknown';
    const hasAdapter = typeof s.tunnel?.alias === 'string' && !!s.tunnel.alias.trim();
    const noAdapter = Object.hasOwn(s, 'tunnel') && s.tunnel === null;
    if (['dry','released','paused','error'].includes(v.id)) continuity='none';
    else if (hasAdapter && s.dryRun === false) continuity = 'present';
    else if (noAdapter && s.dryRun === false) continuity = ['present','lost'].includes(continuity) ? 'lost' : 'absent';
    else continuity = 'none';
    if (Object.hasOwn(FIXED, v.id)) return FIXED[v.id];
    if (v.id === 'setup' && s.setupReason === 'noTun' && noAdapter) return continuity === 'lost' ? 'lost' : 'missing';
    if (v.id === 'setup') return 'setup';
    if (v.id === 'active' || v.id === 'compat') return v.id;
    if (v.id !== 'partial' && v.id !== 'down') return 'unknown';
    if (noAdapter) return continuity === 'lost' ? 'lost' : 'missing';
    if (!hasAdapter) return 'unknown';
    if (v.id === 'down') return 'down';
    const probe = v.evidence.find(row => row.id === 'check');
    if (probe?.state === 'warn') return 'stale';
    if (probe?.state === 'bad') return 'failed';
    return 'partial';
  };
}
