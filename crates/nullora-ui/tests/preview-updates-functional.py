"""Functional Update Center browser QA, using only local files and synthetic update responses.
No Tauri/SCM/VPN/WFP/actual GitHub request or OS browser open. Run from crates/nullora-ui.
"""
from pathlib import Path
import runpy

helpers = runpy.run_path(str(Path(__file__).with_name("preview-functional.py")))
expect = helpers["expect"]
fresh = helpers["fresh"]
nav = helpers["nav"]
sync_playwright = helpers["sync_playwright"]
EDGE = helpers["EDGE"]

def section(page):
    return page.locator(".update-center")

def button(page, action):
    return section(page).locator(f"[data-about='{action}']")

def update_state(page, status):
    expect(section(page)).to_have_attribute("data-update-state", status)

def set_fixture(page, **props):
    page.evaluate("props => Object.assign(window.__mockUpdates, props)", props)

def check(page, status):
    button(page, "check-updates").click()
    update_state(page, status)

def explicit_and_navigation(page, errors):
    nav(page, "about")
    update_state(page, "idle")
    expect(section(page).locator("[data-update-installed]")).to_have_text("2.0.0-beta.1")
    assert page.evaluate("window.__mockUpdates.checks") == 0
    expect(button(page, "open-release")).to_be_hidden()
    set_fixture(page, status="available", delay=1100)
    button(page, "check-updates").click()
    update_state(page, "checking")
    expect(button(page, "check-updates")).to_be_disabled()
    expect(button(page, "check-updates")).to_have_attribute("aria-busy","true")
    page.evaluate("document.querySelector('[data-about=check-updates]').click()")
    assert page.evaluate("window.__mockUpdates.checks") == 1
    nav(page, "settings")
    nav(page, "about")
    update_state(page, "available")
    assert page.evaluate("window.__mockUpdates.checks") == 1
    assert page.evaluate("window.__mockUpdates.opened") == []
    expect(section(page).locator("[data-update-latest]")).to_have_text("2.0.1")
    expect(section(page).locator(".update-checked")).to_contain_text("Last attempt")
    expect(section(page).locator(".update-notes-copy")).to_contain_text("Synthetic preview only.")
    expect(button(page, "open-release")).to_be_visible()
    button(page, "open-release").click()
    page.wait_for_function("window.__mockUpdates.opened.length === 1")
    assert page.evaluate("window.__mockUpdates.opened") == ["v2.0.1"]
    set_fixture(page, openError=True)
    button(page, "open-release").click()
    expect(section(page).locator(".update-open-error")).to_be_visible()
    update_state(page, "available")
    assert page.evaluate("window.__mockUpdates.opened") == ["v2.0.1"]
    set_fixture(page, openError=False)
    button(page, "open-release").click()
    page.wait_for_function("window.__mockUpdates.opened.length === 2")
    expect(section(page).locator(".update-open-error")).to_be_hidden()
    assert not errors, errors

def status_matrix(page, errors):
    nav(page, "about")
    set_fixture(page, status="available", delay=50)
    check(page, "available")
    for status in ("unreachable", "rate_limited", "unpublished", "unconfigured", "invalid", "busy", "error"):
        set_fixture(page, status=status)
        check(page, status)
        expect(button(page, "open-release")).to_be_hidden()
        expect(section(page).locator(".update-notes")).to_be_hidden()
        expect(section(page).locator("[data-update-installed]")).to_have_text("2.0.0-beta.1")
        assert "2.0.1" not in section(page).locator("[data-update-latest]").inner_text()
        expect(section(page).locator(".update-checked")).to_contain_text("Last attempt")
    for status, version in (("current","2.0.0"),("ahead","1.13.1")):
        set_fixture(page, status=status)
        check(page, status)
        expect(section(page).locator("[data-update-latest]")).to_have_text(version)
        expect(button(page, "open-release")).to_be_visible()
    assert page.evaluate("window.__mockUpdates.opened") == []
    assert not errors, errors

def inert_notes_and_pinned_tag(page, errors):
    nav(page, "about")
    source = {
        "status":"available", "currentVersion":"2.0.0-beta.1", "latestVersion":"2.0.1",
        "repository":"frozumi/Nullora", "tag":"v2.0.1", "checkedAt":1760000000000,
        "name":"<b>Remote title</b>",
        "notes":"<img src=x onerror=window.updatePwn=1><script>window.updatePwn=1</script>\n[unsafe](https://bad.invalid)\n" + "X"*20000,
        "publishedAt":"2025-10-10T12:00:00Z", "releaseUrl":"https://bad.invalid/",
    }
    set_fixture(page, reply=source, delay=50)
    check(page, "available")
    expect(section(page).locator(".update-release-name")).to_have_text("<b>Remote title</b>")
    expect(section(page).locator(".update-notes-copy")).to_contain_text("<script>window.updatePwn=1</script>")
    expect(section(page).locator(".update-notes-copy a, .update-notes-copy img, .update-notes-copy script")).to_have_count(0)
    expect(section(page).locator(".update-notes-limit")).to_be_visible()
    assert page.evaluate("Boolean(window.updatePwn)") is False
    assert page.evaluate("window.__mockUpdates.opened.length") == 0
    button(page, "open-release").click()
    page.wait_for_function("window.__mockUpdates.opened.length === 1")
    assert page.evaluate("window.__mockUpdates.opened") == ["v2.0.1"]
    for patch in ({"repository":"wrong/Nullora"},{"tag":"v2.0.1?x=bad"},{"latestVersion":"2.0.9"},{"currentVersion":"9.0.0"}):
        set_fixture(page, reply={**source, **patch})
        check(page,"invalid")
        expect(button(page,"open-release")).to_be_hidden()
    assert page.evaluate("window.__mockUpdates.opened") == ["v2.0.1"]
    assert not errors, errors

def settings_route_and_localization(page, errors):
    nav(page, "settings")
    page.get_by_role("button", name="Open update center").click()
    expect(page.locator("#page")).to_have_attribute("data-page", "about")
    expect(page.locator("#about-update-heading")).to_be_focused()
    expect(section(page)).to_have_count(1)
    assert page.evaluate("window.__mockUpdates.checks") == 0
    set_fixture(page, status="available", delay=50)
    check(page, "available")
    page.evaluate("""async () => {
      const store=await import('./js/store.js'), main=await import('./js/main.js');
      store.setPref('lang','ru'); main.applyPrefs();
    }""")
    update_state(page, "available")
    expect(page.locator("#about-update-heading")).to_have_text("Центр обновлений")
    expect(section(page).locator(".update-status")).to_contain_text("2.0.1")
    expect(section(page).locator(".update-checked")).to_contain_text("Последняя попытка")
    assert page.evaluate("window.__mockUpdates.checks") == 1
    assert not errors, errors

CASES=[explicit_and_navigation, status_matrix, inert_notes_and_pinned_tag, settings_route_and_localization]
if __name__ == "__main__":
    failed=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True, executable_path=str(EDGE), args=["--disable-background-networking","--no-first-run","--disable-features=OptimizationHints,MediaRouter"])
        try:
            for case in CASES:
                context,page,errors=fresh(browser)
                page.set_default_timeout(5000)
                try:
                    case(page,errors)
                    print("PASS",case.__name__)
                except Exception as error:
                    print("FAIL",case.__name__,str(error))
                    failed.append(case.__name__)
                finally: context.close()
        finally: browser.close()
    print(f"{len(CASES)-len(failed)}/{len(CASES)} update-center preview flows; no bridge/live GitHub/OS browser open")
    raise SystemExit(bool(failed))
