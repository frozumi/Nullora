"""Headless review-dialog geometry/keyboard checks, no service or network calls.

The app's own shell/CSS and review dialog load from intercepted local files.
Only generated anonymous counts/labels are used. No profile is written.
"""
import argparse
import json
import runpy
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

helpers = runpy.run_path(str(Path(__file__).with_name("preview-layout.py")))
ROOT, EDGE, HOST = (helpers[key] for key in ("DEFAULT_ROOT", "EDGE", "HOST"))
route_handler = helpers["route_handler"]

OPEN = """async scenario => {
    const {setLang}=await import('/js/i18n.js');
    const {showImportReview}=await import('/js/profile-import-dialog.js');
    setLang(document.documentElement.lang);
    const ordinals=Array.from({length:28},(_,n)=>n+5);
    const profile={kind:'profile',available:{bubbles:true,protection:true,interface:true,appearance:true},
        policyAvailable:true,requiresPolicy:true,counts:{incoming:32,add:4,conflicts:28,identical:0,removed:0},
        conflictOrdinals:ordinals,
        conflictEntries:ordinals.map(n=>({ordinal:n,currentName:n===5?'C:/Secret/Path':'ДлинноеИмяПузыря'.repeat(3),
            incomingName:n===5?'192.0.2.1':n===6?'<img src=bad>':'ДлинноеНазвание'.repeat(3)}))};
    const legacy={kind:'legacy',available:{},policyAvailable:true,requiresPolicy:true,
        counts:{incoming:7,add:0,conflicts:0,identical:7,removed:3}};
    const unavailable={...profile,policyAvailable:false,counts:{incoming:32,add:null,conflicts:null,identical:null,removed:null},
        conflictOrdinals:[],conflictEntries:[]};
    const keepOnly={...profile,counts:{incoming:28,add:0,conflicts:28,identical:0,removed:0},
        conflictOrdinals:ordinals.map(n=>n-4),conflictEntries:[]};
    window.importResult='pending';
    const launcher=document.getElementById('review-launch');
    launcher.focus({preventScroll:true});
    window.importLauncher=launcher;
    const description=({profile,legacy,unavailable,keepOnly})[scenario];
    showImportReview(description).then(result=>window.importResult=result);
}"""

METRICS = """() => {
    const d=document.querySelector('.dialog:not(.leaving)'), body=d.querySelector('.dialog-body'),
        actions=d.querySelector('.dialog-actions'), review=d.querySelector('.profile-import-review');
    const rect=e=>{const b=e.getBoundingClientRect();return [b.left,b.top,b.right,b.bottom]};
    const inside=(a,b)=>a[0]>=b[0]-1&&a[1]>=b[1]-1&&a[2]<=b[2]+1&&a[3]<=b[3]+1;
    const viewport=[0,0,innerWidth,innerHeight], visible=e=>e.getClientRects().length>0;
    const hit=e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2))};
    const textWithin=e=>{
        const er=rect(e), w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);let n;
        while(n=w.nextNode()) {
            if(!n.nodeValue.trim())continue;const r=document.createRange();r.selectNodeContents(n);
            for(const b of r.getClientRects())if(!inside([b.left,b.top,b.right,b.bottom],er))return false;
        }
        return true;
    };
    const controls=[...actions.querySelectorAll('button')].map(e=>({
        label:e.innerText,inside:inside(rect(e),viewport),hit:hit(e),textWithin:textWithin(e),
        overflow:e.scrollWidth-e.clientWidth,disabled:e.disabled,focused:document.activeElement===e}));
    const texts=[...review.querySelectorAll('dt,dd,legend,.profile-import-choice-title,.profile-import-choice-lead,p')]
        .filter(visible).map(e=>({label:e.tagName,textWithin:textWithin(e),overflow:e.scrollWidth-e.clientWidth}));
    const lead=d.querySelector('.lead'), first=review.querySelector('.profile-import-choice-title');
    const visibleText=review.innerText;
    return {inside:inside(rect(d),viewport),viewport,controls,texts,
        bodyHeight:body.clientHeight,bodyOverflow:body.scrollWidth-body.clientWidth,footerOverflow:actions.scrollHeight-actions.clientHeight,
        leadVisible:inside(rect(lead),rect(body))&&textWithin(lead),
        firstChoiceVisible:first?inside(rect(first),rect(body)):false,
        privacy:!visibleText.includes('Secret')&&!visibleText.includes('192.0.2.1')&&!visibleText.includes('<img src=bad>'),
        badMarkup:review.querySelectorAll('img,script,iframe').length};
}"""


def run():
    p = argparse.ArgumentParser()
    p.add_argument("--root", type=Path, default=ROOT)
    p.add_argument("--output", type=Path)
    p.add_argument("--case", type=int, choices=range(3))
    args = p.parse_args()
    if args.output:
        args.output.mkdir(parents=True, exist_ok=True)
    shell = (args.root / "crates/nullora-ui/ui/index.html").read_text(encoding="utf-8")
    shell = shell.replace('<script type="module" src="js/main.js"></script>', '')
    shell = shell.replace('<main class="page" id="page" tabindex="-1"></main>',
                          '<main class="page" id="page" tabindex="-1"><button class="btn" id="review-launch">Preview</button></main>')
    cases = [(380, 320, "ru", "dark", 130, "compact"),
             (420, 640, "en", "light", 130, "compact"),
             (1100, 720, "en", "dark", 100, "normal")]
    if args.case is not None:
        cases = [cases[args.case]]
    failures, records = [], []

    def check(value, error):
        if not value:
            failures.append(error)

    def geometry(page, key, initial=False):
        m = page.evaluate(METRICS)
        records.append(dict(case=key, metrics=m))
        check(m["inside"] and m["bodyHeight"] > 24, key + ": dialog/body outside window")
        check(m["bodyOverflow"] <= 1 and m["footerOverflow"] <= 1, key + ": body/foot overflow")
        check(m["privacy"] and m["badMarkup"] == 0, key + ": sensitive value or markup leaked")
        if initial:
            check(m["leadVisible"] and m["firstChoiceVisible"], key + ": first explanation/category requires scrolling")
        for b in m["controls"]:
            check(b["inside"] and (b["hit"] or b["disabled"]) and b["textWithin"] and b["overflow"] <= 1,
                  key + ": clipped action " + b["label"])
        for t in m["texts"]:
            check(t["textWithin"] and t["overflow"] <= 2, key + ": clipped text " + t["label"])
        if args.output:
            page.screenshot(path=str(args.output / (key + ".png")))
        return m

    def category(modal, value):
        return modal.locator(f'input[name=import-category][value={value}]')

    def collision(modal, value):
        return modal.locator(f'input[name=import-collision][value={value}]')

    def finish_case():
        if args.output:
            (args.output / "results.json").write_text(json.dumps(dict(records=records, failures=failures),
                                                                   ensure_ascii=False, indent=2), encoding="utf-8")

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=str(EDGE), headless=True,
                                     args=["--no-first-run", "--disable-background-networking", "--disable-component-update",
                                           "--disable-sync", "--disable-extensions"])
        try:
            for w,h,lang,theme,zoom,size in cases:
                prefix=f"{w}x{h}-{lang}-{theme}-{zoom}"
                context=browser.new_context(viewport={"width":w,"height":h},color_scheme=theme,reduced_motion="reduce",service_workers="block")
                local=route_handler(args.root.resolve())
                blocked=[]

                def guard(route):
                    u=urlsplit(route.request.url)
                    if u.scheme=="https" and u.netloc=="nullora-layout.invalid":
                        if u.path=="/": route.fulfill(status=200,content_type="text/html; charset=utf-8",body=shell)
                        else: local(route)
                    else:
                        blocked.append(route.request.url)
                        route.abort()

                context.route("**/*",guard)
                context.add_init_script("Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false});")
                page=context.new_page()
                page.set_default_timeout(10000)
                errors=[]
                page.on("pageerror",lambda e: errors.append(str(e)))
                try:
                    page.goto(HOST+"/")
                    page.evaluate("""p=>{const html=document.documentElement;html.lang=p.lang;
                        Object.assign(html.dataset,{theme:p.theme, zoom:String(p.zoom), window:p.size,
                        font:'inter', contrast:'normal', fx:'static', anim:'off'});}""",
                        dict(lang=lang,theme=theme,zoom=zoom,size=size))
                    page.evaluate("document.fonts.ready")
                    for scenario in ("profile","legacy","unavailable","keepOnly"):
                        key=prefix+"-"+scenario
                        page.evaluate(OPEN,scenario)
                        modal=page.locator(".dialog:not(.leaving)")
                        modal.wait_for()
                        page.wait_for_timeout(80)
                        m=geometry(page,key+"-initial",initial=True)
                        buttons=modal.locator(".dialog-actions button")
                        cancel, apply=buttons.first,buttons.last
                        check(m["controls"][0]["focused"] and m["controls"][1]["disabled"],key+": unsafe initial action state")
                        if scenario=="profile":
                            bubbles=category(modal,"bubbles")
                            bubbles.check()
                            check(collision(modal,"keep").is_checked() and apply.is_enabled(),key+": Keep default or added bubble selection broken")
                            collision(modal,"some").check()
                            first=modal.locator("input[name=import-replace-ordinal]").first
                            last=modal.locator("input[name=import-replace-ordinal]").last
                            first.check();last.check()
                            last.scroll_into_view_if_needed()
                            geometry(page,key+"-conflicts")
                            check(last.evaluate("""e=>{let b=e.getBoundingClientRect(),r=e.closest('.dialog-body').getBoundingClientRect();
                                return b.bottom<=r.bottom+1&&b.top>=r.top-1}"""),key+": last conflict cannot be reached")
                            apply.click()
                            page.wait_for_function("window.importResult!=='pending'")
                            result=page.evaluate("window.importResult")
                            check(result and result["bubbles"] and result["collision"]=="keep" and result["replaceOrdinals"]==[5,32],
                                  key+": selected conflict choices incorrect")
                        elif scenario=="legacy":
                            confirm=category(modal,"legacyReplace")
                            confirm.focus();page.keyboard.press("Space")
                            check(apply.is_enabled(),key+": explicit legacy selection unavailable")
                            page.keyboard.press("Escape")
                            page.wait_for_function("window.importResult===null")
                        elif scenario=="unavailable":
                            check(category(modal,"bubbles").is_disabled() and category(modal,"protection").is_disabled(),key+": offline policy category selectable")
                            category(modal,"appearance").check()
                            check(apply.is_enabled(),key+": local-only appearance unavailable")
                            cancel.click()
                            page.wait_for_function("window.importResult===null")
                        else:
                            category(modal,"bubbles").check()
                            check(apply.is_disabled(),key+": no effective Keep-only selection accepted")
                            collision(modal,"replace").check()
                            check(apply.is_enabled(),key+": explicit replacement unavailable")
                            page.keyboard.press("Escape")
                            page.wait_for_function("window.importResult===null")
                        check(page.evaluate("document.activeElement===window.importLauncher"),key+": focus not restored")
                        modal.wait_for(state="hidden")
                    check(not errors and not blocked,prefix+": unexpected page/network error")
                except Exception as exc:
                    failures.append(prefix + ": " + str(exc))
                    print(prefix,"failed:",exc,"page errors",errors,flush=True)
                finally:
                    context.close()
                finish_case()
                print(prefix,"done; cumulative failures:",len(failures),flush=True)
        finally:
            browser.close()
    finish_case()
    print(json.dumps(dict(records=len(records),failures=failures),ensure_ascii=False,indent=2))
    return 1 if failures else 0


if __name__=="__main__":
    raise SystemExit(run())
