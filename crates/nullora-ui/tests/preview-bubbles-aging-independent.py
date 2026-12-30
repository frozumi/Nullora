"""Aged positive coverage and secondary pearl must agree with current chrome.
Actual production entry; isolated local browser, inert service/visible-window
bridge, virtual clock. No user app, system VPN, service or live network.
"""
from pathlib import Path
import sys,json,runpy
from urllib.parse import urlsplit
ROOT=Path(sys.argv[1]); OUT=Path(sys.argv[2]); OUT.mkdir(exist_ok=True,parents=True)
F=runpy.run_path(str(ROOT/'crates/nullora-ui/tests/preview-control-center-acceptance.py'))
BASE_FIXTURE=F['FIXTURE']
assert 'const s=structuredClone(F.status);s.mode=F.policy.mode;' in BASE_FIXTURE
FIX=BASE_FIXTURE.replace('calls:[],events:[]','ticket:"0",calls:[],events:[]').replace('const s=structuredClone(F.status);s.mode=F.policy.mode;',
  'if(F.holdStatus)await new Promise(resolve=>{(F.statusWaiters??=[]).push(resolve)});const s=structuredClone(F.status);s.mode=F.policy.mode;')
FIX=FIX.replace('isVisible:async()=>true','isVisible:async()=>F.visible!==false')
APP=r'C:\Fixture\Covered.exe'; DISABLED=r'C:\Fixture\Disabled.exe'
BUBBLES=[{'id':'a','name':'Synthetic active','enabled':True,'apps':[{'name':'Covered','path':APP}]},
         {'id':'b','name':'Synthetic disabled','enabled':False,'apps':[{'name':'Disabled','path':DISABLED}]}]
HEALTHY={'state':'OK','mode':'bubble','dryRun':False,'busy':None,'checksEnabled':True,
  'tunnel':{'alias':'happ-xray','description':'Synthetic adapter','luid':1,'index':7},
  'lastCheck':{'agoS':0,'ok':True,'viaTunnel':True,'ms':25},
  'rules':{'set':'normal','filters':2,'verified':True,'coveredApps':{'a':[APP]},'reservedApps':{'a':[],'b':[]},'paths':[],'learned':{}},
  'bubble':{'processes':[],'coveredProcesses':[]},'bubbleServers':{},'lastFailure':None,'canary':{'agoS':0,'leaked':False}}
SNAP="""async()=>{const m=await import('/js/store.js'),f=window.__centerQA;
  return {title:document.title,titleFace:document.querySelector('#titlebar .mark')?.dataset.face,
    active:window.__nullora?.fx?.active?.(),page:document.querySelector('#page').dataset.page,
    domHidden:document.hidden,raw:m.store.status?.state,rawAge:m.store.status?.lastCheck?.agoS,receipt:m.store.statusReceivedAt,
    offline:m.store.offline,held:!!f.holdStatus,pending:(f.statusWaiters||[]).length,
    cards:[...document.querySelectorAll('.bubble-card')].map(c=>({id:c.dataset.focusKey,
      orb:c.querySelector('.orb')?.dataset.verdict,face:c.querySelector('.orb .symbol')?.dataset.face,
      badges:[...c.querySelectorAll('.app-coverage')].map(b=>({class:b.className,label:b.textContent.trim()})),
      text:c.querySelector('.binding-observation')?.textContent}))};}"""

def capture(p):return p.evaluate(SNAP)
def apply(p,status,disabled=False):
    p.evaluate("""async x=>{const f=window.__centerQA,m=await import('/js/store.js');f.holdStatus=false;
      for(const release of f.statusWaiters??[])release();f.statusWaiters=[];
      const policy=structuredClone(x.bubbles);if(x.disabled)policy.forEach(b=>b.enabled=false);
      Object.assign(f.policy,{mode:'bubble',bubbles:policy});Object.assign(f.status,x.status);
      await m.loadPolicy();for(let i=0;i<3;i++){await m.refresh();
      if(m.store.status?.state===x.status.state&&m.store.status?.lastCheck?.agoS===x.status.lastCheck?.agoS&&m.store.policyFresh===true)return;}
      throw Error('Synthetic status was not accepted');}""",{'status':status,'bubbles':BUBBLES,'disabled':disabled})
    p.clock.run_for(50)
    return capture(p)
def hold(p,v=True):p.evaluate("v=>{window.__centerQA.holdStatus=v;}",v)
def visibility(p,visible,native=False):
    p.evaluate("""([v,native])=>{const f=window.__centerQA;f.visible=v;
      if(native){f.ticket=String(BigInt(f.ticket)+1n);const name=v?'window-presented':'window-dismissed',kind=v?'restore':'os-hide';for(const e of f.events.filter(x=>x.name===name))e.cb({payload:{kind,ticket:f.ticket}});}
      else{Object.defineProperty(document,'hidden',{configurable:true,get:()=>!v});document.dispatchEvent(new Event('visibilitychange'));if(v)window.dispatchEvent(new Event('focus'));}}""",[visible,native])
    p.clock.run_for(80)
def positive(card):return card['orb'] in ('active','compat') or any('on' in b['class'].split() for b in card['badges'])
def primary(s):return next(c for c in s['cards'] if c['id']=='a')

def run(browser,look,lang,theme,w,h,zoom):
    ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1.5 if zoom==130 else 1,
      service_workers='block',reduced_motion='reduce')
    ctx.route('**/*',F['route_request']);ctx.add_init_script("localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps({
      **F['PREFS'],'lookStyle':look,'lang':lang,'theme':theme,'zoom':zoom,'size':'mini' if h<=330 else 'normal' if w>500 else 'compact'}))+");"+FIX)
    rows=[];issues=[];errors=[];external=[];tag=f'{look}-{lang}-{w}'
    try:
      p=ctx.new_page();p.on('pageerror',lambda e:errors.append(str(e)));p.on('request',lambda r:external.append(r.url) if urlsplit(r.url).netloc not in ('nullora.test','') else None)
      p.clock.install();p.goto('https://nullora.test/');F['wait_state'](p,'window.__centerQA?.status&&window.__centerQA?.policy');apply(p,HEALTHY)
      F['navigate'](p,'bubbles')
      def record(label,s=None):
         s=s or capture(p);rows.append({'case':label,'data':s});return s
      def check(label,s,want):
         card=primary(s);actual=positive(card)
         if actual!=want:issues.append([label,'unexpected positive state',want,actual,s])
         if want and (card['orb']!='active' or not any('on' in b['class'].split() for b in card['badges'])):issues.append([label,'fresh confirmed evidence missing',s])
         if label in ('aged-while-visible','restore-with-held-ipc','neutral-zero-scope') and card['orb']!={'aged-while-visible':'partial','restore-with-held-ipc':'unknown','neutral-zero-scope':'released'}[label]:issues.append([label,'wrong actual aged/neutral Stage state',s])
         if any(positive(c) for c in s['cards'] if c['id']=='b'):issues.append([label,'disabled bubble shown positive',s])
      check('fresh',record('fresh'),True)
      at_boundary={**HEALTHY,'lastCheck':{**HEALTHY['lastCheck'],'agoS':90}}
      a=record('fresh-at-boundary',apply(p,at_boundary));check('fresh-at-boundary',a,True)
      hold(p);p.clock.run_for(1200)
      z=record('aged-while-visible');check('aged-while-visible',z,False)
      if z['rawAge']!=90 or z['titleFace']!='warn' or z['offline']:issues.append(['aged-while-visible','raw evidence unexpectedly changed or chrome not aged',z])
      p.screenshot(path=str(OUT/(tag+'-aged.png')))
      check('renewed',record('renewed',apply(p,HEALTHY)),True)
      # A newer accepted fresh sample before the old scheduled boundary must win.
      check('another-boundary',record('another-boundary',apply(p,at_boundary)),True)
      p.clock.run_for(390);check('fresh-before-old-deadline',record('fresh-before-old-deadline',apply(p,HEALTHY)),True)
      hold(p);p.clock.run_for(1200);check('renewal-survives-old-deadline',record('renewal-survives-old-deadline'),True)
      # Hide without changing status (no real service). Reopen while the next
      # status request is deliberately held, not allowed to acknowledge recovery.
      check('before-hide',record('before-hide',apply(p,HEALTHY)),True)
      visibility(p,False,lang=='ru');hold(p);p.clock.fast_forward(93000);p.clock.run_for(80)
      visibility(p,True,lang=='ru');p.clock.run_for(150)
      s=record('restore-with-held-ipc');check('restore-with-held-ipc',s,False)
      if s['raw']!='OK' or s['rawAge']!=0 or s['offline'] or s['titleFace']!='warn' or not s['pending']:issues.append(['restore-with-held-ipc','did not hold old accepted status while new fetch pending',s])
      p.screenshot(path=str(OUT/(tag+'-restore-held.png')))
      neutral={**HEALTHY,'state':'OFF','tunnel':None,'lastCheck':{'agoS':0,'ok':False,'viaTunnel':False,'ms':0},
         'rules':{**HEALTHY['rules'],'set':'off','filters':0,'coveredApps':{},'reservedApps':{'a':[],'b':[]}}}
      check('neutral-zero-scope',record('neutral-zero-scope',apply(p,neutral,disabled=True)),False)
      check('fresh-after-restore',record('fresh-after-restore',apply(p,HEALTHY)),True)
      # Disposal: aged callback from prior Bubbles cannot remount it or dispatch
      # service mutations while on another route.
      check('before-unmount',record('before-unmount',apply(p,at_boundary)),True)
      F['navigate'](p,'settings');hold(p);p.clock.run_for(1250)
      q=record('after-unmount');
      if q['page']!='settings' or q['cards']:issues.append(['after-unmount','old route or nodes returned',q])
      F['no_mutation'](p);F['no_private'](p)
      if errors or external:issues.append(['browser-errors',errors,external])
    except Exception as exc:issues.append(['exception',str(exc)[:700]])
    finally:ctx.close()
    print(tag,len(rows),'rows',len(issues),'issues',flush=True)
    return {'tag':tag,'rows':rows,'issues':issues}

with F['sync_playwright']() as pw:
    b=pw.chromium.launch(executable_path=str(F['EDGE']),headless=True,args=['--disable-gpu','--disable-sync','--disable-background-networking','--disable-component-update'])
    try:r=[run(b,*x) for x in [('glass','en','dark',1100,720,100),('glass','ru','light',380,320,130),('classic','en','light',420,640,130)]]
    finally:b.close()
(OUT/'bubbles-aging.json').write_text(json.dumps(r,ensure_ascii=False,indent=1),encoding='utf8')
print('BUBBLES AGING',sum(len(x['rows']) for x in r),'rows',sum(len(x['issues']) for x in r),'issues',flush=True)
if any(x['issues'] for x in r):raise SystemExit(1)
