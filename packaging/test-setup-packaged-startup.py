"""Independent setup launch regression using actual generated frontendDist.
No executable, Tauri/native bridge, install, service, network or OS changes.
Run after building Nullora Setup:
  python -B packaging/test-setup-packaged-startup.py
Optional --old-source PATH reconstructs the old build.rs frontend assets in-memory
and proves its specific missing dependency blank-screen bug without touching it.
"""
import argparse
import json
import mimetypes
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit, unquote
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
DIST=ROOT/"crates/nullora-setup/dist"
EDGE=Path(os.environ.get("ProgramFiles(x86)",r"C:\Program Files (x86)"))/"Microsoft/Edge/Application/msedge.exe"
CONFIG=ROOT/"crates/nullora-setup/tauri.conf.json"
CSP=json.loads(CONFIG.read_text(encoding="utf-8-sig"))["app"]["security"]["csp"]
VERSION=json.loads(CONFIG.read_text(encoding="utf-8-sig"))["version"]+"-beta.1"
if hasattr(sys.stdout,"reconfigure"):sys.stdout.reconfigure(errors="backslashreplace")
ORIGIN="https://setup-fixture.test/"
MOCK=r"""
Object.defineProperty(window,'__TAURI__',{value:{
  core:{
    Channel:class{constructor(fn){this.notify=fn;}},
    async invoke(command,args){
      window.setupCalls.push(command);
      if(command==='setup_info'){
        if(window.fixture.delay)await new Promise(r=>setTimeout(r,window.fixture.delay));
        if(window.fixture.reject)throw 'layout';
        return {mode:'install',version:window.fixture.version,russian:false,
          path:'C:/Synthetic Fixture/Nullora',installed:true,installed_version:'1.13.0',
          desktop_link:true,startup:false,package_valid:true,webview2:true};
      }
      if(command==='close_setup')return;
      window.setupForbidden.push(command);
      throw new Error('Forbidden mock command');
    }
  }
},writable:false});
window.setupCalls=[];window.setupForbidden=[];
"""

def exact_dist(dist):
    if not dist.is_dir():raise SystemExit("Generated setup frontendDist missing; build Nullora Setup first.")
    root=dist.resolve()
    files={}
    for candidate in root.rglob("*"):
        if candidate.is_file():
            assert candidate.resolve().is_relative_to(root), candidate.name
            files[candidate.relative_to(root).as_posix()]=candidate
    assert "index.html" in files and "setup.js" in files
    return files

def old_graph(repo):
    # Reconstruct the exact legacy asset allowlist from the old build.rs.
    # No static test-maintained copy list: verify the source itself.
    setup=repo/"crates/nullora-setup"
    spec=(setup/"build.rs").read_text(encoding="utf-8-sig")
    out={}
    blocks=re.findall(r'for file in \[(.*?)\] \{\s*copy\(',spec,re.S)
    groups=[re.findall(r'"([^"]+)"',b) for b in blocks]
    assert len(groups)==6,groups
    setup_names,css,js,legal,fonts,brand=groups
    assert "fx.js" in js and "motion-policy.js" not in js
    for name in setup_names:out[name]=setup/"ui"/name
    for folder,names in (("css",css),("js",js),("fonts",fonts)):
        for name in names:out[f"{folder}/{name}"]=repo/"crates/nullora-ui/ui"/folder/name
    for name in legal:out[f"legal/{name}"]=repo/name
    for name in brand:out[f"assets/brand/mark/{name}"]=repo/"assets/brand/mark"/name
    assert all(f.is_file() for f in out.values())
    return out

def fresh(browser,files,*,size=(780,540),lang="en",theme="system",reduced=False,delay=0,reject=False):
    c=browser.new_context(viewport={"width":size[0],"height":size[1]},
                          reduced_motion="reduce" if reduced else "no-preference",
                          service_workers="block")
    missing=[];external=[];errors=[]
    def route(r):
        u=urlsplit(r.request.url)
        if u.scheme!="https" or u.netloc!="setup-fixture.test":
            external.append(u.netloc);return r.abort()
        key=unquote(u.path).lstrip("/") or "index.html"
        target=files.get(key)
        if not target:
            missing.append(key);return r.fulfill(status=404,body="")
        mime="text/javascript" if key.endswith(".js") else mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        headers={"Content-Security-Policy":CSP} if key=="index.html" else {}
        r.fulfill(status=200,content_type=mime,path=str(target),headers=headers)
    c.route("**/*",route)
    c.add_init_script("window.fixture="+json.dumps({"version":VERSION,"delay":delay,"reject":reject})+";"+MOCK)
    p=c.new_page();p.on("pageerror",lambda e:errors.append(str(e)))
    p.goto(ORIGIN)
    p.set_default_timeout(4500)
    return c,p,missing,external,errors

def old_red(browser,files):
    c,p,missing,external,errors=fresh(browser,files)
    try:
        p.wait_for_function("document.readyState==='complete'")
        p.wait_for_timeout(350)
        assert not p.locator("#heading").inner_text().strip()
        assert not p.locator("#description").inner_text().strip()
        assert not p.locator("#action").inner_text().strip()
        assert not p.locator("#action").is_enabled()
        assert missing==["js/motion-policy.js"],missing
        assert p.locator("#language").is_visible() and p.locator("#setup-theme").is_visible()
        assert p.evaluate("window.setupCalls")==[] and not external,(missing,external,errors)
        print("RED old bundle: absent motion-policy.js -> blank title and disabled unlabeled Next; native setup_info never called.",flush=True)
    finally:c.close()

def startup(browser,files,name,**opts):
    lang=opts.pop("lang","en");theme=opts.pop("theme","system")
    c,p,missing,external,errors=fresh(browser,files,**opts)
    try:
        expect(p.locator("#heading")).not_to_have_text("")
        expect(p.locator("#description")).not_to_have_text("")
        if opts.get("delay"):
            expect(p.locator("#action")).to_be_disabled()
        if opts.get("reject"):
            expect(p.locator("#error")).to_be_visible()
            expect(p.locator("#error")).not_to_have_text("")
            expect(p.locator("#action")).to_be_disabled()
            expect(p.locator("#cancel")).to_be_enabled()
        else:
            expect(p.locator("#action")).to_be_enabled()
            p.locator("#setup-theme").select_option(theme)
            p.locator("#language").select_option(lang)
            expected="Update Nullora" if lang=="en" else "Обновление Nullora"
            expect(p.locator("#heading")).to_have_text(expected)
            expect(p.locator("#description")).not_to_have_text("")
            expect(p.locator("#action")).not_to_have_text("")
            p.locator("#action").click()
            expect(p.locator("#accepted")).to_be_visible()
            expect(p.locator("#action")).to_be_disabled()
            p.locator("#accepted").check()
            expect(p.locator("#action")).to_be_enabled()
            p.locator("#action").click()
            expect(p.locator("#startup")).to_be_visible()
            p.locator("#action").click()
            expect(p.locator("#version-summary")).to_contain_text(VERSION)
            expect(p.locator("#action")).to_be_enabled()
            # Stop BEFORE the final review submit; no simulated install needed.
        assert not missing and not external and not errors,(missing,external,errors)
        assert p.evaluate("window.setupCalls")==["setup_info"]
        assert p.evaluate("window.setupForbidden")==[]
        print("PASS",name,"titles, buttons, local bridge and exact bundled resources",flush=True)
    finally:c.close()

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--dist",type=Path,default=DIST)
    parser.add_argument("--old-source",type=Path)
    parser.add_argument("--red-only",action="store_true")
    args=parser.parse_args()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(EDGE),
            args=["--disable-background-networking","--disable-component-update","--disable-sync","--no-first-run"])
        try:
            if args.old_source:old_red(browser,old_graph(args.old_source))
            if args.red_only:return
            files=exact_dist(args.dist)
            startup(browser,files,"standard EN/dark",lang="en",theme="dark")
            startup(browser,files,"standard RU/light",lang="ru",theme="light")
            startup(browser,files,"compact RU/reduced",size=(480,400),lang="ru",theme="dark",reduced=True)
            startup(browser,files,"delayed IPC",delay=1400)
            startup(browser,files,"rejected IPC",reject=True)
            print("5/5 actual bundled asset startup cases; no real installation.",flush=True)
        finally:browser.close()

if __name__=="__main__":main()
