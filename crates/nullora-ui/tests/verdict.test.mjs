import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compatOf, sceneFor, verdict, VERDICT_IDS } from '../ui/js/verdict.js';

const policy = { mode: 'bubble', bubbles: [{ id: 'claude', enabled: true, apps: [{ name: 'Claude', path: 'Claude.exe' }] }] };
const base = {
  state: 'OK',
  busy: null,
  dryRun: false,
  checksEnabled: true,
  mode: 'bubble',
  bubble: { processes: [], coveredProcesses: [] },
  setupReason: null,
  tunnel: { alias: 'happ-xray', description: 'Happ Tunnel' },
  lastCheck: { ok: true, ms: 80, agoS: 4, viaTunnel: true },
  rules: { set: 'normal', filters: 20, verified: true, reservedApps: {claude: []}, coveredApps: { claude: ['Claude.exe'] } },
};
const ask = (patch, p = policy) => verdict({policyFresh:true,  status: { ...base, ...patch }, policy: p }).id;

test('active only when service, tunnel, fresh check and applied rules are all confirmed', () => {
  assert.equal(ask({}), 'active');
  assert.equal(ask({ lastCheck: { ok: true, ms: 80, agoS: 400, viaTunnel: true } }), 'partial');
  assert.equal(ask({ lastCheck: null }), 'partial');
  assert.equal(ask({ checksEnabled: false }), 'partial');
  assert.equal(ask({ lastCheck: { ...base.lastCheck, viaTunnel: false } }), 'partial');
  assert.equal(ask({ lastCheck: { ...base.lastCheck, agoS: null } }), 'partial');
  assert.equal(ask({ rules: { set: 'off', filters: 0 } }), 'partial');
  assert.equal(ask({ rules: { ...base.rules, verified: null } }), 'partial');
  assert.equal(ask({ rules: { ...base.rules, verified: false } }), 'partial');
  assert.equal(ask({ rules: { ...base.rules, coveredApps: {} } }), 'partial');
  assert.equal(ask({ tunnel: null }), 'partial');
  assert.equal(ask({}, { bubbles: [] }), 'partial');
  assert.equal(ask({ dryRun: true }), 'dry');
});

test('an unconfirmed VPN never gets the plain green verdict', () => {
  assert.equal(ask({ tunnel: { alias: 'wg0', description: 'WireGuard Tunnel' } }), 'compat');
  assert.equal(compatOf('happ-xray Happ Tunnel'), 'confirmed');
  assert.equal(compatOf('sing-box'), 'likely');
  assert.equal(compatOf('WireGuard'), 'unconfirmed');
  assert.equal(compatOf(''), 'unknown');
  assert.equal(compatOf('  '), 'unknown');
  assert.equal(compatOf('Happy Ethernet'), 'unconfirmed');
});

test('whole PC rules do not depend on selected bubble apps', () => {
  const noApps = { mode: 'whole', bubbles: [] };
  const status = { ...base, mode: 'whole' };
  const result = verdict({policyFresh:true,  status, policy: noApps });
  assert.equal(result.id, 'active');
  assert.equal(result.evidence[3].value.whole, true);
  assert.equal(ask({ mode: 'whole', rules: { set: 'off', filters: 0 } }, noApps), 'partial');
  assert.equal(ask({ mode: 'whole', dryRun: true }, noApps), 'dry');
});

test('a bubble waiting for its VPN server gets a partial verdict', () => {
  assert.equal(ask({ bubbleServers: { claude: false } }), 'partial');
  assert.equal(ask({ bubbleServers: { claude: true } }), 'active');
  assert.equal(ask({ mode: 'whole', bubbleServers: { claude: false } }, { ...policy, mode: 'whole' }), 'active');
});

test('a configured application without confirmed coverage identifies the rules problem', () => {
  const result = verdict({policyFresh:true,  status: { ...base, rules: { ...base.rules, coveredApps: {} } }, policy });
  assert.equal(result.id, 'partial');
  assert.deepEqual(result.problems, ['rules']);
});

test('every service state maps to a distinct, honest verdict', () => {
  assert.equal(verdict({policyFresh:true,  status: null, offline: true }).id, 'unknown');
  assert.equal(ask({ state: 'DOWN', lastCheck: { ok: false, ms: 0, agoS: 1 } }), 'down');
  assert.equal(ask({ state: 'DOWN' }), 'recovering');
  assert.equal(ask({ state: 'DOWN', checksEnabled: false }), 'down');
  assert.equal(ask({ state: 'DOWN', lastCheck: { ...base.lastCheck, agoS: 400 } }), 'down');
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
  const v = verdict({policyFresh:true,  status: base, policy });
  assert.deepEqual(v.evidence.map((r) => r.id), ['service', 'tunnel', 'check', 'rules']);
  assert.ok(v.evidence.every((r) => r.state === 'ok'));
  const dry = verdict({policyFresh:true,  status: { ...base, dryRun: true }, policy });
  assert.equal(dry.evidence[3].state, 'warn');
});

test('normal protection needs intact, normal rules and coverage of observed running helpers', () => {
  for (const patch of [
    { canary: { leaked: true } },
    { bubble: null },
    { rules: { ...base.rules, set: 'portal' } },
    { rules: { ...base.rules, set: 'lockdown' } },
    { rules: { ...base.rules, set: 'unknown' } },
    { bubble: { processes: [{ pid: 7, bubble: 'claude' }], coveredProcesses: [] } },
    { bubble: { processes: [{ pid: 7, bubble: 'claude' }] } },
  ]) assert.equal(ask(patch), 'partial', JSON.stringify(patch));
  assert.equal(ask({bubble:{processes:[{pid:7,bubble:'claude'}],coveredProcesses:[7]}}), 'active');
});

test('pending settings and stale scope never confirm the target', () => {
  const bubble = { ...policy, mode: 'bubble' };
  const whole = { ...policy, mode: 'whole' };
  const wholeStatus = {...base, mode: 'whole'};
  for (const input of [
    {status: base, policy: bubble, policyPending: true},
    {status: {...base, busy: true}, policy: bubble},
    {status: base, policy: whole},
    {status: wholeStatus, policy: bubble},
    {status: wholeStatus, policy: whole, policyPending:true},
    {status: {...base, mode: null}, policy: bubble},
    {status: {...base, mode: 'unknown'}, policy: bubble},
    {status: wholeStatus, policy: null},
    {status: base, policy: {bubbles:policy.bubbles}},
  ]) {
    const v = verdict({policyFresh:true,...input});
    assert.equal(v.id, 'partial', JSON.stringify(input));
    assert.notEqual(v.evidence.find(row => row.id==='rules').state, 'ok');
  }
  assert.equal(verdict({policyFresh:true, status:base,policy:bubble}).id,'active');
  assert.equal(verdict({policyFresh:true, status:wholeStatus,policy:whole}).id,'active');
  assert.equal(verdict({policyFresh:true, status:{...base,state:'BREACH'},policy:whole,policyPending:true}).id,'breach');
  assert.equal(verdict({policyFresh:true, status:{...base,state:'LOCKDOWN'},policy:whole,policyPending:true}).id,'lockdown');
  assert.equal(verdict({policyFresh:true, status:{...base,dryRun:true},policy:whole,policyPending:true}).id,'dry');
});
test('busy wire strings, stale reads and malformed coverage cannot turn the dashboard green', () => {
  const snapshot={status:base, policy, policyFresh:true};
  for (const extra of [{policyFresh:false},{policyFresh:undefined},{forbidden:true}])
    assert.notEqual(verdict({...snapshot,...extra}).id,'active');
  for (const patch of [
    {busy:'rules'},{busy:undefined},{busy:''},{checksEnabled:undefined},{tunnel:{}},
    {rules:{...base.rules,coveredApps:{claude:'prefix-Claude.exe.exe'}}},
    {rules:{...base.rules,reservedApps:{claude:'Claude.exe'}}},
    {rules:{...base.rules,reservedApps:{}}}, {rules:{...base.rules,reservedApps:{claude:['Claude.exe']}}},
    {rules:{...base.rules,coveredApps:{claude:['Claude.exe'],unknown:[]}}},
    {bubble:{processes:'not a list',coveredProcesses:[]}}, {bubble:{processes:[null],coveredProcesses:[]}},
    {bubble:{processes:[],coveredProcesses:'7'}}, {bubble:{processes:[],coveredProcesses:[17]}},
  ]) assert.equal(verdict({...snapshot,status:{...base,...patch}}).id,'partial',JSON.stringify(patch));
  assert.equal(verdict(snapshot).id,'active');
  assert.equal(verdict({...snapshot,status:{...base,state:'BREACH',busy:'rules'}}).id,'breach');
});
