"""Historical alarm gets a truthful note without displacing compact controls.
Actual entry, synthetic service only; no external or native calls.
"""
import os,tempfile,runpy
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
H=runpy.run_path(str(Path(__file__).with_name('preview-motion-lab-acceptance.py')))
out=Path(os.environ.get('NULLORA_HISTORICAL_COMPACT') or tempfile.mkdtemp(prefix='nullora-historical-mini-'));out.mkdir(exist_ok=True,parents=True)
def run(browser):
    for lang,theme in [('ru','dark'),('en','light')]:
        c,p,errs=H['fresh'](browser,size=(380,320),lang=lang,zoom=130,mode='static',count=3,
            extra={'lookStyle':'glass','theme':theme,'size':'mini','notify':False})
        try:
            p.evaluate("""async()=>{const m=await import('./js/store.js');Object.assign(window.__mock,
              {state:'BREACH',lastFailure:{code:'fixture'},tunnel:{alias:'happ'}});
              await m.refresh();await m.refresh();window.__motionFixture.setHidden(true);m.store.statusReceivedAt=performance.now()-92000;
              (await import('./js/main.js')).applyPrefs();}""")
            expect(p.locator('.live-mascot')).to_have_attribute('data-reading','stale')
            expect(p.locator('#titlebar .mark')).to_have_attribute('data-face','warn')
            for edge in ('bottom','top','left','right'):
                p.evaluate("async edge=>{(await import('./js/dock-runtime.js')).changeDockLayout({edge})}",edge)
                geometry=p.evaluate("""()=>{
                  const root=document.querySelector('#page'),r=root.getBoundingClientRect(),title=document.querySelector('.state-title');
                  const note=document.querySelector('.state-text'),b=note.getBoundingClientRect();
                  const targets=['.home-check','.home-details','.home-whole','.home-recovery'].map(s=>{
                    const e=document.querySelector(s),q=e.getBoundingClientRect(),hit=document.elementFromPoint((q.x+q.right)/2,(q.y+q.bottom)/2);
                    return {s,reachable:e.contains(hit),inside:q.width>0&&q.height>0&&q.top>=r.top-1&&q.bottom<=r.bottom+1&&q.left>=r.left-1&&q.right<=r.right+1,rect:q.toJSON()};
                  });
                  const intro=title.getBoundingClientRect().toJSON();
                  return {edge:document.querySelector('#app').dataset.dockEdge,targets,title:intro,note:b.toJSON(),noteVisible:getComputedStyle(note).display!=='none',desc:title.getAttribute('aria-description'),
                    prior:document.querySelector('.home-details-default').textContent,color:getComputedStyle(title).color,signal:getComputedStyle(document.documentElement).getPropertyValue('--signal').trim(),
                    tone:document.documentElement.dataset.stateTone,historical:document.documentElement.dataset.historicalAlarm,scroll:root.scrollHeight-root.clientHeight};
                }""")
                assert geometry['edge']==edge and geometry['desc'] and geometry['historical']=='true' and geometry['tone']=='calm',geometry
                assert geometry['prior']==('Была тревога' if lang=='ru' else 'Prior alarm') and geometry['color']!='rgb(255, 59, 59)',geometry
                assert all(t['reachable'] and t['inside'] for t in geometry['targets']),geometry
                assert geometry['scroll']<=1,geometry
                # If visible, the historical note never shares pixels with
                # the critical action strip.
                if geometry['noteVisible']:
                    n=geometry['note'];assert all(n['bottom']<=t['rect']['top']+1 or n['top']>=t['rect']['bottom']-1 or
                        n['right']<=t['rect']['left']+1 or n['left']>=t['rect']['right']-1 for t in geometry['targets']),geometry
                p.screenshot(path=str(out/f'{lang}-{theme}-{edge}.png'))
            p.locator('.home-details').click()
            expect(p.locator('.dialog:not(.leaving)').last).to_be_visible()
            dialog=p.locator('.dialog:not(.leaving)').last.inner_text()
            assert ('Последний сигнал тревоги устарел' in dialog) if lang=='ru' else ('The last alarm is old' in dialog),dialog
            assert not errs,errs
            assert not H['commands'](p,['policySet','release','pause','kill'])
            print('PASS expired alarm warning stays accessible in all four mini dock edges:',lang,theme,flush=True)
        finally:c.close()
if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=str(H['EDGE']),headless=True,args=['--disable-background-networking','--no-default-browser-check'])
        try:run(b)
        finally:b.close()
    print('Screens:',out)

