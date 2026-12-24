"""History incidents: isolated synthetic browser preview, no real IPC or network.
Events view remains default; whole episodes selected before filtering, modal
snapshot survives polling, Check is explicit navigation without autorun.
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
expect=h['expect']; nav=h['nav']; sync_playwright=h['sync_playwright']; EDGE=h['EDGE']; UI=h['UI']

def router(route):
    p=urlsplit(route.request.url)
    if p.scheme=='https' and p.netloc=='nullora.test' and p.path=='/js/preview.js':
        source=(UI/'js'/'preview.js').read_text(encoding='utf-8')
        source=source.replace('window.__mock = status;', 'window.__mock = status; window.__incidentCommands=[];')
        source=source.replace('async svc(req) {', 'async svc(req) { window.__incidentCommands.push(req.cmd);')
        route.fulfill(status=200,content_type='text/javascript',body=source)
    else: h['route_request'](route)

def fresh(browser):
    ctx=browser.new_context(viewport={'width':1100,'height':720},service_workers='block')
    ctx.route('**/*',router)
    ctx.add_init_script("Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false});localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(h['PREFS']))+");")
    page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto('https://nullora.test/');page.wait_for_function('window.__nullora && window.__nullora.store.policy && !window.__TAURI__')
    page.set_default_timeout(7000)
    return ctx,page,errors

def load_fixture(page):
    page.evaluate('''async()=>{
      const m=await import('./js/store.js'),n=Date.now()-40000;
      const e=(id,code,text,level='info')=>({id,t:n+(id-100)*1000,code,text,level});
      const s=(id,from,to)=>e(id,'state',`${from} \u2192 ${to}`,'warn');
      const log=[s(101,'Down','Ok'),s(102,'Ok','Down'),e(103,'bubble.freeze','froze 2 of 3 programs','warn'),e(104,'check.manual','manual check requested'),s(105,'Down','Ok'),e(106,'bubble.thaw','thawed 2 programs'),s(107,'Ok','Down'),e(108,'rules','cannot update rules: C:\\Fixture\\private.exe https://secret.invalid 203.0.113.8','alarm'),s(109,'Down','Ok'),s(110,'Ok','Down'),e(111,'command','Pause { minutes: Some(5) }'),s(112,'Down','Paused')];
      m.store.log=log;window.__fixtureLog=structuredClone(log);m.emit('log');
    }''')

def card(page,id): return page.locator(f'.incident-card[data-incident-id="incident-{id}"]')
def incidents(page): page.locator('[data-history-mode=incidents]').click()

def history_journey(page,errors):
    nav(page,'history');load_fixture(page)
    expect(page.locator('[data-history-mode=events]')).to_have_attribute('aria-pressed','true')
    expect(page.locator('.event').first).to_be_visible()
    incidents(page);expect(page.locator('.incident-card')).to_have_count(4)
    expect(page.locator('[data-copy]')).to_be_hidden()
    expect(card(page,101)).to_have_attribute('data-incident-status','incomplete')
    expect(card(page,102)).to_have_attribute('data-incident-status','recovered')
    expect(card(page,110)).to_have_attribute('data-incident-status','interrupted')
    page.locator('[data-filter=apps]').click();expect(page.locator('.incident-card')).to_have_count(1)
    expect(card(page,102)).to_be_visible()
    card(page,102).locator('.incident-open').click()
    detail=page.locator('.incident-detail[data-incident-id="incident-102"]')
    expect(detail).to_be_visible();expect(detail.locator('.incident-entry')).to_have_count(5)
    expect(detail.locator('[data-fact=duration]')).to_have_text('3 s')
    assert detail.locator('.incident-entry').evaluate_all('els=>els.map(e=>e.dataset.kind)')==['transition','freeze','checkRequested','transition','thaw']
    before=detail.inner_text()
    page.evaluate('''async()=>{const m=await import('./js/store.js');m.store.log=window.__fixtureLog.filter(e=>e.id>=107);m.emit('log')}''')
    assert detail.inner_text()==before, 'Selected dialog snapshot changed after journal update'
    page.get_by_role('dialog').get_by_role('button',name='Done').click()
    expect(page.locator('.incident-card')).to_have_count(0)
    page.locator('.timeline .empty button').click()
    expect(page.locator('.incident-card')).to_have_count(2)
    card(page,107).locator('.incident-open').click()
    detail=page.locator('.incident-detail[data-incident-id="incident-107"]')
    assert 'private.exe' not in detail.inner_text() and 'secret.invalid' not in detail.inner_text() and '203.0.113.8' not in detail.inner_text()
    page.get_by_role('dialog').get_by_role('button',name='Open Check').click()
    expect(page.locator('#page')).to_have_attribute('data-page','check')
    expect(page.locator('.verdict .btn')).to_be_enabled()
    assert 'diagnose' not in page.evaluate('window.__incidentCommands')
    nav(page,'history');load_fixture(page)
    expect(page.locator('[data-history-mode=events]')).to_have_attribute('aria-pressed','true')
    expect(page.locator('[data-copy]')).to_be_visible()
    assert not errors,errors

def compact(page,errors):
    page.set_viewport_size({'width':380,'height':320})
    page.evaluate("async()=>{const m=await import('./js/store.js'),main=await import('./js/main.js');m.setPrefs({lang:'ru',zoom:130,size:'compact'}); main.applyPrefs()}")
    nav(page,'history');load_fixture(page);incidents(page)
    expect(page.locator('.incident-card')).to_have_count(4)
    measures=page.evaluate('''()=>[...document.querySelectorAll('#page,.history-mode,.incident-card,.incident-open,.incident-heading,.incident-period,.incident-meta')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.clientWidth,e.scrollWidth])''')
    assert not measures,measures
    folder=Path(tempfile.gettempdir())/'nullora-incident-qa-1.8';folder.mkdir(exist_ok=True)
    page.evaluate("document.querySelector('#page').scrollTop=0")
    controls=page.evaluate('''()=>{const p=document.querySelector('#page').getBoundingClientRect();return [...document.querySelectorAll('.history-mode button')].map(e=>{const r=e.getBoundingClientRect();return r.top>=p.top-2&&r.bottom<=p.bottom+2&&r.left>=p.left-2&&r.right<=p.right+2})}''')
    assert controls and all(controls),controls
    page.screenshot(path=str(folder/'compact-history-controls.png'))
    card(page,110).scroll_into_view_if_needed()
    page.screenshot(path=str(folder/'compact-incidents.png'))
    card(page,102).locator('.incident-open').click()
    expect(page.locator('.incident-detail')).to_be_visible()
    metrics=page.evaluate('''()=>{const d=document.querySelector('[role=dialog]'),a=d.querySelector('.dialog-actions'),r=d.getBoundingClientRect();return {dialog:[r.left,r.top,r.right,r.bottom],viewport:[innerWidth,innerHeight],actions:[...a.querySelectorAll('button')].map(b=>{const x=b.getBoundingClientRect();return [x.left,x.top,x.right,x.bottom,b.scrollWidth-b.clientWidth]})}}''')
    w,ht=metrics['viewport'];r=metrics['dialog'];assert 0<=r[0] and 0<=r[1] and r[2]<=w+2 and r[3]<=ht+2,metrics
    assert all(0<=a[0] and 0<=a[1] and a[2]<=w+2 and a[3]<=ht+2 and a[4]<=2 for a in metrics['actions']),metrics
    page.screenshot(path=str(folder/'compact-incident-detail.png'))
    page.get_by_role('dialog').get_by_role('button',name='Отчёт').click()
    expect(page.locator('.report-preview')).to_be_visible()
    report=page.evaluate('''()=>{const d=document.querySelector('.report-preview').closest('[role=dialog]'),body=d.querySelector('.dialog-body'),title=body.querySelector('h2'),r=body.getBoundingClientRect(),t=title.getBoundingClientRect();return {scroll:body.scrollTop,titleVisible:t.top>=r.top-2&&t.bottom<=r.bottom+2,focused:document.activeElement?.textContent?.trim()}}''')
    assert report['scroll']<=2 and report['titleVisible'] and report['focused']=='Готово',report
    page.screenshot(path=str(folder/'compact-incident-report.png'))
    print('Synthetic QA screenshots:',folder,flush=True)
    assert not errors,errors

if __name__=='__main__':
    cases=[history_journey,compact]
    if len(sys.argv)>1:cases=[case for case in cases if case.__name__ in sys.argv[1:]]
    assert cases, 'Unknown case'
    failures=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(EDGE),args=['--disable-background-networking','--no-first-run','--disable-features=OptimizationHints,MediaRouter'])
        try:
            for case in cases:
                ctx,page,errors=fresh(browser)
                try:
                    case(page,errors)
                    commands=page.evaluate('window.__incidentCommands')
                    assert all(c in ['status','policyGet','log'] for c in commands),commands
                    print('PASS',case.__name__,flush=True)
                except Exception as e:
                    failures.append(case.__name__);print('FAIL',case.__name__,str(e),flush=True)
                finally:ctx.close()
        finally:browser.close()
    print(f'{len(cases)-len(failures)}/{len(cases)} isolated incident journeys; no native networking',flush=True)
    raise SystemExit(bool(failures))
