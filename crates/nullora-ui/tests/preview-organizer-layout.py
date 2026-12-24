"""Organizer / binding dialog visual acceptance on a synthetic service only.
No native calls, real disk/network/VPN/firewall or live system state.
Run from repo: python -B crates/nullora-ui/tests/preview-organizer-layout.py
Optional PNG output: set NULLORA_ORGANIZER_LAYOUT_SCREENSHOTS.
"""
import os
import argparse
import runpy
from pathlib import Path
from playwright.sync_api import expect

fx=runpy.run_path(str(Path(__file__).with_name('preview-bubble-organizer-acceptance.py')))
screens=os.environ.get('NULLORA_ORGANIZER_LAYOUT_SCREENSHOTS')


def capture(page,label,step):
    if screens:
        folder=Path(screens); folder.mkdir(parents=True,exist_ok=True)
        page.screenshot(path=str(folder/f'{label}-{step}.png'),animations='allow')


def geometry(dialog):
    report=dialog.evaluate("""d=>{
      const r=d.getBoundingClientRect(),body=d.querySelector('.dialog-body'),foot=d.querySelector('.dialog-actions');
      const b=body.getBoundingClientRect(), f=foot.getBoundingClientRect();
      const bad=[...body.querySelectorAll('div,section,article,fieldset,label,button,p,span,code,details,summary,li,dl')].filter(n=>{
        const x=n.getBoundingClientRect(),s=getComputedStyle(n);
        return x.width>0&&n.scrollWidth>n.clientWidth+3&&s.display!=='inline'&&s.overflowX!=='auto'&&s.overflowX!=='scroll';
      }).map(n=>[n.tagName,n.className,n.scrollWidth,n.clientWidth]);
      return {within:r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1,
        bodyWidth:body.scrollWidth-body.clientWidth,bodyHeight:b.height,footer:f.bottom<=innerHeight+1,overlap:b.bottom>f.top+2,bad,
        buttons:[...foot.querySelectorAll('button')].map(e=>{
          const x=e.getBoundingClientRect(),h=document.elementFromPoint((x.left+x.right)/2,(x.top+x.bottom)/2);
          const text=e.querySelector('span')?.getBoundingClientRect()||x;
          return {inside:x.top>=-1&&x.bottom<=innerHeight+1&&x.left>=-1&&x.right<=innerWidth+1,
            hit:e.disabled||Boolean(h&&(h===e||e.contains(h))),width:x.width,height:x.height,label:text.left>=x.left-1&&text.right<=x.right+1&&e.scrollWidth<=e.clientWidth+3};
        })};
    }""")
    assert report['within'] and report['bodyWidth']<=3 and report['footer'] and not report['overlap'] and not report['bad'],report
    assert report['bodyHeight']>=50 and all(b['inside'] and b['hit'] and b['label'] and b['width']>=24 and b['height']>=24 for b in report['buttons']),report


def open_organizer(page,lang):
    page.wait_for_function("async()=> (await import('./js/bubble-organizer.js')).organizerReady()",timeout=5000)
    launcher=fx['card'](page,'src').locator('[data-act=more]')
    launcher.scroll_into_view_if_needed()
    page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
    launcher.click()
    menu=page.locator('.menu')
    expect(menu).to_be_visible()
    label=fx['tr'](page,'org.title')
    page.get_by_role('menuitem',name=label,exact=True).click(timeout=5000)
    d=fx['active_dialog'](page)
    expect(d.locator('.organizer-draft')).to_be_visible()
    return d

def organizer(page,label,lang,variant):
    before=fx['policy'](page)
    d=open_organizer(page,lang)
    expect(d.locator('[data-organizer-operation=copy]')).to_be_checked()
    expect(d.locator('.dialog-actions button').first).to_be_focused()
    expect(d.locator('.dialog-actions .btn.solid')).to_be_disabled()
    geometry(d)
    one_line=d.locator('.organizer-operation > label').evaluate_all("""xs=>xs.every(e=>{
      const n=[...e.childNodes].find(v=>v.nodeType===3&&v.textContent.trim());
      if(!n)return true;const r=document.createRange();r.selectNodeContents(n);
      return r.getClientRects().length===1&&r.getBoundingClientRect().right<=e.getBoundingClientRect().right+1;
    })""")
    assert one_line,'operation label wraps or overflows'
    capture(page,label,'organizer-initial')
    # Distinct exact selectors (and any broad row) remain separate, not inferred file matches.
    candidates=d.locator('[data-organizer-index]')
    assert candidates.count()>=3,candidates.count()
    candidates.nth(0).check(); candidates.nth(2).check()
    if candidates.count()>3:candidates.nth(3).check()
    assert d.locator('[data-organizer-index]:checked').count()>=2
    candidates.nth(2).scroll_into_view_if_needed()
    geometry(d); capture(page,label,'organizer-selected')
    if variant=='maxRows':
        assert candidates.count()==50
        candidates.last.scroll_into_view_if_needed();geometry(d)
        capture(page,label,'organizer-50th-row')
    d.locator('[data-organizer-operation=move]').check()
    dest=d.locator('[data-organizer-target]')
    if variant=='oneGroup':
        dest.select_option('__new__');d.locator('[data-organizer-name]').fill('New fixture destination')
    else:dest.select_option('dst' if variant=='collision' else 'disabled')
    assert fx['policy'](page)==before and not fx['fixture'](page,'writes')
    expect(d.locator('.dialog-actions .btn.solid')).to_be_enabled()
    d.locator('.dialog-actions .btn.solid').click()
    review=fx['active_dialog'](page)
    expect(review.locator('.organizer-review')).to_be_visible()
    expect(review.locator('.dialog-actions button').first).to_be_focused()
    geometry(review);capture(page,label,'organizer-review')
    review.locator('.organizer-outcomes').scroll_into_view_if_needed()
    geometry(review);capture(page,label,'organizer-review-rows')
    page.keyboard.press('Escape')
    assert not fx['fixture'](page,'writes') and fx['policy'](page)==before


def home(page,label):
    fx['nav'](page,'home')
    report=page.locator('#page').evaluate("""e=>{
      const root=e.getBoundingClientRect(),dock=e.querySelector('.home-dock'),r=dock.getBoundingClientRect();
      const key=[...e.querySelectorAll('.home-whole,.home-recovery,.home-check,.home-bubbles')].filter(n=>n.getBoundingClientRect().width>0).map(n=>{const b=n.getBoundingClientRect();return b.top>=root.top-1&&b.bottom<=root.bottom+1&&b.left>=root.left-1&&b.right<=root.right+1});
      return {vertical:e.scrollHeight-e.clientHeight,horizontal:e.scrollWidth-e.clientWidth,dock:r.bottom<=root.bottom+1,key};
    }""")
    assert report['vertical']<=2 and report['horizontal']<=2 and report['dock'] and all(report['key']), report
    capture(page,label,'home')


def binding(page,label,lang):
    before=fx['policy'](page)
    hints=len(fx['fixture'](page,'hints'))
    fx['card'](page,'src').locator('.bubble-vpn').click()
    d=fx['active_dialog'](page)
    expect(d.locator('.bubble-binding')).to_be_visible()
    expect(d.locator('[name=binding-choice][value=keep]')).to_be_checked()
    assert len(fx['fixture'](page,'hints'))==hints
    expect(d.locator('.dialog-actions button').first).to_be_focused()
    geometry(d);capture(page,label,'binding-initial')
    d.locator('[data-binding-refresh]').click()
    d.locator('.binding-candidates input[type=radio]').first.wait_for(state='visible')
    expect(d.locator('[name=binding-choice][value=keep]')).to_be_checked()
    geometry(d);capture(page,label,'binding-observed')
    d.locator('.binding-candidates input[type=radio]').last.check()
    selected=d.locator('.binding-selected')
    expect(selected).to_be_visible()
    selected.scroll_into_view_if_needed()
    geometry(d);capture(page,label,'binding-selected')
    assert fx['policy'](page)==before and not fx['fixture'](page,'writes')
    page.keyboard.press('Escape')
    assert fx['policy'](page)==before and not fx['fixture'](page,'writes')
    disabled=fx['card'](page,'disabled')
    if disabled.count():
        hints=len(fx['fixture'](page,'hints'))
        disabled.locator('.bubble-vpn').click()
        read=fx['active_dialog'](page)
        expect(read.locator('[data-binding-readonly=disabled]')).to_be_visible()
        assert read.locator('[data-binding-refresh]').count()==0
        geometry(read);capture(page,label,'binding-readonly')
        read.locator('.dialog-actions button').click()
        assert len(fx['fixture'](page,'hints'))==hints and not fx['fixture'](page,'writes')


def run_view(browser,label,size,lang,theme,zoom,variant,count):
    # One layout case uses real bundled non-default typography and enabled
    # Motion Lab under reduced motion (no optional font or external download).
    legacy={'id':'legacy','weight':None,'scale':100}
    extras=None
    if variant=='oneGroup' or label=='ru-type-380':
        extras={'typography':{'version':1,'enabled':True,'roles':{
            'body':{'id':'sourcesans3','weight':600,'scale':120},
            'heading':{'id':'exo2','weight':600,'scale':110},'reader':legacy,'mono':legacy}},
            'motionLab':{'version':1,'enabled':True,'families':{
                role:{'style':'cinematic','intensity':'showcase'} for role in (
                'navigation','surfaces','controls','state','loading','feedbackLifecycle')}}}
    context,page,errors,external=fx['fresh'](browser,variant=variant,count=count,lang=lang,size=size,zoom=zoom,theme=theme,extra=extras)
    try:
        if extras:page.wait_for_function("getComputedStyle(document.documentElement).getPropertyValue('--font').toLowerCase().includes('sourcesans3')",timeout=5000)
        if variant!='zeroGroups':
            organizer(page,label,lang,variant)
            binding(page,label,lang)
        home(page,label)
        fx['healthy'](page,errors,external)
        print('PASS',label,'organizer/binding geometry and explicit draft cancel; Home layout',flush=True)
    finally:context.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--case',action='append',default=[])
    opts=parser.parse_args()
    with fx['sync_playwright']() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(fx['EDGE']),args=['--disable-background-networking','--no-first-run','--disable-features=OptimizationHints,MediaRouter'])
        try:
            for args in [
                ('ru-dark-380',(380,320),'ru','dark',130,'pinnedConflict',32),
                ('en-light-420',(420,640),'en','light',130,'oneGroup',1),
                ('ru-dark-1100',(1100,720),'ru','dark',100,'base',3),
                ('ru-empty-380',(380,320),'ru','light',130,'zeroGroups',0),
                ('ru-50-380',(380,320),'ru','dark',130,'maxRows',32),
                ('ru-type-380',(380,320),'ru','dark',130,'pinnedConflict',32),
                ('ru-collision-1100',(1100,720),'ru','dark',100,'collision',3),
            ]:
                if not opts.case or args[0] in opts.case:run_view(browser,*args)
        finally:browser.close()
