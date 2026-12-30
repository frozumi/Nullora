"""Search behavior in production app HTML with an isolated inert native bridge; no real network/service."""
from pathlib import Path
import runpy, argparse, json
F=runpy.run_path(str(Path(__file__).with_name('preview-control-center-acceptance.py')))
expect=F['expect']

def verify_focus_hit(p):
    p.wait_for_function("""()=>{const c=document.activeElement,r=c.getBoundingClientRect(),a=document.querySelector('.set-scroll').getBoundingClientRect(),x=(r.left+r.right)/2,y=(r.top+r.bottom)/2,h=document.elementFromPoint(x,y);return r.width>0&&r.height>0&&r.top>=a.top-1.5&&r.bottom<=a.bottom+1.5&&(h===c||c.contains(h));}""",timeout=2000)
def check(p,lang,style,save=None):
    ru=lang=='ru'
    if style=='classic': p.keyboard.press('Control+k')
    else: p.locator('[data-app-find]').click()
    d=p.get_by_role('dialog');expect(d).to_be_visible()
    search=d.locator('input[type=search]')
    search.fill('размер иконок' if ru else 'size icons'); button=d.locator('[data-find-result="dock-scale"]')
    expect(button).to_be_visible()
    assert p.locator('#page').get_attribute('data-page')=='home'
    if save:p.screenshot(path=str(save/'global-search.png'),animations='disabled')
    p.keyboard.press('Escape');expect(d).to_have_count(0)
    if style!='classic':expect(p.locator('[data-app-find]')).to_be_focused()
    p.keyboard.press('Control+k');d=p.get_by_role('dialog'); s=d.locator('input'); s.fill('жирный' if ru else 'bold')
    d.locator('[data-find-result=emphasis]').click()
    emphasis=p.locator('[data-importance-weight]')
    expect(emphasis).to_be_focused();verify_focus_hit(p)
    if style=='classic':
        expect(emphasis).to_have_attribute('aria-checked','false');emphasis.click()
    expect(emphasis).to_have_attribute('aria-checked','true')
    before=p.locator('#page h1').evaluate('e=>getComputedStyle(e).fontWeight')
    desc=p.locator('[data-setting-id=emphasis] .desc').evaluate('e=>getComputedStyle(e).fontWeight')
    emphasis.click()
    expect(p.locator('html')).to_have_attribute('data-text-emphasis','standard')
    after=p.locator('#page h1').evaluate('e=>getComputedStyle(e).fontWeight')
    assert float(before)>float(after) and float(before)>float(desc),(before,after,desc)
    assert p.locator('[data-setting-id=emphasis] .desc').evaluate('e=>getComputedStyle(e).fontWeight')==desc
    assert p.evaluate("JSON.parse(localStorage.getItem('nullora.prefs')).textEmphasis")=='standard'
    q=p.locator('.set-search input')
    q.fill('zzxxyyy');expect(p.locator('.settings-results')).to_contain_text('Совпадений нет' if ru else 'No matches')
    p.locator('[data-find-clear]').click();expect(q).to_be_focused();expect(q).to_have_value('')
    q.fill('size icons');q.press('ArrowDown');expect(p.locator('.settings-results [data-find-result=dock-scale]')).to_be_focused()
    p.keyboard.press('Enter');expect(p.locator('[data-dock-pref=scale]')).to_be_focused();verify_focus_hit(p)
    q.fill('галерея' if ru else 'gallery');p.locator('.settings-results [data-find-result=gallery]').click()
    expect(p.locator('.motion-lab-gallery')).to_be_visible()
    p.keyboard.press('Control+k');assert not p.locator('.app-find').count()
    p.keyboard.press('Escape')
    q.fill('IPv6'); adv=p.locator('.settings-results [data-find-result="set.ipv6"]')
    expect(adv).to_be_visible();adv.click()
    expect(p.locator('[data-find-row="set.ipv6"] button').first).to_be_focused();verify_focus_hit(p)
    assert p.evaluate("JSON.parse(localStorage.getItem('nullora.prefs')).level")=='basic'
    q.fill(F['tr'](p,'set.releaseRow'));p.locator('.settings-results [data-find-result="set.releaseRow"]').click()
    expect(p.locator('#set-emergency [data-find-row="set.releaseRow"] button')).to_be_focused();verify_focus_hit(p)
    assert not p.get_by_role('dialog').count() # focusing Emergency must never invoke it
    q.fill('Connection'); q.press('Control+k');assert not p.locator('.app-find').count() # don't hijack editing
    q.fill('VPN');p.locator('.settings-results [data-find-result="page:connections"]').click()
    expect(p.locator('#page')).to_have_attribute('data-page','connections')
    F['navigate'](p,'settings')
    if save:p.screenshot(path=str(save/'settings-index.png'),animations='disabled')
    if style=='glass':
        p.locator('[data-quick-setting=dock-edge]').click();expect(p.locator('[data-dock-pref=edge]')).to_be_focused();verify_focus_hit(p)
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth+2 && document.querySelector('.set-scroll').scrollWidth <= document.querySelector('.set-scroll').clientWidth+2")
    F['no_mutation'](p)
def main():
    a=argparse.ArgumentParser();a.add_argument('--output',type=Path);opts=a.parse_args()
    with F['sync_playwright']() as pw:
      br=pw.chromium.launch(executable_path=str(F['EDGE']),headless=True,args=['--disable-background-networking','--disable-extensions','--disable-sync'])
      for lang,theme,style,size,zoom in [('en','light','glass',(1100,720),100),('ru','dark','glass',(380,320),130),('ru','light','glass',(420,640),130),('en','dark','classic',(1100,720),100)]:
        name='-'.join(map(str,(lang,theme,style,*size,zoom)));out=opts.output/name if opts.output else None
        if out:out.mkdir(exist_ok=True,parents=True)
        ctx,p,errs,external=F['fresh'](br,lang=lang,size=size,zoom=zoom,theme=theme,extra={'level':'basic','lookStyle':style})
        try:check(p,lang,style,out); assert not errs and not external,(errs,external);print('PASS',name,flush=True)
        finally:ctx.close()
      br.close()
if __name__=='__main__':main()
