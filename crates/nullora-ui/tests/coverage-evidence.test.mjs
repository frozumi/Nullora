import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverageReport, exactCoverageContext, exactPathEvidence, resolveCoverageTarget } from '../ui/js/coverage-evidence.js';
import { verdict } from '../ui/js/verdict.js';

const A='C:\\Fixture\\A\\Same.exe', B='C:\\Fixture\\B\\Same.exe';
const peer={proto:'tcp',address:'203.0.113.1',port:443,programPath:'C:\\Fixture\\VPN.exe'};
const policy={mode:'bubble',bubbles:[
  {id:'a',name:'A',enabled:true,apps:[{name:'Same',path:A}]},
  {id:'b',name:'B',enabled:true,apps:[{name:'Same',path:B}]},
]};
const status={state:'OK',mode:'bubble',dryRun:false,busy:null,checksEnabled:true,
  tunnel:{alias:'happ-xray'},lastCheck:{ok:true,viaTunnel:true,agoS:2},
  rules:{set:'normal',filters:42,verified:true,coveredApps:{a:[A],b:[]},reservedApps:{a:[],b:[]}},
  bubble:{processes:[],coveredProcesses:[]},bubbleServers:{},canary:{leaked:false}};
const input={policy,status,policyFresh:true,policyPending:false,offline:false,forbidden:false};
const report=(patch={},p={})=>coverageReport({...input,...p,status:{...status,...patch}});
const target=(patch={},p={})=>report(patch,p).target;

test('exact configured-path target; same basename stays independent',()=>{
  const r=report();assert.equal(r.target.kind,'app');assert.equal(r.target.reason,'app');assert.equal(r.target.bubbleId,'b');assert.equal(r.target.appPath,B);
  assert.equal(resolveCoverageTarget(input,{kind:'app',reason:'app',bubbleId:'b',appPath:A}),null);
  assert.equal(resolveCoverageTarget(input,r.target).appPath,B);
});
test('missing or invalid map/key is unknown, not an exact uncovered app',()=>{
  for(const coveredApps of [undefined,null,{}, {a:[A]}, {a:[A],b:null}, {a:[A],b:'anything'}, {a:[A],b:[null]}]) {
    const r=report({rules:{...status.rules,coveredApps}});assert.equal(r.target,null);assert.equal(r.incomplete,true);
  }
  // A raw selector not present in the current group indicates contradictory
  // policy evidence, not proof that the configured selector was left uncovered.
  const stale=report({rules:{...status.rules,coveredApps:{a:[A],b:['Same.exe']}}});
  assert.equal(stale.target,null);assert.equal(stale.incomplete,true);
  const withBoth={...policy,bubbles:[policy.bubbles[0],{...policy.bubbles[1],apps:[{name:'Same',path:A},policy.bubbles[1].apps[0]]}]};
  assert.equal(target({rules:{...status.rules,coveredApps:{a:[A],b:[A]}}},{policy:withBoth}).appPath,B);
});
test('reserved exact path and pinned false peer use different evidence/targets',()=>{
  const reserved=target({rules:{...status.rules,reservedApps:{a:[A],b:[]},coveredApps:{a:[],b:[]}}});
  assert.equal(reserved.reason,'reserved');assert.equal(reserved.appPath,A);assert.equal(reserved.bubbleId,'a');
  const p={...policy,bubbles:[policy.bubbles[0],{...policy.bubbles[1],vpnServer:peer}]};
  const waiting=target({bubbleServers:{b:false}},{policy:p});assert.deepEqual([waiting.kind,waiting.reason,waiting.bubbleId],['peer','waiting','b']);assert.equal(waiting.appPath,undefined);
  assert.equal(target({bubbleServers:{b:false}},{policy:{...policy,bubbles:[policy.bubbles[0],{...policy.bubbles[1],apps:[]}]}}),null);
  assert.equal(target({bubbleServers:{}},{policy:p}),null);
});
test('missing helper PID rule targets only its bubble process summary, never basename guess',()=>{
  const live={...status.rules,coveredApps:{a:[A],b:[B]}};
  const r=report({rules:live,bubble:{processes:[{pid:8,bubble:'a',name:'Same.exe',path:B}],coveredProcesses:[]}});
  assert.deepEqual([r.target.kind,r.target.reason,r.target.bubbleId],['process','process','a']);assert.equal(r.target.appPath,undefined);
  for (const bubble of [null,{processes:[{pid:8,bubble:'a'}]},{processes:[{pid:8,bubble:'a'}],coveredProcesses:[null]},{processes:[{bubble:'a'}],coveredProcesses:[]}]) {
    const incomplete=report({rules:live,bubble});assert.equal(incomplete.target,null);assert.equal(incomplete.incomplete,true);
  }
});
test('global uncertainty, stale mode, checks, rules or policy NEVER targets a named item',()=>{
  for (const patch of [{state:'BREACH'},{state:'LOCKDOWN'},{state:'DOWN'},{state:'CHECKING'},{dryRun:true},{dryRun:undefined},{mode:'whole'},{busy:'policy'},{busy:true},{lastFailure:{text:'failure'}},{canary:{leaked:true}},{tunnel:null},{checksEnabled:false},{lastCheck:{...status.lastCheck,agoS:91}},{lastCheck:{...status.lastCheck,agoS:null}},{lastCheck:{...status.lastCheck,viaTunnel:false}},{rules:{...status.rules,verified:false}},{rules:{...status.rules,set:'off'}}]) assert.equal(target(patch),null,JSON.stringify(patch));
  for(const patch of [{offline:true},{forbidden:true},{policyPending:true},{policyFresh:false},{policyFresh:undefined},{policy:null},{policy:{...policy,mode:'whole'}}]) assert.equal(target({},patch),null,JSON.stringify(patch));
});
test('revalidate requested target against fresh snapshot; renamed label updates, resolved/removal generic',()=>{
  const old=target();
  const renamed={...policy,bubbles:[policy.bubbles[0],{...policy.bubbles[1],name:'New bubble'}]};
  assert.equal(resolveCoverageTarget({...input,policy:renamed},old).bubbleName,'New bubble');
  assert.equal(resolveCoverageTarget({...input,policyPending:true},old),null);
  assert.equal(resolveCoverageTarget({...input,status:{...status,rules:{...status.rules,coveredApps:{a:[A],b:[B]}}}},old),null);
  assert.equal(resolveCoverageTarget({...input,policy:{...policy,bubbles:[policy.bubbles[0]]}},old),null);
});

test('verdict retains global priority, unknown or stale evidence is not green and cannot name target',()=>{
  assert.equal(verdict(input).coverageTarget.appPath,B);
  for(const p of [{policyFresh:false},{status:{...status,busy:'policy'}},{status:{...status,rules:{...status.rules,coveredApps:{a:[A]}}}}]) {
    const v=verdict({...input,...p});assert.equal(v.id,'partial');assert.equal(v.coverageTarget,null);
  }
  const alarm=verdict({...input,status:{...status,state:'BREACH'}});assert.equal(alarm.id,'breach');assert.equal(alarm.coverageTarget,null);
});

test('contradictory selector sets suppress exact routes and positive verdict',()=>{
  for(const rules of [
    {...status.rules,coveredApps:{a:[A],b:[B],removed:[]}},
    {...status.rules,coveredApps:{a:[A],b:[B,'Unknown.exe']}},
    {...status.rules,reservedApps:{a:[A],b:[]},coveredApps:{a:[A],b:[B]}},
    {...status.rules,reservedApps:{a:[],b:['Unknown.exe']},coveredApps:{a:[A],b:[B]}},
  ]) {
    const s={...status,rules};assert.equal(coverageReport({...input,status:s}).target,null);
    assert.equal(coverageReport({...input,status:s}).incomplete,true);assert.equal(verdict({...input,status:s}).id,'partial');
  }
});

test('reservation evidence is complete or bubble protection remains unconfirmed',()=>{
  const rules={...status.rules,coveredApps:{a:[A],b:[B]},reservedApps:{a:[],b:[]}};
  const snap=reservedApps=>({...input,status:{...status,rules:{...rules,reservedApps}}});
  assert.equal(verdict(snap(rules.reservedApps)).id,'active');
  assert.equal(exactPathEvidence(rules,'a',A),'covered');
  for(const reserved of [undefined,null,[],{}, {b:[]}, {a:null,b:[]}, {a:'invalid',b:[]},
    {a:[null],b:[]}, {a:[' '],b:[]}, {a:[15],b:[]}, {a:[],b:[],foreign:'invalid'}]){
    const fixture=snap(reserved), r=coverageReport(fixture);
    assert.equal(verdict(fixture).id,'partial');
    assert.equal(exactCoverageContext(fixture),false);
    assert.equal(r.incomplete,true);
    assert.deepEqual(r.targets,[]);
  }
  for(const bucket of [undefined,null,15,{},'invalid',['']])
    assert.equal(exactPathEvidence({...rules,reservedApps:{a:bucket,b:[]}},'a',A),'unknown');
  const disabled={...input.policy,bubbles:[...input.policy.bubbles,{id:'off',enabled:false,apps:[]}]};
  assert.equal(verdict({...snap({...rules.reservedApps,off:[]}),policy:disabled}).id,'active');
  assert.equal(verdict({...snap(rules.reservedApps),policy:disabled}).id,'partial');
});
