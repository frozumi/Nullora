import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compatOf, sceneFor, verdict, VERDICT_IDS } from '../ui/js/verdict.js';

const policy = { bubbles: [{ id: 'claude', enabled: true, apps: [{ name: 'Claude', path: 'Claude.exe' }] }] };
const base = {
  state: 'OK',
  dryRun: false,
  checksEnabled: true,
  setupReason: null,
  tunnel: { alias: 'happ-xray', description: 'Happ Tunnel' },
  lastCheck: { ok: true, ms: 80, agoS: 4, viaTunnel: true },
  rules: { set: 'normal', filters: 20 },
};
const ask = (patch, p = policy) => verdict({ status: { ...base, ...patch }, policy: p }).id;

test('legacy counters cannot establish protection, regardless of check or provider', () => {
  assert.equal(ask({}), 'partial');
  assert.equal(ask({ lastCheck: { ok: true, ms: 80, agoS: 400, viaTunnel: true } }), 'partial');
  assert.equal(ask({ lastCheck: null }), 'partial');
  assert.equal(ask({ checksEnabled: false }), 'partial');
  assert.equal(ask({ lastCheck: { ...base.lastCheck, viaTunnel: false } }), 'partial');
  assert.equal(ask({ rules: { set: 'off', filters: 0 } }), 'partial');
  assert.equal(ask({ tunnel: null }), 'partial');
  assert.equal(ask({}, { bubbles: [] }), 'partial');
  assert.equal(ask({ dryRun: true }), 'dry');
});

test('an unconfirmed VPN never gets the plain green verdict', () => {
  assert.equal(ask({ tunnel: { alias: 'wg0', description: 'WireGuard Tunnel' } }), 'partial');
  assert.equal(compatOf('happ-xray Happ Tunnel'), 'confirmed');
  assert.equal(compatOf('sing-box'), 'likely');
  assert.equal(compatOf('WireGuard'), 'unconfirmed');
  assert.equal(compatOf(''), 'unknown');
});

test('whole PC rules do not depend on selected bubble apps', () => {
  const noApps = { bubbles: [] };
  const status = { ...base, mode: 'whole' };
  const result = verdict({ status, policy: noApps });
  assert.equal(result.id, 'partial');
  assert.equal(result.evidence[3].value.whole, true);
  assert.equal(ask({ mode: 'whole', rules: { set: 'off', filters: 0 } }, noApps), 'partial');
  assert.equal(ask({ mode: 'whole', dryRun: true }, noApps), 'dry');
});

test('a bubble waiting for its VPN server gets a partial verdict', () => {
  assert.equal(ask({ bubbleServers: { claude: false } }), 'partial');
  assert.equal(ask({ bubbleServers: { claude: true } }), 'partial');
  assert.equal(ask({ mode: 'whole', bubbleServers: { claude: false } }), 'partial');
});

test('every service state maps to a distinct, honest verdict', () => {
  assert.equal(verdict({ status: null, offline: true }).id, 'unknown');
  assert.equal(ask({ state: 'DOWN', lastCheck: { ok: false, ms: 0, agoS: 1 } }), 'down');
  assert.equal(ask({ state: 'DOWN' }), 'recovering');
  assert.equal(ask({ state: 'DOWN', checksEnabled: false }), 'down');
  assert.equal(ask({ state: 'DOWN', lastCheck: { ...base.lastCheck, viaTunnel: false } }), 'down');
  assert.equal(ask({ state: 'PAUSED' }), 'paused');
  assert.equal(ask({ state: 'PORTAL' }), 'paused');
  assert.equal(ask({ state: 'CHECKING' }), 'checking');
  assert.equal(ask({ state: 'LOCKDOWN' }), 'lockdown');
  assert.equal(ask({ state: 'BREACH' }), 'breach');
  assert.equal(ask({ state: 'SETUP', setupReason: 'rulesUnconfirmed' }), 'setup');
  assert.equal(ask({ state: 'SETUP', setupReason: 'released' }), 'released');
  assert.equal(ask({ state: 'SETUP', setupReason: 'noAdmin' }), 'error');
  assert.equal(ask({ state: 'SETUP', setupReason: 'rulesUnconfirmed', lastFailure: { text: 'x' } }), 'error');
  assert.equal(ask({ state: 'NOCTRL' }), 'unknown');
});

test('alarm tone is reserved for breach, quarantine and service errors', () => {
  const alarms = VERDICT_IDS.filter((id) => sceneFor(id).tone === 'alarm');
  assert.deepEqual(alarms.sort(), ['breach', 'error', 'lockdown']);
});

test('evidence rows are always the same four, in order', () => {
  const v = verdict({ status: base, policy });
  assert.deepEqual(v.evidence.map((r) => r.id), ['service', 'tunnel', 'check', 'rules']);
  assert.ok(v.evidence.slice(0, 3).every((r) => r.state === 'ok'));
  assert.equal(v.evidence[3].state, 'unknown');
  const dry = verdict({ status: { ...base, dryRun: true }, policy });
  assert.equal(dry.evidence[3].state, 'warn');
});

test('legacy service never attests Bubble or Whole PC coverage from counts or later-schema fields', () => {
  for (const mode of ['whole','bubble']) for (const patch of [
    {}, {busy:'rules'}, {canary:{leaked:true}}, {lastFailure:{text:'failure'}},
    {rules:{...base.rules,verified:true,coveredApps:{claude:['Claude.exe']}}},
    {lastCheck:{ok:true,viaTunnel:true}}, {lastCheck:{...base.lastCheck,agoS:-1}},
  ]) assert.equal(ask({mode,...patch}), 'partial');
  for (const agoS of [undefined,null,-1,NaN,Infinity,'0',91]) {
    const result=verdict({status:{...base,lastCheck:{...base.lastCheck,agoS}},policy});
    assert.notEqual(result.evidence[2].state,'ok');
    assert.equal(ask({state:'DOWN',lastCheck:{...base.lastCheck,agoS}}),'down');
  }
});
