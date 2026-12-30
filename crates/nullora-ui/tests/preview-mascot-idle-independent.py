"""Test actual mounted mascot long-running idle animation and wake lifecycle.
Playwright virtual clock accelerates browser-local time only; no OS activity.
"""
import sys,runpy,json
from pathlib import Path
from urllib.parse import urlsplit
r=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(exist_ok=True,parents=True)

F=runpy.run_path(str(r/'crates/nullora-ui/tests/preview-control-center-acceptance.py'))
init=F['FIXTURE'].replace("F.status.canary={leaked:false,agoS:1};return legacy;","F.status.canary={leaked:false,agoS:1};F.policy.mode='whole';return legacy;")
patch="""(() => {let seed=42;Math.random=()=>((seed=seed*16807%2147483647)/2147483647);
window.__motions=[];const f=Element.prototype.animate;Element.prototype.animate=function(k,o){const a=f.call(this,k,o);if(this.closest('.stage,.glass-visual'))window.__motions.push({el:this.getAttribute('class'),d:a.effect.getTiming().duration,t:performance.now()});return a;}
Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>16});Object.defineProperty(navigator,'deviceMemory',{get:()=>16});
})();"""
JS="""async()=>{const S=(await import('/js/stage.js')).allStages().find(x=>x.hero&&x.host.closest('#page'));const p=S.symbol.el;return {id:S.id,tier:S.tier(),sleep:S.sleepAmount,look:S.look,fx:await import('/js/fx.js').then(x=>x.fx.snapshot()),elapsed:performance.now(),frames:S.stats.frames,animations:window.__motions,wrap:S.wrap.style.transform,eyes:p.querySelector('svg')?.style.getPropertyValue('--sleep')};}"""
with F['sync_playwright']() as pw:
 b=pw.chromium.launch(executable_path=str(F['EDGE']),headless=True,args=['--disable-background-networking','--disable-sync','--disable-component-update','--disable-gpu'])
 try:
  c=b.new_context(viewport={'width':1100,'height':720},service_workers='block');c.route('**/*',F['route_request'])
  c.add_init_script('localStorage.setItem("nullora.prefs",'+json.dumps(json.dumps({**F['PREFS'],'lookStyle':'glass' if len(sys.argv)<4 else 'classic','theme':'dark','fxMode':'max'}))+');'+init+patch)
  try:
   p=c.new_page();errs=[];p.on('pageerror',lambda e:errs.append(str(e)));p.clock.install();p.goto('https://nullora.test/')
   F['wait_state'](p,'window.__centerQA?.status && window.__centerQA?.policy')
   p.evaluate("async()=>{const m=await import('/js/store.js');await m.loadPolicy();await m.refresh();}")
   initial=p.evaluate(JS);p.evaluate("async()=>{window.__priorStage=(await import('/js/stage.js')).allStages().find(s=>s.hero&&s.host.closest('#page'));}");p.clock.run_for(13000);live=p.evaluate(JS)
   # Advance the idle deadline without emitting thousands of unrelated poll events, then sample physical settling.
   p.clock.fast_forward(47000);p.clock.run_for(4000);asleep=p.evaluate(JS)
   p.mouse.move(90,94);p.clock.run_for(950);awake=p.evaluate(JS)
   p.emulate_media(reduced_motion='reduce');p.clock.run_for(1000);reduced=p.evaluate(JS)
   p.locator('#nav button[data-page=settings]').click()
   stages=p.evaluate("async()=>{return (await import('/js/stage.js')).allStages().includes(window.__priorStage);}")
   F['no_mutation'](p);F['no_private'](p)
   result={'initial':initial,'live':live,'asleep':asleep,'awake':awake,'reduced':reduced,'priorHomeStageStillRegistered':stages,'errors':errs}
   (out/'idle.json').write_text(json.dumps(result,indent=1),encoding='utf8')
   print('idle',[(name,v['sleep'],v['tier'],v['frames'],[(a['d'],a['t']) for a in v['animations'] if a['d'] in (170,650)][-5:]) for name,v in result.items() if isinstance(v,dict)],'prior stage still registered',stages,'errors',errs)
   assert {170,650}.issubset({x['d'] for x in live['animations']}),'Missing original blink or glint'
   if len(sys.argv)<4:assert 220 in {x['d'] for x in live['animations']},'Missing original startup intro'
   assert asleep['sleep']>.88 and awake['sleep']<.08,'Idle/wake drift'
   assert reduced['tier']==0 and not stages and not errs,'Reduced or teardown regression'
  finally:c.close()
 finally:b.close()
