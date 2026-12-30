"""Independent production-entry native bridge lifecycle: first mount, exact user
caption Exit/Hide, fresh zero scope vs unknown/loss, restore and cancellation.
Result records are mock dispatch times (not real OS timing).
"""
import json,runpy,sys
from pathlib import Path
root=Path(sys.argv[1]).resolve();out=Path(sys.argv[2]);out.mkdir(exist_ok=True,parents=True)
F=runpy.run_path(str(root/'crates/nullora-ui/tests/preview-control-center-acceptance.py'));M=runpy.run_path(str(root/'crates/nullora-ui/tests/preview-motion-lab-acceptance.py'))
FIX=F['FIXTURE'].replace("calls:[],events:[]","ticket:\"0\",departures:[],visibility:false,calls:[],events:[]")
FIX=FIX.replace("case 'set_tray_language':case 'set_tray_notifications':return true;","case 'window_shell_ready': F.visibility=true;for(const e of F.events.filter(e=>e.name==='window-presented'))e.cb({payload:{kind:'cold',ticket:F.ticket}});return F.ticket;case 'exit_app': if(args.ticket!==F.ticket){F.forbidden.push('stale exit ticket');throw Error('window:stale');}F.departures.push(['exit',performance.now()]);return true;case 'window_hide': if(args.ticket!==F.ticket){F.forbidden.push('stale hide ticket');throw Error('window:stale');}F.departures.push(['hide',performance.now()]);if(F.hideDelay)await new Promise(r=>setTimeout(r,F.hideDelay));F.visibility=false;F.ticket=String(BigInt(F.ticket)+1n);for(const e of F.events.filter(e=>e.name==='window-dismissed'))e.cb({payload:{kind:'caption-hide',ticket:F.ticket}});return true;case 'set_tray_language':case 'set_tray_notifications':return true;")
FIX=FIX.replace("isVisible:async()=>true","isVisible:async()=>F.visibility").replace("isMinimized:async()=>false","isMinimized:async()=>!F.visibility")
FIX=FIX.replace("minimize:async()=>{}","minimize:async()=>{F.visibility=false;F.departures.push(['minimize',performance.now()]);F.ticket=String(BigInt(F.ticket)+1n);for(const e of F.events.filter(e=>e.name==='window-dismissed'))e.cb({payload:{kind:'minimize',ticket:F.ticket}});}")
FIX=FIX.replace("hide:async()=>{}","hide:async()=>{F.departures.push(['hide',performance.now()]);if(F.hideDelay)await new Promise(r=>setTimeout(r,F.hideDelay));F.visibility=false;}")
FIX=FIX.replace("F.status.canary={leaked:false,agoS:1};return legacy;","F.status.canary={leaked:false,agoS:1};F.policy.mode='whole';return legacy;")
INIT="""Object.defineProperty(navigator,'hardwareConcurrency',{configurable:true,get:()=>16});Object.defineProperty(navigator,'deviceMemory',{configurable:true,get:()=>16});window.__surfaceStats=[];const w=Element.prototype.animate;Element.prototype.animate=function(k,o){const a=w.call(this,k,o);if(this.closest('#window-veil'))window.__surfaceStats.push({element:String(this.className),phase:document.querySelector('#window-veil')?.dataset.phase,ms:a.effect.getTiming().duration,at:performance.now(),k:a.effect.getKeyframes()});return a;};"""
CASES=[
 ('active-standard','active','standard','exit',270),('ordinary-idle','idle','standard','exit',270),('idle-experimental','idle','cinematic','exit',390),
 ('healthy-experimental','active','cinematic','exit',390),('idle-no-scope-down','down-no-scope','standard','exit',270),
 ('down-active-scope','down','standard','exit',0),('no-status','none','standard','exit',0),('stale','stale','cinematic','exit',0),
 ('partial','partial','standard','exit',0),('critical-page','active','standard','exit',0),('modal-open','active','cinematic','exit',0),('reduced','active','reduced','exit',0),
 ('static-mode','active','static','exit',0),('minimal-mode','active','minimal','exit',0),('user-contrast','active','standard','exit',0),('force-contrast','active','standard','exit',0),('double','idle','cinematic','exit',0),
 ('status-interrupt','active','cinematic','exit',0),('user-interrupt','active','cinematic','exit',None),('motion-reduced-mid','active','cinematic','exit',0), ('reduce-off-resume','active','reduced','exit',270), ('native-os-dismiss','idle','cinematic','exit',None), ('native-os-visibility','idle','cinematic','exit',None),
 ('escape-interrupt','idle','cinematic','exit',None), ('trusted-double-caption','idle','cinematic','exit',0), ('trusted-escape','idle','cinematic','exit',None),
 ('ru-mini-idle','idle','standard','exit',270,{'dim':[380,320],'dpr':1.5,'lang':'ru','theme':'dark','zoom':130,'size':'mini'}),
 ('en-mini-hd-cinema','idle','cinematic','hide',390,{'dim':[380,320],'dpr':2,'lang':'en','theme':'light','zoom':130,'size':'mini'}),
 ('ru-compact-hd','active','standard','exit',270,{'dim':[420,640],'dpr':1.5,'lang':'ru','theme':'light','zoom':130,'size':'compact'}),
 ('classic-ordinary','idle','standard','exit',270,{'dim':[1100,720],'lang':'en','theme':'dark','look':'classic'}),
 ('classic-mini-reduced','active','reduced','exit',0,{'dim':[380,320],'dpr':1.5,'lang':'ru','theme':'light','zoom':130,'size':'mini','look':'classic'}),
 ('hide-restore','idle','standard','hide',270),('hide-stalled','idle','cinematic','hide',390),('repeat-held','idle','cinematic','hide',390),('minimize-restore','idle','cinematic','minimize',0)]
def init(b,name,state,mode,action,layout=None):
 layout=layout or {};width,height=layout.get('dim',[1100,720])
 c=b.new_context(viewport={'width':width,'height':height},device_scale_factor=layout.get('dpr',1),service_workers='block',reduced_motion='reduce' if mode=='reduced' else 'no-preference')
 c.route('**/*',F['route_request']);pref={**F['PREFS'],'lookStyle':layout.get('look','glass'),'lang':layout.get('lang','en'),'theme':layout.get('theme','dark'),'size':layout.get('size','normal'),'zoom':layout.get('zoom',100),'fxMode':mode if mode in ('static','minimal') else 'adaptive' if mode=='standard' else 'max','closeToTray':action=='hide','contrast':name=='user-contrast','motionLab':{**M['lab_config'](),'enabled':mode=='cinematic','cinematic':mode=='cinematic'}}
 c.add_init_script("localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(pref))+");"+INIT+FIX)
 p=c.new_page();errors=[];outside=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('request',lambda req:outside.append(req.url) if 'nullora.test' not in req.url else None)
 p.goto('https://nullora.test/');F['wait_state'](p,'window.__centerQA?.status&&window.__centerQA?.policy')
 p.wait_for_selector('#page[data-page=home]')
 F['wait_state'](p,'window.__centerQA.visibility===true',timeout=4000)
 if mode not in ('static','minimal','reduced'):
  F['wait_state'](p,'document.documentElement.dataset.fx!=="static"',timeout=3500)
 prep=p.evaluate("""async s=>{const f=window.__centerQA,x=f.status,m=await import('/js/store.js');f.policy.mode='whole';x.state='OK';x.tunnel={alias:'happ-xray',description:'Happ Tunnel',luid:1,index:3};x.rules={...x.rules,set:'normal',verified:true,filters:20};x.lastCheck={ok:true,viaTunnel:true,agoS:1,ms:40};x.canary={agoS:1,leaked:false};x.checksEnabled=true;x.dryRun=false;
  if(['idle','down-no-scope','down','none','partial','stale'].includes(s)){
    if(s==='idle'||s==='down-no-scope'){f.policy.mode='bubble';f.policy.bubbles=f.policy.bubbles.map(b=>({...b,enabled:false}));x.state=s==='idle'?'SETUP':'DOWN';x.rules={...x.rules,filters:0,set:'off'};x.tunnel=null;x.lastCheck=null;x.setupReason='noTun';}
    if(s==='down'){x.state='DOWN';x.tunnel=null;x.lastCheck=null;}
    if(s==='none')x.state='NOCTRL';
    if(s==='partial')x.lastCheck=null;
    if(s==='stale')x.lastCheck.agoS=99000;
  }
  await m.loadPolicy();await m.refresh();return {v:(await import('/js/verdict.js')).verdict(m.store).id,mode:m.store.status?.mode,rules:m.store.status?.rules,clock:performance.now(),tier:(await import('/js/fx.js')).fx.tier()};}""",state)
 p.evaluate("()=>{window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));window.__surfaceStats.length=0;window.__centerQA.departures.length=0;}")
 if name=='critical-page':F['navigate'](p,'safety')
 if name=='modal-open':p.locator('.home-details').click();p.wait_for_selector('.dialog')
 if name=='force-contrast':p.emulate_media(forced_colors='active')
 return c,p,errors,outside,prep
def run_case(b,name,state,mode,action,want,layout=None):
 c,p,errs,ext,prep=init(b,name,state,mode,action,layout);issues=[]
 try:
  if name=='reduce-off-resume':
   p.emulate_media(reduced_motion='no-preference')
   F['wait_state'](p,'document.documentElement.dataset.fx!=="static"',timeout=3500)
  if name in ('motion-reduced-mid','trusted-double-caption','trusted-escape'):
   btn=p.locator('#titlebar [data-act=close]');btn.focus()
   p.evaluate("window.__trustedAt=0;document.querySelector('#titlebar [data-act=close]').addEventListener('click',()=>{if(!window.__trustedAt)window.__trustedAt=performance.now()},{capture:true,once:true})")
   p.keyboard.press('Enter')
   if name=='motion-reduced-mid':p.emulate_media(reduced_motion='reduce')
   elif name=='trusted-double-caption':p.keyboard.press('Enter')
   else:p.keyboard.press('Escape')
   p.wait_for_timeout(520)
   result=p.evaluate("()=>{const f=window.__centerQA;return {elapsed:f.departures.map(([a,t])=>[a,t-window.__trustedAt]),page:document.querySelector('#page').dataset.page,first:{phase:'idle'},sample:[],tracks:window.__surfaceStats,forbidden:f.forbidden};}")
  else:
   result=p.evaluate("""async({name,action})=>{const f=window.__centerQA,S=performance.now(),a=document.querySelector('#titlebar [data-act='+ (action==='minimize'?'min':'close')+']');
   const veil=document.querySelector('#window-veil'),status=()=>({t:performance.now()-S,phase:veil.dataset.phase,hidden:veil.hidden,opacity:getComputedStyle(veil.querySelector('.window-skin')).opacity,visible:f.visibility,hit:getComputedStyle(veil).pointerEvents});
   if(name==='hide-stalled')f.hideDelay=180;if(name==='repeat-held')f.hideDelay=350;
   a.click();const first=status();let changeAt=null;
   if(name==='double')setTimeout(()=>a.click(),25);if(name==='repeat-held')setTimeout(()=>a.click(),610);
   if(name==='status-interrupt')setTimeout(async()=>{f.status.state='DOWN';f.status.tunnel=null;changeAt=performance.now()-S;await(await import('/js/store.js')).refresh();},35);
   if(name==='native-os-dismiss')setTimeout(()=>{f.visibility=false;f.ticket=String(BigInt(f.ticket)+1n);for(const l of f.events.filter(x=>x.name==='window-dismissed'))l.cb({payload:{kind:'os-hide',ticket:f.ticket}});},35);
   if(name==='native-os-visibility')setTimeout(()=>{f.visibility=false;Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))},35);
   if(name==='escape-interrupt')setTimeout(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})),30);
   if(name==='user-interrupt')setTimeout(()=>{const b=document.querySelector('#nav button[data-page=safety]');b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0}));b.click()},35);
   const sample=[];for(const t of [40,80,110,200,300]){await new Promise(r=>setTimeout(r,t));sample.push(status())}
   return {first,sample,changeAt,elapsed:f.departures.map(([x,t])=>[x,t-S]),page:document.querySelector('#page').dataset.page,tracks:window.__surfaceStats,forbidden:f.forbidden};}""",{'name':name,'action':action})
  dispatch=result['elapsed']
  if want is None:
   if dispatch or (name=='user-interrupt' and result['page']!='safety'):issues.append(['new safety/OS intent did not win',dispatch])
  elif len(dispatch)!=1 or dispatch[0][0]!=action:issues.append(['wrong dispatch',dispatch])
  elif want==0:
   ceiling=125 if name in ('double','status-interrupt','motion-reduced-mid','trusted-double-caption') else 38
   if dispatch[0][1]>ceiling:issues.append(['unsafe/abort path delayed',dispatch])
  elif not (want-30<=dispatch[0][1]<=want+80):issues.append(['bounded departure timing',want,dispatch,prep])
  if want and (result['first']['phase'] not in ('exit','hide') or result['first']['hit']!='none' or not any(x['ms']==want for x in result['tracks'])):issues.append('actual full window phase absent')
  if name=='hide-stalled' and dispatch:
   near=[v for v in result['sample'] if dispatch[0][1]<=v['t']<dispatch[0][1]+150]
   if not near or not any(v['phase']=='hide' and not v['hidden'] and float(v['opacity'])>.8 for v in near):issues.append(['final frame not held through hide acknowledgment',near])
  if name in ('hide-restore','minimize-restore','hide-stalled','en-mini-hd-cinema'):
   p.evaluate("""()=>{const f=window.__centerQA;f.visibility=true;f.ticket=String(BigInt(f.ticket)+1n);window.__surfaceStats.length=0;for(const l of f.events.filter(x=>x.name==='window-presented'))l.cb({payload:{kind:'restore',ticket:f.ticket}});}""")
   p.wait_for_timeout(110)
   rest=p.evaluate("""()=>({phase:document.querySelector('#window-veil').dataset.phase,tracks:window.__surfaceStats.slice(),visibility:window.__centerQA.visibility})""")
   result['restore']=rest;p.screenshot(path=str(out/(name+'-restore.png')),animations='allow')
   if rest['phase']!='restore' or not rest['tracks']:issues.append(['missing actual full surface restore gesture',rest['phase']])
  if errs or ext:issues.append(['errors',errs,ext])
  if result['forbidden']:issues.append(['forbidden native',result['forbidden']])
  F['no_mutation'](p);F['no_private'](p)
  ret={'case':name,'layout':layout,'fixture':prep,'result':result,'issues':issues};print(name,prep['v'],dispatch,'issues',issues,flush=True);return ret
 finally:c.close()
with F['sync_playwright']() as pw:
 b=pw.chromium.launch(executable_path=str(F['EDGE']),headless=True,args=['--disable-background-networking','--disable-sync','--disable-component-update','--disable-gpu']);rows=[]
 try:
  for case in CASES:
   try:rows.append(run_case(b,*case))
   except Exception as exc:rows.append({'case':case[0],'issues':[str(exc)[:800]]});print(case[0],str(exc)[:400],flush=True)
 finally:b.close()
(out/'departure-metrics.json').write_text(json.dumps(rows,indent=1,ensure_ascii=False),encoding='utf8');print('TOTAL',len(rows),'FAIL',sum(bool(x['issues']) for x in rows),flush=True)
if any(x['issues'] for x in rows):raise SystemExit(1)
