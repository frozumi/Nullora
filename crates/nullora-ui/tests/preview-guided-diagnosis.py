"""Guide regression, using synthetic browser-only diagnosis replies and no native IPC.
Run from repo root: python -B crates/nullora-ui/tests/preview-guided-diagnosis.py
"""
import runpy
from pathlib import Path

h = runpy.run_path(str(Path(__file__).with_name("preview-diagnostic-functional.py")))
BASE, SYSTEM, fixture, fresh, nav, run = [h[k] for k in ("BASE", "SYSTEM", "fixture", "fresh", "nav", "run")]
expect, sync_playwright, EDGE = [h[k] for k in ("expect", "sync_playwright", "EDGE")]

def failed(reason="dns"):
    return [{**row, "ok": False, "reason": reason, "value": "https://synthetic-private.invalid/203.0.113.8" if row["id"] == "route" else 0}
            if row["id"] in {"route", "internet"} else row for row in BASE]

def guide(page):
    return page.locator(".check-next .diagnostic-guide")

def reason_first(page, errors):
    nav(page, "check")
    fixture(page, failed())
    run(page, "Something to fix")
    # RED on 1.7: recoveryStep hid all guidance because cached status remained
    # healthy, even though the newly run diagnostic returned DNS failure.
    expect(guide(page)).to_be_visible(timeout=3000)
    expect(guide(page)).to_have_attribute("data-guide-reason", "dns")
    expect(guide(page)).to_have_attribute("data-disagreement", "freshFailedCachedOk")
    assert "synthetic-private.invalid" not in page.locator(".check-page").inner_text()
    assert "203.0.113.8" not in page.locator(".check-page").inner_text()
    assert not errors, errors

def success_not_protection(page, errors):
    page.evaluate("""async () => {
      const m = await import('./js/store.js');
      window.__mock.lastCheck.ok=false;
      window.__mock.lastCheck.viaTunnel=false;
      await m.refresh();
    }""")
    nav(page, "check")
    fixture(page, BASE)
    run(page)
    expect(guide(page)).to_have_attribute("data-disagreement", "freshOkCachedFailed")
    expect(guide(page)).to_have_attribute("data-guide-kind", "unknown")
    expect(page.locator(".verdict")).not_to_have_attribute("data-diagnostic-state", "good")
    expect(page.locator(".verdict h2")).to_have_text("More evidence needed")
    assert not errors, errors

def expiry(page, errors):
    nav(page, "check")
    fixture(page, failed())
    run(page)
    page.evaluate("""async () => {
      const m=await import('./js/store.js');
      const now=Date.now.bind(Date); Date.now=()=>now()+91000;
      m.emit('status');
    }""")
    expect(page.locator(".verdict")).to_have_attribute("data-diagnostic-state", "stale")
    expect(guide(page)).to_have_attribute("data-guide-current", "false")
    expect(guide(page).locator("[data-guide-action]")).to_have_count(0)
    expect(guide(page).locator("[data-guide-recheck]")).to_be_visible()
    assert not errors, errors

def busy_and_pipe_mismatch(page, errors):
    nav(page, "check")
    fixture(page, failed())
    run(page)
    fixture(page, [], error="busy:checks")
    run(page)
    expect(page.locator(".verdict")).to_have_attribute("data-diagnostic-state", "busy")
    expect(guide(page)).to_have_attribute("data-guide-current", "false")
    expect(guide(page).locator("[data-guide-action]")).to_have_count(0)
    expect(guide(page).locator("[data-guide-recheck]")).to_be_visible()
    expect(guide(page).locator("[data-guide-report]")).to_be_visible()
    page.evaluate("window.__diagnosticPipe='synthetic-wrong-pipe'")
    fixture(page, BASE)
    run(page)
    expect(page.locator(".verdict")).to_have_attribute("data-diagnostic-state", "stale")
    expect(guide(page)).to_have_attribute("data-guide-current", "false")
    expect(guide(page).locator("[data-guide-action]")).to_have_count(0)
    assert not errors, errors

def changed_during_run(page, errors):
    nav(page, "check")
    fixture(page, failed())
    run(page)
    fixture(page, BASE, delay=800)
    page.locator(".verdict .btn").click()
    expect(page.locator(".verdict")).to_have_attribute("data-diagnostic-state", "checking")
    page.evaluate("""async () => {
      const m = await import('./js/store.js');
      const original=m.store.policy;
      m.store.policy={...original, speed:'eco'};m.emit('policy');
      m.store.policy=original;m.emit('policy');
    }""")
    expect(page.locator(".verdict .btn")).to_be_enabled(timeout=7000)
    expect(page.locator(".verdict")).to_have_attribute("data-diagnostic-state", "stale")
    expect(guide(page)).to_have_attribute("data-guide-current", "false")
    expect(page.locator(".checks")).to_be_hidden()
    assert not errors, errors

def away_and_compare(page, errors):
    nav(page, "check")
    fixture(page, failed())
    run(page)
    fixture(page, BASE, delay=1000)
    page.locator(".verdict .btn").click()
    expect(page.locator(".verdict")).to_have_attribute("data-diagnostic-state", "checking")
    nav(page, "help")
    nav(page, "check")
    expect(guide(page)).to_have_attribute("data-guide-current", "false")
    page.wait_for_timeout(1400)
    expect(page.locator(".verdict")).to_have_attribute("data-diagnostic-state", "stale")
    expect(guide(page)).to_have_attribute("data-guide-current", "false")
    fixture(page, BASE)
    guide(page).locator("[data-guide-recheck]").click()
    expect(page.locator(".verdict .btn")).to_be_enabled(timeout=7000)
    expect(page.locator(".diagnostic-compare")).to_have_attribute("data-compare-kind", "comparable")
    route = page.locator(".diagnostic-compare tr[data-check-id=route]")
    expect(route.locator("[data-result=bad]")).to_have_count(1)
    expect(route.locator("[data-result=ok]")).to_have_count(1)
    assert not errors, errors

def explicit_history(page, errors):
    nav(page, "check")
    fixture(page, failed())
    run(page)
    expect(guide(page).locator("[data-guide-history]")).to_be_visible()
    guide(page).locator("[data-guide-history]").click()
    expect(page.locator("#page")).to_have_attribute("data-page", "history")
    expect(page.locator("[data-history-mode=incidents]")).to_have_attribute("aria-pressed", "true")
    assert not errors, errors

def changed_config(page, errors):
    nav(page, "check")
    fixture(page, failed())
    run(page)
    page.evaluate("""async () => {
      const m = await import('./js/store.js');
      m.store.policy={...m.store.policy,speed:'eco'};m.emit('policy');
    }""")
    expect(guide(page)).to_have_attribute("data-guide-current", "false")
    fixture(page, BASE)
    run(page)
    expect(page.locator(".diagnostic-compare")).to_have_attribute("data-compare-kind", "incomparable")
    expect(page.locator(".diagnostic-compare tr[data-check-id=route]")).to_have_count(0)
    assert not errors, errors

if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=str(EDGE), args=[
            "--disable-background-networking", "--no-first-run", "--disable-component-update",
            "--disable-sync", "--disable-extensions",
        ])
        try:
            cases = [reason_first, success_not_protection, expiry, busy_and_pipe_mismatch, changed_during_run, away_and_compare, changed_config, explicit_history]
            for case in cases:
                context, page, errors = fresh(browser)
                page.set_default_timeout(7000)
                try:
                    case(page, errors)
                    print("PASS", case.__name__, flush=True)
                finally:
                    context.close()
        finally:
            browser.close()
    print(f"{len(cases)}/{len(cases)} guided diagnosis lifecycle flows; inert browser fixtures only")
