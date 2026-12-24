"""History regression against the inert browser preview; no real service or network requests."""
import importlib.util
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('preview_functions', Path(__file__).with_name('preview-functional.py'))
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)

def history_scenario(page, errors):
    page.wait_for_function("window.__nullora.store.log.length > 0")
    helper.nav(page, "history")
    page.evaluate("""async () => {
      const m = await import('./js/store.js');
      const now = Date.now(), today = new Date();
      today.setHours(0,0,0,0);
      const older = new Date(today);
      older.setDate(today.getDate()-1);
      older.setHours(12,0,0,0);
      const spacing = Math.min(1000, Math.floor((now-today.getTime())/5));
      const event = (id,t,code,text,level='info') => ({id,t,code,text,level});
      // This fixture never accesses or modifies Windows, the actual journal, or the user's clipboard.
      m.store.log = [
        event(101,now-40*86400000,'start','older'),
        event(102,now-8*86400000,'start','eight-days-old'),
        event(103,older.getTime(),'start','yesterday'),
        event(104,now-5*spacing,'emergency.apps','apps remain','alarm'),
        event(105,now-4*spacing,'tunnel','tunnel adapter mock is gone','warn'),
        event(106,now-3*spacing,'check','fixture probe failed 203.0.113.8','alarm'),
        event(107,now-2*spacing,'tunnel','tunnel adapter mock (LUID 123)','info'),
      ];
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        writeText: async text => { window.__historyTestCopy = text; }
      } });
      m.emit('log');
    }""")
    select = page.locator("select.history-period")
    expect(select).to_have_value("all")
    select.select_option("today")
    expect(page.locator(".history-summary [role=status]")).to_contain_text("4 of 4")
    expect(page.locator(".event")).to_have_count(2)
    group = page.locator(".event").first
    expect(group).to_have_class("event alarm")
    expect(group.locator("summary")).to_contain_text("VPN changes")
    expect(group.locator("summary")).to_contain_text("3")
    group.locator("summary").click()
    expect(group.locator(".history-repeat-entry")).to_have_count(3)
    expect(group.locator(".history-repeat-entry").nth(1)).to_contain_text("failed")
    expect(group.locator(".history-repeat-entry").nth(2)).to_contain_text("disappeared")
    page.locator("[data-copy]").click()
    page.wait_for_function("window.__historyTestCopy")
    copied = page.evaluate("window.__historyTestCopy")
    assert len(copied.splitlines()) == 4, copied
    assert "203.0.113.8" not in copied and "LUID 123" not in copied
    select.select_option("yesterday")
    expect(page.locator(".history-summary [role=status]")).to_contain_text("1 of 1")
    expect(page.locator(".event")).to_have_count(1)
    select.select_option("7d")
    expect(page.locator(".history-summary [role=status]")).to_contain_text("5 of 5")
    select.select_option("30d")
    expect(page.locator(".history-summary [role=status]")).to_contain_text("6 of 6")
    page.locator(".history-tools input[type=search]").fill("nonexistent fixture event")
    expect(page.locator(".timeline .empty")).to_be_visible()
    page.locator(".timeline .empty button").click()
    expect(select).to_have_value("all")
    expect(page.locator(".history-summary [role=status]")).to_contain_text("7 of 7")
    assert not errors, errors

if __name__ == "__main__":
    if not helper.EDGE.is_file():
        raise SystemExit("Local Edge not found; test not run")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=str(helper.EDGE),
            args=["--disable-background-networking", "--no-first-run", "--disable-features=OptimizationHints,MediaRouter"])
        try:
            context, page, errors = helper.fresh(browser)
            page.set_default_timeout(4500)
            try:
                history_scenario(page, errors)
                print("PASS history: period filters, group disclosure, redacted copy, reset; mock preview only")
            finally:
                context.close()
        finally:
            browser.close()
