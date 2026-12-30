"""Real Home entry, synthetic status IPC only. No application, service or VPN changes."""
import argparse, io, os, runpy, tempfile
from pathlib import Path
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright, expect

h = runpy.run_path(str(Path(__file__).with_name('preview-motion-lab-acceptance.py')))
def commit(p, **fields):
    p.evaluate("""async f=>{Object.assign(window.__mock,f);await (await import('./js/store.js')).refresh()}""",fields)

def verify(browser, size, lang, theme, output):
    c,p,errors=h['fresh'](browser,size=size,lang=lang,zoom=130 if size[0]<=420 else 100,
                           mode='max',count=1,extra={'lookStyle':'glass','theme':theme,'notify':False, **({'size':'mini'} if size[1]==320 else {})})
    try:
        v=p.locator('.glass-visual .live-mascot')
        # Look at the rendered cutout, not just a changed state attribute.
        p.emulate_media(reduced_motion='reduce')
        expect(v).to_be_visible()
        chosen=[]
        poses={}
        def capture(state):
            expect(v).to_have_attribute('data-reading',state)
            expect(v).to_have_attribute('data-life','still')
            data=v.screenshot()
            im=Image.open(io.BytesIO(data)).convert('RGB')
            assert im.width>=28 and im.height>=28,(size,state,im.size)
            if state not in poses:
                poses[state]=im; chosen.append(state)
                (output/f'{lang}-{theme}-{size[0]}-{state}.png').write_bytes(data)
            return im
        # A new Home mount has no prior observed adapter and cannot call it lost.
        commit(p,tunnel=None,state='DOWN')
        h['nav'](p,'about');h['nav'](p,'home')
        capture('missing')
        commit(p,state='OK',tunnel={'alias':'happ'},lastCheck={'ok':True,'viaTunnel':True,'agoS':0,'ms':12})
        capture('active')
        commit(p,tunnel=None,state='DOWN')
        capture('lost')
        commit(p,state='DOWN',tunnel=None)
        capture('lost')
        commit(p,state='OK',tunnel={'alias':'happ'},lastCheck={'ok':True,'viaTunnel':True,'agoS':190,'ms':12})
        capture('stale')
        commit(p,state='NOCTRL',tunnel=None)
        capture('unknown')
        commit(p,state='DOWN',tunnel=None)
        capture('missing')
        commit(p,state='CHECKING',tunnel={'alias':'happ'})
        capture('checking')
        commit(p,state='PAUSED')
        capture('paused')
        commit(p,state='LOCKDOWN')
        capture('lockdown')
        commit(p,state='BREACH')
        capture('breach')
        commit(p,state='OK',lastCheck={'ok':True,'viaTunnel':True,'agoS':0,'ms':12})
        capture('active')
        # Unknown, missing, lost and healthy must be visibly distinct at rest.
        for a,b in [('active','missing'),('active','stale'),('lost','missing'),('stale','unknown'),('lockdown','breach')]:
            x,y=poses[a],poses[b]
            y=y.resize(x.size)
            delta=ImageChops.difference(x,y)
            count=sum(max(triple)>22 for triple in (delta.get_flattened_data() if hasattr(delta,'get_flattened_data') else delta.getdata()))
            assert count>=max(5, int(x.width*x.height*.006)),(a,b,count,x.size)
        # Major changes in both directions repaint the same mounted surface.
        p.emulate_media(reduced_motion='no-preference')
        expect(v).to_have_attribute('data-life','standard')
        # New geometry shares the prior Stage/WAAPI runtime: real
        # pointer-driven wake requests the original blink/glint (not a CSS loop).
        p.evaluate("window.__nullora.fx.setMode('adaptive');window.__nullora.fx.setMode('max')")
        p.evaluate("document.dispatchEvent(new Event('nullora:wake'))")
        assert p.evaluate("window.__motionFixture.animations.some(x=>x.target.closest('.live-mascot')&&x.options.duration===170)"),'old blink missing'
        commit(p,state='CHECKING')
        expect(v).to_have_attribute('data-reading','checking')
        # The original exact state bounce still occurs on actual refresh.
        assert p.evaluate("window.__motionFixture.animations.some(x=>x.target.closest('.live-mascot')&&x.options.duration===260)"),'old bounce missing'
        p.emulate_media(reduced_motion='reduce')
        expect(v).to_have_attribute('data-life','still')
        assert v.evaluate("n=>n.getAnimations({subtree:true}).filter(a=>a.playState==='running').length") == 0
        assert not errors, errors
        print(f'PASS: {size}, {lang}, {theme}, {len(chosen)} visibly rendered poses, live + reduced motion.',flush=True)
    finally:c.close()

if __name__=='__main__':
    a=argparse.ArgumentParser(); a.add_argument('--output',type=Path); a.add_argument('--mini',action='store_true'); args=a.parse_args()
    out=args.output or Path(tempfile.mkdtemp(prefix='nullora-live-mascot-'));out.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('NULLORA_QA_CHROMIUM') or str(h['EDGE']),headless=True,args=['--disable-background-networking','--no-default-browser-check'])
        try:
            for size,lang,theme in [((1100,720),'ru','dark'),((420,640),'en','light')]+([((380,320),'ru','dark')] if args.mini else []):
                verify(browser,size,lang,theme,out)
        finally:browser.close()
    print('Synthetic shield screenshots:',out)
