"""Visual acceptance for the real inspector entry on the synthetic transport.
Usage: python -B crates/nullora-ui/tests/preview-process-evidence-layout.py
Optional screenshot output: NULLORA_EVIDENCE_SCREENSHOTS (local; synthetic data).
"""
import argparse
import os
import runpy
from pathlib import Path

fx = runpy.run_path(str(Path(__file__).with_name("preview-process-evidence-acceptance.py")))
output = os.environ.get("NULLORA_EVIDENCE_SCREENSHOTS")
expect = fx["expect"]


def shot(page, name, state):
    if output:
        dest=Path(output)
        dest.mkdir(exist_ok=True,parents=True)
        page.screenshot(path=str(dest / f"{name}-{state}.png"))


def geometry(dialog):
    report=dialog.evaluate("""d=>{
      const R=n=>n.getBoundingClientRect(), box=R(d), body=d.querySelector('.dialog-body'), foot=d.querySelector('.dialog-actions');
      const b=R(body), f=R(foot), inside=(x,y)=>(x.left>=y.left-1&&x.right<=y.right+1);
      const bad=[...d.querySelectorAll('p,div,section,article,li,ol,ul,button,summary,details,select,fieldset,dl,dd,h2,h3,h4,label,textarea')].filter(n=>{
        const r=R(n),s=getComputedStyle(n);
        return r.width>0&&r.height>0&&s.display!=='inline'&&n.scrollWidth>n.clientWidth+3;
      }).map(n=>[n.tagName,n.className,n.scrollWidth,n.clientWidth]).slice(0,8);
      const buttons=[...foot.querySelectorAll('button')].map(e=>{
        const x=R(e), hit=document.elementFromPoint((x.left+x.right)/2,(x.top+x.bottom)/2);
        return x.width>=24&&x.height>=24&&inside(x,box)&&x.top>=f.top-1&&x.bottom<=f.bottom+1&&(e.disabled||e.contains(hit));
      });
      return {within:box.left>=-1&&box.right<=innerWidth+1&&box.top>=-1&&box.bottom<=innerHeight+1,
        bodyHeight:b.height, scroller:body.scrollWidth-body.clientWidth, overlap:b.bottom>f.top+2,bad,buttons};
    }""")
    assert report["within"] and report["bodyHeight"]>=48 and report["scroller"]<=3,report
    assert not report["overlap"] and not report["bad"] and all(report["buttons"]),report


def home(page):
    fx["nav"](page,"home")
    dims=page.locator("#page").evaluate("""n=>{
       const a=n.getBoundingClientRect(),dock=n.querySelector('.home-dock'),b=dock.getBoundingClientRect();
       return [n.scrollWidth-n.clientWidth,n.scrollHeight-n.clientHeight,b.top>=a.top-1&&b.bottom<=a.bottom+1];
    }""")
    assert dims[0]<=2 and dims[1]<=2 and dims[2],dims


def run(browser, name, size, lang, theme, zoom, variant, extras=None):
    ctx,page,errors,external=fx["fresh"](browser,size=size,lang=lang,zoom=zoom,theme=theme,variant=variant,extra=extras)
    try:
        # Neutral fictitious bubble labels for shareable captures. Never query real profiles.
        page.evaluate("""async caption=>{
            window.__peQA.policy.bubbles[0].name=caption;
            const s=await import("./js/store.js"); await s.loadPolicy(); await s.refresh();
        }""","Рабочие приложения" if lang=="ru" else "Work apps")
        box=fx["open_inspector"](page)
        dialog=page.locator(".dialog:not(.leaving)").last
        header=dialog.locator("h2").first
        expect(header).to_be_visible()
        geometry(dialog)
        # Native keyboard controls remain in the active dialog; do not jump to its inert background.
        for _ in range(7):
            page.keyboard.press("Tab")
            assert dialog.evaluate("d=>d.contains(document.activeElement)"), "Keyboard escaped inspector"
        header.scroll_into_view_if_needed()
        # Even the smallest supported window must show the sample state and refresh
        # without sending the user past a page of introductory copy.
        first_view=box.evaluate("""x=>{
            const b=x.closest(".dialog-body").getBoundingClientRect();
            const check=k=>{const r=x.querySelector(k).getBoundingClientRect();return r.top>=b.top-1&&r.bottom<=b.bottom+1;};
            return check("[data-evidence-state]")&&check("[data-evidence-refresh]");
        }""")
        assert first_view, "Sample state/refresh hidden below first viewport"
        shot(page,name,"overview")
        if variant in ("base","large"):
            first=box.locator(".evidence-row").first
            expect(first).to_be_visible()
            # Capture the actual list with filter and rule context rather than a scrolled footer.
            marker=box.locator("[data-evidence-filter]")
            marker.evaluate("n=>n.parentElement.scrollIntoView({block:'start'})")
            geometry(dialog)
            shot(page,name,"processes")
            # Scroll-check the exact long path where the row actually renders it.
            disclosure=box.locator(".evidence-row details").first
            if disclosure.count():
                assert disclosure.get_attribute("open") is None
                summary=disclosure.locator("summary")
                summary.focus()
                page.keyboard.press("Enter")
                expect(disclosure).to_have_attribute("open","")
                geometry(dialog)
                summary.scroll_into_view_if_needed()
                shot(page,name,"local")
            rows=box.locator(".evidence-row")
            if rows.count()>2:
                target=rows.nth(2).locator("details")
                if target.count():
                    if target.get_attribute("open") is None: target.locator("summary").click()
                    target.scroll_into_view_if_needed()
                    geometry(dialog)
                    shot(page,name,"long-path")
            preview=fx["report"](page,box)
            report=page.locator(".dialog:not(.leaving)").last
            geometry(report)
            shot(page,name,"redacted")
            fx["no_private"](preview.inner_text())
            page.keyboard.press("Escape")
        page.keyboard.press("Escape")
        expect(page.locator(".dialog:not(.leaving)")).to_have_count(0)
        launcher=fx["card"](page,"src").locator("[data-evidence-open]")
        expect(launcher).to_be_focused()
        home(page)
        fx["healthy"](page,errors,external)
        print("PASS",name,"geometry, footer, hidden local details, focus, Home",flush=True)
    finally:
        ctx.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--case",action="append",default=[])
    args=parser.parse_args()
    defaults={"id":"legacy","weight":None,"scale":100}
    typography={"typography":{"version":1,"enabled":True,"roles":{
        "body":{"id":"sourcesans3","weight":600,"scale":120},"heading":{"id":"exo2","weight":600,"scale":110},
        "reader":defaults,"mono":defaults}}}
    cases=[
        ("en-wide-dark",(1100,720),"en","dark",100,"base"),
        ("ru-wide-light",(1100,720),"ru","light",100,"base"),
        ("ru-mid-dark",(760,540),"ru","dark",130,"base",typography),
        ("ru-low-light",(640,420),"ru","light",130,"base"),
        ("ru-mini-dark",(380,320),"ru","dark",130,"base"),
        ("en-mini-light",(420,600),"en","light",115,"large"),
        ("ru-mini-retained",(380,320),"ru","light",130,"retained"),
        ("en-small-empty",(640,420),"en","dark",100,"empty"),
    ]
    with fx["sync_playwright"]() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(fx["EDGE"]),
            args=["--disable-background-networking","--no-first-run","--disable-features=OptimizationHints,MediaRouter"])
        try:
            for case in cases:
                if not args.case or case[0] in args.case:run(browser,*case)
        finally:browser.close()
