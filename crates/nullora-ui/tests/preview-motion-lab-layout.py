"""Motion Lab Settings/Gallery visual geometry using the inert preview fixture.
No native bridge, real network or protection operations; all routes mocked.
Run from repo root: python -B crates/nullora-ui/tests/preview-motion-lab-layout.py
Optional screenshot output: set NULLORA_MOTION_LAYOUT_SCREENSHOTS.
"""
import os
import runpy
from pathlib import Path
from playwright.sync_api import expect

fx = runpy.run_path(str(Path(__file__).with_name("preview-motion-lab-acceptance.py")))
screens = os.environ.get("NULLORA_MOTION_LAYOUT_SCREENSHOTS")

def capture(page,label,step):
    if screens:
        folder=Path(screens)
        folder.mkdir(parents=True,exist_ok=True)
        page.screenshot(path=str(folder / f"{label}-{step}.png"),animations="allow")

def horizontal(root):
    problems=root.evaluate("""e=>[e,...e.querySelectorAll('div,section,header,footer,label,select,button,p,summary')]
      .filter(n=>n.getBoundingClientRect().width>0&&n.scrollWidth>n.clientWidth+3
        &&getComputedStyle(n).overflowX!=='auto'&&getComputedStyle(n).overflowX!=='scroll')
      .map(n=>[n.tagName,n.className,n.scrollWidth,n.clientWidth])""")
    # Native select popup labels are not included; closed controls must fit.
    assert not problems, problems

def button_visible(button, container=None):
    button.scroll_into_view_if_needed()
    data=button.evaluate("""b=>{
      const r=b.getBoundingClientRect(), h=document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2);
      return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height,
         available:b.disabled||Boolean(h&&(h===b||b.contains(h))),w:innerWidth,h:innerHeight,
         wide:b.scrollWidth>b.clientWidth+2};
    }""")
    assert data["x"]>=-1 and data["right"]<=data["w"]+1, data
    assert data["y"]>=-1 and data["bottom"]<=data["h"]+1, data
    assert data["width"]>=24 and data["height"]>=24 and data["available"] and not data["wide"], data
    if container:
        assert button.evaluate("(b,sel)=>{const a=b.closest(sel)?.getBoundingClientRect();const r=b.getBoundingClientRect();return a&&r.top>=a.top-1&&r.bottom<=a.bottom+1}",container)

def run_view(browser,label,size,lang,theme,zoom):
    context,page,errors=fx["fresh"](browser,size=size,lang=lang,zoom=zoom,mode="max",extra={"theme":theme})
    try:
        initial=fx["prefs"](page)
        fx["settings_motion"](page)
        lab=page.locator(".motion-lab")
        expect(lab).to_be_visible()
        expect(lab.locator("[data-motion-lab-effective]")).to_have_attribute("data-motion-lab-effective","off")
        expect(lab.locator("[data-motion-lab-apply]")).to_be_disabled()
        horizontal(lab)
        lab.locator("h3").scroll_into_view_if_needed()
        capture(page,label,"settings-off")
        lab.locator("[data-motion-lab-pack]").select_option("orbital")
        lab.locator(".motion-lab-mix summary").click()
        nav=lab.locator("[data-motion-family=navigation] [data-motion-style]")
        nav.select_option("aperture")
        expect(lab.locator("[data-motion-family=surfaces] [data-motion-style]")).to_have_value("orbital")
        lab.locator("[data-motion-family=navigation] [data-motion-intensity]").select_option("showcase")
        horizontal(lab)
        nav.scroll_into_view_if_needed()
        capture(page,label,"settings-mix")
        enabled=lab.locator("[data-motion-lab-enabled]")
        enabled.check()
        assert fx["prefs"](page)==initial
        button_visible(lab.locator("[data-motion-lab-apply]"))
        capture(page,label,"settings-draft")
        gallery=fx["open_gallery"](page)
        dialog=gallery.locator("xpath=ancestor::div[contains(@class,'dialog') and @role='dialog']").first
        expect(dialog.locator(".dialog-actions button").first).to_be_focused()
        horizontal(gallery)
        recipe=gallery.locator("[data-motion-recipe]")
        recipe.select_option("route-enter")
        play=gallery.locator("[data-motion-preview-play]")
        stop=gallery.locator("[data-motion-preview-stop]")
        button_visible(play,".dialog-body")
        page.evaluate("window.__motionFixture.pinRecipe='route-enter'")
        play.click()
        fx["visible_effect"](page)
        sample=page.evaluate("""()=>[...document.querySelectorAll('.motion-lab-effect[data-recipe]')].flatMap(e=>e.getAnimations().map(a=>{a.pause();a.currentTime=Number(a.effect.getTiming().duration)*0.42;return {recipe:e.dataset.recipe,transform:getComputedStyle(e).transform};}))""")
        assert any(s["recipe"]=="route-enter" for s in sample),sample
        horizontal(gallery)
        # Capture the actual local stage and effect while replaying.
        capture(page,label,"gallery-mid")
        button_visible(stop,".dialog-body")
        stop.click()
        page.wait_for_function("!document.querySelector('.motion-lab-effect[data-preview=true]')")
        assert fx["prefs"](page)==initial
        button_visible(dialog.locator(".dialog-actions button").last)
        capture(page,label,"gallery-stopped")
        page.keyboard.press("Escape")
        expect(page.locator(".motion-lab-gallery")).to_have_count(0)
        button_visible(lab.locator("[data-motion-lab-apply]"))
        lab.locator("[data-motion-lab-apply]").click()
        page.wait_for_function("window.__nullora.store.prefs.motionLab?.enabled===true")
        assert fx["prefs"](page)["motionLab"]["families"]["navigation"]=={"style":"aperture","intensity":"showcase"}
        expect(lab.locator("[data-motion-lab-effective]")).not_to_have_attribute("data-motion-lab-effective","off")
        assert not errors,errors
        assert not [c for c in fx["commands"](page) if c['cmd'] not in ('status','policyGet','log')]
        print("PASS",label,"draft / independent controls / preview / footer / applied locally",flush=True)
    finally:
        context.close()

if __name__=="__main__":
    with fx["sync_playwright"]() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(fx["EDGE"]),args=["--disable-background-networking","--no-first-run","--disable-features=OptimizationHints,MediaRouter"])
        try:
            for args in [
                ("ru-dark-380",(380,320),"ru","dark",130),
                ("en-light-420",(420,640),"en","light",130),
                ("en-dark-1100",(1100,720),"en","dark",100),
            ]: run_view(browser,*args)
        finally:
            browser.close()
