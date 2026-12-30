"""Independent delayed-ingress native intent ticket audit.
Production HTML/JS with deterministic inert native gate; not real Tauri/Win32
or VPN. `--legacy` models the prior visible-only host and expects a RED result.
"""
import argparse,json,runpy,sys
from pathlib import Path
from urllib.parse import urlsplit
P=argparse.ArgumentParser();P.add_argument('root',type=Path);P.add_argument('output',type=Path);P.add_argument('--legacy',action='store_true');A=P.parse_args();A.output.mkdir(exist_ok=True,parents=True)
F=runpy.run_path(str(A.root/'crates/nullora-ui/tests/preview-control-center-acceptance.py'))
M=runpy.run_path(str(A.root/'crates/nullora-ui/tests/preview-motion-lab-acceptance.py'))
EXTRA=r"""
function emit(name,kind,ticket=F.ticket){const payload=F.strict?{kind,ticket}:kind;for(const e of F.events.filter(e=>e.name===name))e.cb({payload});}
function advance(){F.ticket=String(BigInt(F.ticket)+1n);return F.ticket;}
F.show=(kind='restore')=>{advance();F.visible=true;emit('window-presented',kind);};
F.dismiss=(kind='os-hide')=>{advance();F.visible=false;emit('window-dismissed',kind);};
F.outdated=(name,kind,ticket)=>emit(name,kind,ticket);
F.releaseAct=()=>{for(const release of F.actWaiters??[])release();F.actWaiters=[];F.holdNative=false;};
async function nativeAct(kind,args){
  const r={kind,ticket:args?.ticket??null,hostAtIngress:F.ticket,at:performance.now(),result:'waiting'};F.acts.push(r);
  if(F.holdNative)await new Promise(resolve=>(F.actWaiters??=[]).push(resolve));
  r.hostAtExecute=F.ticket;r.visibleAtExecute=F.visible;
  if(!F.visible||(F.strict&&r.ticket!==F.ticket)){r.result='rejected';throw new Error('window:stale');}
  r.result='accepted';F.visible=false;
  if(kind==='hide')F.dismiss('caption-hide');
  return true;
}
"""
FIX=F['FIXTURE'].replace('calls:[],events:[]','ticket:"0",visible:false,acts:[],holdNative:false,strict:'+('false' if A.legacy else 'true')+',calls:[],events:[]')
FIX=FIX.replace('  async function invoke(cmd,args={}){',EXTRA+'\n  async function invoke(cmd,args={}){')
FIX=FIX.replace("case 'set_tray_language':case 'set_tray_notifications':return true;", """case 'window_shell_ready': {
  F.visible=true;const captured=F.ticket;F.shellReadyCalled=true;if(!F.reloadExisting)emit('window-presented','cold');
  if(F.holdReadyAck)await new Promise(resolve=>F.releaseReadyAck=resolve);
  return F.strict?captured:true;
} case 'exit_app':return await nativeAct('exit',args);case 'window_hide':return await nativeAct('hide',args);
case 'set_tray_language':case 'set_tray_notifications':return true;""")
FIX=FIX.replace('isVisible:async()=>true','isVisible:async()=>F.visible').replace('hide:async()=>{}',"hide:async()=>nativeAct('hide',{})")
FIX=FIX.replace("F.status.canary={leaked:false,agoS:1};return legacy;","F.status.canary={leaked:false,agoS:1};F.policy.mode='whole';return legacy;")
INIT="Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>16});Object.defineProperty(navigator,'deviceMemory',{get:()=>16});"

def fresh(b,name,action,animated=False,ack=False,reload=False,fallback=False):
    c=b.new_context(viewport={'width':1100,'height':720},service_workers='block',reduced_motion='no-preference' if animated else 'reduce')
    counts={'bootstrap':0,'missingCss':0}
    def route(req):
      path=urlsplit(req.request.url).path
      if fallback and path=='/js/window-first-frame.js':
        counts['bootstrap']+=1
        return req.fulfill(status=503,body='',headers={'Cache-Control':'no-store'})
      if fallback and path=='/css/window-lifecycle.css':
        counts['missingCss']+=1;return req.fulfill(status=404,body='')
      return F['route_request'](req)
    c.route('**/*',route)
    prefs={**F['PREFS'],'fxMode':'max','lookStyle':'glass','theme':'dark','closeToTray':action=='hide','motionLab':{**M['lab_config'](),'enabled':animated,'cinematic':animated}}
    c.add_init_script("localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(prefs))+");"+INIT+FIX+("\nwindow.__centerQA.holdReadyAck=true;" if ack else '')+("\nObject.assign(window.__centerQA,{ticket:'7',visible:true,reloadExisting:true});" if reload else ''))
    p=c.new_page();err=[];ext=[];p.on('pageerror',lambda e:err.append(str(e)));p.on('request',lambda r:ext.append(r.url) if urlsplit(r.url).netloc not in ('','nullora.test') else None)
    p.goto('https://nullora.test/');F['wait_state'](p,'window.__centerQA?.status&&window.__centerQA?.policy');F['wait_state'](p,'window.__centerQA.shellReadyCalled===true');
    p.evaluate("""async()=>{const f=window.__centerQA,m=await import('/js/store.js');f.policy.mode='whole';Object.assign(f.status,{state:'OK',dryRun:false,checksEnabled:true,tunnel:{alias:'happ-xray'},lastCheck:{agoS:0,ok:true,viaTunnel:true,ms:25},lastFailure:null,canary:{leaked:false,agoS:0},rules:{set:'normal',verified:true,filters:2}});await m.loadPolicy();await m.refresh();}""")
    p.wait_for_selector('#page[data-page=home]')
    if animated:F['wait_state'](p,'document.documentElement.dataset.fx==="max"',timeout=3500)
    return c,p,err,ext,counts

def click(p):p.locator('#titlebar [data-act=close]').click(force=True)
def receipt(p):return p.evaluate('()=>({ticket:window.__centerQA.ticket,visible:window.__centerQA.visible,acts:window.__centerQA.acts,phase:document.querySelector("#window-veil").dataset.phase})')
def run(b,name,action='exit',animated=False,ack=False,reload=False,fallback=False):
    rows=[];bad=[];c,p,err,ext,counts=fresh(b,name,action,animated,ack,reload,fallback)
    def sample(label):
        x=receipt(p);rows.append({'label':label,'receipt':x});return x
    def fail(label,x):bad.append([label,x])
    try:
      if name.startswith('held-'):
        p.evaluate('window.__centerQA.holdNative=true');click(p);F['wait_state'](p,'window.__centerQA.acts.length===1');old=sample('old command ingress')
        p.evaluate("()=>{const f=window.__centerQA;f.dismiss('os-hide');f.show('restore');}");p.wait_for_timeout(110);sample('native reopened before delayed execution')
        p.evaluate('window.__centerQA.releaseAct()');p.wait_for_timeout(250);x=sample('late command execution')
        if x['acts'][0]['result']!='rejected' or not x['visible'] or x['acts'][0]['ticket']!=old['ticket'] or x['acts'][0]['hostAtExecute']==old['ticket']:fail('stale queued native act executed after newer open',x)
        # Legitimate command after current ticket must still be accepted.
        if not x['visible']:p.evaluate("window.__centerQA.show('restore')")
        p.wait_for_timeout(400);click(p);F['wait_state'](p,'window.__centerQA.acts.length===2');y=sample('new click')
        if y['acts'][-1]['result']!='accepted' or y['acts'][-1]['ticket']!=y['acts'][-1]['hostAtExecute']:fail('fresh current intent rejected or missing exact ticket',y)
      elif name=='visible-open-supersedes':
        click(p);p.wait_for_timeout(35);a=sample('pending visual before explicit Open')
        if a['acts'] or a['phase']!='exit':fail('fixture did not establish visual pending',a)
        p.evaluate("window.__centerQA.show('focus')");p.wait_for_timeout(450);x=sample('new visible Open')
        if x['acts'] or not x['visible']:fail('visible Open did not invalidate pending older click',x)
      elif name=='out-of-order-notifications':
        p.evaluate("()=>{const f=window.__centerQA;f.dismiss('os-hide');f.show('restore');f.outdated('window-dismissed','os-hide','1');f.outdated('window-presented','cold','0');}");p.wait_for_timeout(100);sample('old events after current restore');click(p);F['wait_state'](p,'window.__centerQA.acts.length===1');x=sample('fresh click after stale notices')
        if x['acts'][0]['result']!='accepted' or x['acts'][0]['ticket']!='2':fail('older native event regressed current ticket',x)
      elif name=='late-ready-ack':
        p.evaluate("()=>{const f=window.__centerQA;f.show('focus');f.releaseReadyAck?.();}");p.wait_for_timeout(100);sample('newer Open then older ready acknowledgement');click(p);F['wait_state'](p,'window.__centerQA.acts.length===1');x=sample('fresh click after ACK race')
        if x['acts'][0]['result']!='accepted' or x['acts'][0]['ticket']!='1':fail('older ready ACK regressed current ticket',x)
      elif name=='invalid-event-kind':
        p.evaluate("()=>window.__centerQA.outdated('window-presented','bogus-kind','999')");p.wait_for_timeout(50);click(p);F['wait_state'](p,'window.__centerQA.acts.length===1');x=sample('event kind invalid')
        if x['acts'][0]['result']!='accepted' or x['acts'][0]['ticket']!='0':fail('unrecognized event poisoned current ticket',x)
      elif name in ('reload-ticket','missing-bootstrap-and-css'):
        p.wait_for_timeout(120);x=sample('existing visible generation recovered without new cold signal');click(p);F['wait_state'](p,'window.__centerQA.acts.length===1');y=sample('fresh close with recovered current ticket')
        if y['acts'][0]['result']!='accepted' or y['acts'][0]['ticket']!='7':fail('reload retained default instead of current native ticket',y)
        if fallback and (counts['bootstrap']!=1 or counts['missingCss']!=1):fail('did not exercise failed optional bootstrap and missing CSS, or main blocked by retry',counts)
      F['no_mutation'](p);F['no_private'](p)
      if err or ext or p.evaluate('window.__centerQA.forbidden'):fail('browser error or forbidden call',[err,ext,p.evaluate('window.__centerQA.forbidden')])
    except Exception as exc:fail('exception',str(exc)[:600])
    finally:c.close()
    print(name,len(rows),'samples',len(bad),'issues',flush=True)
    return {'name':name,'rows':rows,'issues':bad}

with F['sync_playwright']() as pw:
    b=pw.chromium.launch(executable_path=str(F['EDGE']),headless=True,args=['--disable-gpu','--disable-sync','--disable-background-networking'])
    try:
      cases=[('held-quit','exit',False,False),('held-hide','hide',False,False),('visible-open-supersedes','exit',True,False),('out-of-order-notifications','exit',False,False),('late-ready-ack','exit',False,True)]
      if not A.legacy:cases.extend([('invalid-event-kind','exit'),('reload-ticket','exit',False,False,True),('missing-bootstrap-and-css','exit',False,False,True,True)])
      results=[]
      for case in cases:
        try:results.append(run(b,*case))
        except Exception as exc:results.append({'name':case[0],'rows':[],'issues':[['setup failed',str(exc)[:500]]]});print(case[0],'setup failed',str(exc)[:400],flush=True)
    finally:b.close()
(A.output/'native-ticket-race.json').write_text(json.dumps(results,ensure_ascii=False,indent=1),encoding='utf8')
print('NATIVE TICKET',len(results),'cases',sum(len(x['issues']) for x in results),'issues',flush=True)
if any(x['issues'] for x in results):raise SystemExit(1)
