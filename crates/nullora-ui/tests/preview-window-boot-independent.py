"""Independent isolated actual-entry lifecycle QA. Async route gate holds the
real main.js response and simulates service lag. Native bridge is inert and
records only dispatch; no processes, service, or OS windows are controlled.
"""
import asyncio,hashlib,json,mimetypes,runpy,sys,time
from pathlib import Path
from urllib.parse import urlsplit,unquote
from playwright.async_api import async_playwright
ROOT=Path(sys.argv[1]).resolve(); OUT=Path(sys.argv[2]); OUT.mkdir(exist_ok=True,parents=True)
F=runpy.run_path(str(ROOT/'crates/nullora-ui/tests/preview-control-center-acceptance.py'));UI=ROOT/'crates/nullora-ui/ui'
FIX=F['FIXTURE']
FIX=FIX.replace("calls:[],events:[]","ticket:\"0\",lifecycle:[],windowTimes:[],vis:false,hidden:false,calls:[],events:[]")
FIX=FIX.replace("F.status.canary={leaked:false,agoS:1};return legacy;","F.status.canary={leaked:false,agoS:1}; F.policy.mode='whole';return legacy;")
FIX=FIX.replace("if(req.cmd==='status'){","if(req.cmd==='status'){ if(F.heldStatus)await new Promise(resolve=>{F.releaseStatus=resolve});")
FIX=FIX.replace("case 'set_tray_language':case 'set_tray_notifications':return true;","case 'window_shell_ready':case 'window_shell_painted':case 'window_ui_ready':case 'window_ready':case 'window_presented':F.windowTimes.push([cmd,performance.now()]);if(cmd==='window_shell_ready'||cmd==='window_shell_painted'){F.vis=true;for(const item of F.events.filter(e=>e.name==='window-presented'))item.cb({payload:{kind:'cold',ticket:F.ticket}});}return F.ticket;case 'exit_app':if(args.ticket!==F.ticket){F.forbidden.push('stale exit ticket');throw Error('window:stale');}F.lifecycle.push(['exit',performance.now()]);return true;case 'window_hide':if(args.ticket!==F.ticket){F.forbidden.push('stale hide ticket');throw Error('window:stale');}F.vis=false;F.lifecycle.push(['hide',performance.now()]);return true;case 'set_tray_language':case 'set_tray_notifications':return true;")
FIX=FIX.replace("isVisible:async()=>true","isVisible:async()=>F.vis").replace("isMinimized:async()=>false","isMinimized:async()=>!F.vis").replace("minimize:async()=>{}","minimize:async()=>{F.vis=false;F.lifecycle.push(['minimize',performance.now()]);}").replace("hide:async()=>{}","hide:async()=>{F.vis=false;F.lifecycle.push(['hide',performance.now()]);}")
assert "'window_shell_painted'" in FIX and "'exit'" in FIX
PREFS={**F['PREFS'],'lookStyle':'glass','fxMode':'max','closeToTray':False,'onboarded':True}
INIT=r"""(() => {
  Object.defineProperty(navigator,'hardwareConcurrency',{configurable:true,get:()=>16});Object.defineProperty(navigator,'deviceMemory',{configurable:true,get:()=>16});
  window.__observations={anims:[],changes:[]};const obs=window.__observations,old=Element.prototype.animate;
  Element.prototype.animate=function(k,o){const a=old.call(this,k,o);obs.anims.push({at:performance.now(),tag:this.tagName,id:this.id,cls:String(this.className),duration:a.effect.getTiming().duration,frames:a.effect.getKeyframes()});return a;};
  for(const e of ['animationstart','animationend','animationcancel','transitionrun','transitionend','transitioncancel'])document.addEventListener(e,x=>obs.changes.push({e,id:x.target.id,cls:String(x.target.className),at:performance.now(),name:x.animationName||x.propertyName}),true);
})();"""
MEASURE=r"""()=>{const veil=document.querySelector('#window-veil'),root=document.querySelector('#app'),page=document.querySelector('#page'),html=document.documentElement,rect=e=>e?.getBoundingClientRect().toJSON(),hit=e=>{const b=e.getBoundingClientRect();return e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));},s=e=>e?(()=>{const c=getComputedStyle(e);return {opacity:c.opacity,display:c.display,visibility:c.visibility,pointer:c.pointerEvents,transform:c.transform,animation:c.animationName}})():null;
return {at:performance.now(),veil:s(veil),phase:veil?.dataset.phase,veilRect:rect(veil),shell:s(root),shellRect:rect(root),page:s(page),pageRoute:page?.dataset.page,homeTitle:page?.querySelector('.state-title')?.textContent,criticalTargets:[...page.querySelectorAll('.home-check,.home-whole,.home-recovery')].map(hit),visibleText:veil?.innerText,aria:veil?.getAttribute('aria-hidden'),rootAttrs:{...html.dataset},activeEffects:document.getAnimations().filter(a=>a.playState==='running').map(a=>({tag:a.effect?.target?.tagName,cls:String(a.effect?.target?.className),id:a.effect?.target?.id,duration:a.effect?.getTiming().duration})),obs:window.__observations,windowTimes:window.__centerQA?.windowTimes||[],dispatches:window.__centerQA?.lifecycle||[],calls:window.__centerQA?.calls?.map(c=>c.cmd)||[]};}"""
def routes(path):
 clean=unquote(path).lstrip('/')
 base=ROOT if clean.startswith('assets/') else UI
 candidate=(base/(clean or 'index.html')).resolve()
 if not candidate.is_relative_to(base.resolve()) or not candidate.is_file():return None,None
 mime=mimetypes.guess_type(str(candidate))[0] or 'application/octet-stream'
 return candidate,'text/javascript' if candidate.suffix=='.js' else mime
async def context(browser,lang,theme,dim,zoom,kind,hold=False,fail=False,tray=False):
 preset={**PREFS,'lang':lang,'theme':theme,'zoom':zoom,'size':'mini' if dim[1]<=330 else 'compact' if dim[0]<500 else 'normal','closeToTray':tray,'fxMode':'static' if kind=='reduced' else 'adaptive' if kind=='standard' else 'max'}
 # Use exact production preferences from the original acceptance helper, not invented options.
 H=runpy.run_path(str(ROOT/'crates/nullora-ui/tests/preview-motion-lab-acceptance.py'));cfg={**H['lab_config'](),'cinematic':kind=='cinematic'}
 if kind=='cinematic':preset['motionLab']=cfg
 else:preset['motionLab']={**cfg,'enabled':False,'cinematic':False}
 C=await browser.new_context(viewport={'width':dim[0],'height':dim[1]},service_workers='block',reduced_motion='reduce' if kind=='reduced' else 'no-preference')
 gate=asyncio.Event(); ext=[];errors=[]
 async def intercept(route):
  v=urlsplit(route.request.url)
  if v.netloc!='nullora.test' or v.scheme!='https':
   ext.append(route.request.url);await route.abort();return
  fn,mime=routes(v.path)
  if not fn:await route.fulfill(status=404,body='');return
  if hold and v.path=='/js/main.js':
   await gate.wait()
   if fail:await route.fulfill(status=503,body='');return
  headers={}
  if fn.name=='index.html':
   csp=json.loads((UI.parent/'tauri.conf.json').read_text(encoding='utf-8-sig'))['app']['security']['csp'];headers={'Content-Security-Policy':csp}
  await route.fulfill(status=200,content_type=mime,path=str(fn),headers=headers)
 await C.route('**/*',intercept)
 await C.add_init_script('localStorage.setItem("nullora.prefs",'+json.dumps(json.dumps(preset))+');'+INIT+FIX+';window.__centerQA.heldStatus='+('true' if hold and not fail else 'false')+';')
 P=await C.new_page()

 P.on('pageerror',lambda e:errors.append(str(e)))
 return C,P,gate,errors,ext
async def sample(P,name,rows):
 z=await P.evaluate(MEASURE);rows.append({'name':name,'measurement':z})
 await P.screenshot(path=str(OUT/(name+'.png')),animations='allow',timeout=5000)
 return z
async def boot_case(browser,lang,theme,dim,zoom,kind,fail=False):
 tag=f'{lang}-{theme}-{dim[0]}-{kind}'+('-failed' if fail else '')
 C,P,gate,errs,ext=await context(browser,lang,theme,dim,zoom,kind,hold=True,fail=fail)
 rows=[];issues=[]
 try:
  await P.goto('https://nullora.test/',wait_until='commit')
  await P.wait_for_selector('#window-mark-ready',state='attached',timeout=3500)
  deadline=time.monotonic()+2.4
  while time.monotonic()<deadline:
   if await P.evaluate('()=>window.__centerQA?.windowTimes?.some(x=>x[0]==="window_shell_ready")===true'):break
   await P.wait_for_timeout(30)
  await P.wait_for_timeout(100)
  before=await sample(P,tag+'-before-main',rows)
  if not before['veilRect'] or before['veilRect']['height']<dim[1]*.9 or before['veil']['display']=='none':issues.append(['no full-window visible first-paint shell',before['veil']])
  if not before['windowTimes'] or len(before['windowTimes'])!=1:issues.append('native first frame signal missing or duplicate before main release')
  if 'Nullora' not in before['visibleText'] or ('Открытие приложения' if lang=='ru' else 'Opening app') not in before['visibleText']:issues.append('missing localized brand/loading label')
  gate.set()
  if fail:
   await P.wait_for_timeout(6400)
   bad=await sample(P,tag+'-failure',rows)
   # Exact status copy/retry selectors checked once contract landed.
   if not bad['veil'] or bad['veil']['display']=='none':issues.append('module error shows blank')
   if not await P.locator('[data-window-retry]').is_visible():issues.append('module error has no visible Retry')
   close=P.locator('[data-window-close]');
   if not await close.is_visible():issues.append('module failure has no early Close')
   else:
    await close.click();
    if not await P.evaluate('()=>window.__centerQA.lifecycle.some(x=>x[0]==="exit")'):issues.append('early close did not dispatch')
  else:
   await P.wait_for_selector('#page[data-page=home]',timeout=4500)
   early=await sample(P,tag+'-first-mount',rows)
   await P.wait_for_timeout(200)
   mid=await sample(P,tag+'-mid-reveal',rows)
   await P.wait_for_timeout(1080)
   settled=await sample(P,tag+'-while-service-held',rows)
   # Layout and native shell should reveal without waiting for service response.
   if settled['pageRoute']!='home' or settled['shell']['display']=='none':issues.append('service-held hides real UI')
   if len(early['criticalTargets'])!=3 or not all(early['criticalTargets']):issues.append('entrance overlay blocks a Home action')
   if 'неизвестно' not in (settled['homeTitle'] or '').lower() and 'unknown' not in (settled['homeTitle'] or '').lower():issues.append('unsupported Home statement while IPC held')
   if settled['veil'] and settled['veil']['display']!='none':issues.append('full veil did not release while service held')
   if not before['windowTimes']:issues.append('native first frame signal did not occur')
   if kind=='reduced' and early['activeEffects']:issues.append('actual animation remains under OS reduce')
   if kind!='reduced':
    durations=[a['duration'] for a in early['obs']['anims'] if a['cls'].startswith('window-')]+[a['duration'] for a in mid['obs']['anims'] if a['cls'].startswith('window-')]
    if (1080 if kind=='cinematic' else 760) not in durations:issues.append('missing actual full-window entrance animation')
   if await P.evaluate("()=>window.__centerQA?.releaseStatus!==undefined"):
    await P.evaluate("()=>{window.__centerQA.heldStatus=false;window.__centerQA.releaseStatus();}")
   await P.wait_for_timeout(200)
   await sample(P,tag+'-ready',rows)
  if errs and not fail:issues.append(['console',errs])
  forbidden=await P.evaluate('()=>window.__centerQA?.forbidden||[]')
  if forbidden:issues.append(['forbidden fixture commands',forbidden])
  if ext:issues.append(['external',ext])
 finally:
  gate.set();await C.close()
 print(tag,'issues',issues,flush=True)
 return rows,issues
async def main():
 allrows=[];bad=[]
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(executable_path=str(F['EDGE']),headless=True,args=['--disable-sync','--disable-background-networking','--disable-component-update','--disable-gpu'])
  try:
   for lang,theme,size,z,kind in [('ru','dark',(1100,720),100,'standard'),('en','light',(1100,720),100,'cinematic'),('ru','dark',(380,320),130,'cinematic'),('en','light',(380,320),130,'reduced')]:
    rows,issues=await boot_case(browser,lang,theme,size,z,kind);allrows.extend(rows);bad.extend(issues)
   rows,issues=await boot_case(browser,'ru','dark',(380,320),130,'standard',fail=True);allrows.extend(rows);bad.extend(issues)
  finally:await browser.close()
 (OUT/'boot-metrics.json').write_text(json.dumps({'rows':allrows,'issues':bad},ensure_ascii=False,indent=1),encoding='utf8')
 print('Total rows',len(allrows),'issues',len(bad),flush=True)
 if bad:raise SystemExit(1)
if __name__=='__main__':asyncio.run(main())
