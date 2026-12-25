"""Nullora functional regression against the repository's inert browser preview.
No Tauri bridge, system discovery, real VPN/WFP, native app, profile or external routes.
Run: python tests/preview-functional.py (from crates/nullora-ui), Python Playwright + local Edge.
"""
import json
import mimetypes
import os
from pathlib import Path
from urllib.parse import urlsplit, unquote
from playwright.sync_api import sync_playwright, expect

CRATE = Path(__file__).resolve().parents[1]
UI = CRATE / "ui"
REPO = CRATE.parents[1]
EDGE = Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Microsoft" / "Edge" / "Application" / "msedge.exe"
PREFS = {"lang": "en", "theme": "light", "size": "normal", "level": "dev", "onboarded": True, "fxMode": "static", "scrollMemory": True}

def route_request(route):
    parsed = urlsplit(route.request.url)
    if parsed.scheme != "https" or parsed.netloc != "nullora.test":
        route.abort()
        return
    relative = unquote(parsed.path).lstrip("/")
    base = REPO if relative.startswith("assets/") else UI
    candidate = (base / (relative or "index.html")).resolve()
    if not candidate.is_relative_to(base.resolve()) or not candidate.is_file():
        route.fulfill(status=404, body="")
        return
    mime = mimetypes.guess_type(str(candidate))[0] or "application/octet-stream"
    if candidate.suffix == ".js":
        mime = "text/javascript"
    if relative == "js/preview.js":
        # Real IPC produces independent snapshots; add deterministic delays to expose stale navigation.
        script = candidate.read_text(encoding="utf-8")
        script = script.replace("data: policy };", "data: structuredClone(policy) };")
        script = script.replace("async discover(query) {", "async discover(query) { await new Promise(r => setTimeout(r, 55));")
        script = script.replace("const all = [", """const all = [
          { name: 'DemoEditor A', path: 'C:/Fixture/A/DemoEditor.exe', exe: 'DemoEditor.exe', source: 'installed' },
          { name: 'DemoEditor B', path: 'C:/Fixture/B/DemoEditor.exe', exe: 'DemoEditor.exe', source: 'installed' },""")
        route.fulfill(status=200, content_type=mime, body=script)
    else:
        route.fulfill(status=200, content_type=mime, path=str(candidate))

def fresh(browser):
    context = browser.new_context(viewport={"width": 1100, "height": 720}, service_workers="block")
    context.route("**/*", route_request)
    context.add_init_script("Object.defineProperty(window, '__TAURI__', {value: undefined, writable: false}); localStorage.setItem('nullora.prefs', " + json.dumps(json.dumps(PREFS)) + ");")
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto("https://nullora.test/")
    page.wait_for_function("window.__nullora && window.__nullora.store.policy && !window.__TAURI__")
    return context, page, errors

def nav(page, name):
    page.locator("#nav [data-page='" + name + "']").click()
    expect(page.locator("#page")).to_have_attribute("data-page", name)

def stale_scan(page, errors):
    nav(page, "bubbles")
    nav(page, "settings")
    page.wait_for_timeout(2200)
    assert not errors, errors

def removal_after_refresh(page, errors):
    nav(page, "bubbles")
    expect(page.locator(".bubble-card").first.locator(".app-row")).to_have_count(1)
    page.evaluate("async () => { const m=await import('./js/store.js'); await m.loadPolicy() }")
    page.locator(".bubble-card").first.locator(".app-row button").click()
    page.wait_for_function("window.__nullora.store.policy.bubbles[0].apps.length === 0")
    assert not errors, errors

def duplicate_and_offline(page, errors):
    nav(page, "bubbles")
    added = page.locator(".preset.added").first
    expect(added).to_be_disabled()
    page.evaluate("async () => { const m=await import('./js/store.js'); m.store.offline=true; m.store.policy=null; m.emit('policy') }")
    expect(page.locator("[data-act=create]")).to_be_disabled()
    expect(page.locator(".preset").first).to_be_disabled()
    assert not errors, errors

def detached_menu(page, errors):
    nav(page, "bubbles")
    page.locator(".bubble-card [data-act=more]").first.click()
    expect(page.locator(".menu")).to_be_visible()
    page.evaluate("async () => { (await import('./js/main.js')).go('settings') }")
    expect(page.locator("#page")).to_have_attribute("data-page", "settings")
    expect(page.locator(".menu")).to_have_count(0)
    assert not errors, errors

def close_focus(page, errors):
    nav(page, "bubbles")
    page.evaluate("""async () => {
      const m = await import('./js/ui.js');
      const launcher = document.querySelector('[data-act=create]');
      launcher.focus();
      void m.dialog({title:'Mock dialog',actions:[{label:'Done',value:true}]});
      launcher.remove();
    }""")
    expect(page.locator(".dialog")).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.locator("#page")).to_be_focused()
    assert not errors, errors

def picker_selection(page, errors):
    nav(page, "bubbles")
    expect(page.locator(".bubble-card")).to_have_count(2)
    page.locator(".bubble-card").first.locator(".apps > button.btn.quiet").last.click()
    search = page.locator(".dialog input[type=search]")
    search.fill("Claude")
    expect(page.locator(".dialog .pick.chosen").filter(has_text="Claude")).to_have_count(1)
    search.fill("Firefox")
    button = page.locator(".dialog .pick").filter(has_text="Firefox").first
    expect(button).to_be_visible()
    button.click()
    expect(button).to_have_class("pick chosen")
    search.fill("Claude")
    expect(page.locator(".dialog .pick.chosen").filter(has_text="Claude")).to_have_count(1)
    search.fill("Firefox")
    expect(page.locator(".dialog .pick.chosen").filter(has_text="Firefox")).to_have_count(1)
    page.locator(".dialog .pick.chosen").filter(has_text="Firefox").click()
    assert page.evaluate("window.__nullora.store.policy.bubbles[0].apps.filter(a=>a.path.toLowerCase().endsWith('firefox.exe')).length") == 1
    # A legacy basename may represent a different executable; individual qualified paths
    # must not be presented as explicitly configured. Only catalog fallback matches names.
    page.locator(".dialog [data-way=name]").click()
    page.locator(".dialog .ai-box input").fill("DemoEditor.exe")
    page.locator(".dialog .ai-box button").click()
    page.wait_for_function("window.__nullora.store.policy.bubbles[0].apps.some(a=>a.path==='DemoEditor.exe')")
    search.fill("DemoEditor")
    expect(page.locator(".dialog .pick").filter(has_text="DemoEditor")).to_have_count(2)
    expect(page.locator(".dialog .pick.chosen").filter(has_text="DemoEditor")).to_have_count(0)
    for name in ("DemoEditor A", "DemoEditor B"):
        b = page.locator(".dialog .pick").filter(has_text=name)
        b.click()
        expect(b).to_have_class("pick chosen")
    assert page.evaluate("window.__nullora.store.policy.bubbles[0].apps.filter(a=>a.path.toLowerCase().endsWith('demoeditor.exe')).length") == 3
    assert not errors, errors

def target_validation(page, errors):
    nav(page, "settings")
    area = page.locator(".targets textarea")
    expect(area).to_be_visible()
    before = page.evaluate("window.__nullora.store.policy.checkTargets.slice()")
    area.fill("https://")
    page.locator(".targets button").click()
    expect(area).to_have_attribute("aria-invalid", "true")
    assert page.evaluate("window.__nullora.store.policy.checkTargets") == before
    area.fill("\n".join(f"https://example{i}.com" for i in range(6)))
    page.locator(".targets button").click()
    expect(area).to_have_attribute("aria-invalid", "true")
    assert page.evaluate("window.__nullora.store.policy.checkTargets") == before
    area.fill("https://example.com/status")
    page.locator(".targets button").click()
    page.wait_for_function("window.__nullora.store.policy.checkTargets[0] === 'https://example.com/status'")
    assert not errors, errors

def stale_diagnosis(page, errors):
    nav(page, "check")
    page.locator(".verdict .btn").click()
    expect(page.locator(".checks .check-item").first).to_be_visible(timeout=7000)
    expect(page.locator(".verdict-copy")).to_contain_text("Checked:")
    # Change only the browser's synthetic snapshot; no service or OS call.
    page.evaluate("async () => { const m=await import('./js/store.js'); window.__mock.dead=true; m.store.offline=true; m.emit('status') }")
    nav(page, "home")
    nav(page, "check")
    expect(page.locator(".checks")).to_be_hidden()
    expect(page.locator(".verdict-copy")).to_contain_text("no longer matches")
    assert not errors, errors

def whole_live_badges(page, errors):
    nav(page, "bubbles")
    page.evaluate("""async () => {
      const m=await import('./js/store.js');
      const s=window.__mock;
      Object.assign(s,{state:'OK',dryRun:false,checksEnabled:true,busy:null,mode:'whole',
        tunnel:{alias:'Happ'},lastCheck:{ok:true,viaTunnel:true,agoS:1,ms:5},
        rules:{set:'normal',verified:true,filters:3}});
      m.store.policy={...m.store.policy,mode:'whole'};
      m.store.status=s;m.store.policyFresh=true;m.emit('policy');m.emit('status');
    }""")
    on=page.locator(".app-coverage.on")
    expect(on.first).to_be_visible()
    for delta,restore in [
        ({"lastCheck":{"ok":True,"viaTunnel":True,"agoS":91}},{"lastCheck":{"ok":True,"viaTunnel":True,"agoS":1}}),
        ({"checksEnabled":False},{"checksEnabled":True}),
        ({"tunnel":None},{"tunnel":{"alias":"Happ"}}),
    ]:
        for patch,green in ((delta,False),(restore,True)):
            page.evaluate("async p=>{const m=await import('./js/store.js');Object.assign(window.__mock,p);m.emit('status');}",patch)
            if green:expect(on.first).to_be_visible()
            else:expect(on).to_have_count(0)
    assert not errors,errors

CASES = [whole_live_badges, stale_scan, removal_after_refresh, duplicate_and_offline, detached_menu, close_focus, picker_selection, target_validation, stale_diagnosis]
if __name__ == "__main__":
    if not EDGE.is_file():
        raise SystemExit("Local Edge not found; test not run")
    failed = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=str(EDGE), args=["--disable-background-networking", "--no-first-run", "--disable-features=OptimizationHints,MediaRouter"])
        try:
            for case in CASES:
                context, page, errors = fresh(browser)
                page.set_default_timeout(4500)
                try:
                    case(page, errors)
                    print("PASS", case.__name__)
                except Exception as error:
                    print("FAIL", case.__name__, str(error))
                    failed.append(case.__name__)
                finally:
                    context.close()
        finally:
            browser.close()
    print(f"{len(CASES)-len(failed)}/{len(CASES)} functional preview flows; native networking not exercised")
    raise SystemExit(bool(failed))
