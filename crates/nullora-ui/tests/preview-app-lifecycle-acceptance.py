"""Independent acceptance of Nullora 1.9 application lifecycle workflows.
Mock preview only: no selected real files, native metadata, network, process
launch, service changes, firewall or actual admin requests.
Run from repo root: python -B crates/nullora-ui/tests/preview-app-lifecycle-acceptance.py
"""
import json
import os
import runpy
import sys
from pathlib import Path
from urllib.parse import urlsplit

if hasattr(sys.stdout,"reconfigure"): sys.stdout.reconfigure(errors="backslashreplace")
helper = runpy.run_path(str(Path(__file__).with_name("preview-functional.py")))
EDGE, UI, PREFS = (helper[key] for key in ("EDGE","UI","PREFS"))
sync_playwright, expect, nav = (helper[key] for key in ("sync_playwright","expect","nav"))
PRIVATE = ["PrivateLifecycleRoot", "203.0.113.92"]
ALLOWED = {"status","policyGet","log","policySet"}
PATHS = {
    "old":r"C:\\PrivateLifecycleRoot\\Old\\Twin.exe",
    "newA":r"C:\\PrivateLifecycleRoot\\New\\Twin.exe",
    "newB":r"D:\\PrivateLifecycleRoot\\Other\\Twin.exe",
    "stay":r"C:\\PrivateLifecycleRoot\\Stable\\Other.exe",
    "denied":r"C:\\PrivateLifecycleRoot\\Denied\\Twin.exe",
    "unknown":r"C:\\PrivateLifecycleRoot\\Unknown\\Twin.exe",
    "reparse":r"C:\\PrivateLifecycleRoot\\Link\\Twin.exe",
    "remote":r"Z:\\PrivateLifecycleRoot\\Twin.exe",
    "editorA":r"C:\\PrivateLifecycleRoot\\A\\DemoEditor.exe",
    "editorB":r"D:\\PrivateLifecycleRoot\\B\\DemoEditor.exe",
}
# Use literal Windows paths, not doubled separators.
PATHS={key:path.replace(chr(92)*2,chr(92)) for key,path in PATHS.items()}

def route_request(route):
    parsed=urlsplit(route.request.url)
    if parsed.scheme!="https" or parsed.netloc!="nullora.test" or parsed.path!="/js/preview.js":
        helper["route_request"](route)
        return
    script=(UI/"js/preview.js").read_text(encoding="utf-8")
    marker="window.__mock = status;"
    assert script.count(marker)==1
    script=script.replace(marker, marker+"""
  const P=PATHS_PLACEHOLDER;
  const lifecycleFixture={
    writes:[], calls:[], searches:[], checks:[], behavior:'normal', requireConfirmation:false,
    staged:null, staleCandidate:false,
    presence:{[P.old]:'missing',[P.newA]:'found',[P.newB]:'found',[P.stay]:'found',
      [P.denied]:'denied',[P.unknown]:'unknown',[P.reparse]:'unsupported',[P.remote]:'unsupported',
      [P.editorA]:'found',[P.editorB]:'found'},
    candidate(name,path,exe,source='running'){return {name,path,exe,source,kind:'app',publisher:'Synthetic publisher'};},
    async query(query){
      this.searches.push(query);
      const q=String(query||'').toLowerCase(), c=this.candidate;
      if(q.includes('oldslow')){
        await new Promise(resolve=>setTimeout(resolve,700));
        return {status:'ok',items:[c('Late Fixture',P.denied,'Twin.exe')],incomplete:false,truncated:false};
      }
      if(q.includes('failure'))return {status:'error',items:[],incomplete:true,truncated:false};
      if(q.includes('partial'))return {status:'ok',items:Array.from({length:42},(_,i)=>c('Partial '+i,P.editorA.replace('DemoEditor.exe','Partial'+i+'.exe'),'Partial'+i+'.exe','installed')),incomplete:true,truncated:true};
      if(q.includes('demoeditor'))return {status:'ok',items:[c('DemoEditor A',P.editorA,'DemoEditor.exe','installed'),c('DemoEditor B',P.editorB,'DemoEditor.exe')],incomplete:false,truncated:false};
      if(q.includes('twin'))return {status:'ok',items:[c('Twin A',P.newA,'Twin.exe','installed'),c('Twin B',P.newB,'Twin.exe'),c('Denied Twin',P.denied,'Twin.exe')],incomplete:true,truncated:false};
      if(q.includes('long'))return {status:'ok',items:[c('Long exact',P.editorA.replace('DemoEditor.exe','X'.repeat(260)+'.exe'),'Long.exe')],incomplete:false,truncated:false};
      return {status:'ok',items:[],incomplete:false,truncated:false};
    },
    async verify(path){
      this.checks.push(path);
      const normalized=String(path).replaceAll('/',String.fromCharCode(92)).toLowerCase();
      const key=Object.keys(this.presence).find(k=>k.toLowerCase()===normalized);
      if(this.staleCandidate&&key===P.newA)return {status:'missing'};
      return {status:key?this.presence[key]:'unknown'};
    },
    alter(){policy.autoQuarantineS=42;},
    settle(accepted){
      if(accepted&&this.staged){for(const key of Object.keys(policy))if(!Object.hasOwn(this.staged,key))delete policy[key];Object.assign(policy,structuredClone(this.staged));status.mode=policy.mode;}
      this.staged=null;status.busy=null;
    },
    configure(duplicate=false){
      policy.bubbles=[
        {id:'fixture',name:'Fixture bubble',enabled:true,preset:null,apps:[
          {name:'Moved Twin',path:P.old},{name:'Stable Other',path:P.stay},
          ...(duplicate?[{name:'Duplicate Twin',path:P.old}]:[]),
        ]},
        {id:'overlap',name:'Other fixture bubble',enabled:true,preset:null,apps:[{name:'Any Twin',path:'Twin.exe'}]},
      ];
      Object.assign(status,{version:'1.11.0',state:'OK',mode:'bubble',dryRun:false,checksEnabled:true,
        lastCheck:{ok:true,viaTunnel:true,agoS:2,ms:12},tunnel:{alias:'fixture-vpn'},bubbleServers:{},lastFailure:null,canary:null,
        rules:{set:'normal',filters:20,verified:true,coveredApps:{fixture:[P.stay],overlap:[]},reservedApps:{fixture:[],overlap:[]},paths:[P.stay],learned:{}},
        bubble:{processes:[],coveredProcesses:[]}});
    },
  };
  window.__lifecycleFixture=lifecycleFixture;""".replace("PATHS_PLACEHOLDER",json.dumps(PATHS)))
    marker="async svc(req) {"
    assert script.count(marker)==1
    script=script.replace(marker,marker+"""
      lifecycleFixture.calls.push(req.cmd);""")
    marker="case 'policySet':"
    assert script.count(marker)==1
    script=script.replace(marker,marker+"""
          lifecycleFixture.writes.push({confirm:req.confirm===true,policy:structuredClone(req.policy)});
          if(lifecycleFixture.requireConfirmation&&!req.confirm)throw new Error('weakens protection, confirm needed: ProgramsUnprotected(1)');
          if(lifecycleFixture.behavior==='rejected')throw new Error('invalid policy: synthetic rejection');
          if(lifecycleFixture.behavior==='pending'){
            lifecycleFixture.staged=structuredClone(req.policy);status.busy=true;
            return {pipe:'preview',data:structuredClone(status)};
          }""")
    marker="async discover(query) {"
    if marker in script:
        script=script.replace(marker,marker+"\n      return await lifecycleFixture.query(query);")
    for marker, body in (
        ("async searchApps(query) {", "return await lifecycleFixture.query(query);"),
        ("async repairCandidates(query) {", "return await lifecycleFixture.query(query);"),
        ("async checkAppPath(path) {", "return await lifecycleFixture.verify(path);"),
        ("async inspect(path) {", "return await lifecycleFixture.verify(path);"),
    ):
        if marker in script:
            script=script.replace(marker,marker+"\n      "+body)
    route.fulfill(status=200,content_type="text/javascript",body=script)

def fresh(browser,size=(860,680),lang="en",zoom=100):
    context=browser.new_context(viewport={"width":size[0],"height":size[1]},service_workers="block")
    context.route("**/*",route_request)
    initial={**PREFS,"lang":lang,"zoom":zoom,"size":"compact" if size[0]<=420 else "normal"}
    context.add_init_script(
        "Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false});"
        "localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(initial))+");"
    )
    page=context.new_page();errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto("https://nullora.test/")
    try:
        page.wait_for_function("window.__nullora && window.__nullora.store.policy && !window.__TAURI__",timeout=8000)
    except Exception:
        print("Startup errors",errors,flush=True)
        context.close()
        raise
    page.evaluate("""async ()=>{const m=await import('./js/store.js');window.__lifecycleFixture.configure();await m.loadPolicy();await m.refresh()}""")
    nav(page,"bubbles")
    expect(page.locator(".bubble-card[data-focus-key='fixture']")).to_be_visible()
    return context,page,errors

def writes(page):
    return page.evaluate("window.__lifecycleFixture.writes")

def policy(page):
    return page.evaluate("window.__nullora.store.policy")

def no_other_commands(page):
    unexpected=set(page.evaluate("window.__lifecycleFixture.calls"))-ALLOWED
    assert not unexpected,unexpected

def active_dialog(page):
    return page.locator(".dialog:not(.leaving)").last

def open_picker(page):
    page.locator(".bubble-card[data-focus-key='fixture'] [data-focus-key=add]").click()
    dialog=active_dialog(page)
    expect(dialog).to_be_visible()
    return dialog

def staged_cancel(page):
    original=policy(page)
    dialog=open_picker(page)
    dialog.locator("input[type=search]").fill("DemoEditor")
    expect(dialog.locator(".picker-results .pick")).to_have_count(2)
    dialog.locator(".picker-results .pick").first.click()
    page.wait_for_timeout(350)
    # Base 1.8 writes immediately on a result click. New selection is draft.
    assert writes(page)==[],"Selecting a search result immediately changed policy before review"
    page.keyboard.press("Escape")
    assert policy(page)==original
    assert writes(page)==[]
    no_other_commands(page)

def picker_results(dialog, query="DemoEditor"):
    dialog.locator("input[type=search]").fill(query)
    rows=dialog.locator(".picker-results .pick[data-selector-key]")
    expect(rows.first).to_be_visible(timeout=5000)
    return rows

def picker_review(page,dialog):
    dialog.locator(".dialog-actions button").last.click()
    review=active_dialog(page).filter(has=page.locator(".picker-review"))
    expect(review).to_be_visible()
    return review

def picker_apply_exact(page):
    original=policy(page)
    dialog=open_picker(page)
    before_checks=list(checks(page))
    rows=picker_results(dialog)
    expect(rows).to_have_count(2)
    assert checks(page)==before_checks,"picker render performed metadata reads"
    for row in rows.all():
        row.click()
        expect(row).to_have_attribute("aria-pressed","true")
    assert writes(page)==[]
    review=picker_review(page,dialog)
    assert writes(page)==[]
    expect(review.locator(".picker-review-list")).to_be_visible()
    review.locator(".dialog-actions button").last.click()
    page.wait_for_function("window.__lifecycleFixture.writes.length===1")
    page.wait_for_function("window.__nullora.store.policy.bubbles[0].apps.length===4")
    requested=writes(page)[0]
    assert requested["confirm"] is False
    assert {a["path"] for a in policy(page)["bubbles"][0]["apps"][2:]}=={PATHS["editorA"],PATHS["editorB"]}
    assert policy(page)["bubbles"][0]["apps"][:2]==original["bubbles"][0]["apps"]
    assert policy(page)["bubbles"][1]==original["bubbles"][1]
    assert PATHS["editorA"] in checks(page) and PATHS["editorB"] in checks(page)
    no_other_commands(page)

def picker_review_cancel(page):
    original=policy(page)
    dialog=open_picker(page)
    picker_results(dialog).first.click()
    review=picker_review(page,dialog)
    assert writes(page)==[]
    page.keyboard.press("Escape")
    assert writes(page)==[]
    assert policy(page)==original
    no_other_commands(page)

def picker_stale_and_partial(page):
    dialog=open_picker(page)
    before=list(checks(page))
    search=dialog.locator("input[type=search]")
    search.fill("oldslow")
    page.wait_for_function("window.__lifecycleFixture.searches.includes('oldslow')")
    rows=picker_results(dialog)
    expect(rows).to_have_count(2)
    page.wait_for_timeout(800)
    expect(rows).to_have_count(2)
    expect(dialog.locator(".picker-results")).not_to_contain_text("Late Fixture")
    rows=picker_results(dialog,"Partial")
    expect(rows).to_have_count(40)
    state=dialog.locator(".picker-search-state")
    expect(state).to_be_visible()
    messages=page.evaluate("async ()=>{const {t}=await import('./js/i18n.js');return [t('pick.searchIncomplete'),t('pick.searchTruncated')]}")
    for message in messages:expect(state).to_contain_text(message)
    assert checks(page)==before
    search.fill("failure")
    page.wait_for_function("window.__lifecycleFixture.searches.includes('failure')")
    expect(dialog.locator(".picker-results .pick[data-selector-key]")).to_have_count(0)
    error_label=page.evaluate("async ()=>{const {t}=await import('./js/i18n.js');return t('pick.searchFailed')}")
    expect(state).to_contain_text(error_label)
    assert writes(page)==[]
    page.keyboard.press("Escape")
    no_other_commands(page)

def picker_candidate_stale(page):
    original=policy(page)
    dialog=open_picker(page)
    picker_results(dialog).first.click()
    review=picker_review(page,dialog)
    page.evaluate("p=>window.__lifecycleFixture.presence[p]='missing'",PATHS["editorA"])
    # Both exact rows have deterministic fixture identities; if ordering differs,
    # invalidate both to ensure the selected path cannot be saved.
    page.evaluate("p=>window.__lifecycleFixture.presence[p]='missing'",PATHS["editorB"])
    before=len(checks(page))
    review.locator(".dialog-actions button").last.click()
    page.wait_for_function("old=>window.__lifecycleFixture.checks.length>old",arg=before)
    page.wait_for_timeout(250)
    assert writes(page)==[]
    assert policy(page)==original
    no_other_commands(page)

def picker_manual_modes(page):
    original=policy(page)
    dialog=open_picker(page)
    dialog.locator("[data-way=exact]").click()
    manual=dialog.locator(".picker-manual")
    field=manual.locator("input[type=text],input:not([type])").first
    before=len(checks(page))
    field.fill(PATHS["editorA"].replace("DemoEditor.exe","X"*270+".exe"))
    stage=manual.locator("button").last
    if stage.is_enabled():stage.click()
    assert len(checks(page))==before
    expect(dialog.locator(".dialog-actions button").last).to_be_disabled()
    field.fill(PATHS["editorA"])
    stage.click()
    page.wait_for_function("p=>window.__lifecycleFixture.checks.includes(p)",arg=PATHS["editorA"])
    expect(dialog.locator(".picker-selected-row")).to_have_count(1)
    dialog.locator("[data-way=name]").click()
    manual=dialog.locator(".picker-manual")
    field=manual.locator("input[type=text],input:not([type])").first
    field.fill("UniqueFixture.exe")
    manual.locator("button").last.click()
    expect(dialog.locator(".picker-selected-row")).to_have_count(2)
    review=picker_review(page,dialog)
    assert writes(page)==[]
    review.locator(".dialog-actions button").last.click()
    page.wait_for_function("window.__lifecycleFixture.writes.length===1")
    page.wait_for_function("window.__nullora.store.policy.bubbles[0].apps.length===4")
    assert {app["path"] for app in policy(page)["bubbles"][0]["apps"][2:]}=={PATHS["editorA"],"UniqueFixture.exe"}
    assert policy(page)["bubbles"][0]["apps"][:2]==original["bubbles"][0]["apps"]
    assert [w["confirm"] for w in writes(page)]==[False]
    no_other_commands(page)

def picker_preset_is_explicit_broad(page):
    original=policy(page)
    dialog=open_picker(page)
    expect(dialog.locator("input[type=file]")).to_have_count(0)
    dialog.locator("input[type=search]").fill("Claude")
    rows=dialog.locator(".picker-results .pick[data-selector-kind=broad]")
    expect(rows.first).to_be_visible()
    expect(dialog.locator(".picker-results .pick[aria-pressed=true]")).to_have_count(0)
    before=list(checks(page))
    rows.first.click()
    assert writes(page)==[]
    review=picker_review(page,dialog)
    review.locator(".dialog-actions button").last.click()
    page.wait_for_function("window.__lifecycleFixture.writes.length===1")
    page.wait_for_function("window.__nullora.store.policy.bubbles[0].apps.length===3")
    added=policy(page)["bubbles"][0]["apps"][-1]["path"]
    assert added.lower().endswith(".exe") and chr(92) not in added and "/" not in added
    assert policy(page)["bubbles"][0]["apps"][:2]==original["bubbles"][0]["apps"]
    assert checks(page)==before,"broad preset selection probed a guessed path"
    no_other_commands(page)

def compact_picker(page):
    dialog=open_picker(page)
    rows=picker_results(dialog)
    expect(rows).to_have_count(2)
    rows.first.click()
    review=picker_review(page,dialog)
    box=review.locator(".dialog-actions button").last.bounding_box()
    viewport=page.viewport_size
    assert box and 0<=box["y"] and box["y"]+box["height"]<=viewport["height"]+1
    assert review.evaluate("node=>node.scrollWidth<=node.clientWidth+2")
    page.keyboard.press("Escape")
    assert writes(page)==[]

def checks(page):
    return page.evaluate("window.__lifecycleFixture.checks")

def fixture_card(page, bubble="fixture"):
    return page.locator(f".bubble-card[data-focus-key='{bubble}']")

def open_repair(page,index=0,bubble="fixture"):
    fixture_card(page,bubble).locator(".app-row").nth(index).locator("[data-app-file-check]").click()
    dialog=active_dialog(page).filter(has=page.locator(".app-repair"))
    expect(dialog).to_be_visible()
    return dialog

def repair_status(dialog, code):
    expect(dialog.locator("[data-repair-status]")).to_have_attribute("data-repair-status",code)

def start_repair(page, index=0, candidate="Twin A"):
    before=len(checks(page))
    dialog=open_repair(page,index)
    repair_status(dialog,"missing")
    assert checks(page)[before:]==[PATHS["old"]]
    submit=dialog.locator(".dialog-actions button").last
    expect(submit).to_be_disabled()
    dialog.locator("[data-repair-search]").click()
    candidates=dialog.locator(".app-repair-candidates [data-repair-candidate]")
    expect(candidates.first).to_be_visible()
    assert candidates.count()>=2
    expect(dialog.locator(".app-repair-candidates input[type=radio]:checked")).to_have_count(0)
    expect(submit).to_be_disabled()
    partial=page.evaluate("async ()=>{const {t}=await import('./js/i18n.js');return t('repair.searchIncomplete')}")
    expect(dialog.locator("[data-repair-search-status]")).to_contain_text(partial)
    # User selects one specific candidate; there is no default replacement.
    candidate_control=dialog.get_by_role("radio",name=candidate,exact=False)
    if candidate_control.count():
        candidate_control.check()
    else:
        dialog.locator(".app-repair-candidates label").filter(has_text=candidate).click()
    status=dialog.locator("[data-repair-candidate-status]")
    expect(status).to_have_attribute("data-repair-candidate-status","found")
    expect(submit).to_be_enabled()
    overlap=page.evaluate("async ()=>{const {t}=await import('./js/i18n.js');return t('repair.overlap',{n:1})}")
    expect(dialog.locator("[data-repair-selected]")).to_contain_text(overlap)
    assert writes(page)==[]
    return dialog

def accept_repair(page, duplicate=False):
    if duplicate:
        page.evaluate("async ()=>{const m=await import('./js/store.js');window.__lifecycleFixture.configure(true);await m.loadPolicy();await m.refresh()}")
    original=policy(page)
    page.evaluate("window.__lifecycleFixture.requireConfirmation=true")
    index=2 if duplicate else 0
    selected="Twin B" if duplicate else "Twin A"
    target=PATHS["newB" if duplicate else "newA"]
    dialog=start_repair(page,index,selected)
    dialog.locator(".dialog-actions button").last.click()
    gate=active_dialog(page).filter(has=page.locator(".policy-review"))
    expect(gate).to_be_visible()
    assert [w["confirm"] for w in writes(page)]==[False]
    assert checks(page).count(target)>=2,"selected path was not freshly rechecked"
    gate.locator(".dialog-actions button").last.click()
    page.wait_for_function("window.__lifecycleFixture.writes.length===2")
    page.wait_for_function("p=>window.__nullora.store.policy.bubbles[0].apps[p.index].path===p.target",arg={"index":index,"target":target})
    changed=policy(page)
    assert changed["bubbles"][0]["apps"][index]["path"]==target
    for i,app in enumerate(original["bubbles"][0]["apps"]):
        if i!=index: assert changed["bubbles"][0]["apps"][i]==app
    assert changed["bubbles"][1]==original["bubbles"][1]
    expected={**original,"bubbles":[{**original["bubbles"][0],"apps":[changed["bubbles"][0]["apps"][i] if i==index else app for i,app in enumerate(original["bubbles"][0]["apps"])]},original["bubbles"][1]]}
    assert changed==expected,"repair changed another configured setting"
    assert [w["confirm"] for w in writes(page)]==[False,True]
    no_other_commands(page)

def cancel_repair(page, backend_gate=False):
    original=policy(page)
    if backend_gate:page.evaluate("window.__lifecycleFixture.requireConfirmation=true")
    dialog=start_repair(page)
    if backend_gate:
        dialog.locator(".dialog-actions button").last.click()
        gate=active_dialog(page).filter(has=page.locator(".policy-review"))
        expect(gate).to_be_visible()
        assert [w["confirm"] for w in writes(page)]==[False]
    page.keyboard.press("Escape")
    expect(page.locator(".dialog:not(.leaving)")).to_have_count(0)
    assert policy(page)==original
    assert [w["confirm"] for w in writes(page)]==([False] if backend_gate else [])
    no_other_commands(page)

def stale_candidate(page):
    original=policy(page)
    dialog=start_repair(page)
    before=len(checks(page))
    page.evaluate("window.__lifecycleFixture.staleCandidate=true")
    dialog.locator(".dialog-actions button").last.click()
    page.wait_for_function("old=>window.__lifecycleFixture.checks.length>old",arg=before)
    page.wait_for_timeout(250)
    assert writes(page)==[]
    assert policy(page)==original
    no_other_commands(page)

def stale_policy(page):
    original=policy(page)
    dialog=start_repair(page)
    reads=page.evaluate("window.__lifecycleFixture.calls.filter(x=>x==='policyGet').length")
    page.evaluate("window.__lifecycleFixture.alter()")
    dialog.locator(".dialog-actions button").last.click()
    page.wait_for_function("old=>window.__lifecycleFixture.calls.filter(x=>x==='policyGet').length>old",arg=reads)
    page.wait_for_timeout(400)
    assert writes(page)==[]
    assert policy(page)["bubbles"]==original["bubbles"]
    no_other_commands(page)

def pending_rollback(page):
    original=policy(page)
    page.evaluate("window.__lifecycleFixture.behavior='pending'")
    dialog=start_repair(page)
    dialog.locator(".dialog-actions button").last.click()
    page.wait_for_function("window.__lifecycleFixture.writes.length===1 && window.__nullora.store.policyPending")
    assert not page.evaluate("window.__nullora.store.policyFresh")
    assert [w["confirm"] for w in writes(page)]==[False]
    page.evaluate("window.__lifecycleFixture.settle(false)")
    page.wait_for_function("old=>!window.__nullora.store.policyPending && window.__nullora.store.policy.bubbles[0].apps[0].path===old",arg=PATHS["old"])
    assert policy(page)==original
    assert len(writes(page))==1
    no_other_commands(page)

def path_status_matrix(page):
    original=policy(page)
    assert checks(page)==[],"automatic metadata probe on Bubbles mount"
    for state in ("missing","denied","unknown","unsupported","found"):
        page.evaluate("value=>window.__lifecycleFixture.presence[value.path]=value.state",{"path":PATHS["old"],"state":state})
        before=len(checks(page))
        dialog=open_repair(page)
        repair_status(dialog,state)
        assert checks(page)[before:]==[PATHS["old"]]
        page.keyboard.press("Escape")
        expect(page.locator(".dialog:not(.leaving)")).to_have_count(0)
    before=len(checks(page))
    dialog=open_repair(page,0,"overlap")
    repair_status(dialog,"broad")
    assert len(checks(page))==before,"bare name was silently resolved/probed as a file"
    page.keyboard.press("Escape")
    assert writes(page)==[]
    assert policy(page)==original
    no_other_commands(page)

def manual_candidate_states(page):
    original=policy(page)
    dialog=open_repair(page)
    repair_status(dialog,"missing")
    dialog.locator(".app-repair-manual-details summary").click()
    field=dialog.locator("[data-repair-manual]")
    verify=dialog.locator("[data-repair-check-candidate]")
    for name,status in (("remote","unsupported"),("reparse","unsupported"),("denied","denied"),("unknown","unknown")):
        field.fill(PATHS[name])
        verify.click()
        expect(dialog.locator("[data-repair-candidate-status]")).to_have_attribute("data-repair-candidate-status",status)
        expect(dialog.locator(".dialog-actions button").last).to_be_disabled()
    # A destination already selected in this bubble is not silently merged.
    field.fill(PATHS["stay"])
    verify.click()
    expect(dialog.locator("[data-repair-candidate-status]")).to_have_attribute("data-repair-candidate-status","found")
    expect(dialog.locator(".dialog-actions button").last).to_be_disabled()
    # UNC/device or overlong manual path must not enter the metadata API.
    for bad in (r"\\server\share\Twin.exe",PATHS["editorA"].replace("DemoEditor.exe","X"*270+".exe")):
        before=len(checks(page))
        field.fill(bad)
        if verify.is_enabled():verify.click()
        page.wait_for_timeout(200)
        assert len(checks(page))==before
        expect(dialog.locator(".dialog-actions button").last).to_be_disabled()
    page.keyboard.press("Escape")
    assert writes(page)==[]
    assert policy(page)==original
    no_other_commands(page)

def compact_repair(page):
    dialog=open_repair(page)
    repair_status(dialog,"missing")
    capture=os.environ.get("NULLORA_ACCEPTANCE_SCREENSHOTS")
    if capture:
        folder=Path(capture);folder.mkdir(parents=True,exist_ok=True)
        page.screenshot(path=str(folder/"repair-initial.png"))
    submit=dialog.locator(".dialog-actions button").last
    expect(submit).to_be_disabled()
    dialog.locator("[data-repair-search]").click()
    choice=dialog.get_by_role("radio",name="Twin A",exact=False)
    expect(choice).to_be_visible()
    choice.check()
    expect(dialog.locator("[data-repair-candidate-status]")).to_have_attribute("data-repair-candidate-status","found")
    expect(submit).to_be_enabled()
    box=submit.bounding_box()
    viewport=page.viewport_size
    assert box and 0<=box["y"] and box["y"]+box["height"]<=viewport["height"]+1
    assert dialog.evaluate("node=>node.scrollWidth<=node.clientWidth+2")
    if capture:page.screenshot(path=str(folder/"repair-chosen.png"))
    page.keyboard.press("Escape")
    assert writes(page)==[]

def main(browser):
    cases=[
        ("picker selection stages and Cancel writes nothing",staged_cancel,{}),
        ("picker exact duplicate-basename candidates one reviewed save",picker_apply_exact,{}),
        ("picker review Cancel zero writes",picker_review_cancel,{}),
        ("picker latest search and partial/error handling",picker_stale_and_partial,{}),
        ("picker stale exact candidate no write",picker_candidate_stale,{}),
        ("picker manual exact versus explicit broad and long rejection",picker_manual_modes,{}),
        ("preset is explicit broad selector not guessed path",picker_preset_is_explicit_broad,{}),
        ("RU compact picker review 130%",compact_picker,{"size":(380,320),"lang":"ru","zoom":130}),
        ("repair explicit exact one-row write through backend gate",accept_repair,{}),
        ("duplicate configured selector repairs only chosen row",lambda p:accept_repair(p,True),{}),
        ("repair cancelled before policy write",cancel_repair,{}),
        ("repair backend gate cancelled",lambda p:cancel_repair(p,True),{}),
        ("stale replacement candidate no write",stale_candidate,{}),
        ("stale policy baseline no write",stale_policy,{}),
        ("pending repair rollback not repaired",pending_rollback,{}),
        ("path presence statuses and broad selector",path_status_matrix,{}),
        ("manual unsafe/unknown candidate states",manual_candidate_states,{}),
        ("RU compact repair review 130%",compact_repair,{"size":(380,320),"lang":"ru","zoom":130}),
    ]
    selected=sys.argv[1:]
    if selected:
        cases=[case for case in cases if case[0] in selected]
        assert cases,"No case matched"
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
    print("PASS selected independent app lifecycle acceptance checks; isolated fixture only")
