import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isProtected, verdict, wholeCoverageKey} from '../ui/js/verdict.js';

test('Whole PC needs explicitly live mode, enabled checks, a named adapter and a current policy snapshot', () => {
  const policy = {mode:'whole',bubbles:[]};
  const status = {mode:'whole',state:'OK',busy:null,dryRun:false,checksEnabled:true,
    lastCheck:{ok:true,viaTunnel:true,agoS:1},tunnel:{alias:'Happ'},
    rules:{set:'normal',verified:true,filters:3}};
  const snapshot={status,policy,policyFresh:true};
  assert.equal(verdict(snapshot).id,'active');
  assert.equal(verdict({...snapshot,status:{...status,tunnel:{alias:'wg0'}}}).id,'compat');
  for(const patch of [{policyFresh:undefined},{policyFresh:'true'},{policy:{mode:'whole'}},
    {policy:{mode:'whole',bubbles:{}}}, ...[
      {dryRun:undefined},{dryRun:null},{dryRun:'false'},{checksEnabled:undefined},{checksEnabled:'true'},
      {tunnel:{}},{tunnel:{alias:'   '}},{tunnel:{alias:7}},{tunnel:'happ'},
      {lastCheck:{ok:true,viaTunnel:true}},{lastCheck:{ok:true,viaTunnel:true,agoS:91}},
    ].map(delta=>({status:{...status,...delta}}))]){
    const v=verdict({...snapshot,...patch});assert.equal(isProtected(v),false, JSON.stringify(patch));
    assert.equal(v.id,'partial');
  }
});

test('Whole PC render dependency invalidates across expiry, disabled checks, adapter loss, and restoration', () => {
  const status = {mode:'whole',state:'OK',busy:null,dryRun:false,checksEnabled:true,
    lastCheck:{ok:true,viaTunnel:true,agoS:1},tunnel:{alias:'Happ'},
    rules:{set:'normal',verified:true,filters:3}};
  const snapshot={status,policy:{mode:'whole',bubbles:[]},policyFresh:true};
  const fresh=wholeCoverageKey(snapshot);
  assert.equal(fresh,'active');
  for (const expired of [{lastCheck:{...status.lastCheck,agoS:91}},{checksEnabled:false},{tunnel:null}]) {
    const old={...status};Object.assign(status,expired);
    const invalid=wholeCoverageKey(snapshot);
    assert.equal(invalid,'partial');
    assert.notEqual(invalid,fresh);
    Object.assign(status,old);
    assert.equal(wholeCoverageKey(snapshot),fresh);
  }
  assert.equal(wholeCoverageKey({...snapshot,status:{...status,mode:'bubble'}}),null);
});
