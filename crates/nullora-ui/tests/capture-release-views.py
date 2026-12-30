"""Capture the two release-guide views and true mini window from an isolated fixture.

This renders the shipped HTML/JS/CSS through synthetic IPC. No desktop profile,
native executable, actual protection state or network connection is involved.
"""
from pathlib import Path
import argparse
import runpy

F = runpy.run_path(str(Path(__file__).with_name("preview-control-center-acceptance.py")))

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    views = [
        ("glass-home-ru", "home", "ru", "light", (1100,720), 100, "normal"),
        ("glass-settings-en", "settings", "en", "dark", (1100,720), 100, "normal"),
        ("glass-mini-ru", "home", "ru", "dark", (420,330), 130, "mini"),
    ]
    with F["sync_playwright"]() as pw:
        browser = pw.chromium.launch(executable_path=str(F["EDGE"]), headless=True,
            args=["--disable-background-networking","--disable-gpu"])
        try:
            for name,route,lang,theme,size,zoom,preset in views:
                context, page, errors, external = F["fresh"](browser, lang=lang, theme=theme,
                    size=size, zoom=zoom, extra={"lookStyle":"glass","size":preset})
                try:
                    if route != "home":
                        F["navigate"](page,route)
                    F["expect"](page.locator("#page")).to_have_attribute("data-page",route)
                    F["expect"](page.locator("html")).to_have_attribute("data-window",preset)
                    page.evaluate("() => document.fonts.ready")
                    page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
                    assert not errors and not external,(name,errors,external)
                    F["no_mutation"](page); F["no_private"](page)
                    # Keep actual product pixels, not screenshot markup or sample UI.
                    page.screenshot(path=str(args.output / (name+".png")), animations="disabled")
                    print("Captured synthetic", name, size, flush=True)
                finally:
                    context.close()
        finally:
            browser.close()

if __name__ == "__main__":
    main()
