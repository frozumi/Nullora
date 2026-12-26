"""Real Chromium gallery, mock application only; no native service, no network.
Snapshot all five long scenes at three points; actual keyframe and geometry
proof, selection accessibility, input cancellation, simple compact RU/EN check.
"""
import os, shutil, tempfile, runpy, json, sys
from pathlib import Path
from hashlib import sha256
from PIL import Image
from playwright.sync_api import sync_playwright, expect

h=runpy.run_path(str(Path(__file__).with_name('preview-motion-lab-acceptance.py')))
out=Path(os.environ.get('NULLORA_GLASS_PROOF',tempfile.mkdtemp(prefix='nullora-glass-motion-')))
out.mkdir(parents=True,exist_ok=True)
ids=['glass-awaken','glass-glide','glass-focus','glass-seal','glass-release']
def bitmap_hash(path):
    with Image.open(path) as im:return sha256(im.convert('RGB').tobytes()).hexdigest()

def gallery(page):
    h['settings_motion'](page)
    g=h['open_gallery'](page)
    g.locator('details.motion-lab-sample-options summary').click()
    return g

def sample_full(browser):
    c,p,errors=h['fresh'](browser,mode='max',count=1,size=(1000,810))
    try:
        g=gallery(p)
        assert g.locator('[data-sample-pace] option').count()==8
        assert g.locator('[data-sample-mark] option').count()==8
        assert g.locator('[data-motion-recipe] option').count()==53
        g.locator('[data-sample-style]').select_option('cinematic')
        g.locator('[data-sample-strength]').select_option('showcase')
        g.locator('[data-sample-direction]').select_option('across')
        g.locator('[data-sample-pace]').select_option('swell')
        g.locator('[data-sample-mark]').select_option('caustic')
        summaries=[]
        for scene in ids:
            g.locator('[data-motion-recipe]').select_option(scene)
            g.locator('[data-sample-immersive]').check()
            p.evaluate('id=>window.__motionFixture.pinRecipe=id',scene)
            g.locator('[data-motion-preview-play]').click()
            primary=p.locator('.motion-lab-effect[data-recipe="'+scene+'"]')
            expect(primary).to_have_count(1)
            expect(p.locator('.motion-glass-mark')).to_have_count(2)
            samples=[];pixels=[]
            for phase in [.25,.50,.75]:
                sample=p.evaluate('''phase=>{
                  const clip=document.querySelector('.motion-lab-effect[data-preview=true]').parentElement;
                  const stage=document.querySelector('.motion-lab-preview-stage');
                  const host=stage.getBoundingClientRect().toJSON();
                  const tracks=[...clip.children].map(n=>{const a=n.getAnimations()[0];a.pause();const duration=a.effect.getTiming().duration;a.currentTime=duration*phase;return {duration,name:n.dataset.mark||n.dataset.shape,style:getComputedStyle(n).transform,opacity:getComputedStyle(n).opacity,paint:getComputedStyle(n).backgroundImage,pointer:getComputedStyle(n).pointerEvents,aria:n.getAttribute('aria-hidden')};});
                  return {host,tracks};
                }''',phase)
                assert all(1200<=t['duration']<=3600 and t['pointer']=='none' and t['aria']=='true' for t in sample['tracks']),sample
                if primary.get_attribute('data-kind')=='frame':
                    assert primary.evaluate("""e=>{const s=getComputedStyle(e);return s.borderTopWidth==='0px'&&s.boxShadow==='none'&&s.backgroundImage.includes('radial-gradient')}"""),'Solid frame around a cinematic target'
                samples.append(sample)
                path=out/f'{scene}-{round(phase*100):02}.png'
                p.locator('.motion-lab-preview-stage').screenshot(path=str(path),animations='allow')
                pixels.append(bitmap_hash(path))
            assert len(set(pixels))==3,(scene,'identical rendered pixels')
            assert len({json.dumps(x['host'],sort_keys=True) for x in samples})==1,(scene,'layout moved')
            assert len({json.dumps(x['tracks']) for x in samples})==3
            p.evaluate('window.__motionFixture.pinRecipe=null')
            # keyboard/mouse input ends the long decorative scene.
            # Real hit-test: the stop button must still be a usable target.
            g.locator('[data-motion-preview-stop]').click()
            expect(primary).to_have_count(0)
            expect(p.locator('.motion-glass-mark')).to_have_count(0)
            summaries.append({'scene':scene,'samples':samples,'pixelDigests':pixels})
        # Test input cancellation while selected. Enable reduced motion during
        # a long occurrence and verify that it cannot restart.
        g.locator('[data-motion-preview-play]').click()
        expect(p.locator('.motion-lab-effect[data-recipe=glass-release]')).to_have_count(1)
        p.emulate_media(reduced_motion='reduce')
        expect(p.locator('.motion-lab-overlay')).to_have_count(0)
        g.locator('[data-motion-preview-play]').click()
        expect(p.locator('.motion-lab-overlay')).to_have_count(0)
        assert not h['commands'](p,[x for x in ('policySet','release','pause','kill')]),h['commands'](p)
        assert not errors,errors
        (out/'glass-motion-receipts.json').write_text(json.dumps(summaries,indent=2),encoding='utf-8')
        print('PASS 5 scenes / 15 distinct sampled rendered frames; stationary host, pointerless layers and live reduced-motion.')
    finally:c.close()

def live_navigation(browser):
    cfg={**h['lab_config'](),'cinematic':True}
    c,p,errors=h['fresh'](browser,mode='max',count=1,size=(1100,720),extra={'lookStyle':'glass','motionLab':cfg})
    try:
        p.evaluate("""async()=>{window.__mock.bubble.processes=[{name:'Fixture0.exe',pid:33,path:'Fixture0.exe',bubble:'m0'}];
          const {refresh}=await import('./js/store.js');await refresh()}""")
        p.locator('#nav [data-page=bubbles]').click()
        expect(p.locator('#page')).to_have_attribute('data-page','bubbles')
        route=p.locator('.motion-lab-effect[data-recipe=glass-glide]')
        expect(route).to_have_count(1)
        delta=route.evaluate("""e=>{const a=e.parentElement.getBoundingClientRect(),b=document.querySelector('#nav [aria-current=page]').getBoundingClientRect();return Math.abs(a.left-b.left)+Math.abs(a.top-b.top)+Math.abs(a.width-b.width)+Math.abs(a.height-b.height)}""")
        assert delta<=4,('Dock cue not anchored to selected destination',delta)
        details=p.locator('.bubble-processes').first
        details.locator('summary').click()
        expect(details).to_have_attribute('open','')
        expect(route).to_have_count(0)
        expect(p.locator('.motion-lab-effect[data-recipe=glass-focus]')).to_have_count(1)
        p.locator('#nav [data-page=safety]').click()
        expect(p.locator('#page')).to_have_attribute('data-page','safety')
        expect(p.locator('.motion-glass-mark[data-scene=glass-glide],.motion-glass-mark[data-scene=glass-focus]')).to_have_count(0)
        assert not errors,errors
        print('PASS direct dock navigation anchors a live glide to the active item; process disclosure focuses; no long reflection on Safety.')
    finally:c.close()

def forced_palette(browser):
    c,p,errors=h['fresh'](browser,mode='max',count=1,size=(950,800))
    try:
        g=gallery(p)
        g.locator('[data-motion-recipe]').select_option(ids[0])
        g.locator('[data-sample-immersive]').check()
        p.evaluate('id=>window.__motionFixture.pinRecipe=id',ids[0])
        g.locator('[data-motion-preview-play]').click()
        expect(p.locator('.motion-glass-mark')).to_have_count(2)
        p.emulate_media(forced_colors='active')
        expect(p.locator('.motion-lab-overlay')).to_have_count(0)
        g.locator('[data-motion-preview-play]').click()
        expect(p.locator('.motion-lab-overlay')).to_have_count(0)
        assert p.evaluate("""async()=>{const {motion}=await import('./js/motion-lab.js');return motion.snapshot(undefined,{preview:true}).reason}""")=='forcedColors'
        assert not errors,errors
        print('PASS active cinematic cancelled in forced colors; subsequent Play remains static.')
    finally:c.close()

def selectable_geometry(browser):
    c,p,errors=h['fresh'](browser,mode='max',count=1,size=(950,800))
    try:
        g=gallery(p)
        g.locator('[data-motion-recipe]').select_option('glass-awaken')
        g.locator('[data-sample-style]').select_option('fluid')
        g.locator('[data-sample-strength]').select_option('showcase')
        g.locator('[data-sample-immersive]').check()
        variants=[]
        for field in ('mark','pace'):
            controls=g.locator('[data-sample-'+field+']')
            values=controls.locator('option').evaluate_all('e=>e.map(o=>o.value)')
            seen=set()
            for value in values:
                controls.select_option(value)
                p.evaluate("window.__motionFixture.pinRecipe='glass-awaken'")
                g.locator('[data-motion-preview-play]').click()
                expect(p.locator('.motion-glass-mark[data-edge=first]')).to_have_count(1)
                sample=p.locator('.motion-glass-mark[data-edge=first]').evaluate('''e=>{
                   const anim=e.getAnimations()[0];anim.pause();anim.currentTime=anim.effect.getTiming().duration*.5;
                   const style=getComputedStyle(e);return {mark:e.dataset.mark,pace:e.dataset.pace,css:style.backgroundImage,frames:anim.effect.getKeyframes()};
                }''')
                assert sample[field]==value
                seen.add(sample['css'] if field=='mark' else json.dumps(sample['frames']))
                variants.append(sample)
                p.evaluate("window.__motionFixture.pinRecipe=null")
                g.locator('[data-motion-preview-stop]').click()
                expect(p.locator('.motion-lab-overlay')).to_have_count(0)
            assert len(seen)==8,(field,seen)
        (out/'glass-motion-selectable-geometry.json').write_text(json.dumps(variants,indent=2),encoding='utf8')
        assert not errors,errors
        print('PASS real selector→8 distinct CSS optic paints and 8 distinct paced WAAPI keyframe tracks')
    finally:c.close()

def compact(browser):
    for lang in ['ru','en']:
        c,p,errors=h['fresh'](browser,size=(380,320),lang=lang,zoom=130,mode='max',count=32)
        try:
            g=gallery(p)
            dialog=p.locator('.dialog:not(.leaving)').last
            assert dialog.evaluate('e=>e.scrollWidth-e.clientWidth')<=1
            for selector in ['[data-sample-pace]','[data-sample-mark]']:
                control=g.locator(selector)
                assert control.evaluate('e=>e.labels.length===1')
                assert control.evaluate('e=>e.scrollWidth-e.clientWidth')<=1
            p.screenshot(path=str(out/f'gallery-{lang}-compact.png'),animations='allow')
            assert not errors,errors
        finally:c.close()
    print('PASS compact 380x320 / 130% / RU and EN gallery accessibility/layout')

if __name__=='__main__':
    with sync_playwright() as pw:
        edge=h['EDGE']
        browser=pw.chromium.launch(headless=True,executable_path=os.environ.get('NULLORA_QA_CHROMIUM') or (str(edge) if edge.is_file() else shutil.which('chromium')),args=['--disable-background-networking','--no-default-browser-check','--no-first-run'])
        try:sample_full(browser);forced_palette(browser);selectable_geometry(browser);compact(browser);live_navigation(browser)
        finally:browser.close()
    print('Evidence:',out)
