"""Offline geometry/visual regression for the Nullora 1.5 update centre.
Uses the actual app's inert preview update implementation with synthetic replies.
No Tauri/native app, GitHub request, updater install, network/VPN policy, or real profiles.
Run: python tests/preview-update-layout.py [--output DIRECTORY] from crates/nullora-ui.
"""
import argparse
import json
import runpy
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

helpers = runpy.run_path(str(Path(__file__).with_name("preview-layout.py")))
ROOT = helpers["DEFAULT_ROOT"]
EDGE = helpers["EDGE"]
HOST = helpers["HOST"]
route_handler = helpers["route_handler"]
CHECK = '[data-about="check-updates"]'
OPEN = '[data-about="open-release"]'
CENTER = ".update-center"
NOW = 1798128000000
REPO = "frozumi/Nullora"
LONG_NOTES = chr(10).join([
    "Synthetic release notes — no external source.",
    "Исправления интерфейса и поведения. This entire fixture is plain text.",
    "",
    "<b>fixture</b> <img src='https://invalid.example/should-never-fetch'>",
    "ПроверкаДлиннойСтроки" * 22,
    *(f"{i}. A long but harmless synthetic change note; строка {i}." for i in range(1,28)),
    "END_OF_SYNTHETIC_RELEASE_NOTES",
])
def reply(status):
    data={"status":status,"currentVersion":"2.0.0" if status=="current" else "2.0.0-beta.1","repository":REPO,"checkedAt":NOW}
    if status in ("available","current","ahead"):
        version={"available":"1234567890.1234567890.1234567890","current":"2.0.0","ahead":"1.13.1"}[status]
        tag="v"+version
        data.update(tag=tag,latestVersion=version,name="Synthetic release " + ("ОченьДлинноеНазвание"*12 if status=="available" else version),
                    publishedAt="2026-12-24T12:00:00Z",notes=LONG_NOTES if status=="available" else "Ordinary notes",
                    notesTruncated=status=="available",releaseUrl=f"https://github.com/{REPO}/releases/tag/{tag}")
    return data

def metric(page):
    return page.locator(CENTER).evaluate("""e => {
      const area=document.querySelector('#page'), ar=area.getBoundingClientRect(), er=e.getBoundingClientRect();
      const bounds=x=>{let b=x.getBoundingClientRect();return [b.left,b.top,b.right,b.bottom]};
      const insideX=(r,a)=>r[0]>=a[0]-1&&r[2]<=a[2]+1;
      const visible=x=>{let b=x.getBoundingClientRect(),s=getComputedStyle(x);return b.width>0&&b.height>0&&s.display!=='none'&&s.visibility!=='hidden'&&!x.closest('[hidden]')};
      const textInside=x=>{
        const r=bounds(x), w=document.createTreeWalker(x,NodeFilter.SHOW_TEXT);let n;
        while(n=w.nextNode()) {
          if(!n.nodeValue.trim())continue;const range=document.createRange();range.selectNodeContents(n);
          for(const k of range.getClientRects())if(k.left<r[0]-1||k.right>r[2]+1||k.top<r[1]-1||k.bottom>r[3]+1)return false;
        }
        return true;
      };
      const controls=[...e.querySelectorAll('button,summary,a, .update-badge,dd,.update-checked,.update-release-name,.update-published,.update-notes-copy')].filter(visible);
      const role=e.querySelector('[role=status]'),notes=e.querySelector('.update-notes-copy'),details=e.querySelector('details.update-notes');
      return {state:e.dataset.updateState,viewport:[innerWidth,innerHeight],section:bounds(e),page:bounds(area),
        horizontalOverflow:area.scrollWidth-area.clientWidth,sectionInside:insideX(bounds(e),bounds(area)),
        controls:controls.map(x=>({id:x.dataset.about||x.className||x.tagName,bounds:bounds(x),within:insideX(bounds(x),bounds(e)),textWithin:textInside(x),horizontalExcess:x.clientWidth>0?x.scrollWidth-x.clientWidth:0})),
        status:role?.innerText||'',checkDisabled:e.querySelector('[data-about=check-updates]')?.disabled,openVisible:visible(e.querySelector('[data-about=open-release]')),
        notes:notes?{length:notes.textContent.length,open:!!details?.open,interactive:notes.querySelectorAll('a,img,script,iframe,b,button').length,scrollExcess:notes.scrollWidth-notes.clientWidth,selectable:getComputedStyle(notes).userSelect}:null};
    }""")

def assert_layout(m,key,failures):
    if not m["sectionInside"] or m["horizontalOverflow"]>1:
        failures.append(f"{key}: update section causes horizontal overflow")
    if not m["status"].strip():
        failures.append(f"{key}: update status empty")
    for x in m["controls"]:
        if not x["within"] or not x["textWithin"] or x["horizontalExcess"]>2:
            failures.append(f"{key}: clipped/overflow control {x['id']} ({x['horizontalExcess']})")

def run():
    ap=argparse.ArgumentParser()
    ap.add_argument("--root",type=Path,default=ROOT)
    ap.add_argument("--output",type=Path)
    a=ap.parse_args()
    if a.output: a.output.mkdir(parents=True,exist_ok=True)
    records=[];failures=[]
    cases=[
        (380,320,"compact","ru","dark",130),
        (420,640,"compact","ru","light",130),
        (1100,720,"normal","en","dark",100),
        (1360,860,"large","en","light",130),
    ]
    state_sequence=["unreachable","available","current","ahead","rate_limited","invalid","busy","unpublished","unconfigured","error","available"]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=str(EDGE),headless=True,args=["--no-first-run","--disable-background-networking","--disable-component-update","--disable-sync","--disable-extensions"])
        try:
            for w,h,size,lang,theme,zoom in cases:
                key=f"{w}x{h}-{lang}-{theme}-{zoom}"
                context=browser.new_context(viewport={"width":w,"height":h},color_scheme=theme,reduced_motion="reduce",service_workers="block")
                blocked=[];local=route_handler(a.root.resolve())
                def guard(r):
                    url=urlsplit(r.request.url)
                    if url.scheme=="https" and url.netloc=="nullora-layout.invalid": local(r)
                    else: blocked.append(r.request.url);r.abort()
                context.route("**/*",guard)
                prefs={"lang":lang,"theme":theme,"size":size,"level":"dev","onboarded":True,"fxMode":"static","zoom":zoom}
                context.add_init_script("Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false}); localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(prefs))+");")
                page=context.new_page();errors=[];page.on("pageerror",lambda e: errors.append(str(e)))
                try:
                    page.goto(HOST+"/?updates=available")
                    page.wait_for_function("document.documentElement.dataset.preview==='true' && !window.__TAURI__")
                    page.evaluate("()=>import('/js/main.js').then(m=>m.go('about'))")
                    section=page.locator(CENTER)
                    section.wait_for()
                    page.wait_for_function("!!window.__mockUpdates")
                    page.evaluate("document.fonts.ready")
                    page.wait_for_timeout(150)
                    check=section.locator(CHECK);opened=section.locator(OPEN)
                    section.evaluate("e=>e.scrollIntoView({block:'start'})")
                    idle=metric(page);records.append({"case":key,"state":"idle","metrics":idle})
                    assert_layout(idle,key+" idle",failures)
                    if page.evaluate("window.__mockUpdates.checks")!=0: failures.append(key+": check fired automatically")
                    if opened.is_visible(): failures.append(key+": release exposed before check")
                    for i,status in enumerate(state_sequence):
                        page.evaluate("r=>window.__mockUpdates.reply=r",reply(status))
                        check.scroll_into_view_if_needed()
                        check.click()
                        page.wait_for_function("document.querySelector('.update-center')?.dataset.updateState==='checking'",timeout=3500)
                        loading=metric(page);records.append({"case":key,"state":"checking","metrics":loading})
                        assert_layout(loading,key+" checking",failures)
                        if not loading["checkDisabled"] or loading["openVisible"]:
                            failures.append(key+": pending state controls not disabled/hidden")
                        if a.output and i==0: page.screenshot(path=str(a.output/(key+"-checking.png")))
                        page.wait_for_function("(s)=>document.querySelector('.update-center')?.dataset.updateState===s",arg=status,timeout=5000)
                        page.wait_for_timeout(70)
                        m=metric(page);records.append({"case":key,"state":status,"metrics":m})
                        assert_layout(m,key+" "+status,failures)
                        if m["checkDisabled"]: failures.append(key+" "+status+": check could not be retried")
                        if status=="available":
                            if not m["openVisible"]: failures.append(key+": available release action missing")
                            if not m["notes"] or m["notes"]["interactive"] or m["notes"]["scrollExcess"]>2 or m["notes"]["selectable"]!="text":
                                failures.append(key+": release notes not safe/selectable/wrapped")
                            notes=section.locator(".update-notes-copy")
                            if "END_OF_SYNTHETIC_RELEASE_NOTES" not in notes.inner_text():
                                failures.append(key+": long release notes not accessible")
                            if i==1:
                                summary=section.locator(".update-notes > summary")
                                summary.scroll_into_view_if_needed()
                                summary.focus()
                                page.keyboard.press("Enter")
                                if not section.locator(".update-notes").evaluate("e=>!e.open"):
                                    failures.append(key+": keyboard could not close release notes")
                                page.keyboard.press("Enter")
                                if not section.locator(".update-notes").evaluate("e=>e.open"):
                                    failures.append(key+": keyboard could not reopen release notes")
                                section.evaluate("e=>e.scrollIntoView({block:'start'})")
                                if a.output: page.screenshot(path=str(a.output/(key+"-available.png")))
                                notes.evaluate("e=>e.scrollIntoView({block:'end'})")
                                if not notes.evaluate("e=>e.getBoundingClientRect().bottom<=document.querySelector('#page').getBoundingClientRect().bottom+2"):
                                    failures.append(key+": long release notes end cannot be reached")
                                if a.output: page.screenshot(path=str(a.output/(key+"-notes-end.png")))
                        elif status in ("current","ahead"):
                            if not m["openVisible"]: failures.append(key+" "+status+": validated release page action missing")
                        elif m["openVisible"]:
                            failures.append(key+" "+status+": stale release action visible")
                        if a.output and status in ("unreachable","current","rate_limited"):
                            section.evaluate("e=>e.scrollIntoView({block:'start'})")
                            page.screenshot(path=str(a.output/(key+"-"+status+".png")))
                    opens=page.evaluate("window.__mockUpdates.opened")
                    if opens: failures.append(key+": preview opened a release without user click")
                    # A failed mock opening must remain a visible separate error without losing release metadata.
                    page.evaluate("window.__mockUpdates.openError=true")
                    opened.scroll_into_view_if_needed();opened.click()
                    section.locator(".update-open-error").wait_for(state="visible")
                    failed_open=metric(page);records.append({"case":key,"state":"opener-error","metrics":failed_open})
                    assert_layout(failed_open,key+" opener-error",failures)
                    if not failed_open["openVisible"] or page.evaluate("window.__mockUpdates.opened.length")!=0:
                        failures.append(key+": opener failure lost release or recorded a success")
                    if a.output: page.screenshot(path=str(a.output/(key+"-opener-error.png")))
                    page.evaluate("window.__mockUpdates.openError=false")
                    # User click within inert fixture records only a tag, never a network request.
                    opened.scroll_into_view_if_needed();opened.click()
                    page.wait_for_timeout(120)
                    opens=page.evaluate("window.__mockUpdates.opened")
                    if isinstance(opens,list):
                        if len(opens)!=1: failures.append(key+": mocked release action did not fire exactly once")
                    elif opens!=1: failures.append(key+": mocked release action count wrong")
                    # Exercise the built-in preview fixture's actual thrown-error path, then its ordinary release path.
                    page.evaluate("()=>{window.__mockUpdates.reply=null;window.__mockUpdates.status='error'}")
                    check.scroll_into_view_if_needed();check.click()
                    page.wait_for_function("document.querySelector('.update-center')?.dataset.updateState==='error'")
                    normal_error=metric(page);records.append({"case":key,"state":"preview-thrown-error","metrics":normal_error})
                    assert_layout(normal_error,key+" preview-thrown-error",failures)
                    if normal_error["openVisible"]: failures.append(key+": thrown error retained opener")
                    page.evaluate("window.__mockUpdates.status='available'")
                    check.scroll_into_view_if_needed();check.click()
                    page.wait_for_function("document.querySelector('.update-center')?.dataset.updateState==='available'")
                    ordinary=metric(page);records.append({"case":key,"state":"preview-available","metrics":ordinary})
                    assert_layout(ordinary,key+" preview-available",failures)
                    if section.locator("[data-update-latest]").inner_text()!="2.0.1": failures.append(key+": default mock version mismatch")
                    # No more open clicks. Screenshot the representative fixture, clearly synthetic.
                    if a.output:
                        section.evaluate("e=>e.scrollIntoView({block:'start'})")
                        page.screenshot(path=str(a.output/(key+"-ordinary-preview.png")))
                    if blocked: failures.append(key+": external page requests attempted: "+str(blocked))
                    if errors: failures.append(key+": JS errors: "+str(errors))
                except Exception as e:
                    failures.append(key+": "+str(e))
                finally:
                    context.close()
                print(key,"done",flush=True)
        finally:
            browser.close()
    if a.output: (a.output/"update-layout-results.json").write_text(json.dumps({"records":records,"failures":failures},ensure_ascii=False,indent=2),encoding="utf-8")
    print(f"{len(cases)} viewports; {len(records)} layout captures; {len(failures)} failures")
    for f in failures: print("FAIL:",f)
    return 1 if failures else 0
if __name__=="__main__":
    raise SystemExit(run())