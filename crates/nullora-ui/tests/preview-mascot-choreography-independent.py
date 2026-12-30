"""Independent old-to-new mascot choreography acceptance.
Runs actual main HTML and native-mock bridge in closed headless Edge.
Record legacy Stage and Symbol methods, actual canvas and WAAPI; no native app.
"""
import argparse,hashlib,io,json,runpy,sys
from pathlib import Path
from PIL import Image
from urllib.parse import urlsplit
AP=argparse.ArgumentParser();AP.add_argument('root',type=Path);AP.add_argument('output',type=Path);AP.add_argument('--reference',action='store_true');AP.add_argument('--side-stress',action='store_true');AP.add_argument('--compare-with',type=Path);A=AP.parse_args();A.output.mkdir(parents=True,exist_ok=True)
F=runpy.run_path(str(A.root/'crates/nullora-ui/tests/preview-control-center-acceptance.py'))
FIXTURE=F['FIXTURE']
NEEDLE="F.status.canary={leaked:false,agoS:1};return legacy;"
assert FIXTURE.count(NEEDLE)==1
FIXTURE=FIXTURE.replace(NEEDLE,"F.status.canary={leaked:false,agoS:1};F.policy.mode='whole';return legacy;")
SETUP="""(() => {let seed=1357;Math.random=()=>((seed=seed*16807%2147483647)/2147483647);
Object.defineProperty(navigator,'hardwareConcurrency',{configurable:true,get:()=>16});
Object.defineProperty(navigator,'deviceMemory',{configurable:true,get:()=>16});
window.__authored={events:[],anims:[]};
const wa=Element.prototype.animate;Element.prototype.animate=function(frames,opt){const a=wa.call(this,frames,opt);if(this.closest('.stage,.glass-visual')){window.__authored.anims.push({element:this.nodeName,cls:this.getAttribute('class'),k:a.effect.getKeyframes().map(({computedOffset,easing,offset,...v})=>({easing,offset,...v})),d:a.effect.getTiming().duration,e:a.effect.getTiming().easing,time:performance.now()});}return a;}
})();"""
STAGE_WATCH="""async () => {const mod=await import('/js/stage.js');
const stage=mod.allStages().find(s=>s.hero&&s.host.closest('#page'));
if(!stage){return null;}window.__actor=stage;
for (const method of ['set','moment','ripple','pulse','burst','stopEffects','snap','wakeUp','pointerDown','pointerMove','pointerUp']) {
 const f=stage[method];if(typeof f!=='function')continue;
 stage[method]=function(...args){const capture=args.map(x=>x&&typeof x==='object'?('clientX' in x?{x:x.clientX,y:x.clientY}:Array.isArray(x)?x:{id:x.id??null,progress:x.progress??null,icons:x.icons?.length??null}):x);
 const result=f.apply(this,args);if(method==='set')capture.push({applied:this.id,progress:this.progress});window.__authored.events.push([method,...capture]);return result};
}
const sym=stage.symbol;
for(const method of ['setFace','setTone','glitch','blink','shake','bounce','intro','glint']){const f=sym?.[method];if(typeof f!=='function')continue;sym[method]=function(...args){const r=f.apply(this,args);window.__authored.events.push(['symbol.'+method,...args]);return r};}
return {id:stage.id,klass:stage.host.className,tier:stage.tier()};}"""
SNAP="""() =>{const a=window.__actor;const b=e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(x=>Math.round(x*10)/10)},visibility=e=>e?.checkVisibility({checkOpacity:true})&&b(e)[2]>0&&b(e)[3]>0;
const canvas=a.canvas,sym=a.symbol.el,page=document.querySelector('#page');const critical=[...page.querySelectorAll('.home-check,.home-whole,.home-recovery')].map(e=>{let z=e.getBoundingClientRect();return e.contains(document.elementFromPoint(z.x+z.width/2,z.y+z.height/2));});const ink=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;let nonEmpty=0;for(let i=3;i<ink.length;i+=4)if(ink[i]>0)nonEmpty++;
const result={id:a.id,tier:a.tier(),target:a.target,values:Object.fromEntries(Object.entries(a.v).map(([k,v])=>[k,[v.x,v.v]])),progress:a.progress,shownProgress:a.progressShown,symbol:{...sym.dataset},hostBox:b(a.host),canvasBox:b(canvas),symbolBox:b(sym),canvasVisible:visibility(canvas),symbolVisible:visibility(sym),inkPixels:nonEmpty,wrapTransform:a.wrap.style.transform,look:a.look,frames:a.stats.frames,particles:a.particles.length,pulses:a.pulses.length,ripples:a.ripples.length,boxes:a.boxes.length,events:window.__authored.events.slice(),animations:window.__authored.anims.slice(),title:document.querySelector('.state-title')?.textContent,critical,dpr:devicePixelRatio,over:[page.scrollWidth-page.clientWidth,page.scrollHeight-page.clientHeight],page:b(page)};
return result;}"""
STEPS=[
 ('active','OK',"s.tunnel=good;s.lastCheck=check(60);s.pauseLeftS=null;",'active'),
 ('pulse-fresh','OK',"s.lastCheck=check(0);",'active'),
 ('down','DOWN',"s.tunnel=null;s.lastCheck={ok:false,viaTunnel:false,agoS:1,ms:0};",'down'),
 ('recovering','STALE',"s.tunnel=good;s.lastCheck=check(1);",'recovering'),
 ('return-active','OK',"s.tunnel=good;s.lastCheck=check(1);",'active'),
 ('checking','CHECKING',"s.tunnel=good;",'checking'),
 ('paused','PAUSED',"s.pauseLeftS=60;",'paused'),
 ('pause-tick','PAUSED',"s.pauseLeftS=30;",'paused'),
 ('lock','LOCKDOWN',"s.rules.set='lockdown';s.pauseLeftS=null;",'lockdown'),
 ('breach','BREACH',"s.rules.set='normal';s.canary={agoS:1,leaked:true};",'breach'),
 ('error','SETUP',"s.setupReason='noAdmin';s.canary={agoS:1,leaked:false};",'error'),
 ('released','SETUP',"s.setupReason='released';s.lastCheck=null;s.tunnel=null;",'released'),
 ('dry','OK',"s.setupReason=null;s.dryRun=true;s.tunnel=good;s.lastCheck=check(1);",'dry'),
 ('unknown','NOCTRL',"s.dryRun=false;",'unknown'),
 ('compat','OK',"s.tunnel={alias:'WireGuard',description:'WireGuard Tunnel',luid:2,index:4};s.lastCheck=check(1);",'compat'),
 ('partial','OK',"s.lastCheck=null;",'partial')]
def fresh(browser,lang,theme,viewport,zoom,level,look,side=None,dpr=1):
 c=browser.new_context(viewport={'width':viewport[0],'height':viewport[1]},device_scale_factor=dpr,service_workers='block',reduced_motion='no-preference' if level!='static' else 'reduce');c.route('**/*',F['route_request'])
 prefs={**F['PREFS'],'lang':lang,'theme':theme,'zoom':zoom,'size':'mini' if viewport[1]<400 else 'compact' if viewport[0]<500 else 'normal','lookStyle':look,'fxMode':level}
 if side:prefs['dockLayout']={'edge':side,'scale':'large','labels':'large','folded':False}
 c.add_init_script('localStorage.setItem("nullora.prefs",'+json.dumps(json.dumps(prefs))+');'+SETUP+FIXTURE)
 p=c.new_page();errors=[];ext=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('request',lambda req:ext.append(req.url) if urlsplit(req.url).netloc not in ('nullora.test','') else None)
 p.goto('https://nullora.test/');F['wait_state'](p,'window.__centerQA?.status&&window.__centerQA?.policy')
 p.wait_for_selector('#page[data-page=home]');p.evaluate("async()=>{const m=await import('/js/store.js');await m.loadPolicy();await m.refresh();await document.fonts.ready}")
 return c,p,errors,ext
def scan(browser,lang,theme,viewport,zoom,level,look,side=None,dpr=1):
 c,p,errs,ext=fresh(browser,lang,theme,viewport,zoom,level,look,side,dpr);name=f'{lang}-{theme}-{viewport[0]}-{level}-{look}'+('-'+side if side else '');issues=[];rows=[]
 try:
  watched=p.evaluate(STAGE_WATCH)
  if not watched:return {'case':name,'watch':None,'fail':['No true Stage mounted in Home']},[]
  for test,state,script,expected in STEPS:
   p.evaluate("()=>{window.__authored.events.length=0;window.__authored.anims.length=0;}")
   val=p.evaluate("async()=>{const s=window.__centerQA.status,good={alias:'happ-xray',description:'Happ Tunnel',index:7,luid:42},check=age=>({ok:true,viaTunnel:true,agoS:age,ms:35});s.state="+json.dumps(state)+";"+script+"const m=await import('/js/store.js');await m.refresh();return (await import('/js/verdict.js')).verdict(m.store).id;}")
   p.wait_for_timeout(180 if level!='static' else 80)
   z=p.evaluate(SNAP);z.update({'step':test,'verdict':val,'expected':expected})
   rows.append(z)
   if val!=expected:issues.append([test,'fixture produced unexpected verdict',val,expected])
   if not z['canvasVisible'] or not z['symbolVisible'] or not z['inkPixels']:issues.append([test,'stage not visible'])
   if z['over'][0]>2 or z['over'][1]>2:issues.append([test,'overflow',z['over']])
   if not A.reference and (len(z['critical'])!=3 or not all(z['critical'])):issues.append([test,'Home critical hit target obscured',z['critical']])
   if level=='static' and any(z[k] for k in ('particles','pulses','ripples')):issues.append([test,'motion under reduced/static',z['particles'],z['pulses'],z['ripples']])
   path=A.output/(name+'-'+test+'.png')
   x,y,w,h=z['hostBox']; p.screenshot(path=str(path),animations='allow',clip={'x':max(0,x),'y':max(0,y),'width':min(w,viewport[0]-max(0,x)),'height':min(h,viewport[1]-max(0,y))})
  # The real protected Home remains interactive. Move pointer to one edge of the visible stage and drag inside, without touching or launching apps.
  m=rows[-1]['hostBox'];x,y,w,h=m
  p.mouse.move(x+w*.25,y+h*.27);p.wait_for_timeout(130);p.mouse.down();p.mouse.move(x+w*.73,y+h*.35,steps=7);p.mouse.up();p.wait_for_timeout(110)
  final=p.evaluate(SNAP)
  live=level!='static'
  if live and h>40 and not any(ev[0]=='pointerMove' for ev in final['events']):issues.append(['pointer','stage was not a pointer target'])
  F['no_mutation'](p);F['no_private'](p)
  if errs or ext:issues.append(['errors',errs,ext])
  summary={'case':name,'watch':watched,'fail':issues,'pointer':{'transform':final['wrapTransform'],'look':final['look'],'events':final['events'][-18:]}}
  print(name,len(rows),'checks',len(issues),'issues',str(issues[:3])[:400],flush=True)
  return summary,rows
 finally:c.close()
def main():
 cases=[('ru','dark',(1100,720),100,'max'),('en','light',(1100,720),100,'max'),('ru','dark',(420,640),130,'balanced'),('en','light',(380,320),130,'static')]
 reports=[];allrows=[]
 with F['sync_playwright']() as pw:
  b=pw.chromium.launch(executable_path=str(F['EDGE']),headless=True,args=['--disable-gpu','--disable-sync','--disable-component-update','--disable-background-networking'])
  try:
   for lang,theme,dim,z,mode in cases:
    summary,rows=scan(b,lang,theme,dim,z,mode,'classic' if A.reference else 'glass');reports.append(summary);allrows.append(rows)
   if A.side_stress and not A.reference:
    for lang,theme,side,dpr in [('ru','dark','left',1.5),('en','light','right',2)]:
     summary,rows=scan(b,lang,theme,(380,320),130,'balanced','glass',side,dpr);reports.append(summary);allrows.append(rows)
  finally:b.close()
 (A.output/'motion-traces.json').write_text(json.dumps({'cases':reports,'steps':allrows},ensure_ascii=False,indent=1),encoding='utf8')
 print('STATUS',[(r['case'],len(r['fail'])) for r in reports],flush=True)
 if A.compare_with:compare(A.compare_with,allrows)
 if not A.reference and any(r['fail'] for r in reports):raise SystemExit(1)
def compare(legacy,actual):
    source=json.loads(legacy.read_text(encoding='utf8'))
    def signature(row):
        effects=[]
        for e in row['events']:
            # Static snaps/cleanup can run a different number of RAFs. Face ids
            # are different artwork. Compare actual choreographic commands.
            if e[0] in ('set','symbol.setFace','symbol.setTone','symbol.intro','snap','stopEffects'): continue
            effects.append(e[:2] if e[0]=='burst' else e)
        frames=[(a['d'],a['e'],json.dumps(a['k'],sort_keys=True)) for a in row['animations'] if a['d']!=220]
        return effects,frames
    measures=[];fail=[]
    if len(source['steps'])>len(actual):raise AssertionError('Missing viewport cases')
    for old,new in zip(source['steps'],actual):
        if len(old)!=len(new):raise AssertionError('Missing state transitions')
        for a,b in zip(old,new):
            ev0,fx0=signature(a);ev1,fx1=signature(b)
            # Idle blink and glint can legally occur between transitions and
            # are independently tested by preview-mascot-idle-independent.py.
            # All non-idle keyframes must exactly match duration and easing.
            def dedup_idle(frames,events):
                active={e[0] for e in events}
                return sorted(x for x in frames if not (
                    x[0]==170 and 'symbol.blink' not in active or
                    x[0]==650 and 'symbol.glint' not in active))
            r={'step':a['step'],'sameId':a['id']==b['id'],'sameTarget':a['target']==b['target'],
               'sameEffects':ev0==ev1,'sameKeyframes':dedup_idle(fx0,ev0)==dedup_idle(fx1,ev1)}
            measures.append(r)
            if not all(v for k,v in r.items() if k!='step'):fail.append(r)
    (A.output/'comparison.json').write_text(json.dumps({'rows':measures,'fail':fail},indent=1),encoding='utf8')
    print('Comparison',len(measures),'exact meaningful traces; failures',len(fail),flush=True)
    if fail:raise SystemExit(1)
if __name__=='__main__':main()
