"""Genuine Settings FX player and historical outline fade. Synthetic service only."""
import os,runpy,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
H=runpy.run_path(str(Path(__file__).with_name('preview-motion-lab-acceptance.py')))
out=Path(os.environ.get('NULLORA_PEARL_PICKER_PROOF') or tempfile.mkdtemp(prefix='nullora-b4-picker-'))
out.mkdir(exist_ok=True,parents=True)
def run(browser):
    for look,lang,theme,size in [('glass','ru','dark',(1100,720)),('glass','en','light',(420,640)),('classic','en','light',(1100,720))]:
        c,p,errs=H['fresh'](browser,size=size,zoom=130 if size[0]<500 else 100,mode='max',lang=lang,
            extra={'lookStyle':look,'theme':theme})
        try:
            H['settings_motion'](p)
            stage=p.locator('.fxp-stage');symbol=stage.locator('.symbol')
            assert ('live-mascot' in symbol.get_attribute('class').split())==(look=='glass')
            assert 'stage-sym' in symbol.get_attribute('class').split()
            expect(stage).to_have_attribute('data-tier','0')
            assert not H['commands'](p,['policySet','release','pause','kill'])
            # Observe the existing DEMO engine, not a synthetic gallery claim.
            p.evaluate("""()=>{
              window.__motionFixture.demoTrace=[];
              const stage=document.querySelector('.fxp-stage');
              const obs=new MutationObserver(()=>window.__motionFixture.demoTrace.push(stage.dataset.verdict));
              obs.observe(stage,{attributes:true,attributeFilter:['data-verdict']});
            }""")
            demo=p.locator('[data-demo]');demo.click()
            expect(stage).to_have_attribute('data-verdict','down')
            stage.scroll_into_view_if_needed()
            p.screenshot(path=str(out/f'{look}-{lang}-{size[0]}-down.png'))
            expect(stage).to_have_attribute('data-verdict','recovering')
            expect(stage).to_have_attribute('data-verdict','active')
            expect(demo).to_have_attribute('aria-pressed','false')
            seq=p.evaluate("window.__motionFixture.demoTrace")
            assert seq==['down','recovering','active'],seq # initial active already displayed
            timers=p.evaluate("window.__motionFixture.timers.map(x=>x.ms)")
            assert timers[-4:]==[600,950,850,650], timers
            assert not H['commands'](p,['policySet','release','pause','kill'])
            assert not errs,errs
            print('PASS exact Settings timeline',look,lang,size,seq,timers[-4:],flush=True)
            p.emulate_media(reduced_motion='reduce')
            demo.click()
            expect(stage).to_have_attribute('data-tier','0')
            expect(stage).to_have_attribute('data-verdict','down')
            assert stage.evaluate("e=>e.getAnimations({subtree:true}).filter(a=>a.playState==='running').length")==0
            assert p.evaluate("window.__motionFixture.timers.map(x=>x.ms)")==timers
            demo.click()
            assert not errs,errs
        finally:c.close()
    c,p,errs=H['fresh'](browser,size=(1100,720),mode='max',lang='en',extra={'lookStyle':'glass','theme':'dark','notify':False})
    def update(f):
        p.evaluate("""async f=>{const m=await import('./js/store.js');Object.assign(window.__mock,f);await m.refresh()}""",f)
    healthy={'state':'OK','dryRun':False,'tunnel':{'alias':'happ'},'lastCheck':{'ok':True,'viaTunnel':True,'agoS':0,'ms':12}}
    try:
        mascot=p.locator('.glass-visual .live-mascot')
        p.wait_for_timeout(700)
        for reading,fields in [('dry',{'state':'OK','dryRun':True}),('released',{'state':'SETUP','dryRun':False,'setupReason':'released'})]:
            update(fields);expect(mascot).to_have_attribute('data-reading',reading)
            old=mascot.evaluate("""e=>({outline:e.classList.contains('is-outline'),instant:e.classList.contains('symbol-instant'),face:e.querySelector('.f.on').dataset.face,
            fill:getComputedStyle(e.querySelector('.solid')).opacity,rim:getComputedStyle(e.querySelector('.outline')).opacity})""")
            assert old=={'outline':True,'instant':True,'face':reading,'fill':'0.72','rim':'1'},old
            p.screenshot(path=str(out/f'home-{reading}.png'))
            p.evaluate("""()=>{
              window.__motionFixture.fade=[];
              const el=document.querySelector('.glass-visual .live-mascot'),f=window.__motionFixture;
              if(f.fadeListener)el.removeEventListener('transitionrun',f.fadeListener);
              f.fadeListener=e=>{
                if(e.propertyName!=='opacity')return;
                window.__motionFixture.fade.push({class:e.target.getAttribute('class'),duration:getComputedStyle(e.target).transitionDuration,
                    easing:getComputedStyle(e.target).transitionTimingFunction});
              };el.addEventListener('transitionrun',f.fadeListener);
            }""")
            update(healthy);expect(mascot).to_have_attribute('data-reading','active')
            p.wait_for_function("window.__motionFixture.fade.some(f=>f.class==='outline')&&window.__motionFixture.fade.some(f=>f.class==='solid')")
            tracks=p.evaluate("window.__motionFixture.fade")
            assert len(tracks)==2 and all(t['duration']=='0.24s' and t['easing']=='ease' for t in tracks),tracks
            p.wait_for_timeout(260)
            assert mascot.evaluate("e=>getComputedStyle(e.querySelector('.outline')).opacity")=='0'
            print('PASS old identical 240ms outline opacity return from',reading,tracks,flush=True)
        assert not errs,errs
    finally:c.close()
if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=str(H['EDGE']),headless=True,args=['--disable-background-networking','--no-default-browser-check'])
        try:run(browser)
        finally:browser.close()
    print('Proof:',out)

