import {test} from 'node:test';
import assert from 'node:assert/strict';
import {coverageRenderState, isProtected, verdict} from '../ui/js/verdict.js';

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

test('card render key changes exactly when Whole PC protection loses or restores evidence',()=>{
  const status={state:'OK',mode:'whole',busy:null,dryRun:false,checksEnabled:true,tunnel:{alias:'Happ'},
    lastCheck:{ok:true,viaTunnel:true,agoS:1},rules:{set:'normal',verified:true,filters:4}};
  const snapshot={status,policyFresh:true,policy:{mode:'whole',bubbles:[]}};
  const change=delta=>({...snapshot,status:{...status,...delta}});
  const key=snap=>JSON.stringify(coverageRenderState(snap));
  const original=key(snapshot);
  assert.equal(key(change({lastCheck:{...status.lastCheck,agoS:2}})),original);
  for(const changed of [
    change({lastCheck:{...status.lastCheck,agoS:91}}),
    change({lastCheck:{...status.lastCheck,ok:false}}),
    change({checksEnabled:false}), change({tunnel:null})
  ]){
    assert.equal(isProtected(verdict(changed)),false);
    assert.notEqual(key(changed),original);
    assert.notEqual(key(snapshot),key(changed));
  }
});
