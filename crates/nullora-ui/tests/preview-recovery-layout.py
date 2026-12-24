"""Bounded visual layout check of actual 1.8 preview workflows.

Reuses the isolated acceptance router. Synthetic status, diagnosis and
journal only; no native bridge, real clipboard, VPN or network changes.
"""
import argparse
import json
import runpy
from pathlib import Path

qa = runpy.run_path(str(Path(__file__).with_name("preview-recovery-incidents-acceptance.py")))

PAGE_METRIC = """element => {
    const area=document.getElementById('page'), bounds=e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]};
    const box=bounds(element), page=bounds(area);
    const insideX=(a,b)=>a[0]>=b[0]-1&&a[2]<=b[2]+1;
    const visible=e=>e.getClientRects().length>0;
    const textWithin=e=>{
        const er=bounds(e), w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);let n;
        while(n=w.nextNode()) {
            if(!n.nodeValue.trim())continue;const r=document.createRange();r.selectNodeContents(n);
            for(const b of r.getClientRects())if(b.left<er[0]-1||b.right>er[2]+1||b.top<er[1]-1||b.bottom>er[3]+1)return false;
        }
        return true;
    };
    const controls=[...element.querySelectorAll('button,h3,p,th,td,.incident-heading,.incident-period,.incident-status,.incident-meta')]
        .filter(visible).map(x=>({kind:x.tagName,inside:insideX(bounds(x),box),textWithin:textWithin(x),overflow:x.scrollWidth-x.clientWidth}));
    return {element:box,page,inside:insideX(box,page),pageOverflow:area.scrollWidth-area.clientWidth,controls};
}"""

DIALOG_METRIC = """() => {
    const d=[...document.querySelectorAll('.dialog:not(.leaving)')].at(-1), body=d.querySelector('.dialog-body'),
        actions=d.querySelector('.dialog-actions');
    const bounds=e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]};
    const viewport=[0,0,innerWidth,innerHeight];
    const inside=(a,b)=>a[0]>=b[0]-1&&a[1]>=b[1]-1&&a[2]<=b[2]+1&&a[3]<=b[3]+1;
    const hit=e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2))};
    const textWithin=e=>{
        const er=bounds(e), w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);let n;
        while(n=w.nextNode()) {
            if(!n.nodeValue.trim())continue;const r=document.createRange();r.selectNodeContents(n);
            for(const b of r.getClientRects())if(!inside([b.left,b.top,b.right,b.bottom],er))return false;
        }
        return true;
    };
    const buttons=[...actions.querySelectorAll('button')].map(e=>({label:e.innerText,inside:inside(bounds(e),viewport),
        hit:hit(e),textWithin:textWithin(e),overflow:e.scrollWidth-e.clientWidth}));
    const fields=[...d.querySelectorAll('.incident-facts dt,.incident-facts dd,.incident-entry time,.incident-entry span')]
        .map(e=>({kind:e.tagName,textWithin:textWithin(e),overflow:e.scrollWidth-e.clientWidth}));
    const preview=d.querySelector('.report-preview'), r=preview&&preview.getBoundingClientRect(), br=body.getBoundingClientRect();
    return {inside:inside(bounds(d),viewport),buttons,fields,bodyHeight:body.clientHeight,
        bodyOverflow:body.scrollWidth-body.clientWidth,footerOverflow:actions.scrollHeight-actions.clientHeight,
        preview:preview?{height:r.height,visible:Math.min(r.bottom,br.bottom)-Math.max(r.top,br.top),
            overflow:preview.scrollWidth-preview.clientWidth,readonly:preview.readOnly}:null};
}"""


def run():
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",type=Path)
    parser.add_argument("--case",type=int,choices=range(3))
    args=parser.parse_args()
    if args.output: args.output.mkdir(parents=True,exist_ok=True)
    cases=[(380,320,"ru","dark",130),(420,640,"en","light",130),(1100,720,"en","dark",100)]
    if args.case is not None: cases=[cases[args.case]]
    failures,records=[],[]
    check=lambda good,message: failures.append(message) if not good else None
    fresh=qa["fresh"]
    prefs=fresh.__globals__["PREFS"]
    original=dict(prefs)

    def screenshot(page,key):
        if args.output: page.screenshot(path=str(args.output/(key+".png")))

    def page_geometry(page, selector, key):
        element=page.locator(selector).first
        element.evaluate("e=>e.scrollIntoView({block:'start',inline:'nearest'})")
        page.wait_for_timeout(80)
        m=element.evaluate(PAGE_METRIC);records.append(dict(case=key,metrics=m))
        check(m["inside"] and m["pageOverflow"]<=1,key+": page overflow")
        for control in m["controls"]:
            check(control["inside"] and control["textWithin"] and control["overflow"]<=2,key+": clipped "+control["kind"])
        screenshot(page,key)
        for button in element.locator("button").all():
            if not button.is_visible(): continue
            button.scroll_into_view_if_needed()
            check(button.evaluate("""b=>{let r=b.getBoundingClientRect(),p=b.closest('#page').getBoundingClientRect();
                return r.left>=p.left-1&&r.right<=p.right+1&&r.top>=p.top-1&&r.bottom<=p.bottom+1&&
                    b.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2))}"""),
                  key+": action unreachable")

    def dialog_geometry(page,key):
        page.wait_for_timeout(100)
        m=page.evaluate(DIALOG_METRIC);records.append(dict(case=key,metrics=m))
        check(m["inside"] and m["bodyHeight"]>24,key+": dialog outside window")
        check(m["bodyOverflow"]<=1 and m["footerOverflow"]<=1,key+": body/footer overflow")
        for b in m["buttons"]:
            check(b["inside"] and b["hit"] and b["textWithin"] and b["overflow"]<=1,key+": clipped action "+b["label"])
        for x in m["fields"]:
            check(x["textWithin"] and x["overflow"]<=2,key+": clipped incident "+x["kind"])
        if m["preview"]:
            check(m["preview"]["readonly"] and m["preview"]["height"]>=68 and m["preview"]["overflow"]<=2,
                  key+": unusable preview text area")
        screenshot(page,key)
        return m

    def checkpoint():
        if args.output: (args.output/"results.json").write_text(json.dumps(dict(records=records,failures=failures),ensure_ascii=False,indent=2),encoding="utf-8")

    with qa["sync_playwright"]() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(qa["EDGE"]),
            args=["--disable-background-networking","--no-first-run","--disable-features=OptimizationHints,MediaRouter"])
        try:
            for w,h,lang,theme,zoom in cases:
                prefix=f"{w}x{h}-{lang}-{theme}-{zoom}"
                prefs.update(theme=theme,fxMode="static")
                context,page,errors=fresh(browser,size=(w,h),lang=lang,zoom=zoom)
                page.set_default_timeout(10000)
                try:
                    qa["fixture"](page,qa["dns_failure"]())
                    qa["nav"](page,"check")
                    qa["check"](page)
                    guide=page.locator(".diagnostic-guide")
                    guide.wait_for()
                    page_geometry(page,".diagnostic-guide",prefix+"-guide")
                    qa["fixture"](page,qa["BASE"])
                    qa["check"](page)
                    page.locator(".diagnostic-compare").wait_for()
                    page_geometry(page,".diagnostic-compare",prefix+"-compare")
                    qa["inject_log"](page,boundary=True)
                    qa["incidents"](page)
                    page_geometry(page,".incident-list",prefix+"-incidents")
                    detail=qa["incident_detail"](page,201)
                    dialog_geometry(page,prefix+"-incident")
                    detail.locator(".incident-entry").last.scroll_into_view_if_needed()
                    dialog_geometry(page,prefix+"-incident-end")
                    qa["active_dialog"](page).locator(".dialog-actions button").last.click()
                    report=qa["active_dialog"](page).filter(has=page.locator(".support-report"))
                    report.wait_for()
                    initial=dialog_geometry(page,prefix+"-report")
                    if initial["preview"]:
                        check(initial["preview"]["visible"]>=24,prefix+": report has no first-view preview")
                    report.locator(".chips button").last.click()
                    report.locator(".report-preview").scroll_into_view_if_needed()
                    m=dialog_geometry(page,prefix+"-report-full")
                    if m["preview"]:
                        check(m["preview"]["visible"]>=40,prefix+": report preview cannot be reached")
                    qa["no_private"](report.locator(".report-preview").input_value())
                    page.keyboard.press("Escape")
                    check(qa["copies"](page)==[],prefix+": preview copied without user action")
                    qa["only_reads"](page)
                    check(not errors,prefix+": page errors")
                except Exception as e:
                    failures.append(prefix+": "+str(e))
                    print(prefix,"failed:",e,flush=True)
                finally:
                    context.close()
                checkpoint()
                print(prefix,"done; cumulative failures:",len(failures),flush=True)
        finally:
            prefs.clear();prefs.update(original)
            browser.close()
    checkpoint()
    print(json.dumps(dict(records=len(records),failures=failures),ensure_ascii=False,indent=2))
    return 1 if failures else 0


if __name__=="__main__":
    raise SystemExit(run())
