"""Actual first-run and Classic lifecycle QA on inert old/new source UI."""
from pathlib import Path
from urllib.parse import urlsplit
import json,runpy,sys
r=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(exist_ok=True,parents=True)
F=runpy.run_path(str(r/'crates/nullora-ui/tests/preview-control-center-acceptance.py'))
fi=F['FIXTURE']
fi=fi.replace("calls:[],events:[]","ticket:\"0\",visibility:false,departures:[],calls:[],events:[]").replace("case 'set_tray_language':case 'set_tray_notifications':return true;","case 'window_shell_ready':F.visibility=true;for(const e of F.events.filter(e=>e.name==='window-presented'))e.cb({payload:{kind:'cold',ticket:F.ticket}});return F.ticket;case 'exit_app':if(args.ticket!==F.ticket){F.forbidden.push('stale exit ticket');throw Error('window:stale');}F.departures.push(performance.now());return true;case 'set_tray_language':case 'set_tray_notifications':return true;")
needle="F.status.canary={leaked:false,agoS:1};return legacy;"
assert needle in fi
fi=fi.replace(needle,"F.status.canary={leaked:false,agoS:1};F.policy.mode='bubble';F.policy.bubbles=[];F.status.state='SETUP';F.status.setupReason='noTun';F.status.tunnel=null;F.status.lastCheck=null;F.status.rules={...F.status.rules,set:'off',filters:0,verified:true};return legacy;")
fi=fi.replace("isVisible:async()=>true","isVisible:async()=>F.visibility").replace("isMinimized:async()=>false","isMinimized:async()=>!F.visibility")
cases=[
 ('ru','dark','glass',(380,320),130,1.5,'no-preference'),
 ('en','light','glass',(420,640),130,2,'no-preference'),
 ('ru','light','classic',(420,640),130,1.5,'no-preference'),
 ('en','dark','classic',(1100,720),100,1,'reduce')]
rows=[];bad=[]
with F['sync_playwright']() as pw:
 b=pw.chromium.launch(executable_path=str(F['EDGE']),headless=True,args=['--disable-sync','--disable-background-networking','--disable-component-update','--disable-gpu'])
 try:
  for lang,theme,look,dim,z,dpr,reduced in cases:
   name=f'{lang}-{theme}-{look}-{dim[0]}';context=b.new_context(viewport={'width':dim[0],'height':dim[1]},device_scale_factor=dpr,service_workers='block',reduced_motion=reduced);context.route('**/*',F['route_request'])
   pref={**F['PREFS'],'lookStyle':look,'theme':theme,'lang':lang,'zoom':z,'size':'mini' if dim[1]<400 else 'compact' if dim[0]<500 else 'normal','onboarded':False,'fxMode':'adaptive','closeToTray':False}
   context.add_init_script("localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(pref))+");Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>16});Object.defineProperty(navigator,'deviceMemory',{get:()=>16});"+fi)
   try:
    p=context.new_page();err=[];ext=[];p.on('pageerror',lambda e:err.append(str(e)));p.on('request',lambda req:ext.append(req.url) if urlsplit(req.url).netloc not in ('nullora.test','') else None)
    p.goto('https://nullora.test/');F['wait_state'](p,'window.__centerQA?.status&&window.__centerQA?.policy')
    root=p.locator('.onboarding');root.wait_for(state='visible',timeout=5000);p.wait_for_timeout(120)
    geom=p.evaluate("""()=>{const d=document.querySelector('.onboarding'),r=x=>x.getBoundingClientRect(),a=r(d);const primary=[...d.querySelectorAll('button')].filter(x=>x.checkVisibility({checkOpacity:true})&&!x.disabled&&r(x).width>0&&r(x).height>0).map(x=>{let b=r(x);return {text:x.innerText,box:[b.x,b.y,b.width,b.height],hit:x.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))}});return {language:document.documentElement.lang,look:document.documentElement.dataset.lookStyle,text:d.innerText,rootWidth:document.documentElement.scrollWidth-innerWidth,dpr:devicePixelRatio,box:[a.x,a.y,a.width,a.height],phase:document.querySelector('#window-veil')?.dataset.phase,primary};}""")
    if geom['language']!=lang or geom['look']!=look or geom['rootWidth']>2 or not any(x['hit'] for x in geom['primary']):bad.append([name,'first-run clipping/reachability',geom])
    # At least the actual onboarding page title is visible; never claim a successful VPN.
    if not geom['text'] or 'undefined' in geom['text'] or 'ob.title' in geom['text']:bad.append([name,'localization'])
    if geom['phase']!='idle':bad.append([name,'Home window arrival still running behind Welcome',geom['phase']])
    p.screenshot(path=str(out/(name+'-onboarding.png')),animations='disabled')
    # A modal/first-run state is critical, so explicit simulated caption close must never animate.
    elapsed=p.evaluate("""async()=>{const f=window.__centerQA;f.departures.length=0;let s=performance.now();document.querySelector('#titlebar [data-act=close]').click();await new Promise(r=>setTimeout(r,70));return f.departures.map(t=>t-s);}""")
    if len(elapsed)!=1 or elapsed[0]>35:bad.append([name,'first-run close delayed',elapsed])
    rows.append({'name':name,'geom':geom,'close':elapsed,'errs':err,'external':ext});F['no_private'](p);F['no_mutation'](p)
    if err or ext:bad.append([name,err,ext])
    print(name,'onboarding',sum(x['hit'] for x in geom['primary']),'clickable controls, close',elapsed,flush=True)
   except Exception as e:bad.append([name,str(e)[:650]])
   finally:context.close()
 finally:b.close()
(out/'first-run.json').write_text(json.dumps({'rows':rows,'issues':bad},ensure_ascii=False,indent=1),encoding='utf8');print('TOTAL',len(rows),'FAIL',len(bad),flush=True)
if bad:raise SystemExit(1)
