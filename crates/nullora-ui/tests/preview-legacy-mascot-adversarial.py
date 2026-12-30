"""Adversarial actual-entry regression for the historical pearl Stage.
No real VPN, installed UI, native service or external network: the normal
entry is served through the existing closed preview fixture. Instrumentation
records Stage RAF and its own idle timers; it neither replaces motion nor
changes its timings. Test exact detached source checkout with --root.
"""
import argparse,hashlib,json,os,runpy,subprocess,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
parser=argparse.ArgumentParser()
parser.add_argument('--root',type=Path,default=Path(__file__).resolve().parents[3])
parser.add_argument('--output',type=Path,default=None)
args=parser.parse_args();root=args.root.resolve()
out=args.output or Path(tempfile.mkdtemp(prefix='nullora-b4-adversarial-'));out.mkdir(exist_ok=True,parents=True)
sha=subprocess.check_output(['git','-C',str(root),'rev-parse','HEAD'],text=True).strip()
def source_fingerprint():
    data=subprocess.check_output(['git','-C',str(root),'diff','HEAD','--','crates/nullora-ui/ui'])
    return {'dirty':bool(data),'sha256':hashlib.sha256(data).hexdigest()}
source=source_fingerprint()
H=runpy.run_path(str(root/'crates/nullora-ui/tests/preview-motion-lab-acceptance.py'))
WATCH=r"""
window.__stageWatch={frames:new Set(),timers:new Map(),maxFrames:0,maxTimers:0,loops:0,old:[],receipts:[]};
const sw=window.__stageWatch;sw.chrome=new Set();sw.maxChrome=0;const raf0=requestAnimationFrame.bind(window),cancel0=cancelAnimationFrame.bind(window);
window.requestAnimationFrame=fn=>{
 if(fn.name!=='loop')return raf0(fn);
 let id=raf0(t=>{sw.frames.delete(id);sw.loops++;fn(t)});
 sw.frames.add(id);sw.maxFrames=Math.max(sw.maxFrames,sw.frames.size);return id;
};
window.cancelAnimationFrame=id=>{sw.frames.delete(id);return cancel0(id);};
const to0=setTimeout.bind(window),ct0=clearTimeout.bind(window);
window.setTimeout=(fn,ms,...args)=>{
 const stack=new Error().stack||'',isOwn=/\/js\/(?:symbol|glass-mascot)\.js/.test(stack),isChrome=stack.includes('syncChrome')&&stack.includes('/js/main.js');
 if(isChrome){let id=to0((...a)=>{sw.chrome.delete(id);fn(...a)},ms,...args);sw.chrome.add(id);sw.maxChrome=Math.max(sw.maxChrome,sw.chrome.size);return id;}
 if(!isOwn)return to0(fn,ms,...args);
 let id=to0((...arg)=>{sw.timers.delete(id);fn(...arg)},ms,...args);
 sw.timers.set(id,ms);sw.maxTimers=Math.max(sw.maxTimers,sw.timers.size);return id;
};
window.clearTimeout=id=>{sw.timers.delete(id);sw.chrome.delete(id);return ct0(id);};
"""
H['fresh'].__globals__['INIT']+=WATCH
healthy={'state':'OK','dryRun':False,'checksEnabled':True,'tunnel':{'alias':'happ'},
          'lastCheck':{'ok':True,'viaTunnel':True,'agoS':0,'ms':12},'lastFailure':None,'canary':None}
failed={'ok':False,'viaTunnel':False,'agoS':0,'ms':8}
def state(p,fields,expected,visual=None):
    receipt=p.evaluate("""async ([f,expected,visual])=>{
      const m=await import('./js/store.js');const A=await import('./js/stage.js');
      Object.assign(window.__mock,f);
      // The production polling/store serial is latest-wins. A simultaneous
      // periodic sample can discard this caller's response. Assert against
      // the actual accepted new sample, not an old mock object's mutation.
      const matching=()=>Object.keys(f).every(k=>JSON.stringify(m.store.status?.[k])===JSON.stringify(f[k]));
      for(let i=0;i<4;i++){await m.refresh();if(matching())break;}
      if(!matching())throw Error('Latest synthetic status did not settle: '+JSON.stringify(f));
      const host=document.querySelector('.historical-glass-stage'),stage=A.allStages().find(x=>x.host===host);
      const el=stage.symbol.el, on=[...el.querySelectorAll('.f.on')].map(x=>x.dataset.face);
      const bad=[...el.getAnimations({subtree:true})].filter(a=>a.playState==='running'||a.pending);
      const js=bad.filter(a=>!(a instanceof CSSTransition)&&!(a instanceof CSSAnimation));
      const sw=window.__stageWatch;
      const verdict=(await import('./js/verdict.js')).verdict(m.store);
      const r={expected,reading:el.dataset.reading,scene:stage.id,visual,face:el.dataset.face,on,
        live:bad.length,js:js.length,instant:el.classList.contains('symbol-instant'),
        obsolete:js.filter(a=>!a.effect?.target?.isConnected).length,frames:sw.frames.size,
        headline:document.querySelector('.state-title').textContent,chrome:document.title,actualVerdict:verdict.id,targets:stage.target,finite:Object.values(stage.v).every(x=>Number.isFinite(x.x)&&Number.isFinite(x.v))};
      return r;
    }""",[fields,expected,visual])
    assert receipt['reading']==expected and receipt['face']==expected and receipt['on']==[expected],receipt
    if visual:assert receipt['scene']==visual,receipt
    if expected in ('missing','lost') and receipt['actualVerdict']=='down':
        assert receipt['headline'] in (['VPN не найден','VPN not found'] if expected=='missing' else ['VPN пропал','VPN dropped']),receipt
        assert ('VPN недоступен' in receipt['chrome'] or 'VPN unavailable' in receipt['chrome']),receipt
    assert receipt['finite'] and receipt['obsolete']==0 and receipt['frames']<=1 and receipt['js']<=3,receipt
    if expected in ('missing','lost','down','breach','lockdown','error','stale','unknown','failed','partial','released','dry','setup'):
        assert receipt['instant'] and receipt['live']==0,receipt
    return receipt
def settled(p):
    return p.evaluate("""async()=>{
      const stage=(await import('./js/stage.js')).allStages().find(s=>s.host.matches('.historical-glass-stage'));
      const w=window.__stageWatch,fx=window.__nullora.fx;
      return {scene:stage?.id,tier:stage?.tier(),fx:fx.tier(),frames:w.frames.size,timers:w.timers.size,loops:w.loops,
        pulse:stage?.pulses.length,ripples:stage?.ripples.length,particles:stage?.particles.length,
        live:stage?.symbol.el.getAnimations({subtree:true}).filter(a=>a.playState==='running'||a.pending).length,
        maxFrames:w.maxFrames,maxTimers:w.maxTimers,chromeTimers:w.chrome.size,maxChrome:w.maxChrome};
    }""")
def preserve_stage(p):
    p.evaluate("""async()=>{
      const s=(await import('./js/stage.js')).allStages().find(v=>v.host.matches('.historical-glass-stage'));
      window.__stageWatch.old.push(s);
    }""")
def detach_audit(p):
    return p.evaluate("""async()=>{
      const all=(await import('./js/stage.js')).allStages(),old=window.__stageWatch.old;
      const tracked=window.__motionFixture.animations;
      return {stages:all.length,homes:all.filter(x=>x.host.matches('.historical-glass-stage')).length,
        leakedOld:old.filter(s=>all.includes(s)||s.host.isConnected||s.symbol.el.getAnimations({subtree:true}).some(a=>a.playState==='running'||a.pending)).length,
        staleTracks:tracked.filter(a=>a.target&&!a.target.isConnected&&(a.animation.playState==='running'||a.animation.pending)).length,
        timerCount:window.__stageWatch.timers.size,maxFrames:window.__stageWatch.maxFrames};
    }""")
def run(browser,size,theme,lang):
    c,p,errs=H['fresh'](
        browser,size=size,lang=lang,mode='max',zoom=130 if size[0]<500 else 100,count=6,
        extra={'lookStyle':'glass','theme':theme,'notify':False,'size':'compact' if size[0]<500 else 'normal'})
    key=f'{theme}-{lang}-{size[0]}';rows=[]
    try:
        rows.append(state(p,healthy,'active','active'))
        steps=[
            ({'state':'DOWN','tunnel':None,'lastCheck':failed},'lost','down'),
            ({'state':'CHECKING','tunnel':{'alias':'happ'},'lastCheck':failed},'checking','checking'),
            ({'state':'STALE'},'recovering','recovering'),
            (healthy,'active','active'),
            ({'state':'PAUSED','pauseLeftS':40},'paused','paused'),
            ({'state':'LOCKDOWN'},'lockdown','lockdown'),
            (healthy,'active','active'),
            ({'state':'BREACH'},'breach','breach'),
            ({'state':'SETUP','setupReason':'noAdmin','lastFailure':'fixture-error'},'error','error'),
            ({'state':'NOCTRL','tunnel':None,'lastFailure':None},'unknown','unknown'),
            ({'state':'DOWN','tunnel':None,'lastCheck':failed},'missing','down'),
            ({**healthy,'lastCheck':{'ok':True,'viaTunnel':True,'agoS':99999}},'stale','unknown'),
            ({**healthy,'tunnel':{}},'unknown','unknown'),
            ({**healthy,'tunnel':{'alias':'   '}},'unknown','unknown'),
            ({**healthy,'lastCheck':{'ok':True,'viaTunnel':True,'agoS':'0'}},'partial','partial'),
            ({**healthy,'lastCheck':{'ok':True,'viaTunnel':False,'agoS':0}},'failed','down'),
            ({**healthy,'checksEnabled':False},'partial','partial'),
            ({**healthy,'dryRun':True},'dry','dry'),
            ({'state':'SETUP','setupReason':'released','dryRun':False},'released','released'),
            (healthy,'active','active'),
            ({**healthy,'tunnel':{'alias':'wg0'}},'compat','compat'),
            (healthy,'active','active'),
        ]
        for _ in range(4):
            for f,reading,scene in steps:rows.append(state(p,f,reading,scene))
        print(key,'PASS',len(rows),'rapid exact truth masks and finite frames',flush=True)
        # The service fixture genuinely omits an invalid field, triggering
        # production connectionFailed rather than manufacturing an unknown ID.
        p.evaluate("""async()=>{delete window.__mock.state;await (await import('./js/store.js')).refresh();}""")
        expect(p.locator('.live-mascot')).to_have_attribute('data-reading','unknown')
        assert p.evaluate('window.__nullora.store.offline')
        state(p,{'state':'DOWN','tunnel':None,'lastCheck':failed},'missing','down')
        state(p,healthy,'active','active')
        rules=p.evaluate('structuredClone(window.__mock.rules)')
        badRules={**rules,'reservedApps':{**rules['reservedApps'],'m0':'malformed'}}
        state(p,{**healthy,'rules':badRules},'partial','partial')
        state(p,{**healthy,'rules':rules},'active','active')
        # Enter old recovery bounce then hide the real observed preview window.
        state(p,{'state':'STALE','tunnel':{'alias':'happ'}},'recovering','recovering')
        state(p,healthy,'active','active')
        p.evaluate("window.__motionFixture.setHidden(true)")
        p.wait_for_timeout(120)
        hidden=settled(p);p.wait_for_timeout(120);after=settled(p)
        assert hidden['tier']==0 and hidden['fx']==0 and hidden['frames']==0 and hidden['timers']==0 and hidden['live']==0 and hidden['pulse']==hidden['ripples']==hidden['particles']==0,hidden
        assert hidden['loops']==after['loops'],(hidden,after)
        p.evaluate("window.__motionFixture.setHidden(false)")
        expect(p.locator('.live-mascot')).to_have_attribute('data-reading','active')
        assert settled(p)['maxFrames']<=1
        # Fresh check reaches its exact expiry without another accepted status
        # reply. Hiding stops ordinary visible polling but not the truthful
        # Home expiry timer; restore afterwards, without mutating source age.
        state(p,{**healthy,'lastCheck':{'ok':True,'viaTunnel':True,'agoS':90,'ms':12}},'active','active')
        freshHeadline=p.locator('.state-title').inner_text()
        p.evaluate("window.__motionFixture.setHidden(true)")
        expect(p.locator('.live-mascot')).to_have_attribute('data-reading','stale',timeout=3000)
        assert p.evaluate("window.__nullora.store.status.lastCheck.agoS")==90
        staleHeadline=p.locator('.state-title').inner_text();assert staleHeadline!=freshHeadline
        p.wait_for_function("document.querySelector('#titlebar .mark')?.dataset.face!=='ok'")
        expiryChrome=p.evaluate("({documentTitle:document.title,titleFace:document.querySelector('#titlebar .mark')?.dataset.face})")
        assert freshHeadline not in expiryChrome['documentTitle'] or staleHeadline in expiryChrome['documentTitle'],expiryChrome
        assert expiryChrome['titleFace']!='ok',expiryChrome
        p.evaluate("window.__motionFixture.setHidden(false)")
        state(p,healthy,'active','active')
        # A retained historical alarm may never claim current scope/probe
        # evidence after hard expiry. Age the test receipt, not the service.
        state(p,{'state':'BREACH'},'breach','breach')
        p.evaluate("""async()=>{const m=await import('./js/store.js');m.store.statusReceivedAt=performance.now()-92000;(await import('./js/main.js')).applyPrefs();}""")
        expect(p.locator('.live-mascot')).to_have_attribute('data-reading','stale')
        expect(p.locator('#titlebar .mark')).to_have_attribute('data-face','warn')
        assert p.locator('.state-title').get_attribute('aria-description') and p.locator('.state-text').is_visible(), 'Expired alarm note absent'
        aged=p.evaluate("""async()=>{const m=await import('./js/store.js'),x=(await import('./js/mascot-state.js')).homeObservation(m.store,performance.now());return {expired:x.expired,status:x.status,lastAlarm:x.lastAlarm};}""")
        assert aged=={'expired':True,'status':None,'lastAlarm':'breach'},aged
        state(p,healthy,'active','active')
        # Reduced motion mid-run and forced colors (an independent cap).
        state(p,{'state':'STALE'},'recovering','recovering')
        state(p,healthy,'active','active')
        p.emulate_media(reduced_motion='reduce')
        p.wait_for_timeout(100)
        s=settled(p);assert s['tier']==0 and s['live']==0 and s['timers']==0 and s['frames']==0,s
        p.emulate_media(reduced_motion='no-preference',forced_colors='active')
        p.wait_for_timeout(100)
        s=settled(p);assert s['tier']==0 and s['live']==0 and s['timers']==0 and s['frames']==0,s
        p.screenshot(path=str(out/(key+'-forced.png')))
        p.emulate_media(forced_colors='none')
        # Local high contrast preference must rebuild without retained Stage.
        preserve_stage(p)
        p.evaluate("""async()=>{const m=await import('./js/store.js');m.setPref('contrast',true);(await import('./js/main.js')).applyPrefs();}""")
        p.wait_for_timeout(100)
        s=settled(p);assert s['tier']==0 and s['live']==0,s
        assert detach_audit(p)['leakedOld']==0,detach_audit(p)
        p.evaluate("""async()=>{const m=await import('./js/store.js');m.setPref('contrast',false);(await import('./js/main.js')).applyPrefs();}""")
        # Device/battery caps (synthetic capabilities, no system settings).
        p.evaluate("""()=>{Object.defineProperty(navigator,'deviceMemory',{configurable:true,get:()=>2});Object.defineProperty(navigator,'hardwareConcurrency',{configurable:true,get:()=>2});window.__nullora.fx.setMode('max')}""")
        s=settled(p);assert s['tier']==s['fx']==1,s
        state(p,{'state':'STALE'},'recovering','recovering')
        r=state(p,healthy,'active','active');assert r['js']==0,r
        p.evaluate("""()=>{Object.defineProperty(navigator,'deviceMemory',{configurable:true,get:()=>16});Object.defineProperty(navigator,'hardwareConcurrency',{configurable:true,get:()=>16});window.__motionFixture.setBattery(.12,false);window.__nullora.fx.setMode('adaptive');window.__nullora.fx.setMode('max')}""")
        s=settled(p);assert s['tier']==1,s
        p.evaluate("window.__motionFixture.setBattery(.5,false)")
        s=settled(p);assert s['tier']==2,s
        p.evaluate("window.__motionFixture.setBattery(1,true);window.__nullora.fx.setMode('adaptive');window.__nullora.fx.setMode('max')")
        # Several normal real route activations while an old effect is in flight.
        for route in ['settings','about','privacy','safety']*2:
            state(p,{'state':'STALE'},'recovering','recovering')
            state(p,healthy,'active','active')
            preserve_stage(p)
            H['nav'](p,route);p.wait_for_timeout(45)
            leak=detach_audit(p);assert leak['homes']==0 and leak['leakedOld']==0 and leak['staleTracks']==0 and leak['timerCount']==0 and leak['maxFrames']<=1,leak
            H['nav'](p,'home');expect(p.locator('.live-mascot')).to_have_attribute('data-reading','active')
            assert detach_audit(p)['homes']==1
        p.screenshot(path=str(out/(key+'-restored.png')))
        leak=detach_audit(p);assert leak['leakedOld']==0 and leak['staleTracks']==0 and leak['maxFrames']<=1 and leak['timerCount']<=2,leak
        assert not H['commands'](p,['policySet','release','pause','kill','emergencyRelease']),H['commands'](p)
        assert not errs,errs
        print(key,'PASS hide/restore, expiry, reduce, forced, contrast, tier caps, 8 remounts; final',leak,flush=True)
        return {'rapid':rows,'hidden':hidden,'expiry':{'fresh':freshHeadline,'stale':staleHeadline,'chrome':expiryChrome},'final':leak}
    finally:c.close()
def classic_clock(browser):
    c,p,errs=H['fresh'](browser,size=(1100,720),lang='en',mode='max',count=1,
        extra={'lookStyle':'classic','theme':'light','notify':False})
    try:
        def apply(age):
            p.evaluate("""async age=>{const m=await import('./js/store.js');Object.assign(window.__mock,
              {state:'OK',checksEnabled:true,dryRun:false,tunnel:{alias:'happ'},lastCheck:{ok:true,viaTunnel:true,agoS:age,ms:12}});
              await m.refresh();await m.refresh();}""",age)
        apply(90);expect(p.locator('#titlebar .mark')).to_have_attribute('data-face','ok')
        p.wait_for_timeout(350)
        apply(0);p.evaluate('window.__motionFixture.setHidden(true)')
        p.wait_for_timeout(1200)
        expect(p.locator('#titlebar .mark')).to_have_attribute('data-face','ok')
        expect(p.locator('.state-title')).to_have_text('Protection is on')
        assert p.evaluate('window.__stageWatch.chrome.size===1&&window.__stageWatch.maxChrome<=1')
        p.evaluate('window.__motionFixture.setHidden(false)')
        apply(90);p.evaluate("()=>{window.__motionFixture.setHidden(true);window.dispatchEvent(new PageTransitionEvent('pagehide'))}")
        assert p.evaluate('window.__stageWatch.chrome.size===0')
        expect(p.locator('.state-title')).to_have_text('Protection is only partly on',timeout=3500)
        # pageshow recomputes aged chrome with no new service response.
        p.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow'))")
        expect(p.locator('#titlebar .mark')).to_have_attribute('data-face','warn')
        assert 'Protection is only partly on' in p.title()
        assert p.evaluate('window.__stageWatch.chrome.size===1&&window.__stageWatch.maxChrome<=1')
        p.evaluate('window.__motionFixture.setHidden(false)');apply(0)
        expect(p.locator('#titlebar .mark')).to_have_attribute('data-face','ok')
        H['nav'](p,'about')
        apply(90);p.evaluate('window.__motionFixture.setHidden(true)')
        expect(p.locator('#titlebar .mark')).to_have_attribute('data-face','warn',timeout=3500)
        assert p.locator('#nav .what').inner_text()!='Protection is on'
        assert p.evaluate('window.__stageWatch.chrome.size===1&&window.__stageWatch.maxChrome<=1')
        assert not errs,errs
        print('PASS Classic same-verdict renewal, pagehide/pageshow, on and away Home chrome expiry',flush=True)
        return {'renewal':True,'pagehide':True,'pageshow':True,'classicHome':True,'awayHome':True,'maxChrome':1}
    finally:c.close()
if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=str(H['EDGE']),headless=True,args=['--disable-background-networking','--no-default-browser-check','--no-first-run'])
        try:proof=[run(b,(1100,720),'dark','ru'),run(b,(420,640),'light','en'),classic_clock(b)]
        finally:b.close()
    assert subprocess.check_output(['git','-C',str(root),'rev-parse','HEAD'],text=True).strip()==sha
    assert source_fingerprint()==source,'Candidate UI changed during test'
    (out/'adversarial.json').write_text(json.dumps({'candidate':sha,'sourceDiff':source,'proof':proof},indent=2),encoding='utf8')
    print('Verified',sha,('with UI diff '+source['sha256']) if source['dirty'] else 'clean source','actual entry adverse receipts',out,flush=True)

