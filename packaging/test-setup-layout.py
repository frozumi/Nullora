"""Offline responsive setup check. All page resources are served from reviewed files.

Requires installed Python Playwright and local Edge. This is a mock browser UI,
not the Tauri installer: no app launch, elevation, service, WFP or VPN changes.
Run from the repository root: python -B packaging/test-setup-layout.py
"""
import mimetypes
import os
from pathlib import Path
from urllib.parse import urlsplit, unquote
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
SETUP = ROOT / "crates/nullora-setup/ui"
SHARED = ROOT / "crates/nullora-ui/ui"
EDGE = Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe"
# The allowlist mirrors the assets used by nullora-setup/build.rs.
FILES = {
    name: SETUP / name for name in ("index.html", "setup.css", "setup.js")
}
FILES.update({folder + "/" + name: SHARED / folder / name for folder, names in (
    ("css", ("base.css", "controls.css", "fx.css", "motion.css", "reader.css")),
    ("js", ("fx.js", "markdown.js", "motion.js", "motion-policy.js", "stage-states.js", "stage.js", "symbol.js")),
    ("fonts", ("InterVariable.woff2", "Inter-OFL.txt")),
) for name in names})
FILES.update({"legal/" + name: ROOT / name for name in ("LICENSE", "PRIVACY.md")})
for name in ("nullora-mark-paper.svg", "nullora-mark-ink.svg"):
    key = "assets/brand/mark/" + name
    FILES[key] = ROOT / key

MOCK = r"""
Object.defineProperty(window, '__TAURI__', {value: {
    core: {
        Channel: class {constructor(fn) {this.notify = fn;}},
        async invoke(command, args) {
            if (command === 'setup_info') return {
                mode: 'install', version: '2.0.0-beta.1', russian: false,
                path: 'C:/Fixture/Very Long Company Name/Applications/Nullora',
                installed: true, installed_version: '1.4.1',
                desktop_link: true, startup: false, package_valid: true, webview2: true,
            };
            if (command === 'run_setup') {
                if (!args.options.accepted) throw 'consent';
                args.onStarted.notify();
                return new Promise(resolve => { window.completeSetup = () => resolve({startup_saved:false}); });
            }
            if (command === 'close_setup' || command === 'open_installed') return;
            throw new Error('Unexpected mocked command: ' + command);
        },
    }
}, writable: false});
"""


def fixture_route(route):
    address = urlsplit(route.request.url)
    if address.scheme != "https" or address.netloc != "setup-fixture.test":
        route.abort()
        return
    key = unquote(address.path).lstrip("/") or "index.html"
    file = FILES.get(key)
    if not file or not file.is_file():
        route.fulfill(status=404, body="")
        return
    mime = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
    if key.endswith(".js"):
        mime = "text/javascript"
    route.fulfill(status=200, content_type=mime, path=str(file))


def layout(page, name):
    """Check that the header is at the accessible start and the footer stays onscreen."""
    page.locator(".content").evaluate("(node) => { node.scrollTop = 0 }")
    metrics = page.evaluate("""
    () => {
      const cc = document.querySelector('.content');
      const c = cc.getBoundingClientRect(), h = document.querySelector('#heading').getBoundingClientRect();
      let buttons = Array.from(document.querySelectorAll('footer button')).filter(b => !b.hidden)
          .map(b => ({id: b.id, r: b.getBoundingClientRect().toJSON()}));
      const texts = Array.from(cc.children).filter(e => !e.hidden).map(e => e.id || e.tagName);
      return {content: c.toJSON(), heading: h.toJSON(), buttons, scrollHeight: cc.scrollHeight,
        clientHeight: cc.clientHeight, width: innerWidth, height: innerHeight, texts};
    }
    """)
    assert metrics["clientHeight"] >= 40, (name, metrics)
    assert metrics["heading"]["top"] >= metrics["content"]["top"]-1, (name, "inaccessible heading at scroll start", metrics)
    for button in metrics["buttons"]:
        r = button["r"]
        assert r["left"] >= -1 and r["right"] <= metrics["width"]+1, (name, button)
        assert r["top"] >= 0 and r["bottom"] <= metrics["height"]+1, (name, button)
    print(f"  {name:<8s} heading/footer reachable; scroll {metrics['scrollHeight']}/{metrics['clientHeight']}")


def run(browser, width, height, language):
    context = browser.new_context(viewport={"width": width, "height": height},
                                  reduced_motion="reduce", service_workers="block")
    context.route("**/*", fixture_route)
    context.add_init_script(MOCK)
    page = context.new_page()
    errors = []
    failed = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("response", lambda r: failed.append(r.url) if r.status >= 400 else None)
    print(f"Setup fixture {width}x{height}, {language}")
    try:
        page.goto("https://setup-fixture.test/")
        expect(page.locator("#action")).to_be_enabled()
        page.locator("#language").select_option(language)
        layout(page, "Welcome")
        page.locator("#action").click()
        expect(page.locator("#accepted")).to_be_visible()
        expect(page.locator("#action")).to_be_disabled()
        layout(page, "License")
        page.locator('[data-document="license"]').click()
        expect(page.locator("#document-dialog")).to_be_visible()
        expect(page.locator("#document-content")).to_contain_text("GNU GENERAL PUBLIC LICENSE", ignore_case=True)
        dialog = page.locator("#document-dialog").bounding_box()
        assert dialog["x"] >= 0 and dialog["y"] >= 0
        assert dialog["x"] + dialog["width"] <= width+1
        assert dialog["y"] + dialog["height"] <= height+1
        page.locator("#document-close").click()
        page.locator("#accepted").check()
        page.locator("#action").click()
        expect(page.locator("#choice")).to_be_visible()
        layout(page, "Options")
        page.locator("#setup-motion").select_option("minimal")
        page.locator("#startup").check()
        page.locator("#action").click()
        expect(page.locator("#version-summary")).to_contain_text("2.0.0-beta.1")
        layout(page, "Review")
        page.locator("#action").click()
        expect(page.locator("#working")).to_be_visible()
        expect(page.locator("#action")).to_be_hidden()
        expect(page.locator("#cancel")).to_be_disabled()
        layout(page, "Working")
        page.evaluate("window.completeSetup()")
        expect(page.locator("#startup-warning")).to_be_visible()
        expect(page.locator("#cancel")).to_be_enabled()
        layout(page, "Done")
        assert not errors, errors
        assert not failed, failed
    finally:
        context.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=str(EDGE), headless=True, args=[
            "--disable-background-networking", "--disable-component-update", "--disable-sync",
            "--disable-default-apps", "--no-first-run", "--disable-extensions",
        ])
        try:
            for w, h in ((480, 400), (780, 540), (1080, 720)):
                for lang in ("en", "ru"):
                    run(browser, w, h, lang)
        finally:
            browser.close()
    print("All 6 responsive installer mock paths PASS")