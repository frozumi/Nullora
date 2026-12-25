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
let store, refresh, loadPolicy, savePolicy, state, command, fixture=0;

function take(cmd) {
  const item = requests.find(r => !r.done && r.req.cmd === cmd);
  assert.ok(item, 'missing ' + cmd + '; seen ' + requests.map(r => r.req.cmd + ':' + r.done).join(','));
  item.done = true;
  return item;
}
const status = (state, extra = {}) => ({ pipe: 'nullora', data: { state, lastLogId: 0, ...extra } });
const policy = label => ({ mode:'whole', bubbleAction: 'freeze', bubbles: [], label });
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
  ({store,refresh,loadPolicy,savePolicy,state,command}=await import('../ui/js/store.js?fixture='+ ++fixture));
  Object.assign(store, { status: null, policy: null, policyPending: false, pipe: null,
    offline: false, forbidden: false, log: [], lastLogId: 0 });
}

const live = (extra={})=>status('OK',{mode:'whole',busy:null,...extra});
async function seed(p=policy('old')) {
  const request=refresh();take('status').resolve(live());
  (await waitFor('policyGet')).resolve(policyReply(p));await request;
  assert.equal(store.policyFresh,true);
}
test('busy/status changes fence an older in-flight policy read',async()=>{
  await reset();await seed();
  const reading=loadPolicy(), old=take('policyGet');
  const busy=refresh();take('status').resolve(live({busy:'rules'}));await busy;
  assert.equal(store.policyFresh,false);
  old.resolve(policyReply(policy('stale')));await reading;
  assert.equal(store.policy.label,'old');assert.equal(store.policyFresh,false);
  const idle=refresh();take('status').resolve(live());
  (await waitFor('policyGet')).resolve(policyReply(policy('fresh')));await idle;
  assert.equal(store.policyFresh,true);assert.equal(store.policy.label,'fresh');
});
test('policy failure and incompatible pipe cannot authorize cached policy', async()=>{
  await reset();await seed();
  const x=loadPolicy();take('policyGet').reject(new Error('down'));await x;
  assert.equal(store.policyFresh,false);
  const read=refresh();take('status').resolve({...live(),pipe:'nullora-dry'});
  (await waitFor('policyGet')).resolve(policyReply(policy('wrong pipe')));await read;
  assert.equal(store.policyFresh,false);
  const recover=refresh();take('status').resolve({...live(),pipe:'nullora-dry'});
  (await waitFor('policyGet')).resolve({pipe:'nullora-dry',data:policy('new')});await recover;
  assert.equal(store.policyFresh,true);assert.equal(store.policy.label,'new');
});
test('older status cannot resurrect a connection after newer failed read',async()=>{
  await reset();await seed();
  const old=refresh(), first=take('status');
  const recent=refresh();take('status').reject(new Error('offline'));await recent;
  first.resolve(live());await old;
  assert.equal(store.offline,true);assert.equal(store.policyFresh,false);
});
test('pending candidate remains unconfirmed until authoritative idle reconciliation',async()=>{
  await reset();await seed();
  const save=savePolicy(policy('candidate'));
  assert.equal(store.policyFresh,false);
  (await waitFor('policySet')).resolve(live({busy:'rules'}));
  (await waitFor('status')).resolve(live({busy:'rules'}));await save;
  assert.equal(store.policyPending,true);assert.equal(store.policyFresh,false);
  const idle=refresh();take('status').resolve(live());
  (await waitFor('policyGet')).resolve(policyReply(policy('rolled back')));await idle;
  assert.equal(store.policyPending,false);assert.equal(store.policyFresh,true);assert.equal(store.policy.label,'rolled back');
});
