"""2.0 actual-entry appearance acceptance. All data is synthetic, all network routes
are intercepted, and all OS/native calls are inert. No real VPN or installer.
"""
from pathlib import Path
import argparse,runpy,re
F=runpy.run_path(str(Path(__file__).with_name('preview-control-center-acceptance.py')))
M=runpy.run_path(str(Path(__file__).with_name('preview-motion-lab-acceptance.py')))
expect=F['expect']

def snapshot(page,output,ident):
    if output:
        output.mkdir(exist_ok=True,parents=True)
        page.screenshot(path=str(output/(ident+'.png')),animations='disabled')

def geometry(page,home=False):
    data=page.evaluate("""home=>{const page=document.querySelector('#page'), rect=page.getBoundingClientRect();
      let bad=[]; const nodes=page.querySelectorAll('h1,h2,h3,p,strong,button,select');
      for(const n of nodes){let r=n.getBoundingClientRect();if(!r.width||!r.height||n.closest('[hidden]'))continue;
        if(r.right>rect.right+2||r.left<rect.left-2)bad.push([n.tagName,n.className,Math.round(r.left),Math.round(r.right)]);
      }
      return {pageWidth:page.clientWidth,scrollWidth:page.scrollWidth,overflow:bad,rootWidth:document.documentElement.scrollWidth,
        screenWidth:innerWidth,homeFit:!home||Array.from(page.querySelectorAll('.home-whole,.home-recovery')).every(n=>{
          const r=n.getBoundingClientRect();return r.width>0&&r.top>=rect.top-2&&r.bottom<=rect.bottom+2;
        })};
    }""",home)
    assert data['scrollWidth']<=data['pageWidth']+2 and data['rootWidth']<=data['screenWidth']+2 and not data['overflow'],data
    assert data['homeFit'],data

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--output',type=Path);args=parser.parse_args()
    cases=[('glass','en','dark',(1100,720),100),('glass','en','light',(1100,720),100),
           ('glass','ru','light',(420,640),130),('glass','ru','dark',(380,320),130),
           ('classic','en','dark',(1100,720),100),('classic','ru','light',(420,640),130)]
    fails=[]
    with F['sync_playwright']() as pw:
        browser=pw.chromium.launch(executable_path=str(F['EDGE']),headless=True,args=['--disable-background-networking','--no-default-browser-check','--disable-gpu'])
        try:
            for mode,lang,theme,size,zoom in cases:
                ctx=None;label='-'.join((mode,lang,theme,str(size[0]),str(size[1]),str(zoom)))
                try:
                    ctx,p,errs,external=F['fresh'](browser,lang=lang,theme=theme,size=size,zoom=zoom,extra={'lookStyle':mode})
                    expect(p.locator('html')).to_have_attribute('data-look-style',mode)
                    for route in ['home','connections','privacy']:
                        if route!='home':F['navigate'](p,route)
                        if route=='connections':F['wait_catalog'](p)
                        geometry(p,home=route=='home')
                        assert not re.search(r'\b(?:conn|pc|nav|set)\.[a-zA-Z]',p.locator('#page').inner_text()),p.locator('#page').inner_text()
                        snapshot(p,args.output,label+'-'+route)
                    F['no_mutation'](p);F['no_private'](p);assert not errs and not external,(errs,external)
                    print('PASS',label,'Home/Connections/Privacy',flush=True)
                except Exception as ex:
                    fails.append(label);print('FAIL',label,str(ex)[:1000],flush=True)
                finally:
                    if ctx:ctx.close()
            ctx,p,errs=M['fresh'](browser,mode='max',count=1,extra={'lookStyle':'glass'})
            try:
                M['settings_motion'](p);p.locator('[data-motion-lab-gallery]').click()
                box=p.locator('.motion-lab-gallery');expect(box).to_be_visible()
                box.locator('.motion-lab-sample-options summary').click()
                box.locator('[data-motion-recipe]').select_option('catalog-import')
                for k,v in [('style','lens'),('strength','expressive'),('direction','across'),('finish','prism')]:
                    box.locator('[data-sample-'+k+']').select_option(v)
                count=box.locator('.motion-lab-sample-options p').inner_text();assert '354,816' in count and '709,632' in count,count
                p.evaluate("window.__motionFixture.pinRecipe='catalog-import'")
                box.locator('[data-motion-preview-play]').click()
                p.wait_for_function("""window.__motionFixture.animations.some(x=>x.recipe==='catalog-import'&&x.target.dataset.finish==='prism'&&x.target.dataset.style==='lens')""")
                assert not errs,errs
                snapshot(p,args.output,'glass-motion-studio');p.keyboard.press('Escape')
                print('PASS actual Motion Studio selection/WAAPI preview, live prism/lens',flush=True)
            except Exception as ex:
                fails.append('studio');print('FAIL studio',repr(ex),flush=True)
            finally:ctx.close()
        finally:browser.close()
    if fails:raise SystemExit('Failed '+', '.join(fails))
if __name__=='__main__':main()
