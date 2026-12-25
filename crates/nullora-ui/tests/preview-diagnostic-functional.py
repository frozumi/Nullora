"""Diagnostics functional regression using isolated local browser preview, never native IPC/OS/VPN probes."""
import json
from pathlib import Path
import runpy
from urllib.parse import urlsplit
helpers=runpy.run_path(str(Path(__file__).with_name("preview-functional.py")))
expect=helpers["expect"]
nav=helpers["nav"]
sync_playwright=helpers["sync_playwright"]
EDGE=helpers["EDGE"]
UI=helpers["UI"]

SYSTEM={
    "windows":{"product":"Windows 11 Pro","build":26100,"version":"24H2"},
    "bfe":"running","vpn":[{"name":"Fixture VPN"}],"systemProxy":False,
    "adapters":[{"alias":"vpn0","tunnel":True,"virtual_switch":False}],
}
BASE=[
    {"id":"service","ok":True,"value":"1.6.0","dryRun":False},
    {"id":"rights","ok":True},{"id":"tunnel","ok":True,"value":"vpn0"},
    {"id":"route","ok":True,"value":"example.com"},{"id":"internet","ok":True,"value":34},
    {"id":"happ","ok":True},{"id":"rules","ok":True,"value":20,"set":"normal"},
    {"id":"integrity","ok":True},{"id":"state","ok":True,"value":"OK"},
    {"id":"bubbles","ok":True,"value":{"bubbles":1,"programs":1,"processes":1}},
    {"id":"coverage","ok":True,"value":[],"total":0},
]
def router(route):
    parsed=urlsplit(route.request.url)
    if parsed.scheme=="https" and parsed.netloc=="nullora.test" and parsed.path=="/js/preview.js":
        source=(UI/"js"/"preview.js").read_text(encoding="utf-8")
        source=source.replace("case 'diagnose':","""case 'diagnose':
          if (Object.hasOwn(window, '__diagnosticFixture')) {
            if (window.__diagnosticDelay) await new Promise(resolve=>setTimeout(resolve,window.__diagnosticDelay));
            if (window.__diagnosticError) throw new Error(window.__diagnosticError);
            return {pipe:window.__diagnosticPipe ?? 'preview',data:{items:structuredClone(window.__diagnosticFixture)}};
          }""")
        source=source.replace("async scan() {","async scan() { if (Object.hasOwn(window,'__diagnosticSystem')) return structuredClone(window.__diagnosticSystem);")
        route.fulfill(status=200,content_type="text/javascript",body=source)
    else:
        helpers["route_request"](route)

def fresh(browser):
    context=browser.new_context(viewport={"width":1100,"height":720},service_workers="block")
    context.route("**/*",router)
    context.add_init_script("Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false}); localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(helpers["PREFS"]))+");")
    page=context.new_page()
    errors=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.goto("https://nullora.test/")
    page.wait_for_function("window.__nullora && window.__nullora.store.policy && !window.__TAURI__")
    page.evaluate("""async () => {
      const m=await import('./js/store.js'), s=window.__mock;
      Object.assign(s,{version:'1.6.0',dryRun:false,checksEnabled:true,state:'OK',mode:'bubble',
        tunnel:{alias:'vpn0',luid:1},lastCheck:{ok:true,viaTunnel:true,target:'example.com',agoS:1,ms:34},
        rules:{set:'normal',filters:20,verified:true,coveredApps:{claude:['Claude.exe']},reservedApps:{claude:[],discord:[]}},
        bubble:{processes:[{pid:123,name:'Claude.exe',bubble:'claude',path:'Claude.exe',frozen:false}],coveredProcesses:[123]},
        bubbleServers:{},lastFailure:null,canary:{leaked:false,agoS:1}});
      await m.refresh();
    }""")
    return context,page,errors

def fixture(page,items,system=SYSTEM,error=None,delay=0):
    page.evaluate("o=>{window.__diagnosticFixture=o.items;window.__diagnosticSystem=o.system;window.__diagnosticError=o.error;window.__diagnosticDelay=o.delay;}",{"items":items,"system":system,"error":error,"delay":delay})
def run(page, title=None):
    page.locator(".verdict .btn").click()
    expect(page.locator(".verdict .btn")).to_be_enabled(timeout=7000)
    if title: expect(page.locator(".verdict h2")).to_have_text(title)

def empty_and_malformed(page,errors):
    nav(page,"check")
    fixture(page,[])
    run(page)
    # This assertion is red against the original 1.5.0 behavior.
    assert page.locator(".verdict h2").inner_text()!="All good", "Empty service response was shown as All good"
    expect(page.locator(".verdict h2")).to_have_text("Incomplete diagnosis")
    for items in ([{"id":"alien","ok":True}], [None,{"id":"service","ok":"yes"}], [*BASE,{"id":"state","ok":True,"value":"OK"}], [x if x["id"]!="bubbles" else {"id":"bubbles","ok":True,"value":None} for x in BASE], {"unexpected":True}):
        fixture(page,items)
        run(page,"Incomplete diagnosis")
        expect(page.locator(".checks .check-item.warn").first).to_be_visible()
    assert not errors,errors

def complete_dry_local(page,errors):
    nav(page,"check");fixture(page,BASE)
    run(page,"Checked items passed")
    expect(page.locator(".checks")).to_contain_text("Running-process rules")
    expect(page.locator(".checks")).to_contain_text("Service snapshot")
    expect(page.locator(".verdict-copy")).to_contain_text("not all future traffic")
    page.evaluate("async ()=>{const m=await import('./js/store.js');window.__mock.dryRun=true;await m.refresh()}")
    dry=[{**x,"dryRun":True} if x["id"]=="service" else x for x in BASE if x["id"]!="coverage"]
    fixture(page,dry)
    run(page,"Test-mode diagnosis")
    expect(page.locator(".checks")).to_contain_text("live rule application is not verified")
    fixture(page,[],{"error":"scan failed"},error="access denied: Windows account")
    run(page,"Local Windows facts")
    expect(page.locator(".checks")).to_contain_text("does not have access")
    expect(page.locator(".checks")).not_to_contain_text("No active VPN tunnel")
    assert not errors,errors

def stale_context_and_heartbeat(page,errors):
    nav(page,"check");fixture(page,BASE);run(page,"Checked items passed")
    page.evaluate("async ()=>{const m=await import('./js/store.js');window.__mock.lastCheck.agoS+=3;window.__mock.lastCheck.ms+=50;window.__mock.nextCheckS=5;window.__mock.lastLogId+=1;await m.refresh()}")
    expect(page.locator(".verdict h2")).to_have_text("Checked items passed")
    page.evaluate("async ()=>{const m=await import('./js/store.js');window.__mock.bubble.processes.push({pid:456,name:'Claude.exe',bubble:'claude',path:'Claude.exe'});await m.refresh()}")
    expect(page.locator(".checks")).to_be_hidden()
    expect(page.locator(".verdict-copy")).to_contain_text("no longer matches")
    page.evaluate("async ()=>{const m=await import('./js/store.js');window.__mock.bubble.processes.pop();await m.refresh()}")
    fixture(page,BASE);run(page,"Checked items passed")
    page.evaluate("async ()=>{const m=await import('./js/store.js');m.store.policy={...m.store.policy,checkTargets:['https://example.net/']};m.emit('policy')}")
    expect(page.locator(".checks")).to_be_hidden()
    expect(page.locator(".verdict-copy")).to_contain_text("no longer matches")
    fixture(page,BASE,delay=850)
    page.locator(".verdict .btn").click()
    page.evaluate("async ()=>{const m=await import('./js/store.js');window.__mock.checksEnabled=false;await m.refresh();window.__mock.checksEnabled=true;await m.refresh()}")
    expect(page.locator(".verdict .btn")).to_be_enabled(timeout=7000)
    expect(page.locator(".checks")).to_be_hidden()
    assert not errors,errors

def compact_russian(page,errors):
    page.set_viewport_size({"width":380,"height":320})
    page.evaluate("async ()=>{const m=await import('./js/store.js'),main=await import('./js/main.js');m.setPrefs({lang:'ru',zoom:130,size:'compact'}); main.applyPrefs()}")
    nav(page,"check")
    very_long_alias="FixtureTunnel_" + "LongAdapterAlias"*8
    system={**SYSTEM,"adapters":[{"alias":very_long_alias,"tunnel":True,"virtual_switch":False}]}
    page.evaluate("async alias=>{const m=await import('./js/store.js');window.__mock.tunnel.alias=alias;await m.refresh()}",very_long_alias)
    fixture(page,[{**x,"value":very_long_alias} if x["id"]=="tunnel" else x for x in BASE],system)
    run(page)
    expect(page.locator(".checks .check-item").first).to_be_visible()
    overflows=page.evaluate("""()=>[...document.querySelectorAll('.check-page, .verdict, .verdict-copy, .check-group, .check-item, .check-item .title, .check-item .value, .check-item .desc, .check-item .fix')].filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+2).map(el=>[el.className,el.clientWidth,el.scrollWidth,el.textContent.slice(0,40)])""")
    assert not overflows,overflows
    fixture(page,[])
    run(page,"Недостаточно данных")
    assert not errors,errors

CASES=[empty_and_malformed,complete_dry_local,stale_context_and_heartbeat,compact_russian]
if __name__=="__main__":
    failed=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(EDGE),args=["--disable-background-networking","--no-first-run","--disable-features=OptimizationHints,MediaRouter"])
        try:
            for case in CASES:
                context,page,errors=fresh(browser)
                page.set_default_timeout(5000)
                try:
                    case(page,errors);print("PASS",case.__name__)
                except Exception as e:
                    print("FAIL",case.__name__,str(e));failed.append(case.__name__)
                finally:context.close()
        finally:browser.close()
    print(f"{len(CASES)-len(failed)}/{len(CASES)} isolated diagnostic preview flows; native networking not exercised")
    raise SystemExit(bool(failed))
