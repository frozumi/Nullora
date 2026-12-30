"""Actual-entry deterministic motion frame sequence from exact older/new source.
No native service, no installed app. Virtual JS clock, seeded random, local
fixture. The comparison normalizes dimensions, not artwork or palette.
"""
import argparse,datetime,hashlib,json,runpy,sys
from pathlib import Path
from PIL import Image,ImageDraw
P=argparse.ArgumentParser();P.add_argument('legacy',type=Path);P.add_argument('candidate',type=Path);P.add_argument('output',type=Path);A=P.parse_args();OUT=A.output;OUT.mkdir(exist_ok=True,parents=True)
TIMES=[0,90,220,480,900,1400]
SCENES=[('loss','DOWN',False),('return','OK',True),('checking','CHECKING',True),('pause','PAUSED',True)]
measure="""async()=>{const s=(await import('/js/stage.js')).allStages().find(x=>x.hero&&x.host.closest('#page')),b=s.host.getBoundingClientRect(),a=s.symbol.el;return {id:s.id,reading:a.dataset.reading||a.dataset.face,t:performance.now(),size:s.size,dpr:s.dpr,box:{x:b.x,y:b.y,width:b.width,height:b.height},target:s.target,values:Object.fromEntries(Object.entries(s.v).map(([k,x])=>[k,x.x])),velocities:Object.fromEntries(Object.entries(s.v).map(([k,x])=>[k,x.v])),pulses:s.pulses.map(x=>[x.t,x.fail]),ripples:s.ripples.map(x=>[x.p,x.power]),particles:s.particles.filter(x=>!x.dust).map(x=>[x.life,x.x/s.size,x.y/s.size,x.vx/s.size,x.vy/s.size]),progress:s.progressShown,canvas:s.canvas.toDataURL(),track:s.symbol.el.getAnimations({subtree:true}).filter(x=>x.effect).map(x=>[x.effect.getTiming().duration,x.effect.getTiming().easing])};}"""
def scan(browser,root,side):
 F=runpy.run_path(str(root/'crates/nullora-ui/tests/preview-control-center-acceptance.py'));fi=F['FIXTURE'].replace("F.status.canary={leaked:false,agoS:1};return legacy;","F.status.canary={leaked:false,agoS:1};F.policy.mode='whole';return legacy;")
 c=browser.new_context(viewport={'width':1100,'height':720},service_workers='block');c.route('**/*',F['route_request']);c.add_init_script("localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps({**F['PREFS'],'lookStyle':'glass' if side=='new' else 'classic','lang':'en','theme':'dark','fxMode':'max'}))+");Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>16});Object.defineProperty(navigator,'deviceMemory',{get:()=>16});"+fi)
 rows=[]
 try:
  p=c.new_page();errs=[];p.on('pageerror',lambda e:errs.append(str(e)));p.clock.install();p.goto('https://nullora.test/');F['wait_state'](p,'window.__centerQA?.status&&window.__centerQA?.policy');p.evaluate("async()=>{let m=await import('/js/store.js');await m.loadPolicy();await m.refresh();await document.fonts.ready;}")
  # No decorative overlays competing with the old Stage during frame measurements.
  p.keyboard.press('Escape');p.clock.run_for(1200)
  moment=p.evaluate('Date.now()+250')
  p.clock.pause_at(datetime.datetime.fromtimestamp(moment/1000,datetime.timezone.utc))
  for scene,state,tunnel in SCENES:
   p.evaluate("""async([scene,state,tunnel])=>{let seed=1234;Math.random=()=>((seed=seed*16807%2147483647)/2147483647);const m=await import('/js/store.js'),s=window.__centerQA.status;s.state=state;s.tunnel=tunnel?{alias:'happ-xray',description:'Happ Tunnel',luid:1,index:5}:null;s.lastCheck=tunnel?{agoS:1,ok:true,viaTunnel:true,ms:30}:{agoS:1,ok:false,viaTunnel:false,ms:0};if(state==='PAUSED')s.pauseLeftS=60;await m.refresh();}""",[scene,state,tunnel])
   previous=0;base=p.evaluate("performance.now()")
   for t in TIMES:
    if t>previous:p.clock.run_for(t-previous)
    receipt=p.evaluate(measure);rect=receipt.pop('box');canvas=receipt.pop('canvas');receipt['canvasDigest']=hashlib.sha256(canvas.encode()).hexdigest()
    screenshot=OUT/f'{side}-{scene}-{t:04}.png';p.screenshot(path=str(screenshot),animations='allow',clip=rect)
    receipt.update({'scene':scene,'frame':t,'elapsed':receipt['t']-base,'screenshot':screenshot.name})
    rows.append(receipt);previous=t
   print(side,scene,len(TIMES),'actual frames',flush=True)
   p.clock.run_for(100)
  F['no_mutation'](p);F['no_private'](p);assert not errs,errs
 finally:c.close()
 return rows
def main():
 F=runpy.run_path(str(A.candidate/'crates/nullora-ui/tests/preview-control-center-acceptance.py'))
 with F['sync_playwright']() as pw:
  b=pw.chromium.launch(executable_path=str(F['EDGE']),headless=True,args=['--disable-background-networking','--disable-sync','--disable-gpu','--disable-component-update'])
  try:old=scan(b,A.legacy,'old');new=scan(b,A.candidate,'new')
  finally:b.close()
 diffs=[]
 for x,y in zip(old,new):
  assert (x['scene'],x['frame'])==(y['scene'],y['frame'])
  ds=max(abs(x['values'][k]-y['values'][k]) for k in x['values'])
  diffs.append({'scene':x['scene'],'ms':x['frame'],'same-id':x['id']==y['id'],'same-target':x['target']==y['target'],'max-spring-delta':round(ds,5),'old-ripples':x['ripples'],'new-ripples':y['ripples'],'old-particles':len(x['particles']),'new-particles':len(y['particles']),'old-progress':x['progress'],'new-progress':y['progress']})
 (OUT/'frame-comparison.json').write_text(json.dumps({'legacy':old,'candidate':new,'differences':diffs},indent=1),encoding='utf8')
 print('COMPARE',len(diffs),'corresponding frames',max(x['max-spring-delta'] for x in diffs),'max normalized spring delta',flush=True)
 assert all(x['same-id'] and x['same-target'] for x in diffs),'Mapped frame target differs from old renderer'
 for scene,_,_ in SCENES:
  canvas=Image.new('RGB',(1170,445),'#17191c');d=ImageDraw.Draw(canvas)
  for j,side in enumerate(('old','new')):
   for i,t in enumerate(TIMES):
    p=OUT/f'{side}-{scene}-{t:04}.png';im=Image.open(p).convert('RGB');im.thumbnail((180,180),Image.Resampling.LANCZOS);x=i*195+8;y=j*219+22;canvas.paste(im,(x,y));d.text((x,y-16),f'{side} {t} ms',fill='white')
  canvas.save(OUT/f'{scene}-paired.jpg',quality=90)
if __name__=='__main__':main()
