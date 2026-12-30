"""Independent browser acceptance of the local Process Inspector.
Only the inert preview transport is replaced, never production modules or their decisions.
Requires Python Playwright and local Edge. No native bridge, external endpoint, or user profile.
Run: python -B crates/nullora-ui/tests/preview-process-evidence-acceptance.py
"""
import json
import runpy
import sys
from pathlib import Path
from urllib.parse import urlsplit

H = runpy.run_path(str(Path(__file__).with_name("preview-functional.py")))
EDGE, UI, PREFS, expect, nav, sync_playwright = (
    H[k] for k in ("EDGE", "UI", "PREFS", "expect", "nav", "sync_playwright")
)
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(errors="backslashreplace")
DIRECT = r"C:\FixtureLocalOnly\One\Client.exe"
SECOND = r"D:\FixtureLocalOnly\Two\Client.exe"
HELPER = "C:\\FixtureLocalOnly\\" + "ТолькоЛокально_"*12 + "\\msedgewebview2.exe"
SECRET = ["FixtureLocalOnly", "СекретноеИмя", "Client.exe", "msedgewebview2.exe",
          "powershell.exe", "SYNTH-PRIVATE-SESSION", "203.0.113.212", "429488001",
          "18446744073709544444", "bubble-private"]
ROLES = ("configured", "descendant")
CALLS_ALLOWED = {"status", "log", "policyGet"}
FIXTURE = r"""
  const F=window.__peQA={
    calls:[], wait:0, seq:[], paths:__PATHS__,
    configure(mode,variant) {
      this.calls=[]; this.seq=[];
      const [first,second,helper]=this.paths;
      const app=(name,path)=>({name,path});
      const b=(id,name,enabled,apps)=>({id,name,enabled,apps,preset:null});
      policy.mode=mode;policy.bubbles=[b('src','СекретноеИмя A',true,[app('Duplicate label',first),app('Duplicate label',second)]),
        b('dst','СекретноеИмя B',true,[app('Duplicate label',helper)]),
        b('disabled','Disabled',false,[]),b('bubble-private','СекретноеИмя X',true,[])];
      if(mode==='whole')policy.wholePc={peers:[]};
      Object.assign(status,{state:'OK',mode,dryRun:false,checksEnabled:true,busy:null,dead:false,
        tunnel:{alias:'fixture'},lastCheck:{ok:true,viaTunnel:true,agoS:1,ms:12},lastFailure:null,canary:null,bubbleServers:{},
        rules:{set:'normal',verified:true,filters:20,coveredApps:{src:[first,second],dst:[helper]},reservedApps:{src:[],dst:[],disabled:[],'bubble-private':[]},
          learned:{src:17},paths:[first,second,helper]},bubble:{processes:[],coveredProcesses:[]}});
      const r=(bubbleId,pid,start,role,sharedKind,name,path,rule)=>({bubbleId,pid,start,role,sharedKind,name,path,rule});
      const rows=[
        r('src',429488001,'18446744073709544444','configured','none','Client.exe',first,'verifiedPath'),
        r('src',429488002,'18446744073709544443','configured','none','Client.exe',second,'verifiedPath'),
        r('src',429488003,'18446744073709544442','descendant','browser','msedgewebview2.exe',helper,'verifiedPath'),
        r('src',429488004,'18446744073709544441','descendant','interpreterOrSystem','powershell.exe',null,'unknown'),
        r('dst',429488003,'18446744073709544442','configured','browser','msedgewebview2.exe',helper,'verifiedPath')];
      const e=status.processEvidence={version:1,session:'SYNTH-PRIVATE-SESSION',policyRevision:1,generation:7,outcome:'sampled',
        ageMs:100,partial:false,truncated:false,rows};
      if(variant==='absent')delete status.processEvidence;
      if(variant==='unavailable')Object.assign(e,{generation:0,outcome:'unavailable',ageMs:null,rows:[]});
      if(variant==='old')e.ageMs=11000;
      if(variant==='partial')e.partial=true;
      if(variant==='truncated')e.truncated=true;
      if(variant==='retained')e.outcome='retained';
      if(variant==='malformed')e.rows[0].start='bad';
      if(variant==='dry')status.dryRun=true;
      if(variant==='unverified')status.rules.verified=false;
      if(variant==='missingReservation')delete status.rules.reservedApps.disabled;
      if(variant==='failed')status.lastFailure={text:'Private 203.0.113.212'};
      if(variant==='empty')e.rows=[];
      if(variant==='large'){
        e.rows=Array.from({length:256},(_,i)=>({...rows[i%4],pid:3000+i,start:String(5000+i)}));e.truncated=true;
      }
    },
    setE(patch){Object.assign(status.processEvidence,patch);},
    next(){const e=status.processEvidence;e.generation++;e.ageMs=50;
      e.rows=e.rows.slice(1).map(r=>({...r}));
      e.rows.push({...e.rows[0],pid:429488005,start:'18446744073709544440'});},
    reset(){this.calls.length=0;}, status,policy
  };
"""

def route_request(route):
    parsed=urlsplit(route.request.url)
    if parsed.scheme!="https" or parsed.netloc!="nullora.test" or parsed.path!="/js/preview.js":
        return H["route_request"](route)
    src=(UI/"js/preview.js").read_text(encoding="utf-8")
    mark="window.__mock = status;"
    assert src.count(mark)==1
    src=src.replace(mark,mark+FIXTURE.replace("__PATHS__",json.dumps([DIRECT,SECOND,HELPER])))
    mark="async svc(req) {"
    assert src.count(mark)==1
    src=src.replace(mark,mark+"""
      F.calls.push(req.cmd);
      if(req.cmd==='status' && F.seq.length){
        const snap=structuredClone(status),step=F.seq.shift();
        if(step.delay)await new Promise(r=>setTimeout(r,step.delay));
        if(step.fail)throw new Error('redacted fixture transport failure');
        return {pipe:'preview',data:snap};
      }
    """)
    src=src.replace("data: status };","data: structuredClone(status) };")
    route.fulfill(status=200,content_type="text/javascript",body=src)

def fresh(browser,*,mode="bubble",variant="base",lang="en",size=(1100,720),zoom=100,theme="dark",extra=None):
    ctx=browser.new_context(viewport={"width":size[0],"height":size[1]},service_workers="block",reduced_motion="reduce")
    ctx.route("**/*",route_request)
    initial={**PREFS,"lang":lang,"zoom":zoom,"theme":theme,"size":"compact" if size[0]<=440 else "normal",**(extra or {})}
    ctx.add_init_script("Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false});localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(initial))+");")
    ctx.add_init_script("window.__peClips=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.__peClips.push(text)}}});")
    p=ctx.new_page();errors=[];external=[]
    p.on("pageerror",lambda e: errors.append(str(e)))
    p.on("request",lambda r:external.append(r.url) if urlsplit(r.url).netloc not in ("nullora.test","") else None)
    p.goto("https://nullora.test/")
    p.wait_for_function("window.__nullora&&window.__nullora.store.policy&&!window.__TAURI__")
    p.evaluate("async ([mode,v])=>{const m=await import('./js/store.js');window.__peQA.configure(mode,v);await m.loadPolicy();await m.refresh()}",[mode,variant])
    nav(p,"bubbles")
    expect(card(p,"src")).to_be_visible()
    return ctx,p,errors,external

def card(p,b="src"):return p.locator('.bubble-card[data-focus-key="'+b+'"]')
def open_inspector(p,bubble="src"):
    card(p,bubble).locator("[data-evidence-open]").click()
    span=p.locator("[data-process-evidence]").last
    expect(span).to_be_visible()
    return span
def healthy(p,errs,external):
    assert not errs and not external,(errs,external)
    calls=p.evaluate("window.__peQA.calls")
    assert set(calls)<=CALLS_ALLOWED,calls
def no_private(text):
    assert not [s for s in SECRET if s in text],text
def change(p,js):p.evaluate("()=>{"+js+"}")
def key(p):return p.locator("[data-evidence-state]").get_attribute("data-evidence-state")
def report(p,d):
    d.locator("[data-evidence-report]").click()
    r=p.locator("[data-evidence-preview]").last
    expect(r).to_be_visible()
    rendered=r.evaluate("n=>n.innerText+' '+Array.from(n.querySelectorAll('textarea,input')).map(x=>x.value).join(' ')")
    no_private(rendered)
    return r


def t(page,key):
    return page.evaluate("async k=>(await import('./js/i18n.js')).t(k)",key)

def cached(d):d.locator("[data-evidence-refresh]").click()
def wait_state(d,state):expect(d.locator("[data-evidence-state]")).to_have_attribute("data-evidence-state",state)
def ensure_unknown(d,p):
    expect(d.get_by_text(t(p,"evidence.rule.verifiedPath"),exact=True)).to_have_count(0)
    expect(d.get_by_text(t(p,"evidence.rule.notInPlan"),exact=True)).to_have_count(0)
def rows(d):return d.locator("[data-evidence-row]")
def selected(d,val):
    d.locator("[data-evidence-filter]").select_option(val)
def closed(p):
    expect(p.locator("[data-process-evidence]:visible")).to_have_count(0)
def short_counts(d,language="en"):
    return d.locator("[data-evidence-comparison]").inner_text().lower()

def membership_and_filter(p):
    d=open_inspector(p);wait_state(d,"ready");expect(rows(d)).to_have_count(4)
    for (val,n,role) in [("configured",2,"configured"),("descendant",2,"descendant"),("shared",2,None),("all",4,None)]:
        selected(d,val);expect(rows(d)).to_have_count(n)
        if role:
            assert set(rows(d).evaluate_all("(xs)=>xs.map(x=>x.dataset.evidenceRole)"))=={role}
    assert rows(d).get_by_text(t(p,"evidence.multiBubble"),exact=True).count()>0
    p.keyboard.press("Escape");closed(p)
    expect(card(p).locator("[data-evidence-open]")).to_be_focused()
    d=open_inspector(p,"dst");wait_state(d,"ready");expect(rows(d)).to_have_count(1)
    expect(rows(d).first).to_have_attribute("data-evidence-role","configured")
    assert rows(d).get_by_text(t(p,"evidence.multiBubble"),exact=True).count()==1

def private_details(p):
    d=open_inspector(p)
    expect(rows(d)).to_have_count(4)
    assert DIRECT not in d.inner_text() and "429488001" not in d.inner_text()
    control=rows(d).first.locator("[data-evidence-local]")
    if not control.count():control=d.locator("[data-evidence-local]").first
    control.click()
    expect(d.get_by_text(DIRECT,exact=False).first).to_be_visible()
    assert "429488001" in d.inner_text()
    # Read the actual report the user would see/copy, not the underlying model.
    r=report(p,d)
    assert "summary" in r.locator("textarea").input_value().lower()
    p.keyboard.press("Escape")
    expect(d).to_be_visible()

def compare_pair(p):
    d=open_inspector(p);wait_state(d,"ready")
    cached(d)
    expect(d.locator("[data-evidence-comparison]")).to_contain_text(t(p,'evidence.same'))
    change(p,"window.__peQA.next();")
    cached(d)
    expect(d.locator("[data-evidence-comparison]")).to_contain_text("Added: 1")
    assert "removed: 1" in short_counts(d) and "unchanged: 3" in short_counts(d),short_counts(d)
    report(p,d)

def no_cross_epoch(p):
    d=open_inspector(p);wait_state(d,"ready")
    change(p,"window.__peQA.next();window.__peQA.setE({session:'SYNTH-PRIVATE-SESSION-2'});")
    cached(d)
    expect(d.locator("[data-evidence-comparison]")).to_contain_text(t(p,"evidence.noComparison"))
    change(p,"window.__peQA.next();window.__peQA.setE({policyRevision:2});")
    cached(d)
    expect(d.locator("[data-evidence-comparison]")).to_contain_text(t(p,"evidence.noComparison"))
    report(p,d)

def partial_compare(p):
    d=open_inspector(p);wait_state(d,"ready")
    change(p,"window.__peQA.next();window.__peQA.setE({truncated:true,rows:[]})")
    cached(d);wait_state(d,"partial");ensure_unknown(d,p)
    assert t(p,"evidence.noObserved") not in d.inner_text(), "Missing records in truncated sample cannot imply process absent"
    assert "removed: " not in short_counts(d)
    report(p,d)

def nack_rules(p):
    d=open_inspector(p)
    expect(rows(d)).to_have_count(4)
    ensure_unknown(d,p)
    report(p,d)

def state_case(p,state):
    d=open_inspector(p);wait_state(d,state);ensure_unknown(d,p)
    assert "removed: " not in short_counts(d)
    r=report(p,d)
    if state in ("unavailable","test","whole","invalid"):
        assert "Observed processes:" not in r.locator("textarea").input_value()

def disabled_scope(p):
    d=open_inspector(p,"disabled");wait_state(d,"disabled");expect(rows(d)).to_have_count(0)
    ensure_unknown(d,p)

def scoped_report(p):
    d=open_inspector(p,"dst");wait_state(d,"ready");expect(rows(d)).to_have_count(1)
    r=report(p,d)
    assert "429488002" not in r.inner_text()

def no_persistence(p):
    d=open_inspector(p);wait_state(d,"ready");change(p,"window.__peQA.next()");cached(d)
    expect(d.locator("[data-evidence-comparison]")).to_contain_text("Added: 1")
    p.keyboard.press("Escape");closed(p)
    assert not p.evaluate("Object.entries(localStorage).some(([k,v])=>v.includes('FixtureLocalOnly')||v.includes('429488003')||v.includes('SYNTH-PRIVATE-SESSION'))")
    p.reload();p.wait_for_function("window.__nullora && window.__nullora.store.policy")
    p.evaluate("async()=>{const m=await import('./js/store.js');window.__peQA.configure('bubble','base');await m.loadPolicy();await m.refresh()}")
    nav(p,"bubbles");d=open_inspector(p);wait_state(d,"ready")
    expect(d.locator("[data-evidence-comparison]")).to_contain_text(t(p,"evidence.noComparison"))

def open_check(p):
    d=open_inspector(p);wait_state(d,"ready")
    change(p,"window.__peQA.reset()");d.locator("[data-evidence-check]").click()
    expect(p.locator("#page")).to_have_attribute("data-page","check")
    assert not {"rescan","check","diagnose","policySet","protectNow"}.intersection(p.evaluate("window.__peQA.calls"))

def stale_hedge(p):
    d=open_inspector(p);wait_state(d,"ready")
    change(p,"window.__peQA.next();window.__peQA.setE({outcome:'retained',ageMs:200});")
    cached(d);wait_state(d,"retained");ensure_unknown(d,p)
    report(p,d)

def layout(p):
    d=open_inspector(p);expect(rows(d).first).to_be_visible()
    x=d.evaluate("""n=>{const box=n.closest('.dialog'),b=box.getBoundingClientRect(),scroll=box.querySelector('.dialog-body');return {r:b.right,b:b.bottom,x:b.left,y:b.top,w:innerWidth,h:innerHeight,o:scroll.scrollWidth-scroll.clientWidth}}""")
    assert x["x"]>=-2 and x["y"]>=-2 and x["r"]<=x["w"]+2 and x["b"]<=x["h"]+2 and x["o"]<=2,x
    report(p,d);p.keyboard.press("Escape");expect(d).to_be_visible()
    p.keyboard.press("Escape");closed(p)
    nav(p,"home")
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth+2 && document.documentElement.scrollHeight <= innerHeight+2")

def pending_drift(p):
    d=open_inspector(p)
    change(p,"window.__peQA.seq=[{delay:650}];window.__peQA.setE({generation:11});")
    cached(d)
    p.evaluate("""async()=>{const m=await import('./js/store.js');const f=window.__peQA;f.policy.bubbles=f.policy.bubbles.filter(b=>b.id!=='src');await m.loadPolicy();}""")
    p.wait_for_timeout(800)
    # No stale rows or local facts may be attributed to a removed bubble.
    if d.is_visible():
        assert not rows(d).count() and DIRECT not in d.inner_text()
        p.keyboard.press("Escape");closed(p)
    assert card(p,"src").count()==0

def report_clipboard(p):
    d=open_inspector(p);wait_state(d,"ready")
    change(p,"window.__peQA.next()");cached(d)
    expect(d.locator("[data-evidence-comparison]")).to_contain_text("Added: 1")
    p.wait_for_timeout(1100) # The clock/receipt projection redraws the view.
    r=report(p,d);v=r.locator("textarea").input_value()
    assert "rows added: 1; removed: 1; unchanged: 3" in v.lower(),v
    p.locator(".dialog:not(.leaving)").last.get_by_role("button",name=t(p,"evidence.copy"),exact=True).click()
    actual=p.evaluate("window.__peClips")
    assert actual==[v],actual
    no_private(actual[0])

def report_drift(p):
    d=open_inspector(p);wait_state(d,"ready")
    r=report(p,d);text=r.locator("textarea").input_value()
    assert "Path in verified rules: 3" in text,text
    p.evaluate("async()=>{const f=window.__peQA;f.status.rules.verified=false;await(await import('./js/store.js')).refresh()}")
    # Once the preview loses its supporting evidence, previous positive counts
    # must either be revoked or explicitly presented as historical, not current.
    p.wait_for_function("""()=>{const r=document.querySelector('[data-evidence-preview] textarea');return !r||!r.value.includes('Path in verified rules: 3')||r.value.toLowerCase().includes('historical')}""",timeout=2000)
    assert not p.evaluate("window.__peClips")

def compare_drift(p):
    d=open_inspector(p);wait_state(d,"ready");change(p,"window.__peQA.next()");cached(d)
    c=d.locator("[data-evidence-comparison]");expect(c).to_contain_text("Added: 1")
    p.evaluate("""async()=>{const f=window.__peQA;f.status.processEvidence.rows=f.status.processEvidence.rows.filter(r=>r.pid!==429488002);await(await import('./js/store.js')).refresh()}""")
    # Same generation contradicts the captured membership set: no valid
    # earlier comparison should remain pinned to the changed row list.
    expect(c).not_to_contain_text("Added: 1")
    r=report(p,d)
    assert "Rows added: 1" not in r.locator("textarea").input_value()


def aged_in_place(p):
    d=open_inspector(p);wait_state(d,"ready")
    p.evaluate("""async()=>{const f=window.__peQA,e=f.status.processEvidence,t0=performance.now();
      Object.defineProperty(e,'ageMs',{enumerable:true,configurable:true,get:()=>4500+Math.ceil(performance.now()-t0)});
      await(await import('./js/store.js')).refresh();}""")
    wait_state(d,"stale");ensure_unknown(d,p)
    assert t(p,"evidence.noObserved") not in d.inner_text()
    report(p,d)

def paged_rows(p):
    d=open_inspector(p);wait_state(d,"partial");ensure_unknown(d,p)
    expect(rows(d)).to_have_count(24)
    more=d.locator("[data-evidence-more]");more.click();expect(rows(d)).to_have_count(48)
    selected(d,"descendant");expect(rows(d)).to_have_count(24)
    while more.is_visible():more.click()
    expect(rows(d)).to_have_count(128)
    assert d.locator("[data-evidence-filter]").evaluate("n=>document.activeElement===n")
    report(p,d)


CASES=[
    ("aged_in_place",aged_in_place,{}),("paged_rows",paged_rows,{"variant":"large"}),
    ("report_clipboard",report_clipboard,{}),("report_drift",report_drift,{}),("compare_drift",compare_drift,{}),
    ("membership_and_filter",membership_and_filter,{}),("private_details",private_details,{}),
    ("compare_pair",compare_pair,{}),("no_cross_epoch",no_cross_epoch,{}),
    ("partial_compare",partial_compare,{}),("no_persistence",no_persistence,{}),
    ("stale_hedge",stale_hedge,{}),("scoped_report",scoped_report,{}),
    ("open_check",open_check,{}),("disabled_scope",disabled_scope,{}),("pending_drift",pending_drift,{}),
    ("compact_ru",layout,{"size":(380,520),"zoom":130,"theme":"dark","lang":"ru"}),
    ("compact_light",layout,{"size":(640,420),"zoom":130,"theme":"light","lang":"en"}),
    ("unverified",nack_rules,{"variant":"unverified"}),("failed",nack_rules,{"variant":"failed"}),
    ("missing_reservation",nack_rules,{"variant":"missingReservation"}),
]
for variant,state in [("absent","unavailable"),("unavailable","unavailable"),("old","stale"),("partial","partial"),
                      ("truncated","partial"),("retained","retained"),("malformed","invalid"),("dry","test")]:
    CASES.append((variant,lambda p,s=state:state_case(p,s),{"variant":variant}))
CASES.append(("whole",lambda p:state_case(p,"whole"),{"mode":"whole"}))

def main():
    failed=[]
    requested=set(sys.argv[1:])
    cases=[x for x in CASES if not requested or x[0] in requested]
    if not cases:raise SystemExit("Unknown test selection")
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(EDGE),
            args=["--disable-background-networking","--no-first-run","--disable-features=OptimizationHints,MediaRouter"])
        try:
            for name,test,opts in cases:
                ctx,p,errs,external=fresh(browser,**opts);p.set_default_timeout(4500)
                try:
                    test(p);healthy(p,errs,external);print("PASS",name,flush=True)
                except Exception as e:
                    print("FAIL",name,repr(str(e).split("Aria snapshot:",1)[0]),flush=True);failed.append(name)
                finally:ctx.close()
        finally:browser.close()
    print(f"{len(cases)-len(failed)}/{len(cases)} isolated browser scenarios; no native networking tested.",flush=True)
    return bool(failed)

if __name__=="__main__":
    raise SystemExit(main())
