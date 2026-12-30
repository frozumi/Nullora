"""Production UI in isolated mock Edge. No installation, OS settings, VPN or real IPC."""
import argparse,json,runpy
from pathlib import Path
F=runpy.run_path(str(Path(__file__).with_name("preview-control-center-acceptance.py")))
GEOMETRY="""() => {
const app=document.querySelector('#app'), nav=document.querySelector('#nav'), page=document.querySelector('#page'), grid=document.querySelector('#glass-dock-routes');
const r=n=>{const q=n.getBoundingClientRect();return [q.x,q.y,q.width,q.height].map(x=>Math.round(x*10)/10)};
const check=n=>{const [x,y,w,h]=r(n),hit=document.elementFromPoint(x+w/2,y+h/2);return {r:[x,y,w,h],hit:!!hit&&n.contains(hit),txt:n.textContent.trim()}};
const visible=n=>n.getBoundingClientRect().width>0 && n.getBoundingClientRect().height>0;
return {edge:app.dataset.dockEdge, asked:app.dataset.dockAsked, folded:app.dataset.dockFolded,
 app:r(app),page:r(page),nav:r(nav),handle:check(document.querySelector('#glass-dock-handle')),
 buttons:[...grid.children].filter(visible).map(check),
 controls:[...document.querySelectorAll('.glass-home button')].filter(visible).map(check),
 shield:r(document.querySelector('.glass-visual')),verdict:r(document.querySelector('.glass-verdict .state-title')),
 homeScroll:[page.scrollWidth-page.clientWidth,page.scrollHeight-page.clientHeight],
 clip:[...grid.children].filter(visible).some(n=>{const q=n.getBoundingClientRect(),b=nav.getBoundingClientRect();return q.bottom>b.bottom+1||q.top<b.top-1||q.right>b.right+1||q.left<b.left-1||q.bottom>innerHeight+1||q.right>innerWidth+1}),
 labelOverflow:[...grid.querySelectorAll('.glass-dock-label')].filter(n=>visible(n)&&n.scrollWidth-n.clientWidth>2).map(n=>n.textContent)
};}"""

def change(p, patch):
    p.evaluate("async patch=>(await import('/js/dock-runtime.js')).changeDockLayout(patch)",patch)
    p.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")

def validate(p, fields):
    m=p.evaluate(GEOMETRY)
    assert m['edge']==fields['edge'],(fields,m)
    assert m['handle']['hit'],('handle',fields,m)
    assert len(m['buttons'])==(0 if m['folded']=='true' else 10),(fields,m)
    for n in m['buttons']+m['controls']:
        assert n['hit'],('obstruction',fields,n,m)
    assert m['shield'][2]>=32 and m['shield'][3]>=32,('shield',fields,m)
    assert m['homeScroll'][0]<=2 and m['homeScroll'][1]<=2,('page overflow',fields,m)
    assert not m['clip'],('routes outside dock or viewport',fields,m)
    assert not m['labelOverflow'],('label overflow',fields,m)
    return m

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--output',type=Path);a=parser.parse_args()
    if a.output:a.output.mkdir(parents=True,exist_ok=True)
    runs=[]
    cases=[('ru','dark',(380,320),130,'mini'),('en','light',(380,320),130,'mini'),
           ('ru','light',(420,640),130,'compact'),('ru','dark',(1100,720),130,'mini'),
           ('ru','light',(900,630),100,'normal'),('en','dark',(1100,720),100,'normal')]
    with F['sync_playwright']() as pw:
        b=pw.chromium.launch(executable_path=F['EDGE'],headless=True)
        try:
            for lang,theme,size,zoom,win in cases:
                c,p,err,ext=F['fresh'](b,lang=lang,theme=theme,size=size,zoom=zoom,extra={'size':win,'lookStyle':'glass'})
                try:
                    for large in [False,True]:
                        level='large' if large else 'standard'
                        for edge in ['bottom','top','left','right']:
                            change(p,dict(edge=edge,scale=level,labels=level,folded=False))
                            enough=size[0]*100/zoom>=288 and size[1]*100/zoom>=(244 if large else 230)
                            expected='bottom' if not enough and edge in ['left','right'] else edge
                            m=validate(p,dict(edge=expected,lang=lang,size=size,scale=level))
                            assert m['asked']==edge
                            assert min(n['r'][3] for n in m['buttons']) >= 39,(size,zoom,level,m)
                            runs.append(dict(lang=lang,size=size,edge=edge,level=level,targets=m['buttons'][0]['r'][2:],shield=m['shield']))
                            if a.output and ((edge=='bottom' and win!='normal') or edge=='left'):
                                p.screenshot(path=str(a.output/f'dock-{lang}-{size[0]}-{size[1]}-{level}-{edge}.png'))
                            handle=p.locator('#glass-dock-handle')
                            handle.focus();handle.press('Enter')
                            validate(p,dict(edge=edge,lang=lang,size=size,fold=True))
                            assert handle.evaluate("e=>e===document.activeElement")
                            handle.press('Enter')
                            validate(p,dict(edge=expected,lang=lang,size=size,fold=False))
                    if win=='mini' and size[0]==380:
                        change(p,dict(edge='left',scale='large',labels='large',folded=False))
                        for route in ['settings','bubbles','connections','privacy','safety','check','help','history','about','home']:
                            p.locator('#nav button[data-page='+route+']').click()
                            dims=p.locator('#page').evaluate('e=>[e.scrollWidth,e.clientWidth]')
                            assert dims[0]-dims[1]<=2,('narrow route overflow',lang,route,dims)
                    if win=='normal':
                        handle=p.locator('#glass-dock-handle');handle.focus();handle.press('Alt+ArrowLeft')
                        assert p.locator('#app').get_attribute('data-dock-edge')=='left'
                        rect=handle.bounding_box()
                        p.mouse.move(rect['x']+rect['width']/2,rect['y']+rect['height']/2)
                        p.mouse.down();p.mouse.move(size[0]*.5,3,steps=8);p.mouse.up()
                        assert p.locator('#app').get_attribute('data-dock-edge')=='top'
                        assert p.locator('#app').get_attribute('data-dock-folded')=='false'
                        # Replay actual saved bytes into a fresh isolated window (fixture normally resets prefs).
                        saved=p.evaluate("JSON.parse(localStorage.getItem('nullora.prefs')).dockLayout")
                        c2,p2,_,_=F['fresh'](b,lang=lang,theme=theme,size=size,zoom=zoom,extra={'size':win,'lookStyle':'glass','dockLayout':saved})
                        try: validate(p2,dict(edge='top'))
                        finally:c2.close()
                    F['no_mutation'](p)
                    assert not err and not ext,(err,ext)
                finally:c.close()
        finally:b.close()
    print('PASS',len(runs),'expanded layouts plus keyboard fold/restore, pointer drag, persisted layout, hit testing and no native mutation.')
    if a.output:(a.output/'layout-checks.json').write_text(json.dumps(runs,indent=2),encoding='utf8')
if __name__=='__main__':main()
