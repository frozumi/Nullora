"""Independent acceptance of the two Nullora 1.8 workflows on inert browser preview.
The router supplies only synthetic local/service results. No Windows, VPN, WFP,
native bridge, external network, real clipboard or user data is touched.
Run from repo root: python -B crates/nullora-ui/tests/preview-recovery-incidents-acceptance.py
"""
import json
import runpy
import sys
from pathlib import Path
from urllib.parse import urlsplit

if hasattr(sys.stdout,"reconfigure"): sys.stdout.reconfigure(errors="backslashreplace")
helper = runpy.run_path(str(Path(__file__).with_name("preview-functional.py")))
EDGE, UI, PREFS = (helper[key] for key in ("EDGE", "UI", "PREFS"))
sync_playwright, expect, nav = (helper[key] for key in ("sync_playwright", "expect", "nav"))
base_diagnostics = runpy.run_path(str(Path(__file__).with_name("preview-diagnostic-functional.py")))
BASE = [{**item, "value": "1.8.0"} if item["id"] == "service" else item for item in base_diagnostics["BASE"]]
SYSTEM = base_diagnostics["SYSTEM"]
PRIVATE = ["203.0.113.91", "PrivateFixtureRoot", "PrivateFixtureApp", "private-fixture.invalid"]
ALLOWED = {"status", "policyGet", "log", "diagnose"}

def router(route):
    parsed = urlsplit(route.request.url)
    if parsed.scheme != "https" or parsed.netloc != "nullora.test" or parsed.path != "/js/preview.js":
        helper["route_request"](route)
        return
    source = (UI / "js/preview.js").read_text(encoding="utf-8")
    marker = "window.__mock = status;"
    assert source.count(marker) == 1
    source = source.replace(marker, marker + """
  const recoveryFixture = { calls: [], items: [], system: null, error: null, delay: 0, copies: [] };
  window.__recoveryFixture = recoveryFixture;""")
    marker = "async svc(req) {"
    assert source.count(marker) == 1
    source = source.replace(marker, marker + """
      recoveryFixture.calls.push(req.cmd);""")
    marker = "case 'diagnose':"
    assert source.count(marker) == 1
    source = source.replace(marker, marker + """
          {
            const items=structuredClone(recoveryFixture.items), error=recoveryFixture.error, delay=recoveryFixture.delay;
            if (delay) await new Promise(resolve=>setTimeout(resolve,delay));
            if (error) throw new Error(error);
            return {pipe:'preview',data:{items}};
          }""")
    marker = "async scan() {"
    assert source.count(marker) == 1
    source = source.replace(marker, marker + """
      if (recoveryFixture.system) return structuredClone(recoveryFixture.system);""")
    route.fulfill(status=200, content_type="text/javascript", body=source)

def fresh(browser, size=(860, 680), lang="en", zoom=100):
    context = browser.new_context(viewport={"width":size[0],"height":size[1]}, service_workers="block")
    context.route("**/*", router)
    prefs = {**PREFS, "lang":lang, "zoom":zoom, "size":"compact" if size[0] <= 420 else "normal"}
    context.add_init_script(
        "Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false});"
        "localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(prefs))+");"
    )
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("https://nullora.test/")
    page.wait_for_function("window.__nullora && window.__nullora.store.policy && !window.__TAURI__")
    page.evaluate("""async () => {
      const m = await import('./js/store.js'), s = window.__mock;
      Object.assign(s,{version:'1.8.0',dryRun:false,checksEnabled:true,state:'OK',mode:'bubble',
        tunnel:{alias:'vpn0',luid:1},lastCheck:{ok:true,viaTunnel:true,target:'example.com',agoS:1,ms:34},
        rules:{set:'normal',filters:20,verified:true,coveredApps:{claude:['Claude.exe']},reservedApps:{claude:[],discord:[]}},
        bubble:{processes:[{pid:123,name:'Claude.exe',bubble:'claude',path:'Claude.exe',frozen:false}],coveredProcesses:[123]},
        bubbleServers:{},lastFailure:null,canary:{leaked:false,agoS:1}});
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.__recoveryFixture.copies.push(text);}}});
      await m.refresh();
    }""")
    return context,page,errors

def calls(page):
    return page.evaluate("window.__recoveryFixture.calls")

def only_reads(page):
    forbidden = set(calls(page)) - ALLOWED
    assert not forbidden, f"Unexpected mutating or unrelated commands: {forbidden}"

def copies(page):
    return page.evaluate("window.__recoveryFixture.copies")

def fixture(page, items=BASE, system=SYSTEM, error=None, delay=0):
    page.evaluate("p=>Object.assign(window.__recoveryFixture,p)", {"items":items,"system":system,"error":error,"delay":delay})

def dns_failure(incomplete=False):
    items = [
        {"id":"route","ok":False,"value":"https://private-fixture.invalid/probe","reason":"dns"} if row["id"] == "route" else
        {"id":"internet","ok":False,"value":15,"reason":"dns","error":"203.0.113.91 PrivateFixtureRoot PrivateFixtureApp"} if row["id"] == "internet" else row
        for row in BASE
    ]
    return [item for item in items if not incomplete or item["id"] != "coverage"]

def check(page):
    button = page.locator(".verdict .btn")
    button.click()
    expect(button).to_be_enabled(timeout=8000)

def fresh_failure(page):
    fixture(page,dns_failure())
    nav(page,"check")
    check(page)
    expect(page.locator(".checks")).to_contain_text("Windows could not resolve")
    guide = page.locator(".diagnostic-guide")
    expect(guide).to_be_visible(timeout=3500)
    expect(guide).to_have_attribute("data-guide-reason","dns")
    expect(guide).to_have_attribute("data-guide-kind","blocked")
    expect(guide).to_have_attribute("data-disagreement","freshFailedCachedOk")
    # Base 1.7 fails here because guidance is derived only from cached OK.
    assert calls(page).count("diagnose") == 1
    only_reads(page)

    # The report is derived from the completed observation, not raw diagnostic values.
    guide.locator("[data-guide-report]").click()
    report=active_dialog(page).filter(has=page.locator(".support-report"))
    expect(report).to_be_visible()
    report.locator(".chips button").last.click()
    diagnostic_preview=report.locator(".report-preview").input_value()
    assert diagnostic_preview.strip()
    no_private(diagnostic_preview)
    labels=page.evaluate("async ()=>{const {t}=await import('./js/i18n.js');return [t('ck.route'),t('report.result.fail'),t('report.reason.dns')]}")
    assert any(labels[0] in line and labels[1] in line and labels[2] in line for line in diagnostic_preview.splitlines()), diagnostic_preview
    assert copies(page)==[]
    page.keyboard.press("Escape")
    expect(page.locator(".dialog:not(.leaving)")).to_have_count(0)

    # User explicitly follows the recommended action, and manually repeats the check.
    # A fixture success is not an automatic recovery or a claim about all traffic.
    fixture(page,BASE)
    action=guide.locator("[data-guide-action]")
    if action.count() and action.is_visible():
        action.click()
    else:
        guide.locator("[data-guide-recheck]").click()
    page.wait_for_timeout(300)
    if page.locator("#page").get_attribute("data-page") != "check":
        nav(page,"check")
    if calls(page).count("diagnose")==1:
        guide=page.locator(".diagnostic-guide")
        recheck=guide.locator("[data-guide-recheck]")
        if recheck.count() and recheck.is_visible():
            recheck.click()
        else:
            page.locator(".verdict .btn").click()
    page.wait_for_function("window.__recoveryFixture.calls.filter(c=>c==='diagnose').length===2")
    expect(page.locator(".verdict .btn")).to_be_enabled(timeout=8000)
    expect(page.locator(".diagnostic-guide")).to_have_attribute("data-guide-kind","confirmed")
    result=page.locator(".diagnostic-compare")
    expect(result).to_have_attribute("data-comparison-kind","comparable")
    assert result.locator("[data-check-id='route'] td[data-result]").evaluate_all("els=>els.map(e=>e.dataset.result)") == ["bad","ok"]
    assert calls(page).count("diagnose") == 2
    page.locator(".diagnostic-guide [data-guide-report]").click()
    combined=active_dialog(page).filter(has=page.locator(".support-report"))
    expect(combined).to_be_visible()
    combined.locator(".chips button").last.click()
    packet=combined.locator(".report-preview").input_value()
    no_private(packet)
    comparison_labels=page.evaluate("async ()=>{const {t}=await import('./js/i18n.js');return [t('report.comparison'),t('ck.route'),t('report.result.fail'),t('report.result.pass')]}")
    assert comparison_labels[0] in packet, packet
    assert any(all(label in line for label in comparison_labels[1:]) for line in packet.splitlines()), packet
    page.keyboard.press("Escape")
    assert copies(page)==[]
    only_reads(page)

def offline_no_auto_emergency(page):
    page.evaluate("async ()=>{const m=await import('./js/store.js');window.__mock.dead=true;await m.refresh()}")
    fixture(page,[],SYSTEM,error="service is not running")
    nav(page,"check"); check(page)
    guide=page.locator(".diagnostic-guide")
    expect(guide).to_be_visible()
    action=guide.locator("[data-guide-action]")
    if action.count() and action.is_visible():
        action.click()
    else:
        guide.locator("[data-guide-recheck]").click()
    page.wait_for_timeout(350)
    expect(page.locator(".dialog:not(.leaving)")).to_have_count(0)
    only_reads(page)
    nav(page,"home")
    expect(page.locator(".home-recovery")).to_be_visible()
    expect(page.locator(".dialog:not(.leaving)")).to_have_count(0)

def cached_failure(page):
    page.evaluate("async ()=>{const m=await import('./js/store.js');window.__mock.lastCheck={ok:false,viaTunnel:false,agoS:1,reason:'timeout',ms:0};await m.refresh()}")
    fixture(page,BASE)
    nav(page,"check");check(page)
    guide=page.locator(".diagnostic-guide")
    expect(guide).to_have_attribute("data-guide-reason","cachedProbeFailed")
    expect(guide).to_have_attribute("data-guide-kind","unknown")
    expect(guide).to_have_attribute("data-disagreement","freshOkCachedFailed")
    only_reads(page)

def known_issue_incomplete(page):
    fixture(page,dns_failure(incomplete=True))
    nav(page,"check");check(page)
    expect(page.locator(".verdict")).to_have_attribute("data-diagnostic-state","incomplete")
    expect(page.locator(".diagnostic-guide")).to_have_attribute("data-guide-reason","dns")
    expect(page.locator(".diagnostic-guide")).to_have_attribute("data-guide-kind","blocked")
    only_reads(page)

def stale_late_result(page):
    fixture(page,dns_failure(),delay=850)
    nav(page,"check")
    page.locator(".verdict .btn").click()
    page.evaluate("""async ()=>{const m=await import('./js/store.js');window.__mock.checksEnabled=false;await m.refresh();window.__mock.checksEnabled=true;await m.refresh()}""")
    expect(page.locator(".verdict .btn")).to_be_enabled(timeout=8000)
    expect(page.locator(".verdict")).to_have_attribute("data-diagnostic-state","stale")
    expect(page.locator(".diagnostic-guide[data-guide-current='true']")).to_have_count(0)
    assert calls(page).count("diagnose")==1
    only_reads(page)

def changed_settings_not_comparable(page):
    fixture(page,dns_failure())
    nav(page,"check");check(page)
    page.evaluate("""async ()=>{const m=await import('./js/store.js');m.store.policy={...m.store.policy,checkTargets:['https://example.net/']};m.emit('policy')}""")
    fixture(page,BASE)
    check(page)
    expect(page.locator(".diagnostic-compare")).to_have_attribute("data-comparison-kind","incomparable")
    assert calls(page).count("diagnose")==2
    only_reads(page)

def exact_coverage_from_check(page, stale=False):
    page.evaluate("async ()=>{const m=await import('./js/store.js');window.__mock.rules.coveredApps.claude=[];await m.refresh()}")
    items=[{"id":"coverage","ok":False,"value":["PrivateFixtureApp"],"total":1} if row["id"]=="coverage" else row for row in BASE]
    fixture(page,items)
    nav(page,"check");check(page)
    guide=page.locator(".diagnostic-guide")
    expect(guide).to_have_attribute("data-guide-kind","blocked")
    no_private(guide.inner_text())
    if stale:
        page.evaluate("""() => {
          window.__mock.rules.coveredApps.claude=['Claude.exe'];
          document.querySelector('.diagnostic-guide [data-guide-action]').click();
        }""")
        expect(page.locator("#page")).to_have_attribute("data-page","check")
        expect(page.locator(".diagnostic-guide[data-guide-current='true']")).to_have_count(0)
    else:
        guide.locator("[data-guide-action]").click()
        expect(page.locator("#page")).to_have_attribute("data-page","bubbles")
        focus=page.locator(".bubble-card[data-focus-key='claude'] .app-row[data-coverage-focus]")
        expect(focus).to_be_focused()
        assert "Claude" in focus.inner_text()
    only_reads(page)

def missing_reservation_is_unknown(page):
    # The current service emits a reservation bucket for every configured
    # bubble, even disabled ones. An absent bucket is not an empty bucket.
    page.evaluate("async()=>{const m=await import('./js/store.js');delete window.__mock.rules.reservedApps.discord;await m.refresh()}")
    fixture(page,BASE)
    nav(page,"check");check(page)
    expect(page.locator(".diagnostic-guide")).to_have_attribute("data-guide-kind","unknown")
    assert calls(page).count("diagnose")==1
    only_reads(page)


def compact_check(page):
    fixture(page,dns_failure())
    nav(page,"check");check(page)
    expect(page.locator(".diagnostic-guide")).to_have_attribute("data-guide-reason","dns")
    overflowing=page.evaluate("""()=>[...document.querySelectorAll('.check-page,.diagnostic-guide,.diagnostic-guide *,.diagnostic-compare')].filter(el=>el.clientWidth>0 && el.scrollWidth>el.clientWidth+2 && getComputedStyle(el).overflowX==='visible').map(el=>el.className || el.tagName)""")
    assert not overflowing,overflowing
    only_reads(page)

def inject_log(page, boundary=False):
    page.wait_for_function("window.__nullora.store.log.length > 0")
    result = page.evaluate("""async boundary => {
      const m = await import('./js/store.js'), base=Date.now()-350000;
      const event=(id,t,code,text,level='info')=>({id,t,code,text,level});
      const secret='203.0.113.91 C:/PrivateFixtureRoot/PrivateFixtureApp.exe https://private-fixture.invalid/probe';
      const rows = boundary ? [
        event(201,base,'state','Down → Ok'), // start unavailable
        event(202,base+1000,'state','Ok → Down','warn'),
        event(203,base+1500,'stop','service stopped; '+secret,'warn'), // interrupted; no recorded OK
        event(204,base+2000,'start','service started; '+secret),
        event(205,base+4000,'state','Ok → Down','warn'),
        event(206,base+3000,'state','Down → Ok'), // backwards clock
      ] : [
        event(100,base-1000,'start','service started; '+secret),
        event(101,base,'state','Ok → Down','warn'),
        event(102,base+1000,'rules','updating rules: '+secret),
        event(103,base+2000,'bubble.freeze','froze 9 of 9 programs','warn'),
        event(104,base+3000,'check','check failed: '+secret,'warn'),
        event(105,base+4000,'state','Down → Ok'),
        event(106,base+10000,'state','Ok → Down','warn'),
        event(107,base+11000,'bubble.freeze','froze 2 of 2 programs','warn'),
        event(108,base+12000,'check','check failed: '+secret,'warn'),
        event(109,base+12500,'check.manual','manual check requested'),
        event(110,base+13000,'rules','updating rules: retry after a failed update'),
        event(111,base+13500,'diagnose','full check requested'),
        event(112,base+14000,'tunnel','tunnel adapter '+secret+' (LUID 123)'),
        event(113,base+14500,'state','Down → Checking'),
        event(114,base+15000,'state','Checking → Ok'),
      ];
      m.store.log=rows;
      m.store.lastLogId=window.__mock.lastLogId;
      m.emit('log');
      return {first:base,second:base+10000};
    }""",boundary)
    return result

def incidents(page):
    nav(page,"history")
    page.locator(".history-mode [data-history-mode=incidents]").click()
    expect(page.locator(".incident-card").first).to_be_visible()

def incident_detail(page, key):
    card=page.locator(f".incident-card[data-incident-id='incident-{key}']")
    expect(card).to_be_visible()
    card.locator(".incident-open").click()
    detail=page.locator(f".incident-detail[data-incident-id='incident-{key}']")
    expect(detail).to_be_visible()
    return detail

def active_dialog(page):
    return page.locator(".dialog:not(.leaving)").last

def open_incident_report(page, key):
    incident_detail(page,key)
    active_dialog(page).locator(".dialog-actions button").last.click()
    report=active_dialog(page).filter(has=page.locator(".support-report"))
    expect(report).to_be_visible()
    return report

def no_private(text):
    for token in PRIVATE:
        assert token not in text, f"Private fixture token exposed: {token}"

def incident_report_copy(page):
    stamps=inject_log(page)
    incidents(page)
    cards=page.locator(".incident-card")
    expect(cards).to_have_count(2)
    expect(page.locator(".incident-card[data-incident-id='incident-101']")).to_have_attribute("data-incident-status","recovered")
    expect(page.locator(".incident-card[data-incident-id='incident-106']")).to_have_attribute("data-incident-status","recovered")
    detail=incident_detail(page,106)
    no_private(detail.inner_text())
    expect(detail.locator(".incident-entry").first).to_be_visible()
    # Open then cancel an actual selected incident report without touching clipboard.
    active_dialog(page).locator(".dialog-actions button").last.click()
    report=active_dialog(page).filter(has=page.locator(".support-report"))
    expect(report).to_be_visible()
    assert copies(page)==[]
    short_text=report.locator("textarea").input_value()
    no_private(short_text)
    page.keyboard.press("Escape")
    expect(page.locator(".dialog:not(.leaving)")).to_have_count(0)
    assert copies(page)==[]

    report=open_incident_report(page,106)
    report.locator(".chips button").last.click()
    preview=report.locator(".report-preview")
    text=preview.input_value()
    assert text.strip()
    assert len(text)>len(short_text), "selected full report was not fuller than the short preview"
    no_private(text)
    # First episode is separate. Its start time must not be copied as part of this selected episode.
    first_time=page.evaluate("stamp=>new Intl.DateTimeFormat('en',{dateStyle:'short',timeStyle:'medium'}).format(new Date(stamp))",stamps["first"])
    assert first_time not in text, "selected packet contained an unrelated incident"
    assert copies(page)==[]
    page.evaluate("""async ()=>{const m=await import('./js/store.js');m.store.log=[];m.emit('log')}""")
    assert preview.input_value()==text, "preview changed after history polling/eviction"
    report.locator(".dialog-actions button").last.click()
    page.wait_for_function("window.__recoveryFixture.copies.length===1")
    assert copies(page)==[text], "copied text differs from visible preview"
    only_reads(page)

def incident_to_manual_check(page):
    inject_log(page)
    incidents(page)
    incident_detail(page,106)
    active_dialog(page).locator(".dialog-actions button").nth(1).click()
    expect(page.locator("#page")).to_have_attribute("data-page","check")
    assert calls(page).count("diagnose")==0, "opening Check from a historical incident auto-ran a probe"
    fixture(page,BASE)
    check(page)
    assert calls(page).count("diagnose")==1
    only_reads(page)

def incident_boundaries(page):
    inject_log(page,boundary=True)
    incidents(page)
    missing=page.locator(".incident-card[data-incident-id='incident-201']")
    interrupted=page.locator(".incident-card[data-incident-id='incident-202']")
    expect(missing).to_have_attribute("data-incident-status","incomplete")
    expect(interrupted).to_have_attribute("data-incident-status","interrupted")
    for key in (201,202,205):
        detail=incident_detail(page,key)
        no_private(detail.inner_text())
        duration=detail.locator(".incident-facts [data-fact=duration]")
        if duration.count():
            # No numeric interval in a boundary-unknown or clock-uncertain branch.
            assert not any(c.isdigit() for c in duration.inner_text()), duration.inner_text()
        page.keyboard.press("Escape")
        expect(page.locator(".dialog:not(.leaving)")).to_have_count(0)
    assert copies(page)==[]
    only_reads(page)

def main(browser):
    cases=[
        ("fresh DNS reason despite cached OK",fresh_failure,{}),
        ("offline safe action not emergency",offline_no_auto_emergency,{}),
        ("fresh success with cached failure is not protection restored",cached_failure,{}),
        ("known DNS issue amid incomplete report",known_issue_incomplete,{}),
        ("late diagnostic response stale",stale_late_result,{}),
        ("changed check settings are not comparable",changed_settings_not_comparable,{}),
        ("exact coverage target from diagnosis",exact_coverage_from_check,{}),
        ("stale diagnosis target cannot navigate",lambda p: exact_coverage_from_check(p,True),{}),
        ("missing disabled reservation bucket cannot confirm",missing_reservation_is_unknown,{}),
        ("RU compact guidance 130%",compact_check,{"size":(380,320),"lang":"ru","zoom":130}),
        ("separate incidents and immutable redacted report copy",incident_report_copy,{}),
        ("incident incomplete/interrupted/backwards-clock boundaries",incident_boundaries,{}),
        ("incident opens current Check without auto probe",incident_to_manual_check,{}),
    ]
    selected=sys.argv[1:]
    if selected:
        cases=[case for case in cases if case[0] in selected]
        assert cases,"No matching case"
    failed=[]
    for label, fn, kwargs in cases:
        context,page,errors=fresh(browser,**kwargs)
        page.set_default_timeout(7000)
        try:
            fn(page);assert not errors,errors
            print("PASS",label,flush=True)
        except Exception as error:
            print("FAIL",label,str(error).split("Aria snapshot:",1)[0],flush=True);failed.append(label)
        finally:context.close()
    assert not failed,failed

if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(EDGE),args=["--disable-background-networking","--no-first-run","--disable-features=OptimizationHints,MediaRouter"])
        try:main(browser)
        finally:browser.close()
    print("PASS selected independent recovery/incident acceptance checks; isolated fixture only")
