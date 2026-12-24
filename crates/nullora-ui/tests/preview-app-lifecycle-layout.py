"""Visual geometry of the actual 1.9 isolated app lifecycle preview.
No native bridge, real executable, service or network actions.
Run: python -B crates/nullora-ui/tests/preview-app-lifecycle-layout.py
Optional screenshot output: set NULLORA_LIFECYCLE_LAYOUT_SCREENSHOTS.
"""
import os
import runpy
from pathlib import Path
from playwright.sync_api import expect

fx = runpy.run_path(str(Path(__file__).with_name("preview-app-lifecycle-acceptance.py")))
screens = os.environ.get("NULLORA_LIFECYCLE_LAYOUT_SCREENSHOTS")

def capture(page, label, step):
    if screens:
        folder = Path(screens)
        folder.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(folder / f"{label}-{step}.png"))

def geometry(dialog):
    report = dialog.evaluate("""d => {
      const body=d.querySelector('.dialog-body'), foot=d.querySelector('.dialog-actions');
      const box=n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};
      const footer=box(foot), b=box(body), modal=box(d);
      const buttons=[...foot.querySelectorAll('button')].map(e=>{
        const r=box(e), point=document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2);
        return {...r, actual:e.disabled||(!!point&&(point===e||e.contains(point))),
          labelWide:e.scrollWidth>e.clientWidth+2};
      });
      const overflow=[d,body,...body.querySelectorAll('.picker-review-list,.picker-results,.app-repair-candidates,.app-repair-selected,.app-repair-original,.app-repair-path,.pick,.picker-review-row')]
        .filter(e=>e.getBoundingClientRect().width>0&&e.scrollWidth>e.clientWidth+3)
        .map(e=>[e.className,e.scrollWidth,e.clientWidth]);
      return {modal,body:b,footer,buttons,overflow,w:innerWidth,h:innerHeight};
    }""")
    m, body, footer = report["modal"], report["body"], report["footer"]
    assert m["left"] >= -1 and m["right"] <= report["w"]+1, report
    assert m["top"] >= -1 and m["bottom"] <= report["h"]+1, report
    assert body["bottom"] <= footer["top"]+2 and body["height"] > 30, report
    assert not report["overflow"], report
    for b in report["buttons"]:
        assert b["left"]>=-1 and b["right"]<=report["w"]+1 and b["top"]>=-1 and b["bottom"]<=report["h"]+1, report
        assert b["height"]>=26 and b["width"]>=26 and b["actual"] and not b["labelWide"], report

def reveal(dialog, selector):
    inner = dialog.locator(selector).last
    inner.scroll_into_view_if_needed()
    assert inner.evaluate("""e=>{
      const r=e.getBoundingClientRect(), within=e.closest('.dialog-body').getBoundingClientRect();
      return r.bottom>within.top&&r.top<within.bottom;
    }""")
    geometry(dialog)

def repair_layout(page, label):
    before=fx["policy"](page)
    dialog=fx["open_repair"](page)
    fx["repair_status"](dialog,"missing")
    expect(dialog.locator(".dialog-actions button").first).to_be_focused()
    expect(dialog.locator(".dialog-actions button").last).to_be_disabled()
    geometry(dialog)
    capture(page,label,"repair-initial")
    dialog.locator("[data-repair-search]").click()
    choice=dialog.get_by_role("radio",name="Twin A",exact=False)
    expect(choice).to_be_visible()
    expect(dialog.locator("[data-repair-candidate]:checked")).to_have_count(0)
    choice.scroll_into_view_if_needed()
    geometry(dialog)
    capture(page,label,"repair-candidates")
    choice.check()
    expect(dialog.locator("[data-repair-candidate-status]")).to_have_attribute("data-repair-candidate-status","found")
    expect(dialog.locator(".dialog-actions button").last).to_be_enabled()
    geometry(dialog)
    capture(page,label,"repair-verified")
    reveal(dialog,"[data-repair-selected] .app-repair-path")
    capture(page,label,"repair-chosen")
    page.keyboard.press("Escape")
    assert fx["writes"](page)==[] and fx["policy"](page)==before

def picker_layout(page,label):
    before=fx["policy"](page)
    picker=fx["open_picker"](page)
    rows=fx["picker_results"](picker)
    expect(rows).to_have_count(2)
    expect(picker.locator(".dialog-actions button").last).to_be_disabled()
    geometry(picker)
    rows.first.scroll_into_view_if_needed()
    capture(page,label,"picker-results")
    rows.first.click()
    rows.last.click()
    expect(rows.first).to_have_attribute("aria-pressed","true")
    expect(rows.last).to_have_attribute("aria-pressed","true")
    picker.locator("input[type=search]").fill("Claude")
    broad=picker.locator(".picker-results .pick[data-selector-kind=broad]").first
    expect(broad).to_be_visible()
    broad.click()
    review=fx["picker_review"](page,picker)
    expect(review.locator(".picker-review-list li")).to_have_count(3)
    expect(review.locator(".dialog-actions button").first).to_be_focused()
    geometry(review)
    capture(page,label,"picker-review")
    reveal(review,".picker-review-list")
    capture(page,label,"picker-review-list")
    page.keyboard.press("Escape")
    assert fx["writes"](page)==[] and fx["policy"](page)==before

def main(browser):
    for label, size, lang, theme, zoom in [
        ("ru-dark-380",(380,320),"ru","dark",130),
        ("en-light-420",(420,640),"en","light",130),
        ("en-dark-1100",(1100,720),"en","dark",100),
    ]:
        fx["PREFS"]["theme"]=theme
        context,page,errors=fx["fresh"](browser,size=size,lang=lang,zoom=zoom)
        try:
            repair_layout(page,label)
            picker_layout(page,label)
            assert not errors,errors
            fx["no_other_commands"](page)
            print("PASS",label,"repair and picker, safe focus, footer, no horizontal overflow",flush=True)
        finally:
            context.close()

if __name__=="__main__":
    with fx["sync_playwright"]() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(fx["EDGE"]),args=["--disable-background-networking","--no-first-run","--disable-features=OptimizationHints,MediaRouter"])
        try:
            main(browser)
        finally:
            browser.close()
