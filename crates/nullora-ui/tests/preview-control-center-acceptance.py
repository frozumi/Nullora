"""Independent 2.0 Control Center acceptance, synthetic native IPC in isolated Edge.
Production HTML, CSS, JS and API wrappers are loaded unchanged. No Tauri or live
VPN, profile files, real clipboard, process launch, network, OS settings or service.
Run: python -B crates/nullora-ui/tests/preview-control-center-acceptance.py
"""
import json
import runpy
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit

H=runpy.run_path(str(Path(__file__).with_name("preview-functional.py")))
EDGE,UI,PREFS,expect,nav,sync_playwright=(H[k] for k in ("EDGE","UI","PREFS","expect","nav","sync_playwright"))
if hasattr(sys.stdout,"reconfigure"):sys.stdout.reconfigure(errors="backslashreplace")
PRIVATE=("SYNTH-RAW-CONFIG","SYNTH-PRIVATE-ENDPOINT","SYNTH-SUBSCRIPTION-TOKEN",
         "SYNTH-PRIVATE-CERT","203.0.113.201","<img src=x onerror=alert(1)>")
PURE_NATIVE={"set_tray_language","set_tray_notifications","build_info","run_at_login","window_shell_ready",
             "font_cache_status","font_bytes"}
PURE_SVC={"status","policyGet","log"}
FIXTURE=r"""
(() => {
  const F=window.__centerQA={
    calls:[],events:[],clips:[],forbidden:[],status:null,policy:null,
    session:'fixture-session-A',revision:4,catalogBehavior:'normal',previewBehavior:'normal',
    actionBehavior:'normal',delay:0,clipboardReadCount:0,drafts:new Map(),
    profiles:[
      {id:'fixture-one',name:'Demo saved connection',kind:'vless',security:'reality',transport:'tcp',source:'clipboard',status:'stored',canConnect:false},
      {id:'fixture-sub',name:'Demo subscription',kind:'subscription',security:null,transport:null,source:'clipboard',status:'sourceStored',canConnect:false}
    ],
    external:{state:'unique',ageMs:200,candidateCount:1,truncated:false,candidates:[{kind:'happ',name:'Fixture network tunnel',selected:true}]},
    private:'vless://SYNTH-RAW-CONFIG@SYNTH-PRIVATE-ENDPOINT:443?pbk=SYNTH-PRIVATE-CERT#SYNTH-SUBSCRIPTION-TOKEN',
    changeEpoch(){this.session='fixture-session-B';this.revision++;this.drafts.clear();},
    resetCalls(){this.calls.length=0;},
    stamp(){return {version:1,session:this.session,revision:this.revision};},
    current(args){return args?.session===this.session&&args?.revision===this.revision;},
    catalog(){
      if(this.catalogBehavior==='unavailable')throw new Error('Unsupported: '+this.private);
      const data={...this.stamp(),profiles:structuredClone(this.profiles),capabilities:{clipboardImport:true,subscriptionFetch:false,connectionActivation:false}};
      if(this.catalogBehavior==='hostile')return {...data,rawUri:this.private,unknownPrivate:'SYNTH-PRIVATE-CERT'};
      if(this.catalogBehavior==='invalid')return {...data,version:999,profiles:[{...data.profiles[0],name:this.private}]};
      return data;
    },
    async preview(){
      this.clipboardReadCount++;
      if(this.previewBehavior==='reject')throw new Error(this.private);
      const data={...this.stamp(),draftId:'fixture-draft-'+this.clipboardReadCount,profiles:[
        {name:'New fixture connection',kind:'vless',security:'tls',transport:'ws',status:'stored',canConnect:false},
        {name:'New fixture subscription',kind:'subscription',security:null,transport:null,status:'sourceStored',canConnect:false}
      ],skipped:1};
      if(this.previewBehavior==='hostile')data.rawUri=this.private;
      if(this.previewBehavior==='invalid')data.version=999;
      if(this.previewBehavior==='invalidKind')data.profiles[0].kind='script';
      this.drafts.set(data.draftId,structuredClone(data));
      if(this.delay)await new Promise(r=>setTimeout(r,this.delay));
      return data;
    },
    commit(args){
      const draft=this.drafts.get(args.draftId);
      if(!this.current(args)||!draft||draft.revision!==this.revision||draft.session!==this.session||this.actionBehavior==='reject')throw new Error('stale fixture '+this.private);
      this.profiles.push(...draft.profiles.map((profile,i)=>({...profile,source:'clipboard',id:args.draftId+'-'+i})));
      this.drafts.delete(args.draftId);this.revision++;return this.catalog();
    },
    cancel(args){this.drafts.delete(args.draftId);return true;},
    rename(args){
      if(!this.current(args)||this.actionBehavior==='reject')throw new Error('stale fixture '+this.private);
      const found=this.profiles.find(p=>p.id===args.id);if(!found)throw new Error('missing');
      found.name=args.name;this.revision++;return this.catalog();
    },
    remove(args){
      if(!this.current(args)||this.actionBehavior==='reject')throw new Error('stale fixture '+this.private);
      this.profiles=this.profiles.filter(p=>p.id!==args.id);this.revision++;return this.catalog();
    }
  };
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{F.clips.push(text)},
     readText:async ()=>{F.forbidden.push('web-clipboard-read');throw Error('disabled by fixture')}},configurable:true});
  // Existing browser transport supplies the legacy service mock. The simulated
  // native adapter only delegates pure legacy status/policy/log requests.
  let preview;
  async function getLegacy() {
    if(!preview) {
      preview=import('/js/preview.js').then(async mod=>{const legacy=mod.createPreview();
      const initial=(await legacy.svc({cmd:'policyGet'})).data;
      F.policy=structuredClone(initial);F.status=window.__mock;
      F.status.version='2.0.0';F.status.dryRun=false;F.status.state='OK';F.status.lastFailure=null;
      F.status.checksEnabled=true;F.status.rules={...F.status.rules,verified:true,filters:20,reservedApps:{claude:[],discord:[]}};
      F.status.canary={leaked:false,agoS:1};return legacy;});
    }
    return await preview;
  }
  async function invoke(cmd,args={}){
    F.calls.push({cmd,args:structuredClone(args)});
    switch(cmd){
      case 'svc': {
        const legacy=await getLegacy();const req=args.req||{};
        if(req.cmd==='status'){
          const s=structuredClone(F.status);s.mode=F.policy.mode;
          if(F.external)s.connectionCenter={version:1,external:structuredClone(F.external),managed:{activationAvailable:false}};
          else delete s.connectionCenter;
          return {pipe:'nullora',data:s};
        }
        if(req.cmd==='policyGet')return {pipe:'nullora',data:structuredClone(F.policy)};
        if(req.cmd==='log'){const result=await legacy.svc(req);return {...result,pipe:'nullora'};}
        if(req.cmd==='setHistoryRetention'){
          const r=F.status.historyRetention;
          if(!F.allowRetention||!r||req.confirm!==true||req.expectedSession!==r.session||req.expectedRevision!==r.revision||
             !(req.days===null||Number.isInteger(req.days)&&req.days>=7&&req.days<=90))throw new Error('Rejected fixture retention');
          const pending=F.retentionBehavior==='pending';
          F.status.historyRetention={...r,revision:String(BigInt(r.revision)+1n),configuredDays:req.days,
            days:req.days===null||pending?null:req.days,
            state:req.days===null?'off':pending?'cleanupPending':'active',
            enforced:req.days!==null&&!pending,lastSweepAt:req.days===null||pending?null:Date.now()};
          if(F.retentionBehavior==='lost')throw new Error('Synthetic transport disconnected');
          return {pipe:'nullora',data:structuredClone(F.status.historyRetention)};
        }
        F.forbidden.push('svc:'+req.cmd);throw new Error('Forbidden fixture service mutation');
      }
      case 'set_tray_language':case 'set_tray_notifications':return true;
      case 'window_shell_ready':
        if(Object.keys(args).length){F.forbidden.push('window_shell_ready:args');throw new Error('Invalid fixture presentation signal');}
        return null; // The generic preview window already is visible; no native action.
      case 'build_info':return null;
      case 'run_at_login':return false;
      case 'font_cache_status':return {id:args.id,status:'missing'};
      case 'font_bytes':return [];
      case 'connection_profile_preflight':
        if(!F.current(args)||!F.profiles.some(p=>p.id===args.id&&p.kind==='vless'))throw new Error('stale');
        if(F.preflightDelay)await new Promise(resolve=>setTimeout(resolve,F.preflightDelay));
        if(F.preflightBehavior==='superseded'){F.changeEpoch();return 'prepared';}
        if(F.preflightBehavior==='unknown')return {raw:F.private};
        return F.preflightBehavior||'prepared';
      case 'connection_catalog':return F.catalog();
      case 'connection_import_preview':return await F.preview();
      case 'connection_import_commit':return F.commit(args);
      case 'connection_import_cancel':return F.cancel(args);
      case 'connection_rename_profile':return F.rename(args);
      case 'connection_remove_profile':return F.remove(args);
      default:F.forbidden.push(cmd);throw new Error('Forbidden fixture invoke '+cmd);
    }
  }
  const win={setSize:async()=>{},setTheme:async()=>{},unmaximize:async()=>{},isVisible:async()=>true,
    isMinimized:async()=>false,minimize:async()=>{},toggleMaximize:async()=>{},hide:async()=>{}};
  const tauri={core:{invoke},window:{getCurrentWindow:()=>win},dpi:{LogicalSize:class{constructor(w,h){this.width=w;this.height=h}}},
    event:{listen:async(name,cb)=>{F.events.push({name,cb});return ()=>{}}}};
  Object.defineProperty(window,'__TAURI__',{value:tauri,writable:false});
})();
"""

def route_request(route):
    parsed=urlsplit(route.request.url)
    if parsed.scheme!="https" or parsed.netloc!="nullora.test":
        route.abort()
        return
    if parsed.path in ("","/","/index.html"):
        csp=json.loads((UI.parent/"tauri.conf.json").read_text(encoding="utf-8-sig"))["app"]["security"]["csp"]
        route.fulfill(status=200,content_type="text/html",path=str(UI/"index.html"),
                      headers={"Content-Security-Policy":csp})
        return
    H["route_request"](route)

def wait_state(page, expression, timeout=4500):
    """Poll a static test predicate over DevTools, without eval in the page or relaxing its CSP."""
    deadline = time.monotonic() + timeout / 1000
    while True:
        if page.evaluate("() => Boolean(" + expression + ")"):
            return
        if time.monotonic() >= deadline:
            raise AssertionError("Timed out waiting for fixture state: " + expression)
        time.sleep(0.04)


def fresh(browser,*,lang="en",size=(1100,720),zoom=100,theme="dark",variant="base",extra=None):
    ctx=browser.new_context(viewport={"width":size[0],"height":size[1]},service_workers="block",reduced_motion="reduce")
    ctx.route("**/*",route_request)
    initial={**PREFS,"lang":lang,"zoom":zoom,"theme":theme,"size":"compact" if size[0]<=440 else "normal",**(extra or {})}
    ctx.add_init_script("localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(initial))+");"+FIXTURE)
    p=ctx.new_page();errs=[];external=[]
    p.on("pageerror",lambda e:errs.append(str(e)))
    p.on("request",lambda r:external.append(r.url) if urlsplit(r.url).netloc not in ("nullora.test","") else None)
    p.goto("https://nullora.test/")
    wait_state(p, "window.__centerQA?.policy && window.__centerQA?.status",timeout=5500)
    if variant!="base":
        update={
            "legacy":"window.__centerQA.external=null;window.__centerQA.catalogBehavior='unavailable';",
            "ambiguous":"window.__centerQA.external={state:'ambiguous',ageMs:100,candidateCount:2,truncated:false,candidates:[{kind:'happ',name:'Tunnel A',selected:false},{kind:'other',name:'Tunnel B',selected:false}]};",
            "unavailable":"window.__centerQA.external={state:'unavailable',ageMs:null,candidateCount:null,truncated:false,candidates:[]};",
            "old":"window.__centerQA.external.ageMs=250000;",
            "hostile":"window.__centerQA.catalogBehavior='hostile';window.__centerQA.previewBehavior='hostile';",
            "invalid":"window.__centerQA.catalogBehavior='invalid';",
        }[variant]
        p.evaluate("async()=>{"+update+"; await(await import('/js/store.js')).refresh()}")
    p.set_default_timeout(4500)
    return ctx,p,errs,external

def native(p,cmd=None):
    data=p.evaluate("structuredClone(window.__centerQA.calls)")
    return [x for x in data if cmd is None or x["cmd"]==cmd]
def request(p,cmd):return [x["args"] for x in native(p,cmd)]
def change(p,js):p.evaluate("()=>{"+js+"}")
def healthy(p,errs,external):
    assert not errs and not external,(errs,external)
    assert not p.evaluate("window.__centerQA.forbidden")
def no_private(p):
    data=p.evaluate("""()=>document.body.innerText+' '+Array.from(document.querySelectorAll('input,textarea')).map(x=>x.value).join(' ')+' '+JSON.stringify(localStorage)""")
    for marker in PRIVATE:assert marker not in data, marker
def no_mutation(p):
    assert not any(c["cmd"] in ("connection_import_commit","connection_remove_profile","connection_rename_profile","connection_connect","connection_disconnect")
                   or (c["cmd"]=="svc" and c["args"]["req"]["cmd"] not in PURE_SVC) for c in native(p))
def tr(p,key):return p.evaluate("async k=>(await import('/js/i18n.js')).t(k)",key)

def navigate(p,page):
    item=p.locator(f".nav-item[data-page={page}]")
    if p.locator("html").get_attribute("data-look-style") == "glass":
        expect(item).to_be_visible()
        item.click()
    elif item.count() and item.is_visible():
        item.click()
    else:
        p.locator(".nav-item[data-page=settings]").click()
        p.locator("[data-open-"+page+"]").click()
    expect(p.locator("#page")).to_have_attribute("data-page",page)
def center(p):
    navigate(p,"connections")
    el=p.locator("[data-connection-center]")
    expect(el).to_be_visible()
    return el
def active_dialog(p):return p.locator(".dialog:not(.leaving)").last
def draft(p):
    p.locator("[data-connection-import]").click()
    d=p.locator("[data-connection-draft]").last
    expect(d).to_be_visible()
    return d
def modal_submit(p):
    # Explicit reviewed submission is the solid action in production dialog.
    d=active_dialog(p)
    d.locator(".dialog-actions .btn.solid").click()
def dialog_cancel(p):
    p.keyboard.press("Escape")
    expect(p.locator(".dialog:not(.leaving)")).to_have_count(0)


def wait_catalog(p,state="ready"):
    expect(p.locator("[data-connection-catalog]")).to_have_attribute("data-connection-catalog",state)

def expect_exact_args(args,allowed):
    assert set(args)==set(allowed),(set(args),set(allowed))

def selection_scoped(p,scope):
    return [x for x in native(p) if x["cmd"]==scope]

def projection_case(p,variant="base"):
    center(p)
    wait_catalog(p,{"legacy":"unavailable","hostile":"invalid","invalid":"invalid"}.get(variant,"ready"))
    expected={"legacy":"legacy","ambiguous":"ambiguous","old":"stale","unavailable":"unavailable"}.get(variant,"unique")
    expect(p.locator("[data-connection-external]")).to_have_attribute("data-connection-external",expected)
    if variant in ("legacy","hostile","invalid"):
        expect(p.locator("[data-connection-import]")).to_be_disabled()
    if expected!="unique":
        assert p.locator("[data-connection-guard]").get_attribute("data-connection-guard")!="checked"
    assert p.locator("[data-connection-connect]:enabled,[data-connection-disconnect]:enabled").count()==0
    assert not native(p,"connection_import_preview")
    no_private(p);no_mutation(p)

def profile_preflight(p,kind):
    center(p);wait_catalog(p)
    button=p.locator('[data-connection-inspect]')
    expect(button).to_have_count(1)
    assert not request(p,'connection_profile_preflight')
    if kind!='prepared':change(p,"window.__centerQA.preflightBehavior="+json.dumps(kind))
    button.click()
    verdict={'prepared':'inspectPrepared','unsupported':'inspectUnsupported','unknown':'inspectUnknown','superseded':'changed'}[kind]
    expect(p.locator('[data-connection-result]')).to_have_text(tr(p,'conn.'+verdict))
    args=request(p,'connection_profile_preflight')
    assert args==[{'session':'fixture-session-A','revision':4,'id':'fixture-one'}],args
    assert p.evaluate('window.__centerQA.clipboardReadCount')==0
    no_private(p);no_mutation(p)

def preflight_focus(p):
    center(p);wait_catalog(p)
    change(p,"window.__centerQA.preflightDelay=600")
    p.locator('[data-connection-inspect]').click()
    nav=p.locator('.nav-item[data-page=home]')
    nav.focus()
    expect(p.locator('[data-connection-result]')).to_have_text(tr(p,'conn.inspectPrepared'))
    expect(nav).to_be_focused()
    no_mutation(p)

def ensure_passive_refresh(p):
    center(p);wait_catalog(p)
    before=len(native(p,"connection_catalog"));p.locator("[data-connection-refresh]").click()
    wait_catalog(p)
    assert len(native(p,"connection_catalog"))>before
    no_mutation(p)
    assert not native(p,"connection_import_preview")

def cancel_import(p):
    center(p);wait_catalog(p)
    d=draft(p);expect(d).to_contain_text("New fixture connection")
    assert len(native(p,"connection_import_preview"))==1
    assert not native(p,"connection_import_commit")
    assert p.locator(".dialog-actions button:focus").count()==1
    no_private(p);dialog_cancel(p)
    wait_state(p, "window.__centerQA.drafts.size===0")
    assert len(native(p,"connection_import_cancel"))==1
    no_mutation(p)
    expect(p.locator("[data-connection-import]")).to_be_focused()

def confirm_import(p):
    center(p);wait_catalog(p);draft(p)
    assert not native(p,"connection_import_commit")
    modal_submit(p)
    expect(p.locator("[data-connection-profile]")).to_have_count(4)
    commits=request(p,"connection_import_commit");assert len(commits)==1
    expect_exact_args(commits[0],["session","revision","draftId"])
    assert commits[0]["revision"]==4
    no_private(p)
    assert p.evaluate("window.__centerQA.clipboardReadCount")==1
    assert not native(p,"connection_connect") and not native(p,"connection_disconnect")

def stale_import(p):
    center(p);wait_catalog(p);draft(p)
    change(p,"window.__centerQA.changeEpoch();")
    modal_submit(p)
    wait_state(p, "!document.querySelector('[data-connection-import]').disabled")
    expect(p.locator("[data-connection-profile]")).to_have_count(2)
    no_mutation(p);no_private(p)

def stale_same_version(p):
    center(p);wait_catalog(p);draft(p)
    change(p,"window.__centerQA.profiles[0].name='Changed fixture label';")
    modal_submit(p)
    wait_state(p, "!document.querySelector('[data-connection-import]').disabled")
    no_mutation(p)
    expect(p.locator("[data-connection-profile]").first).to_contain_text("Changed fixture label")

def invalid_draft(p,mode):
    center(p);wait_catalog(p)
    change(p,"window.__centerQA.previewBehavior="+json.dumps(mode)+";")
    p.locator("[data-connection-import]").click()
    wait_state(p, "window.__centerQA.clipboardReadCount===1&&!document.querySelector('[data-connection-import]').disabled")
    expect(p.locator("[data-connection-draft]")).to_have_count(0)
    no_private(p);no_mutation(p)
    if mode!="reject":assert len(native(p,"connection_import_cancel"))==1

def malformed_catalog_name(p):
    change(p,"window.__centerQA.profiles[0].name=window.__centerQA.private;")
    center(p);wait_catalog(p,"invalid");no_private(p);no_mutation(p)

def navigation_cancels_pending(p):
    center(p);wait_catalog(p)
    change(p,"window.__centerQA.delay=450;")
    p.locator("[data-connection-import]").click()
    navigate(p,"home");wait_state(p, "window.__centerQA.calls.some(c=>c.cmd==='connection_import_cancel')")
    expect(p.locator("[data-connection-draft]")).to_have_count(0)
    no_mutation(p);no_private(p)

def rename_remove(p):
    center(p);wait_catalog(p)
    row=p.locator("[data-connection-profile='fixture-one']")
    row.locator("[data-connection-rename]").click()
    inp=p.locator("[data-connection-name]");inp.fill("Local demo name")
    no_mutation(p);modal_submit(p)
    expect(row).to_contain_text("Local demo name")
    xs=request(p,"connection_rename_profile");assert len(xs)==1
    expect_exact_args(xs[0],["session","revision","id","name"])
    assert xs[0]["id"]=="fixture-one" and xs[0]["revision"]==4
    row.locator("[data-connection-remove]").click()
    expect(active_dialog(p)).to_contain_text("Local demo name")
    assert not native(p,"connection_remove_profile");dialog_cancel(p)
    expect(row).to_have_count(1)
    row.locator("[data-connection-remove]").click()
    active_dialog(p).locator(".dialog-actions button").last.click()
    expect(row).to_have_count(0)
    xs=request(p,"connection_remove_profile");assert len(xs)==1
    expect_exact_args(xs[0],["session","revision","id"])
    assert xs[0]["id"]=="fixture-one" and xs[0]["revision"]==5
    no_private(p)

def uncertain_action(p):
    center(p);wait_catalog(p);draft(p)
    change(p,"window.__centerQA.actionBehavior='reject';")
    modal_submit(p)
    wait_state(p, "!document.querySelector('[data-connection-import]').disabled")
    expect(p.locator("[data-connection-profile]")).to_have_count(2)
    p.wait_for_timeout(150)
    assert len(native(p,"connection_import_commit"))==1
    no_private(p)

def list_limit(p):
    change(p,"""const F=window.__centerQA;F.profiles=Array.from({length:200},(_,i)=>({...F.profiles[0],id:'id-'+i,name:'Fixture profile '+i}));""")
    center(p);wait_catalog(p)
    expect(p.locator("[data-connection-profile]")).to_have_count(20)
    p.locator("[data-connection-more]").click()
    expect(p.locator("[data-connection-profile]")).to_have_count(40)
    no_private(p);no_mutation(p)

def app_shell(p,mode,compact=False):
    expect(p.locator("html")).to_have_attribute("data-look-style",mode)
    expect(p.locator("#page")).to_have_attribute("data-page","home")
    home=p.locator("#page")
    for selector in (".home-recovery",".home-whole"):
        b=home.locator(selector).first;expect(b).to_be_visible()
        rect=b.bounding_box();assert rect
        w=p.viewport_size["width"];h=p.viewport_size["height"]
        assert rect["x"]>=-1 and rect["y"]>=-1 and rect["x"]+rect["width"]<=w+1 and rect["y"]+rect["height"]<=h+1,(selector,rect,w,h)
    if mode=="classic":
        items=p.locator("#nav .nav-item[data-page]").evaluate_all("(els)=>els.map(x=>x.dataset.page)")
        assert items==["home","bubbles","check","history","help","settings","safety","about"],items
    navigate(p,"connections");wait_catalog(p)
    navigate(p,"privacy")
    expect(p.locator("[data-privacy-center]")).to_be_visible()
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    no_mutation(p);no_private(p)

def privacy_review(p,stale=False):
    change(p,"window.__centerQA.status.checksEnabled=false;")
    p.evaluate("async()=>{await(await import('/js/store.js')).refresh()}")
    navigate(p,"privacy")
    review=p.locator('[data-privacy-review="diagnosticsOff"]')
    expect(review).to_be_visible();no_mutation(p)
    review.click()
    expect(p.locator('[data-privacy-plan="diagnosticsOff"]')).to_be_visible()
    no_mutation(p);dialog_cancel(p)
    expect(p.locator("#page")).to_have_attribute("data-page","privacy")
    review.click()
    if stale:
        change(p,"window.__centerQA.status.checksEnabled=true;")
    modal_submit(p)
    expect(p.locator("#page")).to_have_attribute("data-page","privacy" if stale else "settings")
    no_private(p);no_mutation(p)

def live_guard_split(p):
    center(p);wait_catalog(p)
    change(p,"window.__centerQA.status.tunnel.alias='Fixture network tunnel';")
    p.evaluate("async()=>{await(await import('/js/store.js')).refresh()}")
    expect(p.locator("[data-connection-external]")).to_have_attribute("data-connection-external","unique")
    expect(p.locator("[data-connection-guard]")).to_have_attribute("data-connection-guard","checked")
    change(p,"window.__centerQA.status.canary.leaked=true;")
    p.evaluate("async()=>{await(await import('/js/store.js')).refresh()}")
    expect(p.locator("[data-connection-external]")).to_have_attribute("data-connection-external","unique")
    expect(p.locator("[data-connection-guard]")).not_to_have_attribute("data-connection-guard","checked")
    no_mutation(p);no_private(p)

def refresh_status(p):
    p.evaluate("async()=>{await(await import('/js/store.js')).refresh()}")

def retention_fixture(p,mode="off",days=None):
    if mode=="legacy":
        change(p,"delete window.__centerQA.status.historyRetention")
    else:
        value=dict(version=1,session="abc-def",revision="18446744073709551000",configuredDays=days,
                   days=days if mode=="active" else None,enforced=mode=="active",state=mode,
                   lastSweepAt=1720000000000 if mode=="active" else None)
        change(p,"window.__centerQA.status.historyRetention="+json.dumps(value)+";")
    refresh_status(p);navigate(p,"privacy")
    expect(p.locator("[data-history-retention]")).to_have_attribute("data-history-retention",mode)

def retention_calls(p):
    return [x["args"]["req"] for x in native(p,"svc") if x["args"]["req"]["cmd"]=="setHistoryRetention"]

def start_retention_review(p,choice):
    p.locator("[data-history-days]").select_option(choice)
    p.locator("[data-history-review]").click()
    expect(p.locator("[data-history-retention-plan]")).to_be_visible()
    assert not retention_calls(p)

def retention_cancel(p):
    retention_fixture(p);start_retention_review(p,"7")
    dialog_cancel(p);no_mutation(p)
    expect(p.locator("[data-history-retention]")).to_have_attribute("data-history-retention","off")

def retention_transition(p,kind):
    initial="active" if kind=="off" else "off"
    retention_fixture(p,initial,30 if kind=="off" else None)
    if kind in ("legacy","unavailable"):raise AssertionError(kind)
    change(p,"window.__centerQA.allowRetention=true;window.__centerQA.retentionBehavior="+json.dumps(kind)+";")
    start_retention_review(p,"off" if kind=="off" else "7")
    modal_submit(p)
    wait_state(p, "window.__centerQA.calls.some(c=>c.cmd==='svc'&&c.args.req.cmd==='setHistoryRetention')")
    expected="off" if kind=="off" else "cleanupPending" if kind=="pending" else "active"
    section=p.locator("[data-history-retention]");expect(section).to_have_attribute("data-history-retention",expected)
    result=section.locator("[role=status]").last
    expect(result).to_have_text(tr(p,{"pending":"pc.retentionPending","lost":"pc.uncertain"}.get(kind,"pc.retentionApplied")))
    assert retention_calls(p)==[{"cmd":"setHistoryRetention","expectedSession":"abc-def","expectedRevision":"18446744073709551000",
                                "days":None if kind=="off" else 7,"confirm":True}]
    assert not [x for x in native(p,"svc") if x["args"]["req"]["cmd"] not in PURE_SVC|{"setHistoryRetention"}]

def retention_stale(p,kind):
    retention_fixture(p);start_retention_review(p,"7")
    if kind=="session":change(p,"window.__centerQA.status.historyRetention.session='def-abc'")
    else:change(p,"window.__centerQA.status.historyRetention.revision='18446744073709551001'")
    modal_submit(p)
    expect(p.locator("[data-history-retention] [role=status]").last).to_have_text(tr(p,"pc.stale"))
    no_mutation(p)

def retention_legacy(p):
    retention_fixture(p,"legacy")
    expect(p.locator("[data-history-review]")).to_be_disabled()
    expect(p.locator("[data-history-days]")).to_be_disabled()
    no_mutation(p)

def privacy_local_alerts(p):
    navigate(p,"privacy")
    button=p.locator('[data-privacy-review="enableAlerts"]')
    expect(button).to_be_visible();button.click();dialog_cancel(p)
    assert p.evaluate("JSON.parse(localStorage.getItem('nullora.prefs')).notify") is False
    button.click();modal_submit(p)
    wait_state(p, "JSON.parse(localStorage.getItem('nullora.prefs')).notify===true")
    no_mutation(p)
    assert p.locator('[data-privacy-review="enableAlerts"]').count()==0

def wg_ovpn_metadata(p):
    change(p,"""const f=window.__centerQA;f.profiles=['wireguard','openvpn'].map((kind,i)=>({id:'local-'+i,name:'Fixture profile '+i,kind,security:null,transport:null,source:'clipboard',status:'stored',canConnect:false}));""")
    center(p);wait_catalog(p);expect(p.locator("[data-connection-profile]")).to_have_count(2)
    assert p.locator("[data-connection-connect]:enabled").count()==0
    no_mutation(p);no_private(p)

def tests():
    arr=[("passive-refresh",{},ensure_passive_refresh),
         ("import-cancel",{},cancel_import),("import-commit",{},confirm_import),
         ("import-stale-epoch",{},stale_import),("import-stale-content",{},stale_same_version),
         ("import-navigation",{},navigation_cancels_pending),("import-uncertain",{},uncertain_action),
         ("rename-remove",{},rename_remove),("catalog-200",{},list_limit),
         ("catalog-private-label",{},malformed_catalog_name),("guard-vs-observation",{},live_guard_split),
         ("privacy-review",{},lambda p:privacy_review(p)),("privacy-stale",{},lambda p:privacy_review(p,True))]
    arr.extend([("retention-cancel",{},retention_cancel),("retention-legacy",{},retention_legacy),
                ("privacy-local-alerts",{"extra":{"notify":False}},privacy_local_alerts),("catalog-wg-openvpn",{},wg_ovpn_metadata)])
    arr += [("retention-"+kind,{},lambda p,kind=kind:retention_transition(p,kind)) for kind in ("active","off","pending","lost")]
    arr += [("retention-stale-"+kind,{},lambda p,kind=kind:retention_stale(p,kind)) for kind in ("session","revision")]
    arr += [("projection-"+v,{"variant":v},lambda p,v=v:projection_case(p,v)) for v in ("base","legacy","ambiguous","old","unavailable","hostile","invalid")]
    arr += [("reject-"+v,{},lambda p,v=v:invalid_draft(p,v)) for v in ("reject","invalid","hostile","invalidKind")]
    arr += [("shell-"+mode+"-"+name,{"lang":lang,"size":size,"zoom":z,"theme":theme,"extra":{"lookStyle":mode}}, lambda p,mode=mode:app_shell(p,mode))
            for mode in ("classic","glass") for name,lang,size,z,theme in (("normal","en",(1100,720),100,"dark"),("compact","ru",(420,640),130,"light"),("mini","ru",(380,320),130,"dark"))]
    arr += [('profile-preflight-focus',{},preflight_focus)]
    arr += [('profile-preflight-'+kind,{},lambda p,kind=kind:profile_preflight(p,kind)) for kind in ('prepared','unsupported','unknown','superseded')]
    return arr

def main():
    if not EDGE.is_file(): raise SystemExit("Local Edge test runtime unavailable")
    selected=set(sys.argv[1:]);cases=[x for x in tests() if not selected or x[0] in selected]
    if selected-set(x[0] for x in cases):raise SystemExit("Unknown test selection")
    failures=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=str(EDGE),headless=True,args=["--no-sandbox","--disable-gpu","--disable-background-networking"])
        try:
            for label,options,execute in cases:
                ctx=None
                try:
                    ctx,p,errs,external=fresh(browser,**options)
                    execute(p);healthy(p,errs,external);print("PASS",label,flush=True)
                except Exception as e:
                    failures.append(label);print("FAIL",label,str(e)[:800],flush=True)
                finally:
                    if ctx:ctx.close()
        finally:browser.close()
    print(f"{len(cases)-len(failures)}/{len(cases)} independent Control Center scenarios passed")
    if failures:raise SystemExit(1)

if __name__=="__main__":main()
