"""Real Settings and navigation controls in an isolated browser profile and synthetic IPC."""
from pathlib import Path
import os,runpy
tests=Path(os.environ.get("NULLORA_DOCK_QA_TESTS",Path(__file__).parent))
F=runpy.run_path(str(tests/"preview-control-center-acceptance.py"))
def match(page,term):
    page.locator('.set-search input').fill(term)
    page.locator('.set-find-results button').first.click()

def main():
    checked=0
    with F['sync_playwright']() as pw:
        browser=pw.chromium.launch(executable_path=F['EDGE'],headless=True)
        try:
            for lang,size,zoom in [('ru',(380,320),130),('en',(1100,720),100)]:
                ctx,p,errors,external=F['fresh'](browser,lang=lang,size=size,zoom=zoom,extra={'size':'mini' if lang=='ru' else 'normal','lookStyle':'glass'})
                try:
                    p.locator('#nav button[data-page=settings]').click()
                    query=p.locator('.set-search input')
                    match(p,'порядок разделов' if lang=='ru' else 'order of sections')
                    pick=p.locator('[data-dock-order=select]')
                    F['expect'](pick).to_be_visible()
                    before=p.locator('.glass-dock-items button').evaluate_all("bs=>bs.map(b=>b.dataset.page)")
                    pick.select_option('settings')
                    earlier=p.locator('[data-dock-order=earlier]')
                    earlier.focus();earlier.press('Enter')
                    after=p.locator('.glass-dock-items button').evaluate_all("bs=>bs.map(b=>b.dataset.page)")
                    assert before.index('settings')-1==after.index('settings') and sorted(before)==sorted(after)
                    assert pick.input_value()=='settings' and earlier.evaluate("b=>b===document.activeElement")
                    match(p,'положение панели' if lang=='ru' else 'panel position')
                    edge=p.locator('[data-dock-pref=edge]');F['expect'](edge).to_be_visible()
                    edge.select_option('right')
                    F['expect'](p.locator('#app')).to_have_attribute('data-dock-asked','right')
                    for key,term in [('scale','кнопки и значки' if lang=='ru' else 'buttons and icons'),('labels','подписи разделов' if lang=='ru' else 'navigation labels')]:
                        match(p,term); ctl=p.locator('[data-dock-pref='+key+']')
                        F['expect'](ctl).to_be_visible();ctl.select_option('large')
                    match(p,'свернуть панель' if lang=='ru' else 'collapse navigation')
                    toggle=p.locator('[data-dock-pref=folded]');F['expect'](toggle).to_be_visible();toggle.click()
                    F['expect'](p.locator('#glass-dock-routes')).to_be_hidden()
                    F['expect'](p.locator('#glass-dock-handle')).to_be_visible()
                    # New isolated renderer with exactly the local storage from the first window.
                    ctx2=browser.new_context(viewport={'width':size[0],'height':size[1]},storage_state=ctx.storage_state(),service_workers='block',reduced_motion='reduce')
                    try:
                        ctx2.route('**/*',F['route_request']);ctx2.add_init_script(F['FIXTURE'])
                        p2=ctx2.new_page();p2.goto('https://nullora.test/')
                        app=p2.locator('#app')
                        for key,val in [('asked','right'),('folded','true'),('labels','large'),('scale','large')]:
                            F['expect'](app).to_have_attribute('data-dock-'+key,val)
                        p2.locator('#glass-dock-handle').press('Enter')
                        assert p2.locator('.glass-dock-items button').evaluate_all("bs=>bs.map(b=>b.dataset.page)")==after
                        p2.locator('#nav button[data-page=settings]').click()
                        match(p2,'порядок разделов' if lang=='ru' else 'order of sections')
                        reset=p2.locator('[data-dock-order=reset]');F['expect'](reset).to_be_visible();reset.click()
                        assert p2.locator('.glass-dock-items button').evaluate_all("bs=>bs.map(b=>b.dataset.page)")==before
                        F['no_mutation'](p2)
                    finally:ctx2.close()
                    F['no_mutation'](p);assert not errors and not external,(errors,external)
                    checked+=1
                finally:ctx.close()
        finally:browser.close()
    print('PASS actual Settings search → five accessible controls → changed route order, four preferences, fresh renderer persistence, keyboard restore and explicit reset in',checked,'languages.')
if __name__=='__main__':main()
