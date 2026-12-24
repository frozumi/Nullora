"""End-to-end review gate against isolated browser preview.
No native bridge, real VPN/WFP, OS discovery or live service; backend refusal,
fresh policy read, and confirmed retry are synthetic, inspectable fixture events.
Run from repo root: python -B crates/nullora-ui/tests/preview-policy-review-functional.py
"""
import json
import runpy
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

helpers = runpy.run_path(str(Path(__file__).with_name("preview-functional.py")))
EDGE, UI, PREFS = (helpers[key] for key in ("EDGE", "UI", "PREFS"))
DOC_ROUTE = helpers["route_request"]

def route_request(route):
    parsed = urlsplit(route.request.url)
    if parsed.scheme == "https" and parsed.netloc == "nullora.test" and parsed.path == "/js/preview.js":
        script = (UI / "js/preview.js").read_text(encoding="utf-8")
        marker = "window.__mock = status;"
        assert script.count(marker) == 1
        script = script.replace(marker, marker + """
  const reviewFixture = {writes: [], change() { policy.holdMs = (policy.holdMs || 0) + 999; }};
  window.__reviewFixture = reviewFixture;""")
        marker = "case 'policySet':"
        assert script.count(marker) == 1
        script = script.replace(marker, marker + """
          reviewFixture.writes.push({confirm: req.confirm === true, policy: structuredClone(req.policy)});
          if (!req.confirm) throw new Error('weakens protection, confirm needed: ProgramsUnprotected(1)');""")
        route.fulfill(status=200, content_type="text/javascript", body=script)
    else:
        DOC_ROUTE(route)

def fresh(browser):
    context = browser.new_context(viewport={"width": 860, "height": 600}, service_workers="block")
    context.route("**/*", route_request)
    context.add_init_script("Object.defineProperty(window, '__TAURI__', {value: undefined, writable: false}); localStorage.setItem('nullora.prefs', " + json.dumps(json.dumps(PREFS)) + ");")
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto("https://nullora.test/")
    page.wait_for_function("window.__nullora && window.__nullora.store.policy && !window.__TAURI__")
    page.locator("#nav [data-page='bubbles']").click()
    expect(page.locator("#page")).to_have_attribute("data-page", "bubbles")
    return context, page, errors

def trigger(page):
    page.locator(".bubble-card").first.locator(".app-row [data-app-remove]").click()
    d = page.locator(".dialog:not(.leaving)").filter(has=page.locator(".policy-review"))
    expect(d).to_be_visible()
    expect(d.get_by_role("button", name="Keep as is")).to_be_focused()
    expect(d.locator(".policy-review")).to_contain_text("1")
    assert page.evaluate("window.__reviewFixture.writes.map(w => w.confirm)") == [False]
    return d

def count_apps(page, n):
    page.wait_for_function("(n) => window.__nullora.store.policy && window.__nullora.store.policy.bubbles[0].apps.length === n", arg=n)

def cancel(page):
    trigger(page)
    page.keyboard.press("Enter")
    expect(page.locator(".dialog:not(.leaving)")).to_have_count(0)
    count_apps(page, 1)
    assert page.evaluate("window.__reviewFixture.writes.map(w => w.confirm)") == [False]

def apply(page):
    d = trigger(page)
    d.get_by_role("button", name="Apply", exact=True).click()
    count_apps(page, 0)
    assert page.evaluate("window.__reviewFixture.writes.map(w => w.confirm)") == [False, True]

def stale(page):
    d = trigger(page)
    prior = page.evaluate("window.__nullora.store.policy.holdMs || 0")
    page.evaluate("window.__reviewFixture.change()")
    d.get_by_role("button", name="Apply", exact=True).click()
    expect(page.locator(".dialog:not(.leaving)")).to_have_count(0)
    page.wait_for_function("(expected) => window.__nullora.store.policy && window.__nullora.store.policy.holdMs === expected", arg=prior + 999)
    count_apps(page, 1)
    assert page.evaluate("window.__reviewFixture.writes.map(w => w.confirm)") == [False]

if __name__ == "__main__":
    if not EDGE.is_file():
        raise SystemExit("Local Edge not found")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=str(EDGE), args=["--disable-background-networking", "--no-first-run", "--disable-features=OptimizationHints,MediaRouter"])
        try:
            for case in (cancel, apply, stale):
                context, page, errors = fresh(browser)
                page.set_default_timeout(12000)
                try:
                    case(page)
                    assert not errors, errors
                    print("PASS review", case.__name__, flush=True)
                finally:
                    context.close()
        finally:
            browser.close()
    print("3/3 review integration flows; isolated browser fixture only")
