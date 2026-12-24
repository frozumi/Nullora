"""Offline geometry and keyboard regression for the real review dialog.

The actual app shell CSS, modal and diff model are loaded without service
startup in a headless fixture. All requests are intercepted, native IPC is
disabled, no real policies are read or changed. Use --root for another checkout.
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

OPEN = """async (caseName) => {
    const { policyReview } = await import('/js/policy-review.js');
    const { showPolicyReview } = await import('/js/policy-review-dialog.js');
    const {setLang} = await import('/js/i18n.js');
    setLang(document.documentElement.lang);
    const app = (path, name) => ({path, name: name || path.split('/').at(-1)});
    const group = (id, apps, enabled = true) => ({id, name: id, enabled, apps});
    const policy = (mode, bubbles) => ({mode, bubbles});
    const shared = app('C:/Synthetic/Shared/peer.exe');
    const duplicateOne = app('C:/LongPrivatePrefix/FolderOne/client.exe', 'Same name');
    const duplicateTwo = app('C:/LongPrivatePrefix/FolderTwo/client.exe', 'Same name');
    const injected = app('C:/Synthetic/Untrusted/local.exe', '<img src=invalid>');
    const long = Array.from({length: 32}, (_, n) =>
        app('C:/Synthetic/P' + n + '/f' + n + '.exe',
            'ДлинноеИмяПриложения'.repeat(3) + n));
    const old = policy('bubble', [group('first', [shared, duplicateOne, injected, app('bare.exe'), ...long]),
        group('second', [shared]), group('disabled', [], false)]);
    const next = policy('bubble', [group('first', [duplicateTwo], false),
        group('second', [shared, duplicateTwo]), group('disabled', [], true)]);
    const [before, after] = caseName === 'leaving' ? [policy('whole', old.bubbles), next] :
        caseName === 'entering' ? [policy('bubble', []), policy('whole', [])] :
        caseName === 'same' ? [policy('whole', old.bubbles), policy('whole', old.bubbles)] : [old, next];
    window.reviewResult = 'pending';
    const launcher=document.querySelector('#review-launch');
    if (!launcher) throw Error('Preview launcher missing');
    launcher.focus({preventScroll:true});
    window.reviewLauncher = launcher;
    showPolicyReview(policyReview(before, after)).then(result => window.reviewResult=result);
}"""

METRICS = """() => {
    const d=document.querySelector('.dialog:not(.leaving)'), body=d.querySelector('.dialog-body'),
        actions=d.querySelector('.dialog-actions'), review=d.querySelector('.policy-review');
    const rect=e=>{const b=e.getBoundingClientRect();return [b.left,b.top,b.right,b.bottom]};
    const inside=(a,b)=>a[0]>=b[0]-1&&a[1]>=b[1]-1&&a[2]<=b[2]+1&&a[3]<=b[3]+1;
    const viewport=[0,0,innerWidth,innerHeight];
    const visible=e=>e.getClientRects().length > 0;
    const hit=e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2))};
    const textWithin=e=>{
        const er=rect(e), w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);let n;
        while(n=w.nextNode()) {
            if(!n.nodeValue.trim())continue;const r=document.createRange();r.selectNodeContents(n);
            for(const b of r.getClientRects())if(!inside([b.left,b.top,b.right,b.bottom],er))return false;
        }
        return true;
    };
    const buttons=[...actions.querySelectorAll('button')].map(e=>({
        label:e.innerText,inside:inside(rect(e),viewport),hit:hit(e),textWithin:textWithin(e),
        scrollX:e.scrollWidth-e.clientWidth, focused:document.activeElement===e}));
    const texts=[...review.querySelectorAll('dt,dd,summary,li,h3,p')].filter(visible)
        .map(e=>({label:e.tagName,textWithin:textWithin(e),scrollX:e.scrollWidth-e.clientWidth}));
    const allText=review.textContent;
    const lead=d.querySelector('.lead'), firstCount=review.querySelector('.policy-review-count'), mode=review.querySelector('.policy-review-mode');
    return {viewport,dialog:rect(d),inside:inside(rect(d),viewport),buttons,texts,
        bodyHeight:body.clientHeight,bodyScroll:body.scrollHeight,bodyScrollX:body.scrollWidth-body.clientWidth,
        footerScroll:actions.scrollHeight-actions.clientHeight,
        leadVisible:inside(rect(lead),rect(body))&&textWithin(lead),
        firstCountVisible:firstCount?inside(rect(firstCount),rect(body)):null,
        modeVisible:mode?inside(rect(mode),rect(body)):null,
        fullPath:allText.includes('LongPrivatePrefix')||allText.includes('C:/'),
        badMarkup:review.querySelectorAll('img,script,iframe').length,
        rows:review.querySelectorAll('.policy-review-app').length,
        details:review.querySelector('details')?.open??null};
}"""


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--case", type=int, choices=range(4))
    args = parser.parse_args()
    if args.output:
        args.output.mkdir(parents=True, exist_ok=True)
    shell = (args.root / "crates/nullora-ui/ui/index.html").read_text(encoding="utf-8")
    shell = shell.replace('<script type="module" src="js/main.js"></script>', '')
    shell = shell.replace('<main class="page" id="page" tabindex="-1"></main>',
                          '<main class="page" id="page" tabindex="-1"><button class="btn" id="review-launch">Preview</button></main>')
    cases = [
        (380, 320, "ru", "dark", 130, "compact", False),
        (380, 320, "ru", "light", 130, "compact", True),
        (420, 640, "en", "light", 130, "compact", False),
        (1100, 720, "en", "dark", 100, "normal", False),
    ]
    if args.case is not None:
        cases = [cases[args.case]]
    failures, records = [], []

    def check(value, error):
        if not value:
            failures.append(error)

    def assert_geometry(m, prefix):
        check(m["inside"] and m["bodyHeight"] > 24, prefix + ": dialog/body outside window")
        check(m["bodyScrollX"] <= 1 and m["footerScroll"] <= 1, prefix + ": horizontal overflow or footer clipping")
        for b in m["buttons"]:
            check(b["inside"] and b["hit"] and b["textWithin"] and b["scrollX"] <= 1,
                  prefix + ": unreachable or clipped action " + b["label"])
        for t in m["texts"]:
            # Inline summary boxes may round fractional CSS pixels differently.
            check(t["scrollX"] <= 2 and t["textWithin"], prefix + ": clipped review text " + t["label"])
        check(not m["fullPath"] and m["badMarkup"] == 0, prefix + ": private path or injected markup")

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=str(EDGE), headless=True,
                                     args=["--no-first-run", "--disable-background-networking",
                                           "--disable-component-update", "--disable-sync", "--disable-extensions"])
        try:
            for w, h, lang, theme, zoom, size, high in cases:
                prefix = f"{w}x{h}-{lang}-{theme}-{zoom}" + ("-high" if high else "")
                context = browser.new_context(viewport={"width": w, "height": h}, color_scheme=theme,
                                              reduced_motion="reduce", service_workers="block")
                local = route_handler(args.root.resolve())
                blocked = []

                def guard(route):
                    u = urlsplit(route.request.url)
                    if u.scheme == "https" and u.netloc == "nullora-layout.invalid":
                        if u.path == "/":
                            route.fulfill(status=200, content_type="text/html; charset=utf-8", body=shell)
                        else:
                            local(route)
                    else:
                        blocked.append(route.request.url)
                        route.abort()

                context.route("**/*", guard)
                context.add_init_script(
                    "Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false});")
                page = context.new_page()
                page.set_default_timeout(10000)
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                try:
                    page.goto(HOST + "/")
                    page.evaluate("""p=>{const html=document.documentElement;html.lang=p.lang;
                        Object.assign(html.dataset,{theme:p.theme, zoom:String(p.zoom), window:p.size,
                        font:'inter', contrast:p.high?'high':'normal', fx:'static', anim:'off'});}""",
                        dict(lang=lang,theme=theme,zoom=zoom,size=size,high=high))
                    page.wait_for_function("!!document.getElementById('review-launch') && !window.__TAURI__")
                    page.evaluate("document.fonts.ready")
                    for scenario in ("bubbles", "leaving", "entering", "same"):
                        key = prefix + "-" + scenario
                        page.evaluate(OPEN, scenario)
                        modal = page.locator(".dialog:not(.leaving)")
                        modal.wait_for()
                        page.wait_for_timeout(80)
                        m = page.evaluate(METRICS)
                        records.append(dict(case=key, state="closed-details", metrics=m))
                        assert_geometry(m, key)
                        check(m["leadVisible"], key + ": first safety explanation requires scrolling")
                        if scenario == "bubbles":
                            check(m["firstCountVisible"], key + ": initial review reveals no change")
                        if scenario in ("entering", "leaving"):
                            check(m["modeVisible"], key + ": old/new mode clipped on first view")
                        check(len(m["buttons"]) == 2 and m["buttons"][0]["focused"], key + ": cancel not initial focus")
                        if args.output:
                            page.screenshot(path=str(args.output / (key + ".png")))
                        if scenario in ("bubbles", "leaving"):
                            check(m["rows"] == 37 and m["details"] is False, key + ": incorrect review rows or disclosure state")
                            summary = modal.locator("summary")
                            summary.focus()
                            page.keyboard.press("Enter")
                            check(modal.locator("details").evaluate("e=>e.open"), key + ": keyboard cannot open details")
                            last = modal.locator(".policy-review-app").last
                            last.scroll_into_view_if_needed()
                            # Expanded detail rows must fit horizontally and the footer stays visible.
                            m = page.evaluate(METRICS)
                            records.append(dict(case=key, state="expanded-details", metrics=m))
                            assert_geometry(m, key + "-expanded")
                            check(last.evaluate("""e=>{let b=e.getBoundingClientRect(),r=e.closest('.dialog-body').getBoundingClientRect();
                                return b.bottom <= r.bottom+1 && b.top >= r.top-1}"""), key + ": last detail cannot be reached")
                            detail_text = modal.locator(".policy-review-details").inner_text()
                            check("FolderOne" in detail_text and "FolderTwo" in detail_text,
                                  key + ": duplicate executable names are not distinguished")
                            if args.output:
                                page.screenshot(path=str(args.output / (key + "-details.png")))
                            summary.focus()
                            page.keyboard.press("Enter")
                            check(not modal.locator("details").evaluate("e=>e.open"), key + ": keyboard cannot close details")
                        else:
                            check(m["rows"] == 0 and m["details"] is None, key + ": irrelevant empty disclosure")
                        cancel, apply = modal.locator(".dialog-actions button").all()
                        cancel.focus()
                        page.keyboard.press("Tab")
                        check(apply.evaluate("e=>document.activeElement===e"), key + ": Tab does not reach apply")
                        page.keyboard.press("Shift+Tab")
                        check(cancel.evaluate("e=>document.activeElement===e"), key + ": reverse Tab does not reach cancel")
                        page.keyboard.press("Enter" if scenario == "bubbles" else "Escape")
                        page.wait_for_function("window.reviewResult===false")
                        check(page.evaluate("document.activeElement===window.reviewLauncher"),
                              key + ": focus not restored after cancel")
                        page.locator(".dialog:not(.leaving)").wait_for(state="hidden")
                    # Explicit accept route changes only this test's local promise.
                    page.evaluate(OPEN, "bubbles")
                    modal = page.locator(".dialog:not(.leaving)")
                    modal.locator(".dialog-actions button").last.click()
                    page.wait_for_function("window.reviewResult===true")
                    check(page.evaluate("document.activeElement===window.reviewLauncher"), prefix + ": focus not restored after apply")
                    check(page.evaluate("async()=>await (await import('/js/policy-review-dialog.js')).showPolicyReview(null)") is False,
                          prefix + ": missing review accepted")
                    check(not errors and not blocked, prefix + ": page/navigation error")
                except Exception as exc:
                    failures.append(prefix + ": " + str(exc))
                    print(prefix, "failed:", exc, "page errors", errors, flush=True)
                finally:
                    context.close()
                if args.output:
                    (args.output / "results.json").write_text(json.dumps(dict(records=records, failures=failures),
                                                                           ensure_ascii=False, indent=2), encoding="utf-8")
                print(prefix, "done; cumulative failures:", len(failures), flush=True)
        finally:
            browser.close()
    if args.output:
        (args.output / "results.json").write_text(json.dumps(dict(records=records, failures=failures),
                                                               ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(dict(records=len(records), failures=failures), ensure_ascii=False, indent=2))
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(run())
