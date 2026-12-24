"""Focused actual UI Motion Lab hooks: local synthetic browser preview only.
No native service calls, real OS/window action or protection writes. Uses the
independent acceptance fixture to observe real animation and route state.
"""
from pathlib import Path
import runpy
import sys
sys.dont_write_bytecode=True
h=runpy.run_path(str(Path(__file__).with_name('preview-motion-lab-acceptance.py')))
expect=h['expect'];sync_playwright=h['sync_playwright'];EDGE=h['EDGE'];nav=h['nav']

def start(page,recipe,after=0):
    page.wait_for_function("o=>window.__motionFixture.events.some(e=>e.type==='start'&&e.recipeId===o.id&&e.time>=o.after&&!e.preview)",arg={'id':recipe,'after':after},timeout=5000)

def configure(page):
    h['subscribe'](page)
    page.evaluate("async config=>{const s=await import('./js/store.js');s.setMotionLab(config,{returnAuto:false})}",h['lab_config'](style='fluid',intensity='expressive'))
    page.wait_for_function("async()=> (await import('./js/motion-lab.js')).motion.snapshot().active")

def check_stale_and_routes(page,errors):
    configure(page)
    nav(page,'check');page.wait_for_timeout(650)
    page.evaluate('window.__motionFixture.diagnoseDelay=850')
    mark=page.evaluate('performance.now()');page.locator('.verdict .btn').focus();page.locator('.verdict .btn').press('Enter')
    expect(page.locator('.verdict')).to_have_attribute('data-diagnostic-state','checking')
    start(page,'loading-start',mark);start(page,'loading-step',mark)
    page.evaluate("async()=>{const s=await import('./js/store.js');window.__mock.checksEnabled=false;await s.refresh()}")
    expect(page.locator('.verdict')).to_have_attribute('data-diagnostic-state','stale',timeout=7000)
    expect(page.locator('.verdict .btn')).to_be_enabled();start(page,'loading-cancel',mark)
    trace=page.evaluate('t=>window.__motionFixture.events.filter(e=>e.time>=t&&e.type===\'start\'&&!e.preview).map(e=>e.recipeId)',mark)
    assert 'loading-success' not in trace,trace
    assert trace.index('loading-start')<trace.index('loading-step')<trace.index('loading-cancel'),trace
    # Rapid successive navigation is synchronous and never waits on the old
    # ViewTransition callback. Optional cue cleanup is separate.
    route=page.evaluate('''async()=>{const app=await import('./js/main.js');let called=0;document.startViewTransition=()=>{called++;throw Error('must not gate state')};
      const seen=[];for(const p of ['home','bubbles','history','settings','home']){app.go(p);seen.push(document.querySelector('#page').dataset.page)}return {seen,called,current:app.currentPage()};}''')
    assert route['seen']==['home','bubbles','history','settings','home'] and route['called']==0 and route['current']=='home',route
    page.wait_for_timeout(650)
    expect(page.locator('.motion-lab-effect')).to_have_count(0)
    nav(page,'settings')
    page.wait_for_timeout(100)
    assert page.evaluate('''()=>{const c=document.getElementById('field'),ctx=c.getContext('2d');return !ctx.getImageData(0,0,c.width,c.height).data.some((x,i)=>i%4===3&&x>0)}'''),'Settings ambient canvas not clear'
    assert not errors,errors
    print('PASS real Check response step + stale discard; immediate rapid routes (0 ViewTransition calls); quiet Settings canvas',flush=True)

def actual_rows(page,errors):
    configure(page);nav(page,'bubbles');page.wait_for_timeout(550)
    mark=page.evaluate('performance.now()')
    page.evaluate('''async()=>{const s=await import('./js/store.js');const next=structuredClone(s.store.policy);next.bubbles[0].apps.push({name:'Fixture additional selector',path:'Added.exe'});s.store.policy=next;s.emit('policy')}''')
    expect(page.locator('.app-row').filter(has_text='Fixture additional selector')).to_be_visible()
    start(page,'row-add',mark)
    page.wait_for_timeout(550)
    prior=page.evaluate("t=>window.__motionFixture.events.filter(e=>e.type==='start'&&e.recipeId==='row-add'&&e.time>=t).length",mark)
    page.evaluate("async()=>{const s=await import('./js/store.js');s.emit('status');s.emit('status')}")
    page.wait_for_timeout(250)
    assert page.evaluate("t=>window.__motionFixture.events.filter(e=>e.type==='start'&&e.recipeId==='row-add'&&e.time>=t).length",mark)==prior
    nav(page,'history');page.wait_for_timeout(550)
    page.evaluate('''async()=>{const s=await import('./js/store.js');s.store.log=[{id:100,t:Date.now()-4000,code:'check.manual',level:'info',text:'manual check requested'}];s.emit('log')}''')
    page.wait_for_timeout(550);mark=page.evaluate('performance.now()')
    page.evaluate("async()=>{const s=await import('./js/store.js');s.store.log=[...s.store.log,{id:101,t:Date.now(),code:'diagnose',level:'info',text:'full check requested'}];s.emit('log')}")
    expect(page.locator('.event').first).to_be_visible();start(page,'row-add',mark)
    assert not errors,errors
    print('PASS actual Bubbles row and journal append decorations; unchanged status does not replay',flush=True)

if __name__=='__main__':
    cases=[check_stale_and_routes,actual_rows]
    if len(sys.argv)>1:cases=[c for c in cases if c.__name__ in sys.argv[1:]]
    failures=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(EDGE),args=['--disable-background-networking','--no-first-run','--disable-features=OptimizationHints,MediaRouter'])
        try:
            for case in cases:
                ctx,page,errors=h['fresh'](browser,mode='max',count=1)
                try:
                    case(page,errors)
                    commands=h['commands'](page)
                    assert all(c['cmd'] in ('status','policyGet','log','diagnose') for c in commands),commands
                except Exception as e:
                    failures.append(case.__name__);print('FAIL',case.__name__,str(e),flush=True)
                    print('Synthetic trace',page.evaluate("window.__motionFixture.events.filter(e=>e.type==='start').map(e=>e.recipeId)"),flush=True)
                finally:ctx.close()
        finally:browser.close()
    print(f'{len(cases)-len(failures)}/{len(cases)} actual UI state-hook tests; inert preview',flush=True)
    raise SystemExit(bool(failures))
