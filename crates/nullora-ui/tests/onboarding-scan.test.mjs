import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createOnboardingScan, normalizeScanReply, vpnScanStatus } from '../ui/js/onboarding-scan.js';

const sample = (name = 'Fixture VPΝ') => ({
  windows: {product:'Windows fixture', version:null, build:26100}, processCount:12,
  dryRun:true, adapters:[{alias:'vpn',description:'fixture',tunnel:true,virtual_switch:false}],
  vpn:name ? [{name,compat:'confirmed'}] : [],
  findings:[{id:'serviceDry',level:'info',detail:null}],
});
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((ok, no) => {resolve=ok; reject=no;});
  return {promise,resolve,reject};
};

test('a fulfilled empty result differs from error, loading and untouched state', () => {
  assert.equal(normalizeScanReply(sample(null)).status,'empty');
  assert.equal(vpnScanStatus(normalizeScanReply(sample(null))).status,'none');
  assert.equal(vpnScanStatus(normalizeScanReply(sample())).status,'confirmed');
  for(const status of ['idle','loading']) assert.equal(vpnScanStatus({status}).status,'unknown');
  assert.equal(vpnScanStatus({status:'error'}).status,'error');
  for(const value of [null,undefined,[],{}, {vpn:[]}, {...sample(),error:''},
    {...sample(),vpn:[null]}, {...sample(),vpn:[{name:'bad',compat:'bad'}]},
    {...sample(),adapters:[{tunnel:true}]}, {...sample(),findings:[{id:'x',level:'wrong'}]},
    {...sample(),processCount:-1}]) {
    const s=normalizeScanReply(value);
    assert.deepEqual(s,{status:'error',data:null});
    assert.equal(vpnScanStatus(s).status,'error');
  }
});

test('retry clears older data, successful check wins an old delayed error', async () => {
  const calls = [deferred(),deferred()];
  let i=0;
  const scan=createOnboardingScan({check:()=>calls[i++].promise,timeoutMs:1000});
  const states=[];
  const old=scan.run(s=>states.push(s.status));
  await Promise.resolve();
  scan.abandon();
  assert.equal(scan.get().status,'idle');
  const fresh=scan.run(s=>states.push(s.status));
  await Promise.resolve();
  calls[1].resolve(sample('Newest'));
  assert.equal(await fresh,true);
  calls[0].reject(new Error('old'));
  assert.equal(await old,false);
  assert.equal(scan.get().data.vpn[0].name,'Newest');
  assert.deepEqual(states,['loading','loading','success']);
});

test('timeout enables a fresh attempt and the tardy response is ignored', async () => {
  const delayed=deferred();
  let i=0;
  const scan=createOnboardingScan({check:()=>i++===0?delayed.promise:sample(),timeoutMs:8});
  const states=[];
  assert.equal(await scan.run(s=>states.push(s.status)),true);
  assert.equal(scan.get().status,'error');
  assert.equal(await scan.run(s=>states.push(s.status)),true);
  delayed.resolve(sample('Too late'));
  await Promise.resolve();
  assert.equal(scan.get().status,'success');
  assert.deepEqual(states,['loading','error','loading','success']);
});

test('skipping/closing a pending scan preserves no fabricated result', async () => {
  const delayed=deferred();
  const scan=createOnboardingScan({check:()=>delayed.promise,timeoutMs:1000});
  const states=[];
  const pending=scan.run(s=>states.push(s.status));
  scan.abandon();
  delayed.resolve(sample());
  assert.equal(await pending,false);
  assert.deepEqual(scan.get(),{status:'idle',data:null});
  assert.deepEqual(states,['loading']);
});

test('native error reply and thrown error have identical safe state; retry can become truly empty', async () => {
  let call=0;
  const scan=createOnboardingScan({check:()=> {
    call++;
    if(call===1) return {error:'private path'};
    if(call===2) throw new Error('private path');
    return sample(null);
  }});
  await scan.run();
  assert.deepEqual(scan.get(),{status:'error',data:null});
  await scan.run();
  assert.deepEqual(scan.get(),{status:'error',data:null});
  await scan.run();
  assert.equal(scan.get().status,'empty');
  assert.equal(vpnScanStatus(scan.get()).status,'none');
});
test('a same-turn departure before the request starts does not invoke the scanner', async () => {
  let checks=0;
  const scan=createOnboardingScan({check:()=>{checks++;return sample();}});
  const pending=scan.run();
  scan.abandon();
  assert.equal(await pending,false);
  assert.equal(checks,0);
  assert.equal(scan.get().status,'idle');
});
