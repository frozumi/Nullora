"""Offline onboarding regressions using the inert browser preview and deferred scans.
All browser requests are intercepted; native Tauri, service, network and WFP are never called.
Run from repo root: python -B crates/nullora-ui/tests/preview-onboarding-scan.py
"""
import json
import runpy
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

helpers = runpy.run_path(str(Path(__file__).with_name("preview-layout.py")))
ROOT, EDGE, HOST = (helpers[key] for key in ("DEFAULT_ROOT", "EDGE", "HOST"))
API = ROOT / "crates/nullora-ui/ui/js/api.js"
SCAN_MOCK = r"""
const pendingOnboardingScans = [];
window.__obScans = {
  pending: pendingOnboardingScans,
  resolve(index, data) { pendingOnboardingScans[index].resolve(data); },
  reject(index) { pendingOnboardingScans[index].reject(new Error('synthetic scan failed')); },
};
export async function scanSystem() {
  return new Promise((resolve, reject) => pendingOnboardingScans.push({ resolve, reject }));
}
"""


def route_mock(route):
    parsed = urlsplit(route.request.url)
    if parsed.scheme == "https" and parsed.netloc == "nullora-layout.invalid" and parsed.path == "/js/api.js":
        text = API.read_text(encoding="utf-8")
        start = text.index("export async function scanSystem() {")
        end = text.index("\nexport ", start + 1)
        route.fulfill(status=200, content_type="text/javascript", body=text[:start] + SCAN_MOCK + text[end:])
    else:
        helpers["route_handler"](ROOT)(route)


def result(vpn_name=None):
    return {
        "windows": {"product": "Fixture Windows", "version": "24H2", "build": 26100},
        "dryRun": True,
        "processCount": 17,
        "adapters": [{"alias": "Fixture tunnel", "description": "Synthetic adapter", "tunnel": True,
                      "virtual_switch": False}],
        "vpn": ([{"name": vpn_name, "exe": "fixture.exe", "compat": "confirmed"}] if vpn_name else []),
        "findings": [{"id": "serviceDry", "level": "info", "detail": None}],
    }


def fresh(browser, width=1100, height=720, lang="en", zoom=100):
    context = browser.new_context(viewport={"width": width, "height": height},
                                  reduced_motion="reduce", service_workers="block")
    context.route("**/*", route_mock)
    prefs = {"lang": lang, "theme": "dark", "size": "normal" if width > 600 else "compact",
             "level": "dev", "onboarded": True, "fxMode": "static", "zoom": zoom}
    context.add_init_script("Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false});"
                            "localStorage.setItem('nullora.prefs'," + json.dumps(json.dumps(prefs)) + ");")
    page = context.new_page()
    page.set_default_timeout(4000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(HOST + "/?state=OK&dry=1")
    page.wait_for_function("document.documentElement.dataset.preview==='true' && !!window.__nullora?.store.policy && !window.__TAURI__")
    page.evaluate("window.__policyBeforeOnboarding = JSON.stringify(window.__nullora.store.policy)")
    page.evaluate("()=>import('/js/pages/onboarding.js').then(m=>m.startOnboarding({rerun:true}))")
    page.locator(".onboarding [data-start]").click()
    page.locator(".onboarding [data-next]").click()  # Language -> Visual
    page.locator(".onboarding [data-next]").click()  # Visual -> Scan
    page.wait_for_function("window.__obScans.pending.length===1")
    return context, page, errors


def scan_layout(page):
    return page.locator(".onboarding").evaluate("""root=>{
        const body=root.querySelector('.ob-body'),footer=root.querySelector('.ob-nav');
        const rect=el=>{const r=el.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom}};
        const controls=[...footer.querySelectorAll('button'), root.querySelector('[data-skip]')].filter(e=>e&&!e.hidden);
        return {overflow:body.scrollWidth-body.clientWidth, bodyHeight:body.clientHeight,
          footer:rect(footer),buttons:controls.map(rect),width:innerWidth,height:innerHeight};
    }""")


def assert_layout(page):
    m = scan_layout(page)
    assert m["overflow"] <= 1 and m["bodyHeight"] > 0, m
    for button in m["buttons"]:
        assert button["left"] >= -1 and button["right"] <= m["width"] + 1, m
        assert button["top"] >= -1 and button["bottom"] <= m["height"] + 1, m


def unchanged_policy(page):
    return page.evaluate("JSON.stringify(window.__nullora.store.policy)===window.__policyBeforeOnboarding")


def error_does_not_mean_empty(page, errors):
    page.evaluate("window.__obScans.reject(0)")
    expect(page.locator(".onboarding .scan-out")).to_contain_text("Could not read the system state.")
    expect(page.locator(".onboarding [data-rescan]")).to_be_enabled()
    page.locator(".onboarding [data-next]").click()
    expect(page.locator(".onboarding .ob-body")).to_contain_text("System check failed")
    assert "No VPN found" not in page.locator(".onboarding .ob-body").inner_text()
    assert unchanged_policy(page) and not errors, errors

    # Review also distinguishes a failed scan from a successful empty result.
    page.locator(".onboarding [data-next]").click()  # Apps
    page.locator(".onboarding [data-next]").click()  # Drop
    page.locator(".onboarding [data-next]").click()  # Recovery
    page.locator(".onboarding .ack input").check()
    page.locator(".onboarding [data-next]").click()  # Review; do NOT apply
    expect(page.locator(".onboarding .review-out")).to_contain_text(
        "The system check did not succeed; VPN status is unknown.")
    assert unchanged_policy(page) and not errors, errors


def latest_response_wins(page, errors):
    page.locator(".onboarding [data-next]").click()
    expect(page.locator(".onboarding .ob-body")).to_contain_text("System check not done")
    page.locator(".onboarding [data-back]").click()
    page.wait_for_function("window.__obScans.pending.length===2")
    page.evaluate("data=>window.__obScans.resolve(1,data)",result("Newest VPN"))
    expect(page.locator(".onboarding .scan-out")).to_contain_text("Newest VPN")
    page.evaluate("data=>window.__obScans.resolve(0,data)",result("Old VPN"))
    page.wait_for_timeout(100)
    expect(page.locator(".onboarding .scan-out")).to_contain_text("Newest VPN")
    assert "Old VPN" not in page.locator(".onboarding .scan-out").inner_text()
    assert unchanged_policy(page) and not errors, errors


def actual_empty_and_malformed(page, errors):
    page.evaluate("data=>window.__obScans.resolve(0,data)", {"vpn":[]})
    expect(page.locator(".onboarding .scan-out")).to_contain_text("Could not read the system state.")
    page.locator(".onboarding [data-rescan]").click()
    page.wait_for_function("window.__obScans.pending.length===2")
    page.evaluate("data=>window.__obScans.resolve(1,data)",result())
    expect(page.locator(".onboarding .scan-summary")).to_contain_text("Check complete")
    assert_layout(page)
    page.locator(".onboarding [data-next]").click()
    expect(page.locator(".onboarding .ob-body")).to_contain_text("No known VPN client recognized")
    expect(page.locator(".onboarding .ob-body")).to_contain_text("does not prove there is no tunnel")
    assert unchanged_policy(page) and not errors, errors


def skip_ignores_pending_scan(page, errors):
    page.locator(".onboarding [data-skip]").click()
    page.locator(".dialog:not(.leaving) .dialog-actions .btn.solid").click()
    expect(page.locator(".onboarding")).to_have_count(0)
    page.evaluate("data=>window.__obScans.resolve(0,data)",result("Late VPN"))
    page.wait_for_timeout(100)
    assert unchanged_policy(page) and not errors, errors


def layout_state_flow(page, errors, lang):
    expect(page.locator(".onboarding [data-rescan]")).to_be_disabled()
    assert_layout(page)
    page.evaluate("window.__obScans.reject(0)")
    expect(page.locator(".onboarding .scan-summary")).to_have_attribute("data-scan-state","error")
    assert_layout(page)
    page.locator(".onboarding [data-rescan]").click()
    page.wait_for_function("window.__obScans.pending.length===2")
    page.evaluate("data=>window.__obScans.resolve(1,data)",result("Synthetic-"+"X"*80))
    expect(page.locator(".onboarding .scan-summary")).to_have_attribute("data-scan-state","success")
    assert_layout(page)
    page.locator(".onboarding [data-next]").click()
    assert_layout(page)
    assert unchanged_policy(page) and not errors, errors


if __name__ == "__main__":
    cases = (error_does_not_mean_empty, latest_response_wins, actual_empty_and_malformed, skip_ignores_pending_scan)
    failures = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=str(EDGE),headless=True,args=[
            "--no-first-run","--disable-background-networking","--disable-component-update",
            "--disable-sync","--disable-extensions"])
        try:
            for case in cases:
                context, page, errors = fresh(browser)
                try:
                    case(page, errors)
                    print("PASS",case.__name__)
                except Exception as error:
                    failures.append((case.__name__,str(error)))
                    print("FAIL",case.__name__,str(error))
                finally:
                    context.close()
            for width,height,lang,zoom in ((380,320,"ru",130),(420,640,"en",130),(1100,720,"ru",100)):
                name=f"layout {width}x{height} {lang} {zoom}"
                context,page,errors=fresh(browser,width,height,lang,zoom)
                try:
                    layout_state_flow(page,errors,lang)
                    print("PASS",name)
                except Exception as error:
                    failures.append((name,str(error)))
                    print("FAIL",name,str(error))
                finally:
                    context.close()
        finally:
            browser.close()
    assert not failures, failures