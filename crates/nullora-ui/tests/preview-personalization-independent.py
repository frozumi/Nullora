"""Nullora Beta 3 route, display, and passive-IPC acceptance.
Loads the production entry in an isolated browser context; no native service, app,
firewall or VPN is started. --output optionally writes synthetic screenshots.
Run with Python/Playwright on a Windows dev machine with Edge installed.
"""
import argparse, json, runpy
from pathlib import Path

HERE=Path(__file__).resolve().parent
P=argparse.ArgumentParser()
P.add_argument('--root',type=Path,default=HERE.parents[2])
P.add_argument('--output',type=Path,required=True)

A=P.parse_args()
A.output.mkdir(parents=True,exist_ok=True)
F=runpy.run_path(str(A.root/'crates/nullora-ui/tests/preview-control-center-acceptance.py'))
ROUTES='home bubbles connections check history privacy safety settings help about'.split()
LAYOUTS=[('en','light',(1100,720),100,'normal'),('ru','dark',(1100,720),100,'normal'),
         ('en','dark',(420,640),130,'compact'),('ru','light',(420,640),130,'compact'),
         ('en','light',(380,320),130,'mini'),('ru','dark',(380,320),130,'mini')]
JS_MEASURES="""() => {
const page=document.querySelector('#page'), rect=e=>e.getBoundingClientRect(),
  visible=e=>e.checkVisibility({checkOpacity:true, checkVisibilityCSS:true}),
  box=r=>[r.x,r.y,r.width,r.height].map(v=>Math.round(v*10)/10),
  texts=e=>[...e.childNodes].flatMap(n=>{if(n.nodeType!==3||!n.textContent.trim())return [];const r=document.createRange();r.selectNodeContents(n);return Array.from(r.getClientRects(),box)}),
  item=e=>{const b=rect(e),l=e.querySelector('.glass-dock-label'),i=e.querySelector('svg'),s=getComputedStyle(e);return {
    id:e.dataset.page||e.className,box:box(b), text:(e.getAttribute('aria-label')||e.innerText||e.title).trim(), hit:e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)),active:e.getAttribute('aria-current'),
    visible:visible(e), enabled:!e.disabled, keyboard:e.tabIndex>=0,
    inside:b.x>=-1&&b.y>=-1&&b.right<=innerWidth+1&&b.bottom<=innerHeight+1,
    label:l&&{text:l.innerText,font:parseFloat(getComputedStyle(l).fontSize),box:box(rect(l)),ink:texts(l)}, icon:i&&box(rect(i))};};
const nav=[...document.querySelectorAll('#nav button[data-page]')].filter(visible).map(item);
const home=page.dataset.page==='home'?[...page.querySelectorAll('.home-whole,.home-recovery,.home-check')].filter(visible).map(item):[];
return {route:page.dataset.page,nav,home,rootX:document.documentElement.scrollWidth-innerWidth,pageX:page.scrollWidth-page.clientWidth,pageY:page.scrollHeight-page.clientHeight,visual:document.querySelector('.glass-visual')&&box(rect(document.querySelector('.glass-visual'))),dock:box(rect(document.querySelector('#nav'))),theme:document.documentElement.dataset.theme||'',look:document.documentElement.dataset.lookStyle};
}"""
def open_route(p,route,key=False):
    b=p.locator('#nav .nav-item[data-page="'+route+'"]')
    if key:b.focus();p.keyboard.press('Enter')
    else:b.click(timeout=3500)
    F['expect'](p.locator('#page')).to_have_attribute('data-page',route)
def watch(test,value,record,why):
    if not value:record['fails'].append(why);test.append(why)
def capture(p,root,name):
    path=root/(name+'.png');p.screenshot(path=str(path),animations='disabled')
def sweep(browser):
    report=[];failed=[];exceptions=[]
    for lang,theme,size,zoom,window in LAYOUTS:
        label=f'{lang}-{theme}-{size[0]}x{size[1]}-{zoom}-{window}'
        ctx=None
        try:
            ctx,p,errs,external=F['fresh'](browser,lang=lang,theme=theme,size=size,zoom=zoom,
                   extra={'size':window,'lookStyle':'glass','onboarded':True,'level':'dev'})
            p.wait_for_selector('#page[data-page=home]');p.evaluate('document.fonts.ready')
            for j,r in enumerate(ROUTES):
                rec={'scenario':label,'route':r,'fails':[]};report.append(rec)
                if j:open_route(p,r,key=bool(j%2))
                if r=='connections':F['wait_catalog'](p)
                p.wait_for_timeout(85);m=p.evaluate(JS_MEASURES);rec['measures']=m
                check=lambda v,msg:watch(failed,v,rec,msg)
                check(m['rootX']<=1 and m['pageX']<=2,'horizontal overflow')
                check(len(m['nav'])==10,'10 rendered routes')
                check({n['id'] for n in m['nav'] if n['text'] and n['enabled'] and n['keyboard'] and n['hit'] and n['inside']}==set(ROUTES),'navigation target not hit-testable, hidden, clipped or unnamed')
                check([a['id'] for a in m['nav'] if a['active']=='page']==[r],'one current route')
                check(all(n['label'] and n['label']['text'] and n['label']['box'][3]>=7 for n in m['nav']),'missing visible caption')
                if r=='home':
                    check(m['pageY']<=2,'Home requires scrolling')
                    check(len(m['home'])==3 and all(n['inside'] and n['hit'] for n in m['home']),'Home check, whole PC, emergency reachable without scrolling')
                F['no_private'](p);F['no_mutation'](p)
                capture(p,A.output,label+'-'+r)
            if errs or external:exceptions.append([label,errs,external])
        except Exception as exc:exceptions.append([label,str(exc)[:1600]])
        finally:
            if ctx:ctx.close()
        print(label,'complete',flush=True)
    return report,failed,exceptions
def main():
    with F['sync_playwright']() as pw:
        browser=pw.chromium.launch(executable_path=str(F['EDGE']),headless=True,args=['--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions','--disable-gpu','--no-first-run','--no-default-browser-check','--force-color-profile=srgb'])
        try:rows,failures,errors=sweep(browser)
        finally:browser.close()
    (A.output/'route-metrics.json').write_text(json.dumps({'rows':rows,'errors':errors},indent=1,ensure_ascii=False),encoding='utf-8')
    print('Route views:',len(rows),'hit probes:',sum(len(row.get('measures',{}).get('nav',[])) for row in rows),'failures:',len(failures),'exceptions:',errors,flush=True)
    print([(r['scenario'],r['route'],r['fails']) for r in rows if r['fails']][:12],flush=True)
    if failures or errors or len(rows)!=len(LAYOUTS)*len(ROUTES):raise SystemExit(1)
if __name__=='__main__':main()
