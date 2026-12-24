"""Staged picker limit/compact regression in inert local preview.
No native service, filesystem metadata, clipboard, external URL or network action.
"""
import json
from pathlib import Path
import runpy
import sys
import tempfile
from urllib.parse import urlsplit
sys.dont_write_bytecode=True
sys.stdout.reconfigure(encoding='utf-8',errors='replace')
h=runpy.run_path(str(Path(__file__).with_name('preview-functional.py')))
expect=h['expect'];nav=h['nav']; sync_playwright=h['sync_playwright'];EDGE=h['EDGE'];UI=h['UI']

def router(route):
    p=urlsplit(route.request.url)
    if p.scheme=='https' and p.netloc=='nullora.test' and p.path=='/js/preview.js':
        source=(UI/'js'/'preview.js').read_text(encoding='utf-8')
        source=source.replace('window.__mock = status;', 'window.__mock = status; window.__pickerPolicy=policy;window.__pickerWrites=[];window.__pickerChecks=[];window.__pickerQueries=[];window.__pickerFixture={};')
        source=source.replace('async svc(req) {', "async svc(req) {if(req.cmd==='policySet')window.__pickerWrites.push(structuredClone(req));")
        source=source.replace('async discover(query) {', "async discover(query) {window.__pickerQueries.push(query);if(Object.hasOwn(window.__pickerFixture,query))return structuredClone(window.__pickerFixture[query]);")
        source=source.replace('async inspect(path) {', 'async inspect(path) {window.__pickerChecks.push(path);')
        route.fulfill(status=200,content_type='text/javascript',body=source)
    else:h['route_request'](route)

def fresh(browser):
    ctx=browser.new_context(viewport={'width':1100,'height':720},service_workers='block');ctx.route('**/*',router)
    ctx.add_init_script("Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false});localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(h['PREFS']))+");")
    page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto('https://nullora.test/')
    page.wait_for_function('window.__nullora && window.__nullora.store.policyFresh && !window.__TAURI__')
    page.set_default_timeout(7000)
    return ctx,page,errors

def open_picker(page):
    page.locator('.bubble-card').first.locator('.apps > button.btn.quiet').last.click()
    expect(page.locator('.picker-draft')).to_be_visible()

def query(page,value):page.locator('.picker-draft input[type=search]').fill(value)
def rows(page):return page.locator('.picker-results button.pick[data-selector-kind=exact]')
def writes(page):return page.evaluate('window.__pickerWrites')
def checks(page):return page.evaluate('window.__pickerChecks')

def limit_journey(page,errors):
    page.evaluate('''async()=>{const m=await import('./js/store.js');window.__pickerPolicy.bubbles[0].apps=[];await m.loadPolicy();
      const items=(offset,count)=>Array.from({length:count},(_,i)=>{const exe=`Candidate${offset+i}.exe`;return {name:`Candidate ${offset+i}`,path:`C:/Fixture/Batch/${exe}`,exe,source:'installed',kind:'app',publisher:null}});
      window.__pickerFixture={'batch-a':{status:'ok',items:items(0,32),incomplete:false,truncated:false},'batch-b':{status:'ok',items:items(32,19),incomplete:false,truncated:false}};
    }''')
    nav(page,'bubbles');assert page.evaluate('window.__pickerQueries.length')==0
    open_picker(page);assert page.evaluate('window.__pickerQueries.length')==0
    review=page.get_by_role('dialog').get_by_role('button',name='Review selection')
    expect(review).to_be_disabled()
    query(page,'batch-a');expect(rows(page)).to_have_count(32)
    rows(page).first.click();expect(review).to_be_enabled();expect(page.locator('.picker-selected-row')).to_have_count(1)
    rows(page).first.click();expect(review).to_be_disabled();expect(page.locator('.picker-selected-row')).to_have_count(0)
    rows(page).first.click();page.keyboard.press('Escape');expect(page.locator('.picker-draft')).to_have_count(0)
    assert writes(page)==[] and checks(page)==[]
    open_picker(page);query(page,'batch-a');expect(rows(page)).to_have_count(32)
    for i in range(32): rows(page).nth(i).click()
    expect(page.locator('.picker-selected-row')).to_have_count(32)
    assert writes(page)==[] and checks(page)==[]
    query(page,'batch-b');expect(rows(page)).to_have_count(19)
    for i in range(18): rows(page).nth(i).click()
    expect(page.locator('.picker-selected-row')).to_have_count(50)
    rows(page).nth(18).click();expect(page.locator('.picker-selected-row')).to_have_count(50)
    assert writes(page)==[] and checks(page)==[]
    page.get_by_role('dialog').get_by_role('button',name='Review selection').click()
    expect(page.locator('.picker-review-list li')).to_have_count(50)
    assert writes(page)==[] and checks(page)==[]
    page.get_by_role('dialog').get_by_role('button',name='Save').click()
    page.wait_for_function('window.__nullora.store.policyFresh && window.__nullora.store.policy.bubbles[0].apps.length===50')
    reqs=writes(page);assert len(reqs)==1 and reqs[0]['confirm']==False,reqs
    assert len(checks(page))==50 and all(p.startswith('C:\\Fixture\\Batch\\') for p in checks(page)),checks(page)
    assert len({a['path'].lower() for a in reqs[0]['policy']['bubbles'][0]['apps']})==50
    assert not errors,errors

def compact(page,errors):
    page.set_viewport_size({'width':380,'height':320})
    page.evaluate("async()=>{const m=await import('./js/store.js'),main=await import('./js/main.js');m.setPrefs({lang:'ru',zoom:130,size:'compact'}); main.applyPrefs()}")
    nav(page,'bubbles');open_picker(page);query(page,'Firefox')
    expect(rows(page)).to_have_count(1)
    broad=page.locator('.picker-results .pick[data-selector-kind=broad]');expect(broad).to_have_count(1)
    rows(page).first.click();broad.first.click();expect(page.locator('.picker-selected-row')).to_have_count(2)
    def geometry(page):
        return page.evaluate('''()=>{const d=document.querySelector('[role=dialog]'),r=d.getBoundingClientRect(),a=d.querySelector('.dialog-actions');return {viewport:[innerWidth,innerHeight],dialog:[r.left,r.top,r.right,r.bottom],actions:[...a.querySelectorAll('button')].map(b=>{const x=b.getBoundingClientRect();return [x.left,x.top,x.right,x.bottom,b.scrollWidth-b.clientWidth]}),overflow:[...d.querySelectorAll('.picker-draft,.picker-results,.pick,.path,.picker-review,.picker-review-list li')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.clientWidth,e.scrollWidth])}}''')
    def fits(m):
        w,ht=m['viewport'];r=m['dialog'];assert 0<=r[0] and 0<=r[1] and r[2]<=w+2 and r[3]<=ht+2,m
        assert all(0<=a[0] and 0<=a[1] and a[2]<=w+2 and a[3]<=ht+2 and a[4]<=2 for a in m['actions']),m
        assert not m['overflow'],m
    folder=Path(tempfile.gettempdir())/'nullora-picker-qa-1.9';folder.mkdir(exist_ok=True)
    rows(page).first.scroll_into_view_if_needed();page.screenshot(path=str(folder/'compact-picker-search.png'))
    fits(geometry(page))
    page.get_by_role('dialog').get_by_role('button',name='Проверить выбор').click()
    expect(page.locator('.picker-review-list li')).to_have_count(2)
    page.screenshot(path=str(folder/'compact-picker-review.png'));fits(geometry(page))
    page.get_by_role('dialog').get_by_role('button',name='Отмена').click()
    assert writes(page)==[] and checks(page)==[]
    print('Synthetic QA screenshots:',folder,flush=True)
    assert not errors,errors

if __name__=='__main__':
    cases=[limit_journey,compact]
    if len(sys.argv)>1:cases=[c for c in cases if c.__name__ in sys.argv[1:]]
    assert cases
    failures=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(EDGE),args=['--disable-background-networking','--no-first-run','--disable-features=OptimizationHints,MediaRouter'])
        try:
            for case in cases:
                ctx,page,errors=fresh(browser)
                try:case(page,errors);print('PASS',case.__name__,flush=True)
                except Exception as e:failures.append(case.__name__);print('FAIL',case.__name__,str(e),flush=True)
                finally:ctx.close()
        finally:browser.close()
    print(f'{len(cases)-len(failures)}/{len(cases)} staged picker journeys; no native networking',flush=True)
    raise SystemExit(bool(failures))
