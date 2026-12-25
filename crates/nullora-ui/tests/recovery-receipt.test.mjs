import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recoveryReceipts,reviewedOutage} from '../ui/js/recovery-receipt.js';
test('recovery submits only reviewed exact path, scope and row revision',()=>{
  const a={name:'Fixture',path:'A.exe',canReopen:true,revision:'r1'};
  assert.deepEqual(reviewedOutage(a,'2'),{path:'A.exe',revision:'r1',scope:'2'});
  for(const bad of [{...a,canReopen:false},{...a,revision:null},{...a,path:''}])assert.equal(reviewedOutage(bad,'2'),null);
  assert.equal(reviewedOutage(a,null),null);
});
test('requested, already running, skipped and failed remain distinct; lost ack is not a failed launch',()=>{
 const o=['requested','alreadyRunning','skipped','launchFailed'];
 const r=recoveryReceipts({results:o.map((outcome,i)=>({outcome,acknowledged:[false,true,null,null][i]}))},4);
 assert.deepEqual(r.map(v=>v.outcome),o);assert.deepEqual(r.map(v=>v.unconfirmed),[true,false,false,false]);
});
test('lost, malformed, mis-sized and partial replies never become successes',()=>{
 for(const reply of [null,{results:[]},{results:[{outcome:'requested'}]},{results:[{outcome:'skipped',acknowledged:true}]}])
   assert.deepEqual(recoveryReceipts(reply,1),[{outcome:'unknown',unconfirmed:false}]);
});
