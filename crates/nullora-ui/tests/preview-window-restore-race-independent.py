"""Independent actual-entry late native visibility race. All native replies inert."""
from pathlib import Path
from urllib.parse import urlsplit
import sys,json,runpy
r=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(exist_ok=True,parents=True)
F=runpy.run_path(str(r/'crates/nullora-ui/tests/preview-control-center-acceptance.py'))
f=F['FIXTURE'].replace("calls:[],events:[]","ticket:\"0\",visibility:false,visibilityLag:0,calls:[],events:[]").replace("case 'set_tray_language':case 'set_tray_notifications':return true;","case 'window_shell_ready': F.visibility=true;for(const e of F.events.filter(e=>e.name==='window-presented'))e.cb({payload:{kind:'cold',ticket:F.ticket}});return F.ticket;case 'set_tray_language':case 'set_tray_notifications':return true;").replace("isVisible:async()=>true","isVisible:async()=>{const v=F.visibility;if(F.visibilityLag)await new Promise(r=>setTimeout(r,F.visibilityLag));return v;}").replace("isMinimized:async()=>false","isMinimized:async()=>!F.visibility")
rows=[];bad=[]
with F['sync_playwright']() as P:
 b=P.chromium.launch(executable_path=str(F['EDGE']),headless=True,args=['--disable-background-networking','--disable-sync','--disable-gpu'])
 try:
  for focus in (False,True):
   c=b.new_context(viewport={'width':1100,'height':720},service_workers='block');c.route('**/*',F['route_request']);c.add_init_script("localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps({**F['PREFS'],'fxMode':'max','lookStyle':'glass'}))+");Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>16});Object.defineProperty(navigator,'deviceMemory',{get:()=>16});"+f)
   try:
    p=c.new_page();errs=[];ext=[];p.on('pageerror',lambda x:errs.append(str(x)));p.on('request',lambda req:ext.append(req.url) if urlsplit(req.url).netloc not in ('nullora.test','') else None)
    p.goto('https://nullora.test/');F['wait_state'](p,'window.__centerQA?.status&&window.__centerQA?.policy');F['wait_state'](p,'window.__centerQA.visibility===true')
    p.evaluate("async()=>{const f=await import('/js/fx.js');await f.fx.refreshWindow((await import('/js/api.js')).win);document.dispatchEvent(new Event('nullora:window-dismissed'));}")
    p.wait_for_timeout(100)
    rec=p.evaluate("""async focus=>{const f=window.__centerQA, {fx}=await import('/js/fx.js'),win=(await import('/js/api.js')).win,veil=document.querySelector('#window-veil'),emit=(name,kind)=>{f.ticket=String(BigInt(f.ticket)+1n);f.events.filter(x=>x.name===name).forEach(x=>x.cb({payload:{kind,ticket:f.ticket}}));};f.visibility=false;await fx.refreshWindow(win);
    const t=performance.now(), rows=[];const snap=(tag)=>rows.push({tag,ms:performance.now()-t,visible:f.visibility,domHidden:document.hidden,active:fx.active(),phase:veil.dataset.phase,hidden:veil.hidden,attrs:document.documentElement.dataset.windowPresentation});
    snap('hidden');f.visibilityLag=160;f.visibility=true;emit('window-presented','restore');if(focus)window.dispatchEvent(new Event('focus'));snap('restore-pending');
    // The host has hidden the HWND but Chromium has not emitted visibilitychange.
    setTimeout(()=>{f.visibility=false;emit('window-dismissed','os-hide');snap('OS-hide');},25);
    for(const n of [50,140,180,250]){await new Promise(r=>setTimeout(r,n));snap('after-'+n)}
    // A subsequent genuine restore is legal and must still animate.
    f.visibilityLag=0;f.visibility=true;emit('window-presented','restore');await new Promise(r=>setTimeout(r,60));snap('fresh restore');return rows;}""",focus)
    rows.append({'withConcurrentFocus':focus,'records':rec,'errors':errs,'external':ext})
    if any(x['active'] or x['phase']!='idle' or not x['hidden'] for x in rec if not x['visible']):
       bad.append([focus,'stale hidden restore'])
    if rec[-1]['phase']!='restore' or not rec[-1]['active']:bad.append([focus,'genuine restore lost'])
    if errs or ext:bad.append([focus,errs,ext])
    F['no_mutation'](p);F['no_private'](p)
   finally:c.close()
 finally:b.close()
(out/'restore-race.json').write_text(json.dumps({'rows':rows,'failures':bad},indent=1),encoding='utf8')
print('Actual-entry native restore/dismiss race with and without focus:',len(rows),'failures',bad,flush=True)
if bad:raise SystemExit(1)
