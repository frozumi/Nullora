"""Actual Home review and per-row receipts, with an inert mock native boundary.
No processes, installed apps, networking, service, registry or Windows settings are touched.
"""
import json
import runpy
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
H=runpy.run_path(str(Path(__file__).with_name("preview-functional.py")))

def route(req):
    u=urlsplit(req.request.url)
    if u.netloc=="nullora.test" and u.path=="/js/api.js":
        text=(H["UI"]/"js/api.js").read_text(encoding="utf-8")
        needle="if (!T) throw new Error('outage:unavailable');"
        assert text.count(needle)==1
        text=text.replace(needle,"if(!T){ window.testSubmissions.push(structuredClone(entries)); if(window.rejectReply)throw Error('offline'); return structuredClone(window.fixtureReceipt); }")
        req.fulfill(status=200,content_type="text/javascript",body=text)
    else:H["route_request"](req)

def run(browser,lang):
    c=browser.new_context(viewport={"width":560,"height":590},service_workers="block")
    try:
        c.route("**/*",route)
        prefs={**H["PREFS"],"lang":lang}
        c.add_init_script("Object.defineProperty(window,'__TAURI__',{value:undefined});window.testSubmissions=[];localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(prefs))+");")
        page=c.new_page(); errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
        page.goto("https://nullora.test/")
        page.wait_for_function("window.__nullora?.store.policy && window.__mock && !window.__TAURI__")
        page.evaluate("""async()=>{
          const s=window.__mock;
          Object.assign(s,{state:'OK',dryRun:false,mode:'bubble',lastFailure:null,canary:null,checksEnabled:true,busy:null,
            recoveryScope:'1',lastCheck:{ok:true,viaTunnel:true,agoS:1},tunnel:{alias:'test'},
            rules:{set:'normal',verified:true,filters:2,coveredApps:{claude:['Claude.exe']},reservedApps:{claude:[],discord:[]}},
            outageApps:[{name:'Twin',path:'C:/Fixture/One/App.exe',revision:'r1',canReopen:true},
                        {name:'Twin',path:'C:/Fixture/Two/App.exe',revision:'r2',canReopen:true}]});
          window.fixtureReceipt={results:[{outcome:'alreadyRunning',acknowledged:false}]};
          const m=await import('./js/main.js');m.go('home',{outage:true});
        }""")
        modal=page.get_by_role("dialog").last
        expect(modal.locator("input[type=checkbox]")).to_have_count(2)
        expect(modal).to_contain_text("C:/Fixture/One/App.exe")
        second=modal.locator("input[type=checkbox]").nth(1);second.check()
        # Mutable fixture changes while review is open must not replace the original identity.
        page.evaluate("window.__mock.recoveryScope='2';window.__mock.outageApps[1].revision='r3'")
        modal.get_by_role("button",name="Open selected" if lang=="en" else "Открыть выбранные",exact=True).click()
        expect(modal).to_contain_text("Already running" if lang=="en" else "Уже работала")
        expect(modal).to_contain_text("did not confirm" if lang=="en" else "не подтвердила")
        expect(modal).not_to_contain_text("C:/Fixture/One")
        assert page.evaluate("window.testSubmissions")==[[{"path":"C:/Fixture/Two/App.exe","revision":"r2","scope":"1"}]]
        assert not errors,errors
        print("PASS",lang,"duplicate display names, frozen scope/revision, selection only, unconfirmed ACK, honest receipt",flush=True)
    finally:c.close()

if __name__=="__main__":
    with sync_playwright() as pw:
        b=pw.chromium.launch(headless=True,executable_path=str(H["EDGE"]),args=["--no-first-run","--disable-background-networking","--disable-component-update"])
        try:
            for lang in ("en","ru"):run(b,lang)
        finally:b.close()
