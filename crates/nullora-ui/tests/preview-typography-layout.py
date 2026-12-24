"""Typography Lab visual geometry and real local specimen workflow.
Uses independent inert mock fixture; no native/system/network/protection actions.
Run: python -B crates/nullora-ui/tests/preview-typography-layout.py
Optional screenshot output: set NULLORA_TYPE_LAYOUT_SCREENSHOTS.
"""
import os
import runpy
from pathlib import Path
from playwright.sync_api import expect

fx=runpy.run_path(str(Path(__file__).with_name("preview-typography-acceptance.py")))
screens=os.environ.get("NULLORA_TYPE_LAYOUT_SCREENSHOTS")

def capture(page,label,step):
    if screens:
        folder=Path(screens);folder.mkdir(parents=True,exist_ok=True)
        page.screenshot(path=str(folder / f"{label}-{step}.png"),animations="allow")

def horizontal(root):
    bad=root.evaluate("""e=>[e,...e.querySelectorAll('div,section,article,header,footer,label,button,p,span,code,pre')]
      .filter(n=>n.getBoundingClientRect().width>0&&n.scrollWidth>n.clientWidth+3
        &&getComputedStyle(n).display!=='inline'&&getComputedStyle(n).overflowX!=='auto'
        &&getComputedStyle(n).overflowX!=='scroll')
      .map(n=>[n.tagName,n.className,n.scrollWidth,n.clientWidth])""")
    assert not bad,bad

def geometry(dialog):
    report=dialog.evaluate("""d=>{
      const r=d.getBoundingClientRect(), body=d.querySelector('.dialog-body'), foot=d.querySelector('.dialog-actions');
      const b=body.getBoundingClientRect(),f=foot.getBoundingClientRect();
      return {within:r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1,
        width:d.scrollWidth-d.clientWidth,bodyWidth:body.scrollWidth-body.clientWidth,
        bodyHeight:b.height,footer:f.bottom<=innerHeight+1,overlap:b.bottom>f.top+2,
        buttons:[...foot.querySelectorAll('button')].map(e=>{
          const x=e.getBoundingClientRect(),h=document.elementFromPoint((x.left+x.right)/2,(x.top+x.bottom)/2);
          return {inside:x.top>=-1&&x.bottom<=innerHeight+1&&x.left>=-1&&x.right<=innerWidth+1,
            hit:e.disabled||Boolean(h&&(h===e||e.contains(h))),width:x.width,height:x.height,label:e.scrollWidth<=e.clientWidth+3};
        })};
    }""")
    assert report["within"] and report["width"]<=2 and report["bodyWidth"]<=2 and report["footer"] and not report["overlap"],report
    assert report["bodyHeight"]>60 and all(b["inside"] and b["hit"] and b["label"] and b["width"]>=24 and b["height"]>=24 for b in report["buttons"]),report

def run_view(browser,label,size,lang,theme,zoom,count):
    context,page,errors,external=fx["fresh"](browser,size=size,lang=lang,zoom=zoom,extra={"theme":theme},count=count)
    try:
        initial=fx["prefs"](page)
        lab=fx["lab_open"](page)
        dialog=fx["current_dialog"](page)
        expect(dialog.locator(".dialog-actions button").first).to_be_focused()
        expect(dialog.locator(".dialog-actions button").last).to_be_disabled()
        expect(fx["card"](lab,'sourcesans3')).to_have_attribute('data-font-status','ready')
        geometry(dialog);horizontal(lab)
        capture(page,label,"catalog-initial")
        fx["role"](lab,'body')
        source=fx["card"](lab,'sourcesans3')
        source.locator('[data-font-select]').scroll_into_view_if_needed()
        capture(page,label,"catalog-specimen")
        fx["choose"](lab,'sourcesans3')
        lab.locator('[data-font-weight]').select_option('600')
        lab.locator('[data-font-scale]').select_option('105')
        fx["role"](lab,'heading');fx["choose"](lab,'exo2')
        expect(lab.locator('[data-typography-enabled]')).to_be_checked()
        assert fx["prefs"](page)==initial
        fx["wait_font"](page)
        fx["specimen_font"](page,'Source Sans 3')
        fx["specimen_font"](page,'Exo 2','heading')
        preview=lab.locator('.typography-specimen[data-specimen=draft]')
        preview.scroll_into_view_if_needed()
        geometry(dialog);horizontal(lab)
        capture(page,label,"draft-compare")
        # Show actual optional source consent without doing the mock download.
        fx["role"](lab,'body')
        confirm=fx["open_download"](page,lab)
        assert not fx["requests"](page)
        assert 'raw.githubusercontent.com' in confirm.inner_text()
        geometry(confirm)
        capture(page,label,"download-confirm")
        confirm.locator('.dialog-actions button').first.click()
        expect(lab).to_be_visible()
        assert not fx["requests"](page) and fx["prefs"](page)==initial
        # The full OFL file is bundled even for optional faces; no external request.
        license_btn=fx["card"](lab,'sourcesans3').locator('[data-font-license]')
        license_btn.click()
        license_dialog=fx["current_dialog"](page)
        expect(license_dialog.locator('.typography-license-text')).to_contain_text('SIL OPEN FONT LICENSE',timeout=5000)
        geometry(license_dialog)
        capture(page,label,"license")
        page.keyboard.press('Escape')
        expect(lab).to_be_visible()
        fx["action"](page)
        page.wait_for_function("window.__nullora.store.prefs.typography?.enabled===true")
        fx["wait_effective"](page,'body','sourcesans3')
        fx["nav"](page,'home')
        fx["assert_safe_platform"](page,'.state-title','Source Sans 3')
        fx["assert_safe"](page,errors,external)
        print("PASS",label,"catalog / actual draft glyphs / consent + license / footer / applied locally",flush=True)
    finally:
        context.close()

if __name__=="__main__":
    with fx["sync_playwright"]() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(fx["EDGE"]),args=["--disable-background-networking","--no-first-run","--disable-features=OptimizationHints,MediaRouter"])
        try:
            for args in [
                ("ru-dark-380",(380,320),"ru","dark",130,32),
                ("en-light-420",(420,640),"en","light",130,1),
                ("ru-dark-1100",(1100,720),"ru","dark",100,0),
            ]: run_view(browser,*args)
        finally: browser.close()
