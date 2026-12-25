// No mocks, Tauri command calls, worker execution, or license acceptance.
import {readFile, readdir} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const [version, profile] = process.argv.slice(2);
assert(process.env.GITHUB_ACTIONS === 'true' && process.env.RUNNER_ENVIRONMENT === 'github-hosted');
const delay = ms => new Promise(r => setTimeout(r, ms));
const deadline = setTimeout(()=>{console.error('Native WebView2 entry timed out');process.exit(1);}, 110000);
async function endpoint() {
  // WebView2 may place DevToolsActivePort in the profile root or the EBWebView child.
  for (const sub of ['', 'EBWebView']) {
    let port;
    try { port=Number((await readFile(join(profile,sub,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]); }
    catch {continue;}
    if (!Number.isInteger(port)||port<=0||port>65535) continue;
    let targets;
    try { targets=await (await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1500)})).json(); } catch {continue;}
    for(const t of targets) {
      const u=new URL(t.url);
      if(t.type!=='page'|| !(u.protocol==='https:'||u.protocol==='http:')||u.hostname!=='tauri.localhost') continue;
      const x=new URL(t.webSocketDebuggerUrl);
      if(x.protocol==='ws:' && ['localhost','127.0.0.1'].includes(x.hostname) && Number(x.port)===port) return t.webSocketDebuggerUrl;
    }
  }
}
let url;
for(let n=0;n<90&&!url;n++){url=await endpoint();if(!url) await delay(700);}
if(!url) {
  // Print directory basenames only to distinguish workstation/profile and WebView startup failures.
  for(const s of ['', 'EBWebView']) try {console.log('Isolated profile entries:',(await readdir(join(profile,s))).slice(0,16));}catch{}
  throw Error('No on-device Tauri WebView target found on its own isolated loopback port.');
}
const socket=new WebSocket(url);
await new Promise((ok,fail)=>{socket.addEventListener('open',ok,{once:true});socket.addEventListener('error',fail,{once:true});});
let id=0;const pending=new Map();
socket.addEventListener('message',e=>{const r=JSON.parse(e.data); if(!pending.has(r.id))return; const [ok,fail]=pending.get(r.id); pending.delete(r.id); if(r.error||r.result.exceptionDetails)fail(Error('DOM evaluation failed'));else ok(r.result.result?.value);});
function evaluate(expression){return new Promise((ok,fail)=>{pending.set(++id,[ok,fail]);socket.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true}}));});}
const snapshot=`(()=>{const q=id=>document.getElementById(id), text=id=>q(id)?.textContent.trim(), shown=id=>Boolean(q(id)?.getClientRects().length);return {title:document.title,v:text('version'),heading:text('heading'),step:text('step-label'),action:text('action'),enabled:!q('action')?.disabled,visible:shown('action'),accept:!!q('accepted')?.checked,agreement:shown('accepted'),error:shown('error')};})()`;
try {
  let s;
  for(let n=0;n<70;n++){s=await evaluate(snapshot);if(s?.v===version && s?.enabled)break;await delay(250);}
  assert.equal(s.v,version);assert.equal(s.title,'Nullora Setup');
  await evaluate("(()=>{const l=document.getElementById('language');l.value='en';l.dispatchEvent(new Event('change'));})()");
  s=await evaluate(snapshot);assert.equal(s.heading,'Install Nullora');assert.match(s.step,/^Step 1 of \d+.*Welcome$/);assert.equal(s.action,'Next');assert(s.enabled&&s.visible&&!s.error&&!s.accept);
  console.log('PASS: rendered real Welcome',JSON.stringify(s));
  // Guard and click atomically. Never advance from any subsequent screen.
  assert(await evaluate("(()=>{const b=document.getElementById('action');if(!document.getElementById('step-label').textContent.endsWith('Welcome')||b.disabled||b.textContent!=='Next')return false;b.click();return true;})()"));
  s=await evaluate(snapshot);assert.match(s.step,/^Step 2 of \d+.*License$/);assert(s.agreement&&!s.accept&&!s.enabled&&!s.error);console.log('PASS: actual license gate, unchecked and blocked',JSON.stringify(s));
  // Schedule cancel so the evaluation has returned before the application closes.
  assert(await evaluate("(()=>{const b=document.getElementById('cancel');if(!document.getElementById('step-label').textContent.endsWith('License')||b.disabled||b.textContent!=='Cancel')return false;setTimeout(()=>b.click(),200);return true;})()"));
} finally {socket.close();clearTimeout(deadline);}
