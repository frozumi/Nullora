"""Exact coverage journey against local synthetic browser preview only.
No native bridge, Windows services, network rules, real probes, or external URLs.
"""
import json
from pathlib import Path
import runpy
import re
import sys
import tempfile
from urllib.parse import urlsplit
sys.dont_write_bytecode=True
sys.stdout.reconfigure(encoding="utf-8",errors="replace")
h=runpy.run_path(str(Path(__file__).with_name('preview-functional.py')))
expect=h['expect']; nav=h['nav']; sync_playwright=h['sync_playwright']; EDGE=h['EDGE']; UI=h['UI']
A=r'C:\Fixture\A\Same.exe'; B=r'C:\Fixture\B\Same.exe'
PEER={'proto':'tcp','address':'203.0.113.1','port':443,'programPath':r'C:\Fixture\VPN.exe'}
BUBBLES=[{'id':'a','name':'Fixture A','enabled':True,'preset':None,'apps':[{'name':'Same','path':A}]},
         {'id':'b','name':'Fixture B','enabled':True,'preset':None,'apps':[{'name':'Same','path':B}]}]
BASE={'state':'OK','mode':'bubble','dryRun':False,'busy':None,'checksEnabled':True,
      'tunnel':{'alias':'happ-xray','description':'Fixture tunnel'},
      'lastCheck':{'ok':True,'viaTunnel':True,'agoS':2,'ms':70,'target':'example.com'},
      'rules':{'set':'normal','filters':42,'verified':True,'coveredApps':{'a':[A],'b':[]},'reservedApps':{'a':[],'b':[]},'paths':[],'learned':{}},
      'bubble':{'processes':[],'coveredProcesses':[]},'bubbleServers':{},'canary':{'leaked':False},'lastFailure':None}

def router(route):
    p=urlsplit(route.request.url)
    if p.scheme=='https' and p.netloc=='nullora.test' and p.path=='/js/preview.js':
        source=(UI/'js'/'preview.js').read_text(encoding='utf-8')
        source=source.replace('window.__mock = status;', 'window.__mock = status; window.__coveragePolicy=policy; window.__coverageCommands=[];')
        source=source.replace('async svc(req) {', 'async svc(req) {window.__coverageCommands.push(req.cmd);')
        source=source.replace("case 'status':\n          return { pipe: 'preview', data: status };", "case 'status':\n          return { pipe: 'preview', data: structuredClone(status) };")
        route.fulfill(status=200,content_type='text/javascript',body=source)
    else: h['route_request'](route)

def fresh(browser):
    context=browser.new_context(viewport={'width':1100,'height':720},service_workers='block')
    context.route('**/*',router)
    context.add_init_script("Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false});localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(h['PREFS']))+");")
    page=context.new_page(); errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.goto('https://nullora.test/')
    page.wait_for_function('window.__nullora && window.__nullora.store.policy && !window.__TAURI__')
    page.set_default_timeout(7000)
    return context,page,errors

def fixture(page,status=None,bubbles=None):
    page.evaluate('''async o=>{const m=await import('./js/store.js');Object.assign(window.__coveragePolicy,{mode:'bubble',bubbles:o.bubbles});Object.assign(window.__mock,o.status);await m.loadPolicy();await m.refresh();}''',{'status':{**BASE,**(status or {})},'bubbles':bubbles or BUBBLES})
    page.wait_for_function('window.__nullora.store.policyFresh===true')

def mark(page): return page.locator('[data-coverage-focus]')
def assert_target(page,kind,bubble,path=None):
    expect(page.locator('#page')).to_have_attribute('data-page','bubbles')
    expect(mark(page)).to_have_count(1)
    res=mark(page).evaluate("el=>({card:el.closest('article').dataset.focusKey,key:el.dataset.focusKey,focused:document.activeElement===el,tag:el.tagName})")
    assert res['card']==bubble,res
    assert res['key']==('coverage-app:'+path if kind=='app' else 'vpn' if kind=='peer' else 'coverage-process'),res
    assert res['focused'],res
    if kind=='app': assert res['tag']=='DIV',res
    if kind=='process': assert res['tag']=='SUMMARY',res

def home(page): nav(page,'home'); expect(page.locator('.home-bubbles')).to_be_visible()
def open_target(page):
    expect(page.locator('.home-bubbles')).to_have_attribute('data-coverage-target','')
    page.locator('.home-bubbles').click()

def check_detail(page,when_open):
    # Glass explains the actual target on request, not as a global instruction.
    expect(page.locator('.glass-home .state-text')).to_have_text('')
    page.locator('.home-details').click()
    expect(page.locator('.coverage-detail')).to_contain_text(when_open)
    page.keyboard.press('Escape')
    expect(page.locator('.dialog:not(.leaving)')).to_have_count(0)

def exact_and_stale(page,errors):
    fixture(page)
    check_detail(page, 'Same')
    open_target(page);assert_target(page,'app','b',B)
    # A heartbeat does not reset focus or scroll, even when another observed process appears.
    page.evaluate("async ()=>{const m=await import('./js/store.js');window.__mock.lastCheck.agoS+=1;await m.refresh()}")
    assert_target(page,'app','b',B)
    home(page);page.locator('.home-details').click()
    expect(page.locator('.coverage-detail')).to_contain_text('Fixture B')
    # Resolve B and make A the new issue while the old details modal remains open.
    fixture(page,{'rules':{**BASE['rules'],'coveredApps':{'a':[],'b':[B]}}})
    page.get_by_role('button',name='Show in Bubbles').click()
    expect(page.locator('.coverage-target-note')).to_be_visible()
    expect(mark(page)).to_have_count(0)
    assert page.evaluate('document.activeElement.classList.contains("coverage-target-note")')
    home(page);open_target(page);assert_target(page,'app','a',A)
    assert not errors,errors

def reserved_peer_process(page,errors):
    fixture(page,{'rules':{**BASE['rules'],'reservedApps':{'a':[A],'b':[]},'coveredApps':{'a':[],'b':[]}}})
    check_detail(page, re.compile(r'excluded', re.I))
    open_target(page);assert_target(page,'app','a',A)
    home(page)
    fixture(page,{'bubbleServers':{'b':False}},[BUBBLES[0],{**BUBBLES[1],'vpnServer':PEER}])
    check_detail(page, 'Fixture B')
    open_target(page);assert_target(page,'peer','b')
    home(page)
    fixture(page,{'rules':{**BASE['rules'],'coveredApps':{'a':[A],'b':[B]}},'bubble':{'processes':[{'pid':7,'bubble':'b','name':'Same.exe','path':A}],'coveredProcesses':[]}})
    check_detail(page, re.compile(r'process', re.I))
    open_target(page);assert_target(page,'process','b')
    assert mark(page).evaluate('el=>el.parentElement.open')
    assert not errors,errors

def unknown_and_compact(page,errors):
    for status in [{'rules':{**BASE['rules'],'coveredApps':{'a':[A]}}},{'dryRun':True},{'busy':'policy'},{'canary':{'leaked':True}},{'lastCheck':{**BASE['lastCheck'],'agoS':91}},{'mode':'whole'},{'rules':{**BASE['rules'],'verified':False}}]:
        fixture(page,status)
        expect(page.locator('.home-bubbles[data-coverage-target]')).to_have_count(0)
    fixture(page)
    page.set_viewport_size({'width':380,'height':320})
    page.evaluate("async ()=>{const m=await import('./js/store.js'),main=await import('./js/main.js');m.setPrefs({lang:'ru',zoom:130,size:'compact'}); main.applyPrefs()}")
    expect(page.locator('.home-bubbles-label')).to_have_text('К пузырю')
    for mode in ('glass','classic'):
        page.evaluate("async v=>{const m=await import('./js/store.js'),main=await import('./js/main.js');m.setPrefs({lookStyle:v});main.applyPrefs()}", mode)
        if mode == 'glass':
            for selector in ('.state-title','.home-details','.home-check','.home-whole','.home-recovery','.home-bubbles'):
                item=page.locator(selector)
                expect(item).to_be_visible()
                assert item.evaluate("""e=>{let r=e.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return e.contains(h) && r.bottom<=innerHeight+1 && r.top>=0}"""),selector
            expect(page.locator('.state-text')).to_have_text('')
            continue
        measure=page.evaluate('''()=>{const p=document.querySelector('#page'),d=document.querySelector('.home-dock'),r=p.getBoundingClientRect();return {w:p.scrollWidth-p.clientWidth,h:p.scrollHeight-p.clientHeight,dock:d.getBoundingClientRect().bottom,page:r.bottom,whole:document.querySelector('.home-whole').getBoundingClientRect().height,emergency:document.querySelector('.home-recovery').getBoundingClientRect().height}}''')
        assert measure['w']<=2 and measure['h']<=2 and measure['dock']<=measure['page']+2 and measure['whole']>0 and measure['emergency']>0,measure
        folder=Path(tempfile.gettempdir())/'nullora-coverage-qa-1.7';folder.mkdir(exist_ok=True)
        page.screenshot(path=str(folder/'compact-home.png'))
        geometry=page.evaluate('''()=>{
          const page=document.querySelector('#page').getBoundingClientRect(),dock=document.querySelector('.home-dock').getBoundingClientRect();
          const box=sel=>document.querySelector(sel).getBoundingClientRect(), text=sel=>{
            const e=document.querySelector(sel);if(!e.getClientRects().length)return [];
            const r=document.createRange();r.selectNodeContents(e);return Array.from(r.getClientRects()).filter(x=>x.width>0&&x.height>0).map(x=>[x.left,x.top,x.right,x.bottom]);
          };
          const story=box('.story'),details=box('.home-details'),caption=box('.hero-caption');
          const within=(a,b)=>a[0]>=b.left-2&&a[1]>=b.top-2&&a[2]<=b.right+2&&a[3]<=b.bottom+2;
          const overlaps=(a,b)=>a.width>0&&a.height>0&&b.width>0&&b.height>0&&a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
          const title=text('.state-title'),detail=text('.home-details-coverage-label');
          return {title,detail,titleFits:title.length>0&&title.every(x=>within(x,page)&&within(x,story)&&x[3]<=details.top+2),detailFits:detail.length>0&&detail.every(x=>within(x,page)&&within(x,details)&&x[3]<=dock.top+2),captionOverlaps:overlaps(details,caption)};
        }''')
        assert geometry['titleFits'] and geometry['detailFits'] and not geometry['captionOverlaps'],geometry
    open_target(page);assert_target(page,'app','b',B)
    page.screenshot(path=str(folder/'compact-target.png'))
    print('Synthetic QA screenshots:',folder,flush=True)
    assert not errors,errors

def expiry_focus_ownership(page,errors):
    # A heartbeat invalidates the previously focused row after mount. The
    # warning may take its focus, but must never steal from another control.
    for keep_on_row in (True,False):
        fixture(page);home(page);open_target(page);assert_target(page,'app','b',B)
        other=page.locator('.nav-item[data-page=settings]')
        if not keep_on_row: other.focus()
        page.evaluate("async p=>{const s=await import('./js/store.js');window.__mock.rules.coveredApps={a:[],b:[p]};await s.refresh()}",B)
        note=page.locator('.coverage-target-note')
        expect(note).to_be_visible();expect(mark(page)).to_have_count(0)
        expect(note if keep_on_row else other).to_be_focused()
        home(page)
    assert not errors,errors

def whole_badge_refresh(page,errors):
    fixture(page)
    page.evaluate("""async()=>{ const m=await import('./js/store.js'); window.__coveragePolicy.mode='whole';window.__mock.mode='whole';await m.loadPolicy();await m.refresh(); }""")
    nav(page,'bubbles')
    badges=page.locator('.app-coverage.on')
    expect(badges.first).to_be_visible()
    initial=badges.count()
    # Same route, same app, same status.state and rules. Only evidence freshness changes.
    for change in ["s.lastCheck.agoS=91","s.checksEnabled=false","s.tunnel={}"]:
        page.evaluate("async()=>{const m=await import('./js/store.js');const s=window.__mock;"+change+";await m.refresh()}")
        expect(badges).to_have_count(0)
        page.evaluate("""async()=>{const m=await import('./js/store.js'); Object.assign(window.__mock,{tunnel:{alias:'happ-xray'},checksEnabled:true,lastCheck:{ok:true,viaTunnel:true,agoS:2}});await m.refresh()}""")
        expect(badges).to_have_count(initial)
    assert not errors,errors

CASES=[exact_and_stale,reserved_peer_process,unknown_and_compact,expiry_focus_ownership,whole_badge_refresh]
if __name__=='__main__':
    selected=CASES if len(sys.argv)==1 else [case for case in CASES if case.__name__ in sys.argv[1:]]
    assert selected, 'Unknown case'
    failures=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(EDGE),args=['--disable-background-networking','--no-first-run','--disable-features=OptimizationHints,MediaRouter'])
        try:
            for case in selected:
                context,page,errors=fresh(browser)
                try:
                    case(page,errors)
                    commands=page.evaluate('window.__coverageCommands')
                    assert all(c in ['status','policyGet','log'] for c in commands),commands
                    print('PASS',case.__name__,flush=True)
                except Exception as e:
                    print('FAIL',case.__name__,str(e),flush=True);failures.append(case.__name__)
                finally:context.close()
        finally:browser.close()
    print(f'{len(selected)-len(failures)}/{len(selected)} isolated coverage preview journeys; no native networking',flush=True)
    raise SystemExit(bool(failures))
