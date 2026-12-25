"""Inert preview regression for legacy protection evidence; run only on isolated CI.
Uses the repository's real frontend against local preview data; never invokes Tauri,
discovers user processes, changes networking or runs Windows application installers.
"""
import json
import mimetypes
import os
from pathlib import Path
from urllib.parse import unquote, urlsplit
from playwright.sync_api import sync_playwright, expect

UI = Path(__file__).resolve().parent.parent / "ui"
ROOT = UI.parents[2]
EDGE = Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe"

def route_local(route):
    url = urlsplit(route.request.url)
    if url.scheme != "https" or url.netloc != "nullora.test":
        route.abort()
        return
    rel = unquote(url.path).lstrip("/") or "index.html"
    base = ROOT if rel.startswith("assets/") and (ROOT / rel).is_file() else UI
    path = (base / rel).resolve()
    if not path.is_relative_to(base.resolve()) or not path.is_file():
        route.fulfill(status=404, body="")
        return
    mime = "text/javascript" if path.suffix == ".js" else mimetypes.guess_type(str(path))[0] or "application/octet-stream"
    route.fulfill(status=200, content_type=mime, path=str(path))

def run(browser):
    context = browser.new_context(viewport={"width":1000,"height":720}, reduced_motion="reduce", service_workers="block")
    try:
        context.route("**/*", route_local)
        prefs = {"lang":"en","theme":"light","size":"normal","onboarded":True,"fxMode":"static","scrollMemory":True}
        context.add_init_script("Object.defineProperty(window,'__TAURI__',{value:undefined}); localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(prefs))+");")
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto("https://nullora.test/index.html?dry=0")
        page.wait_for_function("window.__nullora?.store.status && window.__nullora?.store.policy && !window.__TAURI__")
        page.evaluate("""async()=> {
          const m=await import('/js/store.js'); const s=window.__mock;
          Object.assign(s,{state:'OK',mode:'whole',dryRun:false,busy:null,lastFailure:null,canary:null,
            checksEnabled:true,lastCheck:{ok:true,viaTunnel:true,agoS:1,ms:10},
            tunnel:{alias:'Happ'},rules:{set:'normal',filters:3,verified:true}});
          m.store.status=s;m.store.policy.mode='whole';m.store.policyFresh=true;m.emit('policy');m.emit('status');
        }""")
        title = page.locator(".state-title")
        expect(title).to_have_text("Protection is on")
        def change(patch):
            page.evaluate("async patch=>{const m=await import('/js/store.js');Object.assign(window.__mock,patch);m.store.status=window.__mock;m.emit('status')}",patch)
        change({"busy":"rules"})
        expect(title).to_have_text("Protection is only partly on")
        change({"busy":None})
        page.evaluate("async()=>{await (await import('/js/store.js')).refresh()}")
        expect(title).to_have_text("Protection is on")
        page.locator('button.nav-item[data-page="bubbles"]').click()
        badges = page.locator(".app-coverage.on")
        expect(badges.first).to_be_visible()
        for delta, restore in [
            ({"lastCheck":{"ok":True,"viaTunnel":True,"agoS":91}},{"lastCheck":{"ok":True,"viaTunnel":True,"agoS":1}}),
            ({"checksEnabled":False},{"checksEnabled":True}),
            ({"tunnel":None},{"tunnel":{"alias":"Happ"}}),
        ]:
            change(delta); expect(badges).to_have_count(0)
            change(restore); expect(badges.first).to_be_visible()
        assert not errors, errors
        print("PASS: Whole PC active -> busy partial -> active; Bubbles expiry, checks disabled, adapter loss and restoration",flush=True)
    finally:
        context.close()

if __name__ == "__main__":
    if not EDGE.is_file():
        raise SystemExit("Microsoft Edge missing; no browser test was performed")
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(EDGE),args=["--disable-background-networking","--no-first-run","--disable-component-update"])
        try:
            run(browser)
        finally:
            browser.close()
