"""Independent accepted-status continuity and aged chrome/mascot evidence.
Uses inert native mock, actual app entry, Playwright virtual clock only.
"""
from pathlib import Path
import sys,json,runpy
root=Path(sys.argv[1]); out=Path(sys.argv[2]);out.mkdir(exist_ok=True,parents=True)
F=runpy.run_path(str(root/'crates/nullora-ui/tests/preview-control-center-acceptance.py'))
FIX=F['FIXTURE'].replace("F.status.canary={leaked:false,agoS:1};return legacy;","F.status.canary={leaked:false,agoS:1};F.policy.mode='whole';F.status.state='DOWN';F.status.tunnel=null;F.status.lastCheck=null;return legacy;")
snap="""async()=>{const m=await import('/js/store.js'),host=document.querySelector('.glass-visual .live-mascot'),headline=document.querySelector('.state-title'),mark=document.querySelector('#titlebar .mark'),page=document.querySelector('#page');return {title:document.title,heading:headline?.textContent,reading:host?.dataset.reading,titleFace:mark?.dataset.face,raw:m.store.status?.state,rawAge:m.store.status?.lastCheck?.agoS,receivedAt:m.store.statusReceivedAt,details:page.innerText,page:page.dataset.page,theme:document.documentElement.dataset.theme};}"""
healthy={'state':'OK','dryRun':False,'checksEnabled':True,'tunnel':{'alias':'happ-xray','description':'Happ Tunnel','luid':1,'index':7},'lastCheck':{'agoS':0,'ok':True,'viaTunnel':True,'ms':25},'lastFailure':None,'canary':{'agoS':0,'leaked':False}}
DOWN={'state':'DOWN','tunnel':None,'lastCheck':{'agoS':1,'ok':False,'viaTunnel':False,'ms':0}}
def apply(p,x):
 p.evaluate("""async x=>{const m=await import('/js/store.js'),f=window.__centerQA;Object.assign(f.status,x);for(let i=0;i<3;i++){await m.refresh();if(Object.keys(x).every(k=>JSON.stringify(m.store.status?.[k])===JSON.stringify(x[k])))return true;}throw Error('Synthetic update not accepted');}""",x)
 return p.evaluate(snap)
def hide(p,state):
 p.evaluate("""v=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>v});document.dispatchEvent(new Event('visibilitychange'));}""",state)
rows=[];bad=[]
with F['sync_playwright']() as pw:
 b=pw.chromium.launch(executable_path=str(F['EDGE']),headless=True,args=['--disable-gpu','--disable-sync','--disable-background-networking'])
 try:
  for look,lang,theme,size,z in [('glass','en','dark',(1100,720),100),('glass','ru','dark',(380,320),130),('classic','en','light',(420,640),130)]:
   c=b.new_context(viewport={'width':size[0],'height':size[1]},service_workers='block',reduced_motion='reduce');c.route('**/*',F['route_request']);c.add_init_script("localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps({**F['PREFS'],'lookStyle':look,'lang':lang,'theme':theme,'zoom':z,'size':'mini' if size[1]<=330 else 'compact' if size[0]<500 else 'normal'}))+");"+FIX)
   try:
    p=c.new_page();err=[];p.on('pageerror',lambda e:err.append(str(e)));p.clock.install();p.goto('https://nullora.test/');F['wait_state'](p,'window.__centerQA?.policy&&window.__centerQA?.status')
    p.evaluate("async()=>{const m=await import('/js/store.js');await m.loadPolicy();await m.refresh();}")
    def record(label,data):
     rows.append({'look':look,'lang':lang,'label':label,'data':data})
     return data
    if look=='glass':
     a=record('first-missing',apply(p,DOWN))
     if a['reading']!='missing':bad.append([look,lang,'never observed VPN must be missing',a])
     if ('not found' not in a['heading'].lower()) if lang=='en' else ('не найден' not in a['heading'].lower()):bad.append([look,lang,'missing localized title',a])
     record('observed',apply(p,healthy))
     q=record('actual-loss',apply(p,DOWN))
     if q['reading']!='lost' or q['heading']==a['heading']:bad.append([look,lang,'previously observed adapter disappearance not distinct',q])
     record('uncertain-gap',apply(p,{'state':'NOCTRL'}))
     z1=record('missing-after-gap',apply(p,DOWN))
     if z1['reading']!='missing':bad.append([look,lang,'invented continuity after unknown'])
     # A malformed object is neither proof of a tunnel nor explicit absence.
     q=record('malformed',apply(p,{'state':'OK','tunnel':{},'lastCheck':None}))
     if q['reading']!='unknown':bad.append([look,lang,'malformed adapter rendered as definite state',q])
    a=record('at-age-boundary',apply(p,{**healthy,'lastCheck':{**healthy['lastCheck'],'agoS':90}}))
    hide(p,True);p.clock.run_for(1130)
    x=record('aged-without-poll',p.evaluate(snap))
    if x['rawAge']!=90 or x['titleFace']!='warn' or x['title']==a['title'] or (look=='glass' and x['reading']!='stale'):bad.append([look,lang,'aged display contradicted raw or chrome',a,x])
    hide(p,False)
    p.clock.run_for(100);record('renewed',apply(p,healthy))
    # Renewal before old deadline must invalidate its old callback.
    record('second-boundary',apply(p,{**healthy,'lastCheck':{**healthy['lastCheck'],'agoS':90}}));p.clock.run_for(410)
    record('fresh-same-verdict',apply(p,healthy));hide(p,True);p.clock.run_for(1300)
    y=record('renewal-retained',p.evaluate(snap))
    if y['titleFace']!='ok' or y['rawAge']!=0:bad.append([look,lang,'stale old deadline overrode renewal',y])
    hide(p,False);p.clock.run_for(200)
    q=record('breach-observed',apply(p,{**healthy,'state':'BREACH','canary':{'agoS':0,'leaked':True}}))
    hide(p,True);p.clock.fast_forward(93000);p.clock.run_for(450)
    e=record('expired-alarm-evidence',p.evaluate(snap))
    if e['titleFace'] not in ('warn','off') or e['title']==q['title'] or (look=='glass' and e['reading']!='stale'):bad.append([look,lang,'expired alarm evidence not treated as historical uncertainty',e])
    p.screenshot(path=str(out/(look+'-'+lang+'-expired.png')),animations='disabled')
    # Route other than Home must age its chrome; there is no mounted Home effect to trigger update.
    hide(p,False);p.clock.run_for(150);apply(p,{**healthy,'lastCheck':{**healthy['lastCheck'],'agoS':90}})
    F['navigate'](p,'bubbles');hide(p,True);p.clock.run_for(1150)
    route=record('other-route-stale',p.evaluate(snap))
    if route['page']!='bubbles' or route['titleFace']!='warn':bad.append([look,lang,'aged chrome depends on Home route',route])
    F['no_private'](p);F['no_mutation'](p)
    if err:bad.append([look,lang,'js errors',err])
    print(look,lang,'done',flush=True)
   except Exception as exc:bad.append([look,lang,str(exc)[:800]])
   finally:c.close()
 finally:b.close()
(out/'status-age.json').write_text(json.dumps({'rows':rows,'issues':bad},indent=1,ensure_ascii=False),encoding='utf8')
print('STATUS',len(rows),'issues',len(bad),str(bad[:2])[:800],flush=True)
if bad:raise SystemExit(1)
