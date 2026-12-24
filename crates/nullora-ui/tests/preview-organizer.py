"""Organizer functional regressions in inert preview (no native bridge/network/real policy).
Run from repo root: python -B crates/nullora-ui/tests/preview-organizer.py [case]
"""
import json
import runpy
import sys
from pathlib import Path
from urllib.parse import urlsplit

helper=runpy.run_path(str(Path(__file__).with_name('preview-functional.py')))
EDGE,UI,PREFS,expect,nav,sync_playwright=(helper[k] for k in ('EDGE','UI','PREFS','expect','nav','sync_playwright'))


def route_request(route):
    url=urlsplit(route.request.url)
    if url.scheme!='https' or url.netloc!='nullora.test' or url.path!='/js/preview.js':
        helper['route_request'](route);return
    script=(UI/'js/preview.js').read_text(encoding='utf-8')
    marker='window.__mock = status;'
    assert script.count(marker)==1
    script=script.replace(marker,marker+"""
      window.__organizerFixture={calls:[],writes:[],configure(limit=false){
        policy.bubbles=[
          {id:'src',name:'Source Fixture',enabled:true,preset:null,vpnServer:{programPath:'C:\\\\Fixture\\\\VPN\\\\vpn.exe',address:'203.0.113.8',port:443,proto:'tcp'},apps:[
            {name:'Firefox A',path:'C:\\\\Fixture\\\\A\\\\firefox.exe'},
            {name:'Firefox duplicate',path:'C:\\\\Fixture\\\\A\\\\firefox.exe'},
            {name:'Firefox B',path:'D:\\\\Fixture\\\\B\\\\firefox.exe'},
            {name:'Any Firefox',path:'firefox.exe'}]},
          {id:'dst',name:'Destination Fixture',enabled:false,preset:null,apps:limit?Array.from({length:50},(_,i)=>({name:'Existing '+i,path:'App'+i+'.exe'})):[{name:'Existing Firefox',path:'C:\\\\Fixture\\\\A\\\\firefox.exe'}]}
        ];
        status.mode=policy.mode;status.dryRun=true;status.busy=null;
      },alter(){policy.autoQuarantineS=42;},duplicateDest(){policy.bubbles.push({...structuredClone(policy.bubbles[1]),id:'dst2'});}};
    """)
    marker='async svc(req) {';assert script.count(marker)==1
    script=script.replace(marker,marker+'\n      window.__organizerFixture.calls.push(req.cmd);')
    marker="case 'policySet':";assert script.count(marker)==1
    script=script.replace(marker,marker+'\n          window.__organizerFixture.writes.push(structuredClone(req));')
    route.fulfill(status=200,content_type='text/javascript',body=script)


def fresh(browser,compact=False,limit=False):
    ctx=browser.new_context(viewport={'width':380 if compact else 980,'height':320 if compact else 680},service_workers='block')
    ctx.route('**/*',route_request)
    prefs={**PREFS,'lang':'ru' if compact else 'en','zoom':130 if compact else 100,'size':'compact' if compact else 'normal'}
    ctx.add_init_script("Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false});localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(prefs))+");")
    page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto('https://nullora.test/')
    page.wait_for_function('window.__nullora?.store.policy && !window.__TAURI__')
    page.evaluate("async limit=>{const m=await import('./js/store.js');window.__organizerFixture.configure(limit);await m.loadPolicy();await m.refresh()}",limit)
    nav(page,'bubbles');expect(page.locator('.bubble-card[data-focus-key=src] .app-row')).to_have_count(4)
    page.set_default_timeout(6000)
    return ctx,page,errors


def policy(page): return page.evaluate('structuredClone(window.__nullora.store.policy)')
def writes(page): return page.evaluate('window.__organizerFixture.writes')
def active(page): return page.locator('.dialog:not(.leaving)').last


def remove_exact(page):
    before=policy(page)
    row=page.locator('.bubble-card[data-focus-key=src] [data-app-index="1"]')
    row.locator('[data-app-remove]').click()
    # Base bug has no review and deleted every matching path.
    if active(page).count(): active(page).locator('.dialog-actions .btn.solid').click()
    page.wait_for_function('window.__organizerFixture.writes.length>0')
    page.wait_for_function('window.__nullora.store.policyFresh===true')
    expected=before['bubbles'][0]['apps'];expected.pop(1)
    assert policy(page)['bubbles'][0]['apps']==expected,'Removing ordinal 1 removed/changed another configured row'
    assert len(writes(page))==1 and not writes(page)[0]['confirm']


def menu_open(page):
    launcher=page.locator('.bubble-card[data-focus-key=src] [data-act=more]')
    launcher.scroll_into_view_if_needed()
    page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
    launcher.click()


def organize(page):
    menu_open(page)
    page.get_by_role('menuitem',name='Organize apps').click()
    dlg=active(page);expect(dlg.locator('.organizer-draft')).to_be_visible();return dlg


def draft_cancel(page):
    before=policy(page);dlg=organize(page)
    expect(dlg.locator('[data-organizer-operation=copy]')).to_be_checked()
    assert dlg.locator('[data-organizer-index]:checked').count()==0
    dlg.locator('[data-organizer-index="1"]').check()
    search=dlg.locator('.organizer-search');search.fill('Any Firefox')
    expect(dlg.locator('[data-organizer-index]')).to_have_count(1)
    dlg.locator('[data-organizer-index="3"]').check()
    search.fill('');expect(dlg.locator('[data-organizer-index]:checked')).to_have_count(2)
    dlg.locator('[data-organizer-target]').select_option('dst')
    search.fill('Any Firefox')
    assert writes(page)==[] and policy(page)==before
    dlg.locator('.dialog-actions .btn.solid').click()
    expect(active(page).locator('.organizer-review')).to_be_visible()
    active(page).locator('.dialog-actions button').nth(1).click()
    expect(active(page).locator('.organizer-search')).to_have_value('Any Firefox')
    active(page).locator('.organizer-search').fill('')
    expect(active(page).locator('[data-organizer-index]:checked')).to_have_count(2)
    page.keyboard.press('Escape')
    assert writes(page)==[] and policy(page)==before


def stale(page):
    dlg=organize(page);dlg.locator('[data-organizer-index="2"]').check();dlg.locator('[data-organizer-target]').select_option('dst')
    dlg.locator('.dialog-actions .btn.solid').click();expect(active(page).locator('.organizer-review')).to_be_visible()
    page.evaluate("async()=>{window.__organizerFixture.alter();await (await import('./js/store.js')).loadPolicy()}")
    expect(active(page).locator('.dialog-actions .btn.solid')).to_be_disabled()
    page.keyboard.press('Escape');assert writes(page)==[]


def new_bubble(page):
    before=policy(page);dlg=organize(page)
    dlg.locator('[data-organizer-index="2"]').check();dlg.locator('[data-organizer-operation=move]').check()
    dlg.locator('[data-organizer-target]').select_option('__new__')
    dlg.locator('[data-organizer-name]').fill('New Fixture')
    dlg.locator('.dialog-actions .btn.solid').click();expect(active(page).locator('.organizer-review')).to_be_visible()
    active(page).locator('.dialog-actions .btn.solid').click()
    page.wait_for_function('window.__organizerFixture.writes.length===1 && window.__nullora.store.policyFresh===true')
    new=policy(page);saved=new['bubbles'][-1];assert saved['enabled']==False and not saved.get('vpnServer')
    assert saved['apps']==[before['bubbles'][0]['apps'][2]]
    before['bubbles'][0]['apps'].pop(2)
    assert new['bubbles'][:-1]==before['bubbles']
    assert writes(page)[0]['confirm']==False


def full_limit(page):
    dlg=organize(page);dlg.locator('[data-organizer-index="2"]').check();dlg.locator('[data-organizer-target]').select_option('dst')
    expect(dlg.locator('.dialog-actions .btn.solid')).to_be_disabled()
    page.keyboard.press('Escape');assert writes(page)==[]


def noop(page):
    before=policy(page);dlg=organize(page)
    dlg.locator('[data-organizer-index="1"]').check();dlg.locator('[data-organizer-target]').select_option('dst')
    dlg.locator('.dialog-actions .btn.solid').click();expect(active(page).locator('.organizer-review')).to_be_visible()
    expect(active(page).locator('[data-organizer-outcome=skipped]')).to_have_count(1)
    expect(active(page).locator('.dialog-actions .btn.solid')).to_be_disabled()
    page.keyboard.press('Escape');assert writes(page)==[] and policy(page)==before


def duplicate_target(page):
    page.evaluate("async()=>{window.__organizerFixture.duplicateDest();await (await import('./js/store.js')).loadPolicy()}")
    dlg=organize(page);select=dlg.locator('[data-organizer-target]')
    first=select.locator('option[value=dst]').inner_text();second=select.locator('option[value=dst2]').inner_text()
    assert first!=second and '#2' in first and '#3' in second,(first,second)
    page.keyboard.press('Escape');assert writes(page)==[]


def mode_mismatch(page):
    page.evaluate("async()=>{const m=await import('./js/store.js');window.__mock.mode='whole';m.store.status={...m.store.status,mode:'whole'};m.emit('status')}")
    card=page.locator('.bubble-card[data-focus-key=src]')
    expect(card.locator('[data-app-remove]').first).to_be_disabled()
    more=card.locator('[data-act=more]')
    if more.is_enabled():
        more.click();expect(page.get_by_role('menuitem',name='Organize apps')).to_have_count(0)
        page.keyboard.press('Escape')
    assert writes(page)==[]


def compact(page):
    menu_open(page)
    page.get_by_role('menuitem').filter(has_text='Организовать').click()
    dlg=active(page);dlg.locator('[data-organizer-index="2"]').check();dlg.locator('[data-organizer-target]').select_option('dst')
    dlg.locator('.dialog-actions .btn.solid').click();expect(active(page).locator('.organizer-review')).to_be_visible()
    box=active(page).evaluate("el=>{const r=el.getBoundingClientRect(), footer=el.querySelector('.dialog-actions').getBoundingClientRect(), body=el.querySelector('.dialog-body');return {r:[r.left,r.top,r.right,r.bottom],footer:[footer.left,footer.top,footer.right,footer.bottom],horizontal:body.scrollWidth-body.clientWidth,w:innerWidth,h:innerHeight}}")
    assert box['r'][0]>=-1 and box['r'][1]>=-1 and box['r'][2]<=box['w']+1 and box['r'][3]<=box['h']+1,box
    assert box['footer'][2]<=box['w']+1 and box['footer'][3]<=box['h']+1 and box['horizontal']<=2,box
    page.keyboard.press('Escape');assert writes(page)==[]


if __name__=='__main__':
    cases=[('remove',remove_exact,{}),('cancel',draft_cancel,{}),('stale',stale,{}),('new',new_bubble,{}),('limit',full_limit,{'limit':True}),('noop',noop,{}),('duplicate-target',duplicate_target,{}),('mode-mismatch',mode_mismatch,{}),('compact',compact,{'compact':True})]
    if len(sys.argv)>1:cases=[c for c in cases if c[0] in sys.argv[1:]]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(EDGE),args=['--disable-background-networking','--no-first-run','--disable-features=OptimizationHints,MediaRouter'])
        failed=[]
        for name,run,opts in cases:
            ctx,page,errors=fresh(browser,**opts)
            try:
                run(page);assert not errors,errors
                assert set(page.evaluate('window.__organizerFixture.calls'))<={'status','policyGet','policySet','log'}
                print('PASS',name,flush=True)
            except Exception as err: print('FAIL',name,str(err).split('Aria snapshot:',1)[0],flush=True);failed.append(name)
            finally:ctx.close()
        browser.close()
    assert not failed,failed
