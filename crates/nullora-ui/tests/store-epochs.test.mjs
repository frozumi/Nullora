import assert from 'node:assert/strict';
import { test } from 'node:test';

// Use the exact production store module and a deterministic deferred IPC double.
// No real Tauri, network, Windows service, or policy mutation.
globalThis.window = new EventTarget();
globalThis.document = new EventTarget();
globalThis.document.hidden = false;
globalThis.matchMedia = () => ({ matches: true });
globalThis.localStorage = { getItem: () => '{}', setItem: () => {} };
// Minimal DOM boundary double, enough to resolve real dialog promises and toasts.
// The tests do not emulate browser rendering or claim visual validation.
class Element extends EventTarget {
  constructor(tag='div') { super(); this.tag=tag; this.children=[]; this.isConnected=true; this.tabIndex=tag==='button'?0:-1; this.classes=new Set(); this.dataset={}; this.outerHTML="<span></span>";
    this.classList={add: s=>this.classes.add(s), contains:s=>this.classes.has(s),toggle:(n,on)=>on?this.classes.add(n):this.classes.delete(n)}; }
  append(...children) { for(const child of children){this.children.push(child);child.parent=this;} }
  get firstElementChild(){return this.children[0] || null;}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);this.isConnected=false;}
  contains(other){for(let n=other;n;n=n.parent)if(n===this)return true;return false;}
  querySelector(selector){
    if (selector==='.dlg-content') return this.dialogContent;
    if (selector==='.dialog-actions') return this.dialogActions;
    if (selector==='[role="dialog"]') return this.firstElementChild;
    if(selector==="svg"||selector===".glint")return new Element();
    return this.dialogActions?.firstElementChild || null;
  }
  querySelectorAll(){return [];}
  animate(){return {cancel(){},finished:Promise.resolve()};}
  matches(){return false;}
  hasAttribute(){return false;}
  closest(){return null;}
  getClientRects(){return [{}];}
  focus(){document.activeElement=this;}
}
globalThis.Node=Element;
globalThis.getComputedStyle=()=>({ visibility:'visible' });
const layer=new Element('layer'), toasts=new Element('toasts'), page=new Element('page');
document.activeElement=page;
document.getElementById=id=>({layer,toasts,page}[id] || null);
document.querySelectorAll=()=>[];
document.createElement=tag=>{
  if(tag!=='template')return new Element(tag);
  return {content:{firstElementChild:null},set innerHTML(html){
    let element=new Element(html.startsWith('<button')?'button':'div');
    if(html.includes('class="backdrop"')){
      const dialog=new Element(), content=new Element(), actions=new Element();
      dialog.append(content,actions);element.append(dialog);element.dialogContent=content;element.dialogActions=actions;
    }
    this.content.firstElementChild=element;
  }};
};
const originalSetTimeout=setTimeout;
globalThis.setTimeout=(fn,ms,...args)=>{
  const timer=originalSetTimeout(fn,ms,...args);
  if(ms>=5000)timer.unref?.();
  return timer;
};


const requests = [];
window.__TAURI__ = {
  window: { getCurrentWindow: () => null }, dpi: { LogicalSize: class {} },
  core: { invoke: (name, { req }) => {
    assert.equal(name, 'svc');
    return new Promise((resolve, reject) => requests.push({ req, resolve, reject, done: false }));
  } },
};
let store, refresh, loadPolicy, savePolicy, saveProfilePolicy, state, command, knownPath, fixture=0;

function take(cmd) {
  const item = requests.find(r => !r.done && r.req.cmd === cmd);
  assert.ok(item, 'missing ' + cmd + '; seen ' + requests.map(r => r.req.cmd + ':' + r.done).join(','));
  item.done = true;
  return item;
}
const status = (state, extra = {}) => ({ pipe: 'nullora', data: { state, lastLogId: 0, ...extra } });
const policy = label => ({ bubbleAction: 'freeze', bubbles: [], label });
const policyReply = value => ({ pipe: 'nullora', data: value });
const tick = () => new Promise(resolve => setImmediate(resolve));
async function waitFor(cmd) {
  for (let i=0; i<10; i++) {
    if (requests.some(r => !r.done && r.req.cmd === cmd)) return take(cmd);
    await tick();
  }
  return take(cmd);
}
async function reset() {
  assert.ok(requests.every(r => r.done), 'test left a request unresolved');
  requests.length = 0;
  ({store,refresh,loadPolicy,savePolicy,saveProfilePolicy,state,command,knownPath}=await import('../ui/js/store.js?fixture='+ ++fixture));
  Object.assign(store, { status: null, policy: null, policyPending: false, pipe: null,
    offline: false, forbidden: false, log: [], lastLogId: 0 });
}
async function resolvePolicyAfterRefresh(value) {
  // The new store may reconcile the authoritative policy after a successful save.
  await tick();
  const next = requests.find(r => !r.done && r.req.cmd === 'policyGet');
  if (next) { next.done = true; next.resolve(policyReply(value)); }
}

test('older OK cannot overwrite a newer completed DOWN in parallel refresh', async () => {
  await reset();
  const a = refresh(), old = take('status');
  const b = refresh(), recent = take('status');
  recent.resolve(status('DOWN')); await b;
  old.resolve(status('OK')); await a;
  assert.equal(state(), 'DOWN');
});

test('older access failure cannot overwrite a newer completed OK', async () => {
  await reset();
  const a = refresh(), old = take('status');
  const b = refresh(), recent = take('status');
  recent.resolve(status('OK')); await b;
  old.reject(new Error('access denied: Windows account')); await a;
  assert.equal(state(), 'OK');
  assert.equal(store.forbidden, false);
});

test('latest access denial clears protected state and fences older status and policy reads', async () => {
  await reset();
  store.policy = policy('previous');
  store.status = status('OK').data;
  store.log = [{ id: 1 }];
  store.lastLogId = 1;
  const p = loadPolicy(), pendingPolicy = take('policyGet');
  const a = refresh(), old = take('status');
  const b = refresh(), recent = take('status');
  recent.reject(new Error('access denied: Windows account')); await b;
  // Recovering older replies are not a new successful connection.
  old.resolve(status('OK')); await a;
  pendingPolicy.resolve(policyReply(policy('stale'))); await p;
  assert.equal(state(), 'NOCTRL');
  assert.equal(store.forbidden, true);
  assert.equal(store.status, null);
  assert.equal(store.policy, null);
  assert.equal(store.log.length, 0);
});

test('older policy read cannot overwrite a newer policy read', async () => {
  await reset();
  const p1 = loadPolicy(), r1 = take('policyGet');
  const p2 = loadPolicy(), r2 = take('policyGet');
  r2.resolve(policyReply(policy('latest'))); await p2;
  r1.resolve(policyReply(policy('stale'))); await p1;
  assert.equal(store.policy.label, 'latest');
});

test('a policy read started before save cannot overwrite an accepted new policy', async () => {
  await reset();
  store.policy = policy('old');
  const p = loadPolicy(), old = take('policyGet');
  const newPolicy = policy('new');
  const save = savePolicy(newPolicy, { quiet: true });
  const set = await waitFor('policySet');
  set.resolve(status('OK'));
  const check = await waitFor('status');
  check.resolve(status('OK'));
  await resolvePolicyAfterRefresh(newPolicy);
  assert.equal(await save, true);
  old.resolve(policyReply(policy('old'))); await p;
  assert.equal(store.policy.label, 'new');
});

test('command acknowledgement cannot overwrite a later DOWN observation', async () => {
  await reset();
  const cmd = command({ cmd: 'resume' }), pending = take('resume');
  const poll = refresh(), latest = take('status');
  latest.resolve(status('DOWN')); await poll;
  pending.resolve(status('OK'));
  const check = await waitFor('status');
  assert.equal(state(), 'DOWN');
  check.resolve(status('DOWN'));
  assert.ok(await cmd);
  assert.equal(state(), 'DOWN');
});

test('pending save keeps the staged snapshot; rollback reads actual policy only after idle status', async () => {
  await reset();
  const before = policy('old'), proposed = policy('staged');
  store.policy = before;
  const early = loadPolicy(), earlyReply = take('policyGet');
  const save = savePolicy(proposed, { quiet: true });
  const set = await waitFor('policySet');
  set.resolve(status('CHECKING', { busy: 'rules' }));
  const check = await waitFor('status');
  check.resolve(status('CHECKING', { busy: 'rules' }));
  assert.equal(await save, true);
  assert.equal(store.policyPending, true);
  earlyReply.resolve(policyReply(before)); await early;
  assert.equal(store.policy.label, 'staged');
  const beforeCount=requests.length;
  assert.equal((await loadPolicy()).label, 'staged');
  assert.equal(await savePolicy(policy('competing'), {quiet:true}), false);
  assert.equal(requests.length, beforeCount, 'no second read or write while pending');
  const poll = refresh(), idle = take('status');
  idle.resolve(status('OK', { busy: null }));
  const truth = await waitFor('policyGet');
  truth.resolve(policyReply(before)); await poll;
  assert.equal(store.policyPending,false);
  assert.equal(store.policy.label,'old');
});

test('access denied during in-flight policySet cannot be undone by stale successful ack', async () => {
  await reset();
  store.policy=policy('old');
  const save=savePolicy(policy('new'),{quiet:true});
  const set=await waitFor('policySet');
  const poll=refresh(), blocked=take('status');
  blocked.reject(new Error('access denied: Windows account')); await poll;
  set.resolve(status('OK'));
  assert.equal(await save,false);
  assert.equal(store.forbidden,true);
  assert.equal(store.policy,null);
  assert.equal(store.status,null);
});

test('routine failed policy read keeps last confirmed settings', async () => {
  await reset();
  store.policy=policy('known');
  const read=loadPolicy(), r=take('policyGet');
  r.reject(new Error('transport unavailable')); await read;
  assert.equal(store.policy.label,'known');
});

test('dry/native pipe switch invalidates old reads and reloads the new service policy', async () => {
  await reset();
  store.pipe='nullora';store.policy=policy('native');
  const old=loadPolicy(), oldRead=take('policyGet');
  const poll=refresh(), check=take('status');
  check.resolve({pipe:'nullora-dry',data:{state:'DOWN',lastLogId:0}});
  const fresh=await waitFor('policyGet');
  fresh.resolve({pipe:'nullora-dry',data:policy('dry')});
  await poll;
  oldRead.resolve(policyReply(policy('stale-native'))); await old;
  assert.equal(store.pipe,'nullora-dry');assert.equal(store.policy.label,'dry');
});

const reviewPolicy = (enabled=true) => ({
  mode:'bubble',bubbleAction:'freeze',bubbles:[{id:'one',name:'One',enabled,apps:[{name:'App',path:'App.exe'}]}]
});
async function openReview(next) {
  store.policy=reviewPolicy();
  const promise=savePolicy(next,{quiet:true});
  const first=await waitFor('policySet');
  assert.equal(first.req.confirm,false);
  first.reject(new Error('weakens protection, confirm needed: ProgramsUnprotected(1)'));
  for(let i=0;i<10;i++){
    const modal=layer.children.findLast(x=>x.close&&!x.classList.contains('leaving'));
    if(modal)return {promise,modal};
    await tick();
  }
  assert.fail('review dialog did not open');
}
async function recheckCurrent(value) {
  const poll=await waitFor('status');
  poll.resolve(status('OK'));
  const fresh=await waitFor('policyGet');
  fresh.resolve(policyReply(value));
}

test('cancelled backend-gated review sends no confirmed retry or policy read', async () => {
  await reset();
  const {promise,modal}=await openReview(reviewPolicy(false));
  const count=requests.length;
  modal.close(false);
  assert.equal(await promise,false);
  assert.equal(requests.length,count);
  assert.equal(store.policy.bubbles[0].enabled,true);
});

test('approved review re-reads matching baseline and retries the immutable draft exactly once', async () => {
  await reset();
  const draft=reviewPolicy(false);
  const {promise,modal}=await openReview(draft);
  // Caller mutation while dialog is open must not alter what was reviewed.
  draft.bubbles[0].enabled=true;
  modal.close(true);
  const fresh=await waitFor('policyGet');
  fresh.resolve(policyReply({bubbles:reviewPolicy().bubbles,bubbleAction:'freeze',mode:'bubble'}));
  const retry=await waitFor('policySet');
  assert.equal(retry.req.confirm,true);
  assert.equal(retry.req.policy.bubbles[0].enabled,false);
  retry.resolve(status('OK'));
  await recheckCurrent(reviewPolicy(false));
  assert.equal(await promise,true);
  assert.equal(store.policy.bubbles[0].enabled,false);
  assert.equal(requests.filter(r=>r.req.cmd==='policySet').length,2);
});

test('review baseline changed at service: abort without confirmed retry and refresh actual policy', async () => {
  await reset();
  const {promise,modal}=await openReview(reviewPolicy(false));
  modal.close(true);
  const fresh=await waitFor('policyGet');
  const changed={...reviewPolicy(),holdMs:2500};
  fresh.resolve(policyReply(changed));
  await recheckCurrent(changed);
  assert.equal(await promise,false);
  assert.equal(store.policy.holdMs,2500);
  assert.equal(requests.filter(r=>r.req.cmd==='policySet').length,1);
});

test('legacy status without revision or log fields still works', async () => {
  await reset();
  const p=refresh(), r=take('status');
  r.resolve({data:{state:'DOWN'}});await p;
  assert.equal(state(),'DOWN');
});

test('initial policyGet cannot mix a dry policy with the first native status', async () => {
  await reset();
  const read=loadPolicy(), early=take('policyGet');
  const poll=refresh(), first=take('status');
  early.resolve({pipe:'nullora-dry',data:policy('dry policy')}); await read;
  first.resolve(status('OK'));
  const actual=await waitFor('policyGet');
  actual.resolve(policyReply(policy('native policy'))); await poll;
  assert.equal(store.pipe,'nullora'); assert.equal(store.policy.label,'native policy');
});

test('a later repeated offline failure also invalidates a policy read begun while offline', async () => {
  await reset();
  store.policy=policy('previously confirmed');
  const a=refresh(), r1=take('status');
  r1.reject(new Error('offline')); await a;
  const read=loadPolicy(), pending=take('policyGet');
  const b=refresh(), r2=take('status');
  r2.reject(new Error('offline')); await b;
  pending.resolve(policyReply(policy('late while offline'))); await read;
  assert.equal(state(),'NOCTRL');
  assert.equal(store.policy.label,'previously confirmed');
});

test('legacy generic confirmation has Cancel initial focus and cancellation never retries', async () => {
  await reset();
  const baseline=reviewPolicy();
  baseline.bubbles[0].apps[0].path='unrecognized legacy selector';
  store.policy=baseline;
  const draft=structuredClone(baseline);
  draft.bubbles[0].enabled=false;
  const promise=savePolicy(draft,{quiet:true});
  const first=await waitFor('policySet');
  first.reject(new Error('weakens protection, confirm needed: ProgramsUnprotected(1)'));
  await tick();
  const modal=layer.children.findLast(x=>x.close&&!x.classList.contains('leaving'));
  assert.ok(modal);
  assert.equal(document.activeElement,modal.dialogActions.firstElementChild);
  modal.close(false);
  assert.equal(await promise,false);
  assert.equal(requests.filter(r=>r.req.cmd==='policySet').length,1);
});

test('access lost during review cancels a confirm and reloads without a second write', async () => {
  await reset();
  const {promise,modal}=await openReview(reviewPolicy(false));
  const poll=refresh(), deniedStatus=take('status');
  deniedStatus.reject(new Error('access denied: Windows account')); await poll;
  modal.close(true);
  const retryRefresh=await waitFor('status');
  retryRefresh.reject(new Error('access denied: Windows account'));
  assert.equal(await promise,false);
  assert.equal(store.forbidden,true);
  assert.equal(store.policy,null);
  assert.equal(requests.filter(r=>r.req.cmd==='policySet').length,1);
});

test('policyFresh distinguishes an authoritative read from a retained cache', async () => {
  await reset();
  assert.equal(store.policyFresh,false);
  const a=loadPolicy(), first=take('policyGet');
  first.resolve(policyReply(reviewPolicy())); await a;
  assert.equal(store.policyFresh,true);
  const b=loadPolicy(), fail=take('policyGet');
  fail.reject(new Error('no reply')); await b;
  assert.equal(store.policy.bubbles[0].enabled,true);
  assert.equal(store.policyFresh,false);
  const c=loadPolicy(), fresh=take('policyGet');
  fresh.resolve(policyReply(reviewPolicy(false))); await c;
  assert.equal(store.policyFresh,true);
});

async function imported(freshPolicy = reviewPolicy(), guard = () => true) {
  await reset();
  const baseline=reviewPolicy(), next=reviewPolicy(false);
  store.policy=structuredClone(baseline); store.pipe='nullora'; store.policyFresh=true;
  const result=saveProfilePolicy(next,{baseline,isCurrent:guard});
  const preflight=await waitFor('policyGet');
  preflight.resolve(policyReply(freshPolicy));
  return {result,baseline,next};
}

test('import stale preflight never sends policySet', async () => {
  const {result}=await imported({...reviewPolicy(),holdMs:2500});
  assert.equal(await result,'stale');
  assert.equal(requests.filter(r=>r.req.cmd==='policySet').length,0);
});

test('import guard invalid during preflight never sends policySet', async () => {
  let checked=0;
  const {result}=await imported(reviewPolicy(),()=>++checked<2);
  assert.equal(await result,'stale');
  assert.equal(requests.filter(r=>r.req.cmd==='policySet').length,0);
});

test('import success needs fresh exact post-write policy and no busy state', async () => {
  const {result,next}=await imported();
  const write=await waitFor('policySet');
  assert.equal(write.req.confirm,false);
  assert.equal(store.policyFresh,false);
  write.resolve(status('OK'));
  await recheckCurrent(next);
  assert.equal(await result,'applied');
  assert.equal(store.policyFresh,true);
});

test('import pending reply never reports success', async () => {
  const {result}=await imported();
  const write=await waitFor('policySet');
  write.resolve(status('CHECKING',{busy:'rules'}));
  const check=await waitFor('status'); check.resolve(status('CHECKING',{busy:'rules'}));
  assert.equal(await result,'pending');
  assert.equal(store.policyFresh,false);
});

test('import rollback or missing post-write policy does not report success', async () => {
  let i=await imported();
  let write=await waitFor('policySet'); write.resolve(status('OK'));
  await recheckCurrent(i.baseline);
  assert.equal(await i.result,'unknown');

  i=await imported();
  write=await waitFor('policySet'); write.resolve(status('OK'));
  const check=await waitFor('status'); check.resolve(status('OK'));
  const post=await waitFor('policyGet'); post.reject(new Error('not available'));
  assert.equal(await i.result,'unknown');
  assert.equal(store.policyFresh,false);
});

test('import backend gate remains authoritative and cancellation does not retry', async () => {
  const {result}=await imported();
  const req=await waitFor('policySet');
  assert.equal(req.req.confirm,false);
  req.reject(new Error('weakens protection, confirm needed: ProgramsUnprotected(1)'));
  await tick();
  const modal=layer.children.findLast(x=>x.close&&!x.classList.contains('leaving'));
  assert.ok(modal);
  modal.close(false);
  assert.equal(await result,'notApplied');
  assert.equal(requests.filter(r=>r.req.cmd==='policySet').length,1);
});


function selectedRepair() {
  const baseline=reviewPolicy(), next=structuredClone(baseline);
  next.bubbles[0].apps[0].path='C:\\Fixture\\Replacement.exe';
  store.policy=structuredClone(baseline);store.pipe='nullora';store.policyFresh=true;
  return {baseline,next};
}

test('selected repair must recheck the candidate before its first policy write', async () => {
  await reset();const {baseline,next}=selectedRepair();let checks=0;
  const result=saveProfilePolicy(next,{baseline,isCurrent:()=>true,verifyCandidate:async()=>{checks++;return false;}});
  await tick();assert.equal(checks,1);
  assert.equal(await result,'candidateChanged');assert.equal(requests.length,0);
  assert.deepEqual(store.policy,baseline);
});

test('selected repair verifies again after service confirmation, before any confirmed write', async () => {
  await reset();const {baseline,next}=selectedRepair();let checks=0;
  const result=saveProfilePolicy(next,{baseline,isCurrent:()=>true,verifyCandidate:async()=>++checks===1});
  const firstRead=await waitFor('policyGet');firstRead.resolve(policyReply(baseline));
  const initial=await waitFor('policySet');assert.equal(initial.req.confirm,false);
  initial.reject(new Error('weakens protection, confirm needed: ProgramsUnprotected(1)'));
  await tick();const modal=layer.children.findLast(x=>x.close&&!x.classList.contains('leaving'));assert.ok(modal);
  modal.close(true);await tick();assert.equal(checks,2);
  assert.equal(await result,'candidateChanged');assert.equal(requests.filter(r=>r.req.cmd==='policySet').length,1);
  assert.deepEqual(store.policy,baseline);
});

test('candidate recheck cannot revive a disposed or changed selection', async () => {
  await reset();const {baseline,next}=selectedRepair();let current=true,complete;
  const result=saveProfilePolicy(next,{baseline,isCurrent:()=>current,verifyCandidate:()=>new Promise(resolve=>{complete=resolve;})});
  await tick();assert.equal(typeof complete,'function');current=false;complete(true);
  assert.equal(await result,'stale');assert.equal(requests.length,0);assert.deepEqual(store.policy,baseline);
});

test('verified repair only retries after a second candidate check and fresh baseline', async () => {
  await reset();const {baseline,next}=selectedRepair();let checks=0;
  const result=saveProfilePolicy(next,{baseline,isCurrent:()=>true,verifyCandidate:async()=>{checks++;return true;}});
  (await waitFor('policyGet')).resolve(policyReply(baseline));
  const initial=await waitFor('policySet');initial.reject(new Error('weakens protection, confirm needed: ProgramsUnprotected(1)'));
  await tick();const modal=layer.children.findLast(x=>x.close&&!x.classList.contains('leaving'));assert.ok(modal);modal.close(true);
  const reRead=await waitFor('policyGet');assert.equal(checks,2);reRead.resolve(policyReply(baseline));
  const confirmed=await waitFor('policySet');assert.equal(confirmed.req.confirm,true);assert.deepEqual(confirmed.req.policy,next);
  confirmed.resolve(status('OK'));await recheckCurrent(next);assert.equal(await result,'applied');
});

test('candidate preflight exception is an unconfirmed outcome, not a raw error', async () => {
  await reset();const {baseline,next}=selectedRepair();
  const result=saveProfilePolicy(next,{baseline,isCurrent:()=>true,verifyCandidate:async()=>{throw new Error('private path');}});
  assert.equal(await result,'candidateChanged');assert.equal(requests.length,0);
});


test('visual path hint is order independent when a broad name has multiple observed exact paths', async () => {
  await reset();const a=String.raw`C:\Fixture\A\Same.exe`, b=String.raw`D:\Fixture\B\Same.exe`;
  store.status={bubble:{processes:[{path:a},{path:b}]},rules:{paths:[b]}};
  assert.equal(knownPath('Same.exe'),null);
  store.status.bubble.processes.reverse();assert.equal(knownPath('Same.exe'),null);
  store.status={bubble:{processes:[{path:a}]},rules:{paths:[a.toUpperCase()]}};
  assert.equal(knownPath('same.exe'),a);
  assert.equal(knownPath(b),b);
  assert.equal(knownPath(String.raw`\\server\Share\App.exe`),null);
  assert.equal(knownPath(String.raw`%TEMP%\App.exe`),null);
});
