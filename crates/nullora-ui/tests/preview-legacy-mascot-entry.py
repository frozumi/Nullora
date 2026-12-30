"""Check original startup cue on actual Home, plus desktop/tiny geometry.
Synthetic fixture only; no live/native actions or external network.
"""
import os, runpy, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
H=runpy.run_path(str(Path(__file__).with_name('preview-motion-lab-acceptance.py')))
out=Path(os.environ.get('NULLORA_MASCOT_ENTRY_PROOF') or tempfile.mkdtemp(prefix='nullora-b4-entry-'))
out.mkdir(exist_ok=True,parents=True)
def run(browser):
    cases=[(theme,lang,size) for theme in ['dark','light'] for lang,size in
        [('en',(1100,720)),('ru',(900,630)),('en',(420,640)),('ru',(420,330)),('ru',(380,320))]]
    for theme,lang,size in cases:
        if os.environ.get('NULLORA_MASCOT_CASE') and os.environ['NULLORA_MASCOT_CASE']!=f'{size[0]}x{size[1]}':continue
        c,p,errors=H['fresh'](browser,size=size,mode='max',lang=lang,zoom=130 if size[0]<=420 else 100,count=3,
            extra={'lookStyle':'glass','theme':theme,'notify':False,**({'size':'mini'} if size[1]<=330 else {})})
        try:
            art=p.locator('.historical-glass-stage .live-mascot')
            expect(art).to_be_visible()
            p.evaluate("""async()=>{const m=await import('./js/store.js');Object.assign(window.__mock,
              {state:'OK',tunnel:{alias:'happ'},lastCheck:{ok:true,viaTunnel:true,agoS:0,ms:12}});
              await m.refresh();}""")
            p.wait_for_function("""window.__motionFixture.animations.some(a=>a.target.closest('.live-mascot')&&a.options.duration===220)""",timeout=4200)
            p.wait_for_timeout(320)
            info=p.evaluate("""async()=>{
              const stage=(await import('./js/stage.js')).allStages().find(s=>s.host.matches('.historical-glass-stage'));
              const host=stage.host.getBoundingClientRect(),shown=stage.symbol.el.getBoundingClientRect();
              const f=window.__motionFixture.animations.filter(a=>a.target.closest('.live-mascot')&&a.options.duration===220);
              const blocked=[...document.querySelectorAll('.glass-verdict-actions button,.home-whole,.home-recovery')].flatMap(e=>{
                const r=e.getBoundingClientRect(),a=document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2);
                return e.contains(a)?[]:[e.className];
              });
              const label=document.querySelector('.state-title').getBoundingClientRect();
              const overlap=host.right>label.left+1&&host.left<label.right-1&&host.bottom>label.top+1&&host.top<label.bottom-1;
              const visible=shown.width>=26&&shown.height>=26;
              const mark=stage.symbol.el.querySelector('.shield').getBoundingClientRect();
              const visualBoxes=stage.boxes.length;
              return {scene:stage.id,size:stage.size,visualBoxes,visible,blocked,overlap,markWidth:mark.width,markHeight:mark.height,intros:f.map(x=>({time:x.time,duration:x.options.duration,easing:x.options.easing,frames:x.frames}))};
            }""")
            assert not info['blocked'] and not info['overlap'] and info['visible'],info
            assert len(info['intros'])==1 and info['intros'][0]['easing']=='ease-out',info
            assert all(x['transform'] in ['scale(.95)','scale(0.95)','scale(1)'] for x in info['intros'][0]['frames']),info
            if size[0]<=420:assert info['visualBoxes']==0,info
            if size[1]==640:assert info['markWidth']>=74,('compact mark too small',info)
            if size[0]==1100:assert info['markWidth']>=96,('desktop mark too small',info)
            p.screenshot(path=str(out/f'{theme}-{lang}-{size[0]}x{size[1]}-active.png'))
            p.emulate_media(reduced_motion='reduce')
            p.evaluate("""async()=>{const m=await import('./js/store.js');Object.assign(window.__mock,
              {state:'DOWN',tunnel:null,lastCheck:{ok:false,viaTunnel:false,agoS:0,ms:8}});await m.refresh();}""")
            expect(art).to_have_attribute('data-reading','lost')
            assert art.evaluate("e=>e.getAnimations({subtree:true}).filter(a=>a.playState==='running').length") == 0
            assert not errors,errors
            print('PASS startup exact once, layout and reduced',theme,size,info,flush=True)
        finally:c.close()
    c,p,errors=H['fresh'](browser,size=(1100,720),mode='max',reduced='reduce',count=1,extra={'lookStyle':'glass'})
    try:
        p.wait_for_timeout(350)
        assert p.evaluate("!window.__motionFixture.animations.some(a=>a.target.closest('.live-mascot')&&a.options.duration===220)")
        assert not errors,errors
        print('PASS reduced cold startup never plays the old logo cue',flush=True)
    finally:c.close()
if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=str(H['EDGE']),headless=True,args=['--disable-background-networking','--no-default-browser-check'])
        try:run(b)
        finally:b.close()
    print('Proof screenshots:',out)
