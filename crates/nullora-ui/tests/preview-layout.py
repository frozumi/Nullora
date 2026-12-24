"""Visual/geometry regression for the inert Nullora preview (no Tauri, WFP or VPN).
Requires Python Playwright and local Edge. All page requests intercepted from repo files.
Run: python tests/preview-layout.py from crates/nullora-ui.
Optional --output DIR saves synthetic screenshots and JSON results.
"""
import argparse
import json
import mimetypes
import os
from pathlib import Path
from urllib.parse import unquote, urlsplit
from playwright.sync_api import sync_playwright

DEFAULT_ROOT = Path(__file__).resolve().parents[3]
EDGE = Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Microsoft" / "Edge" / "Application" / "msedge.exe"
HOST = "https://nullora-layout.invalid"

def route_handler(repo):
    ui = repo / "crates" / "nullora-ui" / "ui"
    def route(request):
        url = urlsplit(request.request.url)
        if url.scheme != "https" or url.netloc != "nullora-layout.invalid" or request.request.method != "GET":
            request.abort()
            return
        relative = unquote(url.path).lstrip("/")
        base = repo / relative.split("/", 1)[0] if relative.startswith(("assets/", "docs/")) else ui
        tail = relative.split("/", 1)[1] if base != ui else relative
        target = (base / (tail or "index.html")).resolve()
        if not target.is_relative_to(base.resolve()) or not target.is_file():
            request.fulfill(status=404, body="")
            return
        mime = "text/javascript" if target.suffix == ".js" else mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        request.fulfill(status=200, content_type=mime, path=str(target))
    return route

def check(ok, reason, failures):
    if not ok:
        failures.append(reason)

def evaluate_layout(page):
    return page.evaluate("""() => {
      const area = document.querySelector('#page'), ar = area.getBoundingClientRect();
      const bounds = e => {const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]};
      const inside = (a,b) => a[0]>=b[0]-1 && a[1]>=b[1]-1 && a[2]<=b[2]+1 && a[3]<=b[3]+1;
      const textWithin = e => {
        const r=bounds(e), w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT); let n;
        while(n=w.nextNode()) {
          if(!n.nodeValue.trim()) continue;
          const range=document.createRange();range.selectNodeContents(n);
          for(const k of range.getClientRects())if(!inside([k.left,k.top,k.right,k.bottom],r))return false;
        }
        return true;
      };
      const visible = e => {const r=e.getBoundingClientRect(),s=getComputedStyle(e);return !e.closest('[hidden]')&&r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'};
      const hit = e => {const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2))};
      const app = bounds(document.querySelector('.app')), viewport=[0,0,innerWidth,innerHeight], pageBounds=bounds(area);
      const nav = [...document.querySelectorAll('.nav-item')].filter(visible).map(e=>({label:e.dataset.page,inBounds:inside(bounds(e),viewport)}));
      const titleChip = document.querySelector('.test-mode');
      const caption = [...document.querySelectorAll('.caption button')].filter(visible).map(e=>inside(bounds(e),viewport));
      const home = area.querySelector('.home-dock'), story = area.querySelector('.story');
      const buttons = home ? [...home.querySelectorAll('button')].filter(visible).map(e=>({class:e.className,label:e.innerText,inside:inside(bounds(e),pageBounds),hit:hit(e),textInside:textWithin(e)})) : [];
      const settings = area.querySelector('.set-scroll');
      const settingsHead = area.querySelector('.settings .page-head');
      const settingsNav = area.querySelector('.set-nav');
      const compactNav = area.querySelector('.set-compact-nav');
      const compactNavActive = Boolean(compactNav && visible(compactNav));
      return {page:area.dataset.page,viewport,appFits:inside(app,viewport),pageWidthOverflow:area.scrollWidth-area.clientWidth,
        pageHeightOverflow:area.scrollHeight-area.clientHeight,nav,captionFits:caption.every(Boolean),
        testChipFits:!titleChip||!visible(titleChip)||inside(bounds(titleChip),bounds(document.querySelector('.titlebar')))&&textWithin(titleChip),
        storyOverlapsDock: Boolean(home&&story&&story.getBoundingClientRect().bottom>home.getBoundingClientRect().top+1),
        buttons,settings:settings?{scrollHeight:settings.getBoundingClientRect().height,navHeight:(compactNavActive?compactNav:settingsNav).getBoundingClientRect().height,navBelowHeader:compactNavActive?inside(bounds(compactNav),bounds(settingsHead))&&hit(compactNav)&&compactNav.options.length>1:settingsNav.getBoundingClientRect().top>=settingsHead.getBoundingClientRect().bottom-1,headerFits:inside(bounds(settingsHead),pageBounds)}:null};
    }""")

def modal_metrics(page):
    return page.evaluate("""() => {
      const bounds=e=>{let b=e.getBoundingClientRect();return [b.left,b.top,b.right,b.bottom]};
      const e=document.querySelector('.dialog:not(.leaving)'), actions=e.querySelector('.dialog-actions'), body=e.querySelector('.dialog-body');
      const btn=[...actions.querySelectorAll('button')].map(b=>{let p=b.getBoundingClientRect();return {bounds:bounds(b),label:b.innerText,hit:b.contains(document.elementFromPoint((p.left+p.right)/2,(p.top+p.bottom)/2))}});
      return {dialog:bounds(e),actions:bounds(actions),viewport:[innerWidth,innerHeight],bodyHeight:body.clientHeight,bodyScroll:body.scrollHeight,actionsHeight:actions.clientHeight,actionsScroll:actions.scrollHeight,buttons:btn};
    }""")

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--root",type=Path,default=DEFAULT_ROOT)
    parser.add_argument("--output",type=Path)
    parser.add_argument("--report-only",action="store_true")
    a=parser.parse_args()
    failures=[]; records=[]
    if a.output: a.output.mkdir(parents=True,exist_ok=True)
    cases=[
        ("normal",1100,720,"en",100,"OK","dark"),
        ("large",1360,860,"ru",130,"OK","light"),
        ("compact",420,640,"ru",130,"OK","dark"),
        ("mini",420,330,"ru",130,"DOWN","dark"),
        ("compact",380,320,"en",130,"LOCKDOWN","light"),
        ("compact",380,320,"ru",100,"DOWN","dark"),
        ("normal",1100,720,"en",130,"BREACH","dark"),
        ("mini",420,330,"en",100,"LOCKDOWN","dark"),
        ("normal",860,600,"en",130,"OK","light"),
        ("compact",420,640,"ru",130,"BREACH","dark"),
        ("compact",380,320,"ru",130,"PAUSED","light"),
        ("compact",380,320,"ru",130,"SETUP","dark"),
        ("compact",380,320,"ru",130,"BREACH","dark"),
        ("mini",420,330,"ru",130,"CHECKING","dark"),
    ]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=str(EDGE),headless=True,args=["--no-first-run","--disable-background-networking","--disable-component-update","--disable-sync","--disable-extensions"])
        try:
            for i,(size,w,h,lang,zoom,state,theme) in enumerate(cases):
                name=f"{i:02}-{size}-{w}x{h}-{lang}-{zoom}-{state}"
                context=browser.new_context(viewport={"width":w,"height":h},color_scheme=theme,reduced_motion="reduce",service_workers="block")
                context.route("**/*",route_handler(a.root.resolve()))
                prefs={"lang":lang,"theme":theme,"size":size,"level":"dev","onboarded":True,"fxMode":"static","zoom":zoom}
                context.add_init_script("Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false}); localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(prefs))+");")
                page=context.new_page();errs=[]; page.on("pageerror",lambda e: errs.append(str(e)))
                try:
                    page.goto(HOST+"/?state="+state+"&dry=1")
                    page.wait_for_function("document.documentElement.dataset.preview==='true' && !!window.__nullora?.store.policy && !window.__TAURI__")
                    page.evaluate("document.fonts.ready")
                    page.evaluate("""async() => {let {store,emit}=await import('/js/store.js'); for(let i=0;i<18;i++) store.policy.bubbles.push({id:'m'+i,name:'Synthetic-'+('X'.repeat(60))+i,enabled:true,preset:'custom',apps:[{name:'Mock application '+i,path:'C:/Mock/'+('P'.repeat(85))+'/app.exe'}]});emit('policy');}""")
                    page.wait_for_timeout(120)
                    pages=["home"] if size=="mini" or state not in ("OK","LOCKDOWN","DOWN") else ["home","bubbles","check","history","help","settings","safety","about"]
                    for p in pages:
                        if p!="home": page.evaluate("(p)=>import('/js/main.js').then(m=>m.go(p))",p)
                        page.wait_for_function("(p)=>document.getElementById('page').dataset.page===p",arg=p)
                        page.wait_for_timeout(80)
                        m=evaluate_layout(page);records.append({"case":name,"page":p,"metrics":m})
                        check(m["appFits"] and m["captionFits"] and m["testChipFits"],name+" / "+p+": window controls or test label clipped",failures)
                        check(m["pageWidthOverflow"]<=1,name+" / "+p+": horizontal overflow",failures)
                        if size!="mini":
                            check(any(x["label"]=="history" and x["inBounds"] for x in m["nav"]),name+" / "+p+": History navigation not visible in dev mode",failures)
                        if p=="home":
                            check(m["pageHeightOverflow"]<=1 and not m["storyOverlapsDock"],name+": Home content clipped or overlapping dock",failures)
                            for b in m["buttons"]:
                                check(b["inside"] and b["hit"] and b["textInside"],name+": Home action unusable: "+b["class"],failures)
                            check(any("home-whole" in b["class"] for b in m["buttons"]) and any("home-recovery" in b["class"] for b in m["buttons"]),name+": missing critical Home shortcut",failures)
                            if a.output: page.screenshot(path=str(a.output/(name+"-home.png")))
                            if size in ("mini","compact") and state in ("DOWN","LOCKDOWN","OK"):
                                page.locator(".home-recovery").click()
                                page.locator(".dialog:not(.leaving)").wait_for()
                                page.wait_for_timeout(120)
                                mm=modal_metrics(page); records.append({"case":name,"page":"emergency-dialog","metrics":mm})
                                check(mm["dialog"][0]>=-1 and mm["dialog"][1]>=-1 and mm["dialog"][2]<=w+1 and mm["dialog"][3]<=h+1,name+": recovery dialog outside window",failures)
                                check(mm["bodyHeight"]>0 and mm["actionsScroll"]<=mm["actionsHeight"]+1,name+": recovery footer scroll/clipping",failures)
                                for b in mm["buttons"]:
                                    check(b["bounds"][0]>=-1 and b["bounds"][1]>=-1 and b["bounds"][2]<=w+1 and b["bounds"][3]<=h+1 and b["hit"],name+": confirmation control unreachable: "+b["label"],failures)
                                if a.output: page.screenshot(path=str(a.output/(name+"-emergency.png")))
                                # Do not activate recovery; dismiss inert preview only.
                                page.keyboard.press("Escape")
                                page.wait_for_timeout(120)
                        if p=="settings":
                            s=m["settings"]
                            check(s["scrollHeight"]>=24 and s["navHeight"]>=24 and s["navBelowHeader"] and s["headerFits"],name+": settings header/menu/body collision",failures)
                            if a.output: page.screenshot(path=str(a.output/(name+"-settings.png")))
                    check(not errs,name+": page errors: "+str(errs),failures)
                except Exception as e:
                    failures.append(name+": "+str(e))
                finally:
                    context.close()
                print(name,"done",flush=True)
            extra = [
                (380,320,"compact","ru","dark",True),
                (420,640,"compact","ru","light",True),
                (1100,720,"normal","en","dark",True),
                (420,330,"mini","ru","dark",False),
                (380,320,"compact","en","dark",False),
                (420,640,"compact","ru","light",False),
            ]
            for w,h,size,lang,theme,first in extra:
                name=f"{'onboarding' if first else 'whole-pc'}-{size}-{w}x{h}-{lang}-130"
                context=browser.new_context(viewport={"width":w,"height":h},color_scheme=theme,reduced_motion="reduce",service_workers="block")
                context.route("**/*",route_handler(a.root.resolve()))
                prefs={"lang":lang,"theme":theme,"size":size,"level":"dev","onboarded":not first,"fxMode":"static","zoom":130}
                context.add_init_script("Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false}); localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(prefs))+");")
                page=context.new_page();errs=[]; page.on("pageerror",lambda e: errs.append(str(e)))
                try:
                    page.goto(HOST+"/?state="+("SETUP" if first else "OK")+"&dry=1")
                    page.wait_for_function("document.documentElement.dataset.preview==='true' && !window.__TAURI__")
                    if first:
                        page.locator(".onboarding").wait_for()
                        for step in ("welcome","language"):
                            if step=="language": page.locator(".onboarding [data-start]").click()
                            page.wait_for_timeout(140)
                            m=page.evaluate("""() => {
                                const e=document.querySelector('.onboarding'),body=e.querySelector('.ob-body'),nav=e.querySelector('.ob-nav');
                                const bounds=x=>{let b=x.getBoundingClientRect();return [b.left,b.top,b.right,b.bottom]};
                                return {widthExcess:e.scrollWidth-e.clientWidth,bodyHeight:body.clientHeight,buttons:[...nav.querySelectorAll('button')].map(b=>({label:b.innerText,bounds:bounds(b)}))};
                            }""")
                            records.append({"case":name,"page":step,"metrics":m})
                            check(m["widthExcess"]<=1 and m["bodyHeight"]>0,name+" "+step+": onboarding content inaccessible",failures)
                            check(len(m["buttons"])>=2,name+" "+step+": onboarding buttons missing",failures)
                            for b in m["buttons"]:
                                x,y,rr,bb=b["bounds"]
                                check(x>=-1 and y>=-1 and rr<=w+1 and bb<=h+1,name+" "+step+": onboarding button off-window: "+b["label"],failures)
                            if a.output: page.screenshot(path=str(a.output/(name+"-"+step+".png")))
                    else:
                        page.locator(".home-whole").click()
                        page.locator(".dialog:not(.leaving)").wait_for()
                        page.wait_for_timeout(140)
                        mm=modal_metrics(page);records.append({"case":name,"page":"whole-pc-dialog","metrics":mm})
                        check(mm["dialog"][0]>=-1 and mm["dialog"][1]>=-1 and mm["dialog"][2]<=w+1 and mm["dialog"][3]<=h+1,name+": Whole PC dialog outside window",failures)
                        check(mm["bodyHeight"]>0 and mm["actionsScroll"]<=mm["actionsHeight"]+1,name+": Whole PC footer scroll/clipping",failures)
                        for b in mm["buttons"]:
                            x,y,rr,bb=b["bounds"]
                            check(x>=-1 and y>=-1 and rr<=w+1 and bb<=h+1,name+": Whole PC action off-window: "+b["label"],failures)
                        if a.output: page.screenshot(path=str(a.output/(name+"-modal.png")))
                        page.keyboard.press("Escape")  # no policy change
                    check(not errs,name+": page errors: "+str(errs),failures)
                except Exception as e:
                    failures.append(name+": "+str(e))
                finally:
                    context.close()
                print(name,"done",flush=True)
        finally:
            browser.close()
    if a.output: (a.output/"layout-results.json").write_text(json.dumps({"records":records,"failures":failures},ensure_ascii=False,indent=2),encoding="utf-8")
    print(f"{len(cases)+len(extra)} preview scenarios; {len(records)} layout captures; {len(failures)} failures")
    for failure in failures: print("FAIL:",failure)
    return 1 if failures and not a.report_only else 0
if __name__=="__main__":
    raise SystemExit(main())