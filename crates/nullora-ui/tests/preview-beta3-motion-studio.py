"""Real UI entry in a closed Playwright context; no native bridge or external requests."""
import hashlib, json, os, runpy, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
H=runpy.run_path(str(Path(__file__).with_name('preview-motion-lab-acceptance.py')))
E=H['EDGE']
out=Path(os.environ.get('NULLORA_STUDIO_PROOF') or tempfile.mkdtemp(prefix='nullora-motion-studio-'))
out.mkdir(exist_ok=True,parents=True)
def open_gallery(p):
    H['settings_motion'](p);return H['open_gallery'](p)
def sample(p,g,scene,long=True):
    g.locator('[data-motion-recipe]').select_option(scene)
    g.locator('[data-sample-immersive]').set_checked(long)
    # Each specimen is a separate full-capacity synthetic scenario. Reset
    # the adaptive sampler between specimens; screenshot capture is not a
    # hardware throughput benchmark and must not masquerade as one.
    p.evaluate("x=>{window.__nullora.fx.setMode('adaptive');window.__nullora.fx.setMode('max');window.__motionFixture.pinRecipe=x;}",scene)
    g.locator('[data-motion-preview-play]').click()
    layer=p.locator('.motion-lab-effect[data-recipe="'+scene+'"]')
    expect(layer).to_have_count(1)
    rects=[];pixels=[];spec=[]
    for phase in ([.23,.62] if long else [.42]):
        snap=layer.evaluate("""(el,t)=>{
            const clip=el.parentElement,stage=document.querySelector('.motion-lab-preview-stage');
            const visual=[...clip.children].map(n=>{const a=n.getAnimations()[0];a.pause();const ms=a.effect.getTiming().duration;
                a.currentTime=t*ms;return [ms,n.querySelector('path')?.getAttribute('d'),getComputedStyle(n).transform];});
            return {visual,host:stage.getBoundingClientRect().toJSON(),hits:clip.getAttribute('aria-hidden')||clip.parentElement.getAttribute('aria-hidden'),
                pointer:[...clip.children].every(n=>getComputedStyle(n).pointerEvents==='none')};
        }""",phase)
        assert snap['hits']=='true' and snap['pointer']
        rects.append(snap['host']);spec.append(snap['visual'])
        # Direct viewport clip, not locator.screenshot (which may first wait
        # for layout stability and auto-scroll, cancelling the pinned effect).
        host=snap['host'];image=p.screenshot(clip={k:host[k] for k in ['x','y','width','height']},animations='allow',timeout=4000)
        fingerprint=hashlib.sha256(image).hexdigest();pixels.append(fingerprint)
        if long and scene in ('window-arrival','dock-dock','visor-break','desk-type'):(out/f'{scene}-{int(phase*100)}.png').write_bytes(image)
    if long:assert rects[0]==rects[1] and pixels[0]!=pixels[1],(scene,rects,pixels)
    assert sum(bool(a[1]) for a in spec[0])==(2 if long else 1),(scene,spec,p.evaluate('window.__nullora.fx.snapshot()'))
    assert spec[0][0][0]>=1200 if long else spec[0][0][0]<=520
    p.evaluate('window.__motionFixture.pinRecipe=null')
    # A finite short sample can expire via its production cleanup backstop
    # during screenshot capture. Never require a disabled Stop to be clickable.
    if long:g.locator('[data-motion-preview-stop]').click()
    else:g.locator('[data-motion-preview-stop]').evaluate('b=>{if(!b.disabled)b.click()}')
    expect(layer).to_have_count(0)
    return pixels,spec[0][0][0]
def run(browser):
    c,p,errs=H['fresh'](browser,mode='max',size=(1050,780),extra={'lookStyle':'glass','theme':'dark'})
    try:
        g=open_gallery(p)
        select=g.locator('[data-motion-recipe]');expect(select).to_have_value('window-arrival')
        assert select.locator('option').count()==77
        search=g.locator('[data-studio-search]');search.fill('not a movement')
        expect(g.locator('[data-motion-preview-play]')).to_be_disabled();expect(g.locator('[data-studio-count]')).to_have_text('No matching scenes')
        search.fill('');seen=set();durations=[]
        for chapter in ['window','dock','mascot','workspace']:
            g.locator('[data-studio-chapter]').select_option(chapter)
            ids=select.locator('option').evaluate_all('a=>a.map(x=>x.value)');assert len(ids)==6
            for id in ids:
                pixels,ms=sample(p,g,id);seen.add(tuple(pixels));durations.append(ms)
        assert len(seen)==24,(len(seen),durations)
        g.locator('[data-studio-chapter]').select_option('window')
        short,ms=sample(p,g,'window-arrival',False)
        assert tuple(short) not in seen
        print('PASS 24 original long scenes / 48 frames; 24 different pairs; short vs long differs; durations',min(durations),max(durations),'short',ms,flush=True)
        assert not errs,errs
    finally:c.close()
    for lang in ['en','ru']:
        c,p,errs=H['fresh'](browser,size=(380,320),lang=lang,zoom=130,mode='max',extra={'theme':'light','lookStyle':'glass'})
        try:
            g=open_gallery(p);g.locator('[data-studio-search]').fill('зрачок' if lang=='ru' else 'not found')
            expect(g.locator('[data-motion-preview-play]')).to_be_disabled()
            g.locator('[data-studio-search]').fill('сворачивание' if lang=='ru' else 'fold into')
            expect(g.locator('[data-motion-recipe]')).to_have_value('window-minimize')
            g.locator('[data-studio-search]').fill('');g.locator('[data-studio-chapter]').select_option('dock')
            g.locator('[data-studio-next]').focus();p.keyboard.press('Enter')
            expect(g.locator('[data-motion-recipe]')).to_have_value('dock-collapse')
            assert g.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
            p.screenshot(path=str(out/f'{lang}-compact-light.png'))
            g.locator('[data-motion-preview-play]').click();p.emulate_media(reduced_motion='reduce')
            expect(p.locator('.motion-lab-overlay')).to_have_count(0)
            assert not errs,errs
        finally:c.close()
    print('PASS EN/RU 380x320 at 130%, search + keyboard picker; reduced motion cancels',flush=True)
    cfg={**H['lab_config'](),'cinematic':True}
    c,p,errs=H['fresh'](browser,mode='max',size=(1100,720),extra={'lookStyle':'glass','motionLab':cfg})
    try:
        assert p.evaluate("window.__motionFixture.animations.some(a=>a.recipe==='window-arrival'&&a.options.duration>=1200)"),'Missing long real startup'
        close=p.locator('#titlebar [data-act=close]');close.hover()
        expect(p.locator('.motion-lab-effect[data-recipe=window-leave]')).to_have_count(1)
        p.evaluate("document.querySelector('#titlebar [data-act=close]').addEventListener('click',()=>window.__motionFixture.closeClicked=performance.now(),{capture:true,once:true})")
        # Unknown/stale observations never reserve visible time even with motion enabled.
        p.evaluate("async()=>{const m=await import('./js/store.js');m.store.statusReceivedAt=performance.now()-3500;}")
        close.click();p.wait_for_function("window.__motionFixture.commands.some(x=>x.cmd==='exit_app')")
        delta=p.evaluate("window.__motionFixture.commands.find(x=>x.cmd==='exit_app').time-window.__motionFixture.closeClicked")
        assert 0<=delta<=25,delta
        assert not errs,errs
        print('PASS real startup and exit anticipation on real titlebar + inert IPC dispatch',delta,'ms',flush=True)
        # Fresh synthetic Happ + complete coverage selects the full cinematic
        # gesture; default fresh idle cases are covered in the lifecycle suite.
        p.wait_for_timeout(210)
        p.evaluate("""async()=>{const m=await import('./js/store.js');window.__mock.tunnel.alias='Happ';
             await m.refresh();window.__nullora.fx.setMode('adaptive');window.__nullora.fx.setMode('max');
             window.__motionFixture.commands.length=0;
             const v=(await import('./js/verdict.js')).verdict(m.store);if(v.id!=='active')throw Error(v.id+JSON.stringify(v.problems));}""")
        p.evaluate("""() => {const f=window.__motionFixture;
          document.querySelector('#titlebar [data-act=close]').addEventListener('click',()=>f.foldAt=performance.now(),{capture:true,once:true});
          const x=document.getElementById('window-veil');
          const obs=new MutationObserver(()=>{if(x.dataset.phase==='exit'){
          const a=x.querySelector('.window-skin').getAnimations()[0];f.fold={ms:a.effect.getTiming().duration,
            node:x.id,pointer:getComputedStyle(x).pointerEvents};obs.disconnect();}});obs.observe(x,{attributes:true});
        }""")
        close.click();p.wait_for_function("window.__motionFixture.commands.some(x=>x.cmd==='exit_app')")
        fold,delta=p.evaluate("""()=>{const f=window.__motionFixture;return [f.fold,f.commands.find(x=>x.cmd==='exit_app').time-f.foldAt]}""")
        assert fold and fold['ms']==390 and fold['node']=='window-veil' and fold['pointer']=='none' and 360<=delta<=490,(fold,delta)
        print('PASS healthy confirmed opt-in: real post-click fold and single dispatch in',delta,'ms')
        p.wait_for_timeout(210)
        p.emulate_media(reduced_motion='reduce')
        p.evaluate("""()=>{const f=window.__motionFixture;f.commands=[];
          document.querySelector('#titlebar [data-act=close]').addEventListener('click',()=>f.reducedAt=performance.now(),{capture:true,once:true})}""")
        close.click();delta=p.evaluate("window.__motionFixture.commands.find(x=>x.cmd==='exit_app').time-window.__motionFixture.reducedAt")
        assert delta<=25 and p.locator('#window-veil').is_hidden(),delta
        print('PASS reduced healthy close bypass',delta,'ms')
    finally:c.close()
if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.environ.get('NULLORA_QA_CHROMIUM') or str(E),headless=True,args=['--disable-background-networking','--no-default-browser-check','--no-first-run'])
        try:run(b)
        finally:b.close()
    print('Screens:',out,flush=True)
