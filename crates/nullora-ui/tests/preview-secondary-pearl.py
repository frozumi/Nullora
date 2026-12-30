"""Glass secondary real Stage art, exact old layout ratios and safe motion gates.
Every route is actual application entry with local synthetic service fixture.
Onboarding stops after scan; no draft or native policy applied.
"""
import argparse,os,runpy,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
H=runpy.run_path(str(Path(__file__).with_name('preview-motion-lab-acceptance.py')))
out=Path(os.environ.get('NULLORA_SECONDARY_PEARL') or tempfile.mkdtemp(prefix='nullora-secondary-pearl-'));out.mkdir(exist_ok=True,parents=True)
def audit(p,selector,look,variant,ratio,expected=None):
    values=p.evaluate("""async ({selector})=>{
      const all=(await import('./js/stage.js')).allStages();
      return all.filter(s=>s.host.matches(selector)).map(s=>{
        const h=s.host.getBoundingClientRect(),e=s.symbol.el,g=e.querySelector('.shield');return {
          variant:s.variant,id:s.id,face:e.dataset.face,pearl:e.classList.contains('glass-pearl'),
          stops:e.querySelectorAll('.sym-pearl-a,.sym-pearl-b,.sym-pearl-c,.sym-pearl-d').length,
          tier:s.tier(),w:h.width,h:h.height,shown:s.host.checkVisibility(),
          ratio:s.host.offsetWidth?e.offsetWidth/s.host.offsetWidth:null,fill:getComputedStyle(g).fill,
          live:e.getAnimations({subtree:true}).filter(a=>a.playState==='running'||a.pending).length,
          liveDetails:e.getAnimations({subtree:true}).filter(a=>a.playState==='running'||a.pending).map(a=>({type:a.constructor.name,
            name:a.transitionProperty||a.animationName||'',target:a.effect?.target?.getAttribute('class'),state:a.playState,pending:a.pending,
            time:a.currentTime,duration:a.effect?.getTiming()?.duration}))};
      });
    }""",{'selector':selector})
    assert values,selector
    legacy={'active':'ok','compat':'ok','partial':'warn','checking':'checking','diagnosing':'checking','recovering':'checking','down':'down','paused':'paused','lockdown':'lockdown','breach':'breach','unknown':'warn','error':'warn','setup':'warn','dry':'off','released':'off'}
    for s in values:
        assert s['variant']==variant and s['pearl']==(look=='glass') and s['stops']==(4 if look=='glass' else 0),s
        actual= ('checking' if s['id']=='diagnosing' else s['id']) if look=='glass' else legacy.get(s['id'],'warn')
        assert s['face']==actual,(look,s,actual)
        if expected:assert s['id']==expected,(selector,s,expected)
        if s['ratio'] is not None:
            assert abs(s['ratio']-ratio)<=max(.03,1.5/max(1,s['w'])),(selector,s,ratio)
        if look=='glass':assert 'url(' in s['fill'],s
    return values
def capture(p,selector,ident):
    target=p.locator(selector).first
    if target.is_visible():
        target.scroll_into_view_if_needed();p.screenshot(path=str(out/(ident+'.png')))
def no_effects(p,selector,look,variant,ratio,expected=None):
    p.emulate_media(reduced_motion='reduce')
    # The browser's MQL event is asynchronous; direct media CSS must already
    # stop inherited transitions, and the shared Stage listener must release
    # all WAAPI within the next few frames, never wait for completion.
    p.wait_for_function("""async selector=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return (await import('./js/stage.js')).allStages().filter(s=>s.host.matches(selector)).every(s=>s.tier()===0&&s.symbol.el.getAnimations({subtree:true}).every(a=>a.playState!=='running'&&!a.pending));}""",arg=selector,timeout=300)
    rows=audit(p,selector,look,variant,ratio,expected)
    assert all(s['tier']==0 and s['live']==0 for s in rows),rows
    p.emulate_media(reduced_motion='no-preference')
    if look=='glass':
        p.emulate_media(forced_colors='active')
        p.wait_for_function("""async selector=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return (await import('./js/stage.js')).allStages().filter(s=>s.host.matches(selector)).every(s=>s.tier()===0&&s.symbol.el.getAnimations({subtree:true}).every(a=>a.playState!=='running'&&!a.pending));}""",arg=selector,timeout=300)
        rows=p.evaluate("""async selector=>(await import('./js/stage.js')).allStages().filter(s=>s.host.matches(selector)).map(s=>({tier:s.tier(),live:s.symbol.el.getAnimations({subtree:true}).filter(a=>a.playState==='running'||a.pending).length}))""",selector)
        assert rows and all(s['tier']==0 and s['live']==0 for s in rows),rows
        p.emulate_media(forced_colors='none')
def hit(p,selector):
    e=p.locator(selector).first
    if not e.count() or not e.is_visible():return
    e.scroll_into_view_if_needed()
    assert e.evaluate("""e=>{const r=e.getBoundingClientRect(),n=document.elementFromPoint((r.x+r.right)/2,(r.y+r.bottom)/2);return e.contains(n)}"""),selector
def run(browser,look,theme,size,lang):
    c,p,errs=H['fresh'](browser,size=size,lang=lang,mode='max',count=3,zoom=130 if size[0]<=420 else 100,
        extra={'lookStyle':look,'theme':theme,'notify':False,'size':'mini' if size[1]<=330 else 'compact' if size[0]<=420 else 'normal'})
    key=f'{look}-{theme}-{size[0]}x{size[1]}';receipts={}
    try:
        # Actual configured summary, no fabricated connection scene.
        H['nav'](p,'bubbles')
        receipts['bubbles']=audit(p,'.bubble-card .orb',look,'mini',.46)
        capture(p,'.bubble-card',key+'-bubbles')
        hit(p,'.bubble-card .switch');no_effects(p,'.bubble-card .orb',look,'mini',.46)
        H['nav'](p,'check')
        ratio=.9 if look=='glass' else .46
        receipts['check-idle']=audit(p,'.verdict .orb',look,'mini',ratio,'setup')
        hit(p,'.verdict .btn')
        p.evaluate('window.__motionFixture.diagnoseDelay=950')
        p.locator('.verdict .btn').click()
        expect(p.locator('.verdict .orb')).to_have_attribute('data-verdict','diagnosing')
        receipts['diagnosing']=audit(p,'.verdict .orb',look,'mini',ratio,'diagnosing')
        capture(p,'.verdict',key+'-diagnosing')
        no_effects(p,'.verdict .orb',look,'mini',ratio)
        H['nav'](p,'about')
        receipts['about']=audit(p,'.about-mark',look,'mini',ratio,'active')
        capture(p,'.about-mark',key+'-about')
        no_effects(p,'.about-mark',look,'mini',ratio,'active')
        # Real wizard entry, then real read-only scan, not Apply.
        p.evaluate("async()=>{(await import('./js/pages/onboarding.js')).startOnboarding({rerun:true})}")
        expect(p.locator('.onboarding')).to_be_visible()
        receipts['welcome']=audit(p,'.ob-stage-host',look,'hero',.34,'active')
        capture(p,'.ob-stage-host',key+'-welcome')
        hit(p,'.onboarding [data-start]');p.locator('.onboarding [data-start]').click()
        p.locator('.onboarding [data-next]').click() # language -> visual
        p.locator('.onboarding [data-next]').click() # visual -> scan
        p.wait_for_function("document.querySelector('.ob-stage-host')?.dataset.verdict==='checking'||document.querySelector('.ob-stage-host')?.dataset.verdict==='diagnosing'")
        receipts['scan']=audit(p,'.ob-stage-host',look,'hero',.34)
        capture(p,'.ob-stage-host',key+'-scan')
        no_effects(p,'.ob-stage-host',look,'hero',.34)
        assert not H['commands'](p,['policySet','release','pause','kill','emergencyRelease']),H['commands'](p)
        assert not errs,errs
        print('PASS',key,{k:[(x['id'],round(x['ratio'],2) if x['ratio'] is not None else None) for x in v] for k,v in receipts.items()},flush=True)
    finally:c.close()
if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=str(H['EDGE']),headless=True,args=['--disable-background-networking','--no-default-browser-check'])
        try:
            for look,theme,size,lang in [('glass','dark',(1100,720),'ru'),('glass','light',(1100,720),'en'),
                ('glass','dark',(420,640),'ru'),('glass','light',(420,640),'en'),('classic','light',(1100,720),'en'),
                ('glass','dark',(380,320),'ru')]:
                if not os.environ.get('NULLORA_SECONDARY_CASE') or os.environ['NULLORA_SECONDARY_CASE']==f'{look}-{theme}-{size[0]}x{size[1]}':run(b,look,theme,size,lang)
        finally:b.close()
    print('Screens:',out)

