"""Profile source and export round trip in inert offline browser fixtures.
No Tauri/OS service, real user profile/files, or external requests. Uploaded
files and exported downloads here are generated synthetic JSON only.
Run: python -B crates/nullora-ui/tests/preview-profile-source.py
"""
import json
import runpy
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlsplit

helpers = runpy.run_path(str(Path(__file__).with_name("preview-functional.py")))
EDGE, UI, PREFS = (helpers[key] for key in ("EDGE", "UI", "PREFS"))
sync_playwright, expect = helpers["sync_playwright"], helpers["expect"]
DOC_ROUTE = helpers["route_request"]
BASELINE = "--baseline" in sys.argv
MAX_PROFILE_BYTES = 512 * 1024

def route_request(route):
    parsed = urlsplit(route.request.url)
    if parsed.scheme == "https" and parsed.netloc == "nullora.test":
        if BASELINE and parsed.path == "/js/pages/settings.js":
            content = subprocess.check_output(
                ["git", "show", "85cfc94:crates/nullora-ui/ui/js/pages/settings.js"],
                cwd=UI.parents[2],
            )
            route.fulfill(status=200, content_type="text/javascript", body=content)
            return
        if parsed.path == "/js/preview.js":
            content = (UI / "js/preview.js").read_text(encoding="utf-8")
            content = content.replace("window.__mock = status;", "window.__mock = status; window.__sourceWrites = 0;")
            content = content.replace("case 'policySet':", "case 'policySet': window.__sourceWrites++;")
            route.fulfill(status=200, content_type="text/javascript", body=content)
            return
    DOC_ROUTE(route)

def fresh(browser, level="dev"):
    context = browser.new_context(viewport={"width": 860, "height": 680}, service_workers="block")
    context.route("**/*", route_request)
    initial = {**PREFS, "level": level}
    context.add_init_script(
        "Object.defineProperty(window, '__TAURI__', {value: undefined, writable: false});"
        "localStorage.setItem('nullora.prefs', " + json.dumps(json.dumps(initial)) + ");"
    )
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto("https://nullora.test/")
    page.wait_for_function("window.__nullora && window.__nullora.store.policy && !window.__TAURI__")
    page.locator("#nav [data-page='settings']").click()
    page.locator(".set-nav-item[data-id='backup']").click()
    return context, page, errors

def profile(close=False, notify=False):
    return {"format": "nullora-profile", "version": 1,
            "interface": {"lang": "en", "level": "basic", "closeToTray": close, "notify": notify}}

def open_source(page):
    page.locator("#set-backup .row button").last.click()
    source = page.locator(".dialog:not(.leaving)").filter(has=page.locator(".profile-import-source"))
    expect(source).to_be_visible()
    return source

def preview(page, source):
    source.locator(".dialog-actions button.solid").click()
    review = page.locator(".dialog:not(.leaving)").filter(has=page.locator(".profile-import-review"))
    expect(review).to_be_visible()
    assert page.evaluate("window.__sourceWrites") == 0
    return review

def upload(source, data):
    source.locator("input[type=file]").set_input_files({
        "name": "SyntheticPrivateName.json", "mimeType": "application/json",
        "buffer": data if isinstance(data, bytes) else json.dumps(data).encode("utf-8"),
    })

def prefs(page):
    return page.evaluate("JSON.parse(localStorage.getItem('nullora.prefs'))")

def export_roundtrip(page):
    # Existing app defaults omitted these boolean keys in localStorage. The
    # old JSON exporter omitted them too; re-import then rejected its own file.
    assert "closeToTray" not in prefs(page) and "notify" not in prefs(page)
    page.locator("#set-backup .row button").first.click()
    export = page.locator(".dialog:not(.leaving)").filter(has=page.locator(".profile-choices"))
    export.locator("input[name=settings]").check()
    export.locator("input[name=appearance]").check()
    with page.expect_download() as downloaded:
        export.locator(".dialog-actions button.solid").click()
    with downloaded.value.path().open(encoding="utf-8") as file:
        data = json.load(file)
    assert data["interface"]["closeToTray"] is True, "export did not materialize default closeToTray"
    assert data["interface"]["notify"] is True, "export did not materialize default notify"
    assert len(data["bubbles"]) == 2, data.keys()
    assert data["appearance"]["font"] == "inter"
    if BASELINE:
        return
    source = open_source(page)
    upload(source, data)
    review = preview(page, source)
    assert "SyntheticPrivateName" not in review.inner_text()
    expect(review.locator("input[name='import-category'][value=appearance]")).to_be_enabled()
    page.keyboard.press("Escape")
    assert page.evaluate("window.__sourceWrites") == 0

def basic_file(page):
    before = prefs(page)
    source = open_source(page)
    upload(source, profile())
    expect(source.locator(".profile-import-file-state")).to_have_text("File selected")
    assert "SyntheticPrivateName" not in source.inner_text()
    review = preview(page, source)
    assert prefs(page) == before
    review.locator("input[name='import-category'][value=interface]").check()
    review.locator(".dialog-actions button.solid").click()
    page.wait_for_function("JSON.parse(localStorage.getItem('nullora.prefs')).closeToTray === false")
    assert prefs(page)["notify"] is False
    assert page.evaluate("window.__sourceWrites") == 0

def source_exclusive(page):
    source = open_source(page)
    upload(source, profile(False, True))
    source.locator("textarea").fill(json.dumps(profile(True, False)))
    assert source.locator("input[type=file]").evaluate("(el) => el.files.length") == 0
    review = preview(page, source)
    review.locator("input[name='import-category'][value=interface]").check()
    review.locator(".dialog-actions button.solid").click()
    page.wait_for_function("JSON.parse(localStorage.getItem('nullora.prefs')).notify === false")
    assert prefs(page)["closeToTray"] is True
    assert page.evaluate("window.__sourceWrites") == 0

def size_bounds(page):
    before = prefs(page)
    source = open_source(page)
    upload(source, b" " * (MAX_PROFILE_BYTES + 1))
    source.locator(".dialog-actions button.solid").click()
    expect(source).to_be_visible()
    expect(source.locator(".profile-import-source-error")).not_to_have_text("")
    # UTF-8 bytes, not JS characters, constrain paste too.
    source.locator("textarea").fill("\u00e9" * (MAX_PROFILE_BYTES // 2 + 1))
    source.locator(".dialog-actions button.solid").click()
    expect(source).to_be_visible()
    expect(source.locator(".profile-import-source-error")).not_to_have_text("")
    page.keyboard.press("Escape")
    assert prefs(page) == before
    assert page.evaluate("window.__sourceWrites") == 0

def invalid_private(page):
    before = prefs(page)
    source = open_source(page)
    source.locator("textarea").fill('{"private":"SyntheticPrivatePath 203.0.113.8",')
    source.locator(".dialog-actions button.solid").click()
    expect(page.locator("#toasts .toast").last).to_be_visible()
    toast = page.locator("#toasts").inner_text()
    assert "SyntheticPrivatePath" not in toast and "203.0.113.8" not in toast
    assert prefs(page) == before
    assert page.evaluate("window.__sourceWrites") == 0

if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=str(EDGE), args=[
            "--disable-background-networking", "--no-first-run", "--disable-component-update",
            "--disable-sync", "--disable-extensions",
        ])
        try:
            cases = [export_roundtrip] if BASELINE else [export_roundtrip, basic_file, source_exclusive, size_bounds, invalid_private]
            for case in cases:
                context, page, errors = fresh(browser, "basic" if case == basic_file else "dev")
                try:
                    case(page)
                    assert not errors, errors
                    print("PASS", case.__name__, flush=True)
                finally:
                    context.close()
        finally:
            browser.close()
    print(f"{len(cases)}/{len(cases)} source/export cases; offline browser fixtures only")
