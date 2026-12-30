"""Safety current-status display must age independently of held status IPC.
Only isolated actual renderer and synthetic service bridge, no installed app.
"""
from pathlib import Path
import json,runpy,sys
from urllib.parse import urlsplit
ROOT=Path(sys.argv[1]);OUT=Path(sys.argv[2]);OUT.mkdir(exist_ok=True,parents=True)
F=runpy.run_path(str(ROOT/'crates/nullora-ui/tests/preview-control-center-acceptance.py'))
FIX=F['FIXTURE'].replace('calls:[],events:[]','ticket:"0",calls:[],events:[]').replace('const s=structuredClone(F.status);s.mode=F.policy.mode;',
  'if(F.holdStatus)await new Promise(r=>(F.statusWaiters??=[]).push(r));const s=structuredClone(F.status);s.mode=F.policy.mode;')
FIX=FIX.replace('isVisible:async()=>true','isVisible:async()=>F.visible!==false')
HEALTHY={'state':'OK','mode':'whole','dryRun':False,'busy':None,'checksEnabled':True,
  'tunnel':{'alias':'happ-xray','description':'Synthetic adapter'},'lastCheck':{'agoS':0,'ok':True,'viaTunnel':True,'ms':25,'target':'https://example.invalid/fixture'},
  'rules':{'set':'normal','filters':2,'verified':True},'canary':{'leaked':False,'agoS':0},'lastFailure':None}
SNAP="""async()=>{const {store}=await import('/js/store.js'),{t}=await import('/js/i18n.js'),f=window.__centerQA;
  const a=document.querySelectorAll('.security-status .row .desc'),clear=document.querySelector('.security-data .row:last-child button');
  return {page:document.querySelector('#page').dataset.page,protection:a[0]?.textContent,activity:a[1]?.textContent,
    clearDisabled:clear?.disabled,title:document.title,face:document.querySelector('#titlebar .mark')?.dataset.face,
    raw:store.status?.state,rawAge:store.status?.lastCheck?.agoS,offline:store.offline,pending:(f.statusWaiters||[]).length,
    expected:Object.fromEntries(['active','partial','unknown','down'].map(id=>[id,t('v.'+id+'.title')]))};}"""
def snap(p):return p.evaluate(SNAP)
def apply(p,status):
    p.evaluate("""async s=>{const f=window.__centerQA,m=await import('/js/store.js');f.holdStatus=false;for(const r of f.statusWaiters??[])r();f.statusWaiters=[];
       f.policy.mode='whole';Object.assign(f.status,s);await m.loadPolicy();await m.refresh();}""",status)
    p.clock.run_for(50)
def hidden(p,v,native=False):
    p.evaluate("""([v,native])=>{const f=window.__centerQA;f.visible=!v;if(native){f.ticket=String(BigInt(f.ticket)+1n);const name=v?'window-dismissed':'window-presented',kind=v?'os-hide':'restore';for(const e of f.events.filter(x=>x.name===name))e.cb({payload:{kind,ticket:f.ticket}});}else{Object.defineProperty(document,'hidden',{configurable:true,get:()=>v});document.dispatchEvent(new Event('visibilitychange'));if(!v)window.dispatchEvent(new Event('focus'));}}""",[v,native]);p.clock.run_for(100)
def hold(p):p.evaluate('window.__centerQA.holdStatus=true')
def run(b,look,lang):
    c=b.new_context(viewport={'width':420 if look=='classic' else 1100,'height':640 if look=='classic' else 720},reduced_motion='reduce',service_workers='block');c.route('**/*',F['route_request']);c.add_init_script("localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps({**F['PREFS'],'lookStyle':look,'lang':lang,'theme':'light' if lang=='en' else 'dark','size':'compact' if look=='classic' else 'normal','zoom':130 if look=='classic' else 100}))+");"+FIX)
    rows=[];issues=[];err=[];ext=[]
    try:
      p=c.new_page();p.clock.install();p.on('pageerror',lambda e:err.append(str(e)));p.on('request',lambda req:ext.append(req.url) if urlsplit(req.url).netloc not in ('','nullora.test') else None);p.goto('https://nullora.test/');F['wait_state'](p,'window.__centerQA?.status&&window.__centerQA?.policy');apply(p,HEALTHY);F['navigate'](p,'safety')
      def record(label,want):
        s=snap(p);rows.append({'label':label,'data':s});
        if s['protection']!=s['expected'][want]:issues.append([label,'wrong visible protection summary',want,s]);
        if s['clearDisabled']:issues.append([label,'raw accepted history action changed by display aging',s]);
        return s
      record('fresh','active')
      apply(p,{**HEALTHY,'lastCheck':{**HEALTHY['lastCheck'],'agoS':90}});record('age-boundary','active');hold(p);p.clock.run_for(1250)
      z=record('stale-while-visible','partial');
      if z['rawAge']!=90 or z['offline'] or z['face']!='warn':issues.append(['stale-while-visible','fixture invalid',z])
      apply(p,HEALTHY);record('renewed','active');hidden(p,True,look=='glass');hold(p);p.clock.fast_forward(93000);p.clock.run_for(100);hidden(p,False,look=='glass');p.clock.run_for(170)
      s=record('expired-restore-held','unknown');
      if s['rawAge']!=0 or s['offline'] or s['face']!='warn' or not s['pending']:issues.append(['expired-restore-held','fixture invalid',s])
      if 'example.invalid' in (s['activity'] or ''):issues.append(['expired-restore-held','old endpoint remained shown as current activity',s])
      p.screenshot(path=str(OUT/f'{look}-{lang}-expired.png'))
      apply(p,HEALTHY);record('fresh-again','active')
      F['no_mutation'](p);F['no_private'](p)
      if err or ext:issues.append(['browser error',err,ext])
    except Exception as exc:issues.append(['exception',str(exc)[:700]])
    finally:c.close()
    print(look,lang,len(rows),'rows',len(issues),'issues',flush=True)
    return {'look':look,'lang':lang,'rows':rows,'issues':issues}
with F['sync_playwright']() as pw:
  b=pw.chromium.launch(executable_path=str(F['EDGE']),headless=True,args=['--disable-gpu','--disable-sync','--disable-background-networking'])
  try:r=[run(b,'glass','ru'),run(b,'classic','en')]
  finally:b.close()
(OUT/'safety-aging.json').write_text(json.dumps(r,ensure_ascii=False,indent=1),encoding='utf8')
print('SAFETY AGING',sum(len(x['rows']) for x in r),'rows',sum(len(x['issues']) for x in r),'issues',flush=True)
if any(x['issues'] for x in r):raise SystemExit(1)
