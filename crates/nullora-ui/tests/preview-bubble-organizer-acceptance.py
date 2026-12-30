"""Independent 1.12 organizer/binding E2E, synthetic browser service only.
No Tauri bridge, user-disk probes, processes, VPN/WFP, native or external routes.
Run: python -B crates/nullora-ui/tests/preview-bubble-organizer-acceptance.py
Use --red-baseline only against clean 1.11 source.
"""
import json, os, runpy, sys, argparse
from pathlib import Path
from urllib.parse import urlsplit
if hasattr(sys.stdout,'reconfigure'):sys.stdout.reconfigure(errors='backslashreplace')
helper=runpy.run_path(str(Path(__file__).with_name('preview-functional.py')))
EDGE,UI,PREFS=(helper[key] for key in ('EDGE','UI','PREFS'))
sync_playwright,expect,nav=(helper[key] for key in ('sync_playwright','expect','nav'))
PATHS={'twinA':r'C:\SyntheticPrivateRoot\A\Twin.exe','twinB':r'D:\SyntheticPrivateRoot\B\Twin.exe',
       'other':r'C:\SyntheticPrivateRoot\Other.exe','one':r'C:\SyntheticPrivateRoot\VpnA\xray.exe',
       'two':r'D:\SyntheticPrivateRoot\VpnB\xray.exe','env':r'%LOCALAPPDATA%\Twin.exe'}
PEER1={'programPath':PATHS['one'],'address':'203.0.113.91','port':443,'proto':'tcp'}
PEER2={'programPath':PATHS['two'],'address':'203.0.113.92','port':443,'proto':'tcp'}
ALLOWED={'status','policyGet','policySet','vpnConnectionHints','log'}
PRIVATE=['SyntheticPrivateRoot','203.0.113.91','203.0.113.92']

def route_request(route):
    parsed=urlsplit(route.request.url)
    if parsed.scheme!='https' or parsed.netloc!='nullora.test' or parsed.path!='/js/preview.js':
        helper['route_request'](route);return
    script=(UI/'js/preview.js').read_text(encoding='utf-8')
    marker='window.__mock = status;';assert script.count(marker)==1
    fixture=r"""
  const P=PATHS_PLACEHOLDER,peer1=PEER1_PLACEHOLDER,peer2=PEER2_PLACEHOLDER;
  const F=window.__organizerFixture={
    writes:[],accepted:[],calls:[],hints:[],hintData:[peer1,peer2],hintQueue:[],
    behavior:'normal',requireConfirmation:false,staged:null,
    configure(mode='bubble',variant='base',count=0){
      const source={id:'src',name:'Source fixture',enabled:true,preset:null,apps:[
        {name:'Twin first',path:P.twinA},{name:'Twin second',path:P.twinA},
        {name:'Other twin installation',path:P.twinB},{name:'Broad twin',path:'Twin.exe'},
        {name:'Environment twin',path:P.env},{name:'Other file',path:P.other}]};
      const dest={id:'dst',name:'Destination fixture',enabled:true,preset:null,apps:[]};
      const disabled={id:'disabled',name:'Disabled destination',enabled:false,preset:null,apps:[]};
      if(variant==='pinned'||variant==='pinnedConflict'||variant==='cleanPinned')source.vpnServer=peer1;
      if(variant==='cleanPinned'||variant==='cleanAuto')source.apps=source.apps.filter((_,i)=>i!==1);
      if(variant==='pinnedConflict'){dest.vpnServer=peer2;}
      if(variant==='collision')dest.apps=[{name:'Existing duplicate',path:P.twinA}];
      if(variant==='reserved'){source.apps=[{name:'Transport',path:P.one}];disabled.vpnServer=peer1;}
      if(variant==='disabledPin')disabled.vpnServer=peer1;
      if(variant==='capacity')dest.apps=Array.from({length:50},(_,i)=>({name:'Existing '+i,path:'Fixture'+i+'.exe'}));
      if(variant==='maxRows')source.apps=Array.from({length:50},(_,i)=>({name:'Synthetic row '+i,path:'Fixture'+i+'.exe'}));
      if(variant==='zeroRows')source.apps=[];
      policy.mode=mode;if(mode==='whole')policy.wholePc={peers:[peer1]};else delete policy.wholePc;
      policy.bubbles=[source,dest,disabled,...Array.from({length:Math.max(0,count-3)},(_,i)=>({id:'extra'+i,name:'Synthetic extra '+i,enabled:true,preset:null,apps:[]}))];
      if(variant==='zeroGroups')policy.bubbles=[];if(variant==='oneGroup')policy.bubbles=[source];
      Object.assign(status,{state:'OK',mode,busy:null,dead:false,dryRun:false,checksEnabled:true,lastCheck:{ok:true,viaTunnel:true,agoS:2,ms:12},tunnel:{alias:'fixture-vpn'},bubbleServers:{},lastFailure:null,canary:null,
        rules:{set:'normal',verified:true,filters:20,coveredApps:{src:[P.twinB],dst:[]},reservedApps:Object.fromEntries(policy.bubbles.map(b=>[b.id,[]])),learned:{src:3},paths:[P.twinB]},
        bubble:{processes:[],coveredProcesses:[]}});
    },
    alter(){policy.autoQuarantineS=(policy.autoQuarantineS||0)+1;},
    replaceHints(value){this.hintData=value;},
    async replyHints(){this.hints.push({time:performance.now()});const item=this.hintQueue.shift()||{data:this.hintData};if(item.delay)await new Promise(r=>setTimeout(r,item.delay));if(item.error)throw new Error('synthetic '+P.one);return {pipe:item.pipe||'preview',data:structuredClone(item.data)};},
    settle(accepted){if(accepted&&this.staged){Object.assign(policy,structuredClone(this.staged));this.accepted.push(structuredClone(this.staged));status.mode=policy.mode;}this.staged=null;status.busy=null;}
  };
"""
    script=script.replace(marker,marker+fixture.replace('PATHS_PLACEHOLDER',json.dumps(PATHS)).replace('PEER1_PLACEHOLDER',json.dumps(PEER1)).replace('PEER2_PLACEHOLDER',json.dumps(PEER2)))
    marker='async svc(req) {';assert script.count(marker)==1
    script=script.replace(marker,marker+"\n      F.calls.push(req.cmd);")
    marker="case 'policySet':";assert script.count(marker)==1
    script=script.replace(marker,marker+"""
          F.writes.push({confirm:req.confirm===true,policy:structuredClone(req.policy)});
          if(F.requireConfirmation&&!req.confirm)throw new Error('weakens protection, confirm needed: ProgramsUnprotected(1)');
          if(F.behavior==='reject')throw new Error('invalid policy: synthetic rejection');
          if(F.behavior==='pending'){F.staged=structuredClone(req.policy);status.busy=true;return {pipe:'preview',data:structuredClone(status)};}
          if(F.behavior==='unknown')return {pipe:'other',data:null};
          F.accepted.push(structuredClone(req.policy));
""")
    marker="case 'vpnConnectionHints':";assert script.count(marker)==1
    script=script.replace(marker,marker+'\n          return await F.replyHints();')
    script=script.replace('data: status };','data: structuredClone(status) };')
    route.fulfill(status=200,content_type='text/javascript',body=script)

def fresh(browser,mode='bubble',variant='base',count=0,lang='en',size=(1100,720),zoom=100,theme='dark',extra=None):
    context=browser.new_context(viewport={'width':size[0],'height':size[1]},service_workers='block',reduced_motion='reduce')
    context.route('**/*',route_request)
    initial={**PREFS,'lang':lang,'zoom':zoom,'theme':theme,'size':'compact' if size[0]<=440 else 'normal',**(extra or {})}
    context.add_init_script("Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false});localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(initial))+");")
    page=context.new_page();errors=[];external=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:external.append(r.url) if urlsplit(r.url).netloc not in ('nullora.test','') else None)
    page.goto('https://nullora.test/')
    page.wait_for_function('window.__nullora&&window.__nullora.store.policy&&!window.__TAURI__',timeout=8000)
    page.evaluate("async ([mode,variant,count])=>{const m=await import('./js/store.js');window.__organizerFixture.configure(mode,variant,count);await m.loadPolicy();await m.refresh()}",[mode,variant,count])
    nav(page,'bubbles')
    if variant!='zeroGroups':expect(card(page,'src')).to_be_visible()
    return context,page,errors,external

def card(page,id):return page.locator('.bubble-card[data-focus-key="'+id+'"]')
def active_dialog(page):return page.locator('.dialog:not(.leaving)').last
def policy(page):return page.evaluate('structuredClone(window.__nullora.store.policy)')
def fixture(page,key):return page.evaluate('structuredClone(window.__organizerFixture['+json.dumps(key)+'])')
def group(data,id):return next(b for b in data['bubbles'] if b['id']==id)
def healthy(page,errors,external):
    assert not errors and not external,(errors,external)
    assert not set(fixture(page,'calls'))-ALLOWED,fixture(page,'calls')
    for s in PRIVATE:
        assert not page.locator('.toast').filter(has_text=s).count(),'Private data in toast'

def red_baseline(browser):
    context,page,errors,external=fresh(browser,variant='pinned')
    try:
        # Legacy menu had no staged organizer. A single trash row deletes siblings.
        source=card(page,'src')
        source.locator('[data-act=more]').click()
        menu=page.locator('.menu');expect(menu).to_be_visible()
        assert 'Move or copy' not in menu.inner_text() and 'Organize apps' not in menu.inner_text()
        page.keyboard.press('Escape')
        before=policy(page)
        source.locator('[data-app-remove]').first.click()
        page.wait_for_function('window.__organizerFixture.accepted.length===1')
        page.wait_for_function('window.__nullora.store.policy.bubbles[0].apps.length===4')
        assert len(group(before,'src')['apps'])-len(group(policy(page),'src')['apps'])==2
        # The old card opens an immediate query and mixes saved pin into observed list.
        source.locator('.bubble-vpn').click()
        expect(active_dialog(page)).to_be_visible()
        page.wait_for_function('window.__organizerFixture.hints.length===1')
        assert active_dialog(page).locator('select option').count()>=2
        assert active_dialog(page).locator('select').input_value()=='0'
        assert len(fixture(page,'accepted'))==1
        healthy(page,errors,external)
        print('RED legacy More menu has no organizer; removing one identical path removes both siblings; binding auto-scans and preselects saved pin in shared list.',flush=True)
    finally:context.close()

def tr(page,key):return page.evaluate("async key=>(await import('./js/i18n.js')).t(key)",key)
def footer(dlg):return dlg.locator('.dialog-actions button')
def open_org(page):
    card(page,'src').locator('[data-act=more]').click()
    page.get_by_role('menuitem',name=tr(page,'org.title'),exact=True).click()
    dlg=active_dialog(page);expect(dlg.locator('.organizer-draft')).to_be_visible()
    return dlg
def stage_org(page,indices,target='dst',operation='move'):
    dlg=open_org(page)
    expect(dlg.locator('[data-organizer-operation=copy]')).to_be_checked()
    assert dlg.locator('[data-organizer-index]:checked').count()==0
    dlg.locator('[data-organizer-operation='+operation+']').check()
    for i in indices:dlg.locator('[data-organizer-index="'+str(i)+'"]').check()
    dlg.locator('[data-organizer-target]').select_option(target)
    return dlg
def review_org(page,indices,target='dst',operation='move'):
    dlg=stage_org(page,indices,target,operation)
    assert not fixture(page,'writes')
    footer(dlg).last.click()
    review=active_dialog(page);expect(review.locator('.organizer-review')).to_be_visible()
    return review
def wait_applied(page,n=1):
    page.wait_for_function('n=>window.__organizerFixture.accepted.length===n&&window.__nullora.store.policyFresh===true',arg=n,timeout=6000)
def wait_closed(page):
    expect(page.locator('.dialog:not(.leaving)')).to_have_count(0)
def assert_no_mutation(page,before):
    page.wait_for_timeout(240)
    assert not fixture(page,'accepted') and not fixture(page,'writes'),fixture(page,'writes')
    assert policy(page)==before
def no_private_dialog(page,dlg):
    # Safe basename/folder hints can be shown; full path and endpoint must be
    # local-only explicit disclosure. Check ordinary visible text, not hidden DOM.
    visible=dlg.inner_text()
    for item in (PATHS['one'],PATHS['two'],PATHS['twinA'],PATHS['twinB']):
        assert item not in visible,visible
def outcome(review,key):
    loc=review.locator('[data-organizer-outcome="'+key+'"]')
    return loc.count()
def organizer_move_exact(page):
    before=policy(page)
    dlg=stage_org(page,[1,2],operation='move')
    dlg.locator('.organizer-search').fill('Other twin')
    expect(dlg.locator('[data-organizer-index]')).to_have_count(1)
    dlg.locator('.organizer-search').fill('')
    expect(dlg.locator('[data-organizer-index]:checked')).to_have_count(2)
    dlg.locator('[data-organizer-operation=copy]').check()
    expect(dlg.locator('[data-organizer-index]:checked')).to_have_count(2)
    dlg.locator('[data-organizer-operation=move]').check()
    assert policy(page)==before and not fixture(page,'writes')
    footer(dlg).last.click();review=active_dialog(page)
    expect(review.locator('.organizer-review')).to_be_visible();no_private_dialog(page,review)
    assert outcome(review,'moved')==2
    assert not fixture(page,'writes')
    footer(review).nth(1).click()
    dlg=active_dialog(page);expect(dlg.locator('[data-organizer-index]:checked')).to_have_count(2)
    footer(dlg).last.click();review=active_dialog(page)
    footer(review).last.click();wait_applied(page)
    actual=policy(page)
    expected=group(before,'src')['apps']
    moved=[expected[1],expected[2]]
    group(before,'dst')['apps'].extend(moved)
    group(before,'src')['apps']=[a for i,a in enumerate(expected) if i not in (1,2)]
    assert actual==before,(actual,before)
    assert len(fixture(page,'writes'))==1 and fixture(page,'writes')[0]['confirm']==False
    assert group(actual,'src')['apps'][0]['name']=='Twin first'
    assert not fixture(page,'hints')
def organizer_copy_cancel_collision(page):
    before=policy(page)
    # Destination already has exact twinA. Selected duplicate remains source by
    # default; an independent same-basename path can still be transferred.
    review=review_org(page,[0,2],operation='move')
    no_private_dialog(page,review)
    assert outcome(review,'skipped')+outcome(review,'kept')==1
    page.keyboard.press('Escape');wait_closed(page);assert_no_mutation(page,before)
    review=review_org(page,[0,2,3,4],operation='copy')
    footer(review).last.click();wait_applied(page)
    actual=policy(page);assert group(actual,'src')==group(before,'src')
    expected=[*group(before,'dst')['apps'],*group(before,'src')['apps'][2:5]]
    assert group(actual,'dst')['apps']==expected,(actual,expected)
    assert len(fixture(page,'writes'))==1
def organizer_challenge(page):
    before=policy(page)
    page.evaluate('window.__organizerFixture.requireConfirmation=true')
    review=review_org(page,[2,5],target='disabled')
    assert 'Disabled' in review.inner_text()
    footer(review).last.click()
    challenge=active_dialog(page);expect(challenge.locator('.policy-review')).to_be_visible()
    assert len(fixture(page,'writes'))==1 and not fixture(page,'writes')[0]['confirm']
    assert not fixture(page,'accepted') and policy(page)==before
    footer(challenge).first.click();wait_closed(page)
    assert not fixture(page,'accepted') and len(fixture(page,'writes'))==1
    page.wait_for_function('window.__nullora.store.policyFresh===true',timeout=6500)
    # All selected ordinals must be re-reviewed rather than retrying implicitly.
    page.evaluate("window.__organizerFixture.writes=[]")
    review=review_org(page,[2,5],target='disabled')
    footer(review).last.click();challenge=active_dialog(page);expect(challenge.locator('.policy-review')).to_be_visible()
    footer(challenge).last.click();wait_applied(page)
    actual=policy(page);rows=group(before,'src')['apps'];moved=[rows[2],rows[5]]
    group(before,'src')['apps']=[a for i,a in enumerate(rows) if i not in (2,5)]
    group(before,'disabled')['apps']=moved
    assert actual==before and not group(actual,'disabled')['enabled']
    assert [w['confirm'] for w in fixture(page,'writes')]==[False,True]
    assert len(fixture(page,'accepted'))==1
def organizer_guarded_stale(page):
    before=policy(page);review=review_org(page,[2])
    page.evaluate('window.__organizerFixture.alter()') # service changed, not yet UI
    footer(review).last.click()
    page.wait_for_timeout(650)
    assert not fixture(page,'writes') and not fixture(page,'accepted')
    # No invisible automatic retry, even after subsequent refresh/navigation.
    page.evaluate("async()=>{const m=await import('./js/store.js');await m.refresh();await m.loadPolicy()}")
    assert policy(page)['autoQuarantineS']==before['autoQuarantineS']+1
    assert group(policy(page),'src')==group(before,'src')
def organizer_conflict(page):
    before=policy(page)
    dlg=stage_org(page,[0],operation='copy')
    # Two distinct enabled pins would overlap exact selector. Refuse proposed
    # newly conflicting configuration before a service write or disclose and
    # block review. No silent independent routes.
    review_button=footer(dlg).last
    if review_button.is_enabled():
        review_button.click();dlg=active_dialog(page)
        expect(footer(dlg).last).to_be_disabled()
    else:expect(review_button).to_be_disabled()
    page.keyboard.press('Escape');wait_closed(page);assert_no_mutation(page,before)
def organizer_reserved(page):
    before=policy(page)
    dlg=stage_org(page,[0],operation='copy')
    # Existing selected transport reserved by a disabled pin. A move/copy
    # must not create another reserved entry or imply a covered application.
    if footer(dlg).last.is_enabled():
        footer(dlg).last.click();dlg=active_dialog(page)
        expect(footer(dlg).last).to_be_disabled()
    page.keyboard.press('Escape');wait_closed(page);assert_no_mutation(page,before)
def organizer_whole_configured(page):
    before=policy(page)
    review=review_org(page,[2,5],operation='copy')
    expect(review.locator('.organizer-notice').filter(has_text=tr(page,'org.whole'))).to_be_visible()
    footer(review).last.click();wait_applied(page)
    group(before,'dst')['apps'].extend([group(before,'src')['apps'][2],group(before,'src')['apps'][5]])
    assert policy(page)==before and not fixture(page,'hints')
    assert [w['confirm'] for w in fixture(page,'writes')]==[False]
def organizer_pending(page):
    before=policy(page)
    page.evaluate("window.__organizerFixture.behavior='pending'")
    review=review_org(page,[2],operation='copy')
    footer(review).last.click()
    page.wait_for_function('window.__organizerFixture.writes.length===1 && window.__nullora.store.policyPending')
    assert not fixture(page,'accepted')
    expect(page.locator('.toast.warn').last).to_be_visible()
    assert not page.locator('.toast.ok').count()
    page.evaluate("async()=>{window.__organizerFixture.settle(false);await (await import('./js/store.js')).refresh()}")
    page.wait_for_function('window.__nullora.store.policyFresh')
    assert policy(page)==before and len(fixture(page,'writes'))==1
def open_binding(page,id='src'):
    card(page,id).locator('.bubble-vpn').click()
    dlg=active_dialog(page);expect(dlg.locator('.bubble-binding')).to_be_visible()
    return dlg
def choice(dlg,value):return dlg.locator('input[name=binding-choice][value="'+value+'"]')
def scan_state(dlg,state):expect(dlg.locator('[data-binding-scan-status]')).to_have_attribute('data-binding-scan-status',state)
def refresh_hints(page,dlg,state='results',n=None):
    before=len(fixture(page,'hints'))
    dlg.locator('[data-binding-refresh]').click()
    scan_state(dlg,state)
    assert len(fixture(page,'hints'))==before+1
    if n is not None:expect(dlg.locator('[data-binding-candidate]')).to_have_count(n)
def select_peer(dlg,index=0):
    c=dlg.locator('[data-binding-candidate]').nth(index)
    # Stable row attribute may be on the actual radio or its label container.
    if c.evaluate('el=>el.matches("input")'):c.check()
    else:c.locator('input[type=radio]').check()
def pin_apply(page,dlg,n=1):
    footer(dlg).last.click()
    wait_applied(page,n)
def binding_read_auto(page):
    before=policy(page)
    # Stored pin is a configuration, never promoted to observation. No scan.
    expect(card(page,'src').locator('[data-binding-config]')).to_have_attribute('data-binding-config','pinned')
    observed=card(page,'src').locator('[data-binding-observed]').get_attribute('data-binding-observed')
    assert observed in ('unknown','notReported'),observed
    dlg=open_binding(page)
    expect(dlg.locator('[data-binding-config]')).to_be_visible()
    expect(dlg.locator('[data-binding-observed]')).to_be_visible()
    assert not fixture(page,'hints')
    expect(choice(dlg,'keep')).to_be_checked();expect(footer(dlg).last).to_be_disabled()
    scan_state(dlg,'idle')
    expect(dlg.locator('[data-binding-candidate]')).to_have_count(0)
    assert not fixture(page,'writes')
    choice(dlg,'auto').check()
    # User explicitly chose Auto; no passive query needed.
    pin_apply(page,dlg)
    actual=policy(page);group(before,'src').pop('vpnServer',None)
    assert actual==before and not fixture(page,'hints')
    assert [w['confirm'] for w in fixture(page,'writes')]==[False]
def binding_observation_truth(page):
    before=policy(page)
    def observed(value):
        expect(card(page,'src').locator('[data-binding-observed]')).to_have_attribute('data-binding-observed',value)
    expect(card(page,'src').locator('[data-binding-config]')).to_have_attribute('data-binding-config','pinned')
    observed('unknown')
    page.evaluate("async()=>{const m=await import('./js/store.js');window.__mock.bubbleServers.src=true;await m.refresh()}")
    observed('reported')
    dlg=open_binding(page);expect(dlg.locator('[data-binding-observed]')).to_have_attribute('data-binding-observed','reported')
    # The native rule snapshot includes a reservation bucket even for a
    # disabled/empty bubble. Removing one must fail closed, not report a pin.
    page.evaluate("async()=>{const m=await import('./js/store.js');delete window.__mock.rules.reservedApps.disabled;await m.refresh()}")
    expect(dlg.locator('[data-binding-observed]')).to_have_attribute('data-binding-observed','unknown')
    observed('unknown')
    page.evaluate("async()=>{const m=await import('./js/store.js');window.__mock.rules.reservedApps.disabled=[];await m.refresh()}")
    expect(dlg.locator('[data-binding-observed]')).to_have_attribute('data-binding-observed','reported')
    observed('reported')
    # A cached positive from the service cannot survive missing rule
    # verification, stale checks, and dry run as a readiness claim.
    page.evaluate("async()=>{const m=await import('./js/store.js');window.__mock.rules.verified=false;await m.refresh()}")
    expect(dlg.locator('[data-binding-observed]')).to_have_attribute('data-binding-observed','unknown')
    observed('unknown')
    page.evaluate("async()=>{const m=await import('./js/store.js');window.__mock.rules.verified=true;window.__mock.lastCheck.agoS=1000;await m.refresh()}")
    expect(dlg.locator('[data-binding-observed]')).to_have_attribute('data-binding-observed','unknown')
    observed('unknown')
    page.evaluate("async()=>{const m=await import('./js/store.js');window.__mock.lastCheck.agoS=2;window.__mock.dryRun=true;await m.refresh()}")
    expect(dlg.locator('[data-binding-observed]')).to_have_attribute('data-binding-observed','test')
    observed('test')
    page.keyboard.press('Escape');wait_closed(page)
    assert_no_mutation(page,before)
    assert not fixture(page,'hints')
def binding_pin_recheck(page):
    before=policy(page);dlg=open_binding(page)
    expect(choice(dlg,'keep')).to_be_checked();assert not fixture(page,'hints')
    refresh_hints(page,dlg,n=2)
    expect(choice(dlg,'keep')).to_be_checked();expect(footer(dlg).last).to_be_disabled()
    select_peer(dlg,1)
    assert not fixture(page,'writes') and policy(page)==before
    pin_apply(page,dlg)
    actual=policy(page);group(before,'src')['vpnServer']=PEER2
    assert actual==before,(actual,before)
    assert len(fixture(page,'hints'))==2 and [w['confirm'] for w in fixture(page,'writes')]==[False]
def binding_disappears(page):
    before=policy(page);dlg=open_binding(page);refresh_hints(page,dlg,n=2)
    select_peer(dlg,0)
    page.evaluate('window.__organizerFixture.hintData=[]')
    footer(dlg).last.click()
    page.wait_for_function('window.__organizerFixture.hints.length===2')
    page.wait_for_timeout(300)
    assert_no_mutation(page,before)
    expect(page.locator('.toast.warn').last).to_be_visible()
def binding_challenge_recheck(page):
    before=policy(page)
    page.evaluate('window.__organizerFixture.requireConfirmation=true')
    dlg=open_binding(page);refresh_hints(page,dlg,n=2);select_peer(dlg,0)
    footer(dlg).last.click()
    challenge=active_dialog(page);expect(challenge.locator('.policy-review')).to_be_visible()
    assert len(fixture(page,'hints'))==2 and [w['confirm'] for w in fixture(page,'writes')]==[False]
    assert not fixture(page,'accepted') and policy(page)==before
    page.evaluate('window.__organizerFixture.hintData=[]')
    footer(challenge).last.click()
    page.wait_for_function('window.__organizerFixture.hints.length===3')
    page.wait_for_timeout(300)
    assert [w['confirm'] for w in fixture(page,'writes')]==[False] and not fixture(page,'accepted')
    assert policy(page)==before
    page.wait_for_function('window.__nullora.store.policyFresh===true',timeout=6500)
    # Fresh explicit second attempt, then full two-stage acceptance.
    page.evaluate('(peers)=>{const F=window.__organizerFixture;F.hintData=peers;F.writes=[];F.hints=[]}',[PEER1,PEER2])
    dlg=open_binding(page);refresh_hints(page,dlg,n=2);select_peer(dlg,1)
    footer(dlg).last.click();challenge=active_dialog(page);expect(challenge.locator('.policy-review')).to_be_visible()
    footer(challenge).last.click();wait_applied(page)
    assert len(fixture(page,'hints'))==3 and [w['confirm'] for w in fixture(page,'writes')]==[False,True]
    group(before,'src')['vpnServer']=PEER2
    assert policy(page)==before
def binding_hints_error_bound(page):
    before=policy(page);dlg=open_binding(page)
    page.evaluate('window.__organizerFixture.hintData=[]')
    refresh_hints(page,dlg,'empty',0);expect(choice(dlg,'keep')).to_be_checked()
    page.evaluate("window.__organizerFixture.hintQueue=[{error:true}]")
    refresh_hints(page,dlg,'error',0);expect(footer(dlg).last).to_be_disabled()
    malformed=[{'programPath':PATHS['one'],'address':'127.0.0.1','port':443,'proto':'tcp'},
      {**PEER1,'address':'224.0.0.1'}, {**PEER1,'address':'0.0.0.0'},
      {**PEER1,'port':0},{**PEER1,'proto':'udp'},{**PEER1,'programPath':r'\\remote\vpn.exe'},
      {**PEER1,'address':'vpn.example.com'},None]
    page.evaluate("items=>window.__organizerFixture.hintData=items",malformed)
    dlg.locator('[data-binding-refresh]').click()
    page.wait_for_function("document.querySelector('[data-binding-scan-status]')?.dataset.bindingScanStatus!=='loading'")
    expect(dlg.locator('[data-binding-candidate]')).to_have_count(0)
    expect(footer(dlg).last).to_be_disabled()
    many=[{**PEER1,'address':'203.0.113.'+str(i+1)} for i in range(18)]
    page.evaluate("items=>window.__organizerFixture.hintData=items",many)
    dlg.locator('[data-binding-refresh]').click()
    page.wait_for_function("document.querySelector('[data-binding-scan-status]')?.dataset.bindingScanStatus!=='loading'")
    c=dlg.locator('[data-binding-candidate]')
    assert 0<=c.count()<=12
    expect(choice(dlg,'keep')).to_be_checked()
    expect(footer(dlg).last).to_be_disabled()
    page.keyboard.press('Escape');wait_closed(page);assert_no_mutation(page,before)
def binding_readonly(page):
    before=policy(page)
    id='disabled' if group(before,'disabled').get('vpnServer') else 'src'
    dlg=open_binding(page,id)
    expect(dlg.locator('.binding-readonly')).to_be_visible()
    expect(dlg.locator('[data-binding-refresh]')).to_have_count(0)
    assert not fixture(page,'hints') and not fixture(page,'writes')
    page.keyboard.press('Escape');wait_closed(page);assert_no_mutation(page,before)
def binding_late_stale(page):
    before=policy(page)
    page.evaluate("(peer)=>window.__organizerFixture.hintQueue=[{data:[peer],delay:700}]",PEER1)
    dlg=open_binding(page);dlg.locator('[data-binding-refresh]').click()
    scan_state(dlg,'loading')
    page.keyboard.press('Escape')
    dlg=open_binding(page)
    expect(choice(dlg,'keep')).to_be_checked()
    page.wait_for_timeout(820)
    scan_state(dlg,'idle');expect(dlg.locator('[data-binding-candidate]')).to_have_count(0)
    refresh_hints(page,dlg,n=2);select_peer(dlg,1)
    page.evaluate("async()=>{window.__organizerFixture.alter();await (await import('./js/store.js')).loadPolicy()}")
    # Re-open review should be required, not a save against changed configuration.
    if footer(dlg).last.is_enabled():footer(dlg).last.click()
    page.wait_for_timeout(350)
    assert not fixture(page,'writes') and not fixture(page,'accepted')
    assert policy(page)['autoQuarantineS']==before['autoQuarantineS']+1
def binding_mismatched_fresh_pipe(page):
    before=policy(page);dlg=open_binding(page);refresh_hints(page,dlg,n=2);select_peer(dlg,0)
    # Identical candidate from another pipe is not the selected observation's
    # service epoch, so no policySet must be sent.
    page.evaluate("peer=>window.__organizerFixture.hintQueue=[{data:[peer],pipe:'newPipe'}]",PEER1)
    footer(dlg).last.click()
    page.wait_for_function('window.__organizerFixture.hints.length===2')
    page.wait_for_timeout(300)
    assert_no_mutation(page,before)

def binding_pending(page):
    before=policy(page);page.evaluate("window.__organizerFixture.behavior='pending'")
    dlg=open_binding(page);refresh_hints(page,dlg,n=2);select_peer(dlg,0)
    footer(dlg).last.click()
    page.wait_for_function('window.__organizerFixture.writes.length===1 && window.__nullora.store.policyPending')
    assert not fixture(page,'accepted') and len(fixture(page,'hints'))==2
    expect(page.locator('.toast.warn').last).to_be_visible()
    assert not page.locator('.toast.ok').count()
    page.evaluate("async()=>{window.__organizerFixture.settle(false);await (await import('./js/store.js')).refresh()}")
    page.wait_for_function('window.__nullora.store.policyFresh')
    assert policy(page)==before and len(fixture(page,'writes'))==1
def binding_runtime_readonly(page):
    before=policy(page)
    page.evaluate("async()=>{const m=await import('./js/store.js');window.__mock.busy=true;await m.refresh()}")
    dlg=open_binding(page);expect(dlg.locator('.binding-readonly')).to_be_visible()
    expect(dlg.locator('[data-binding-refresh]')).to_have_count(0)
    page.keyboard.press('Escape');wait_closed(page)
    assert_no_mutation(page,before)
    page.evaluate("async()=>{const m=await import('./js/store.js');window.__mock.busy=null;await m.refresh();m.store.offline=true;m.emit('status')}")
    dlg=open_binding(page);expect(dlg.locator('.binding-readonly')).to_be_visible()
    expect(dlg.locator('[data-binding-refresh]')).to_have_count(0)
    page.keyboard.press('Escape');assert not fixture(page,'hints') and not fixture(page,'writes')
def compact_review(page):
    # Both stacked dialogs must not obscure actions at the smallest supported view.
    before=policy(page);review=review_org(page,[0,2,3,4],operation='copy')
    for dlg in (review,):
        measured=dlg.evaluate("""el=>{const b=el.getBoundingClientRect(),f=el.querySelector('.dialog-actions').getBoundingClientRect(),body=el.querySelector('.dialog-body');return {r:[b.left,b.top,b.right,b.bottom],footer:[f.left,f.top,f.right,f.bottom],w:innerWidth,h:innerHeight,horizontal:body.scrollWidth-body.clientWidth}}""")
        assert measured['r'][0]>=-1 and measured['r'][1]>=-1 and measured['r'][2]<=measured['w']+1 and measured['r'][3]<=measured['h']+1,measured
        assert measured['footer'][2]<=measured['w']+1 and measured['footer'][3]<=measured['h']+1 and measured['horizontal']<=2,measured
    page.keyboard.press('Escape');wait_closed(page)
    # An actual page scroll after opening must still dismiss the popup.
    more=card(page,'src').locator('[data-act=more]')
    more.click();expect(page.locator('.menu')).to_be_visible()
    moved=page.evaluate("""()=>{const a=document.querySelector('[data-focus-key=src] [data-act=more]'),p=document.getElementById('page');const before=a.getBoundingClientRect().top;p.scrollTop+=42;return Math.abs(before-a.getBoundingClientRect().top)}""")
    assert moved>1,moved
    expect(page.locator('.menu')).to_have_count(0)
    dlg=open_binding(page);refresh_hints(page,dlg,n=2);select_peer(dlg,0)
    metrics=dlg.evaluate("""el=>{const f=el.querySelector('.dialog-actions').getBoundingClientRect(),body=el.querySelector('.dialog-body');return {footer:[f.left,f.top,f.right,f.bottom],w:innerWidth,h:innerHeight,horizontal:body.scrollWidth-body.clientWidth}}""")
    assert metrics['footer'][2]<=metrics['w']+1 and metrics['footer'][3]<=metrics['h']+1 and metrics['horizontal']<=2,metrics
    page.keyboard.press('Escape');wait_closed(page);assert_no_mutation(page,before)

def menu_anchor_stability(page):
    """Real scrolling/focus precedes menu opening; later movement still closes."""
    more=card(page,'src').locator('[data-act=more]')
    before=policy(page)
    # Put the first card above the scroll viewport so the trusted Playwright
    # click must scroll to it. A delayed scroll notification from that click
    # must not close an already correctly positioned menu.
    assert page.evaluate("""()=>{const p=document.getElementById('page');p.scrollTop=Math.min(900,p.scrollHeight-p.clientHeight);return p.scrollTop>100}""")
    page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    more.click()
    popup=page.get_by_role('menu')
    expect(popup).to_be_visible()
    page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    expect(popup).to_be_visible()
    menu_items=popup.get_by_role('menuitem')
    expect(menu_items.first).to_be_focused()
    page.keyboard.press('ArrowDown');expect(menu_items.nth(1)).to_be_focused()
    page.keyboard.press('Escape');expect(popup).to_have_count(0);expect(more).to_be_focused()
    # Real user/page scrolling changes the anchor geometry and closes it.
    more.click();expect(popup).to_be_visible()
    moved=page.evaluate("""()=>{const a=document.querySelector('[data-focus-key=src] [data-act=more]'),p=document.getElementById('page');const before=a.getBoundingClientRect().top;p.scrollTop+=42;return Math.abs(before-a.getBoundingClientRect().top)}""")
    assert moved>1,moved
    expect(popup).to_have_count(0)
    # Resize remains a separate dismiss reason; reopening and navigating
    # outside the popup closes it without altering policy.
    more.click();expect(popup).to_be_visible()
    size=page.viewport_size
    page.set_viewport_size({'width':size['width']+20,'height':size['height']})
    expect(popup).to_have_count(0)
    more.click();expect(popup).to_be_visible()
    nav(page,'home');expect(popup).to_have_count(0)
    assert_no_mutation(page,before)

CASES=[
    ('organizer_move_exact',organizer_move_exact,{}),
    ('organizer_collision_copy_cancel',organizer_copy_cancel_collision,{'variant':'collision'}),
    ('organizer_challenge',organizer_challenge,{}),
    ('organizer_stale',organizer_guarded_stale,{}),
    ('organizer_conflict',organizer_conflict,{'variant':'pinnedConflict'}),
    ('organizer_reserved',organizer_reserved,{'variant':'reserved'}),
    ('organizer_pending',organizer_pending,{}),
    ('organizer_whole',organizer_whole_configured,{'mode':'whole'}),
    ('binding_auto',binding_read_auto,{'variant':'cleanPinned'}),
    ('binding_pin',binding_pin_recheck,{'variant':'cleanAuto'}),
    ('binding_observation_truth',binding_observation_truth,{'variant':'cleanPinned'}),
    ('binding_disappeared',binding_disappears,{'variant':'cleanAuto'}),
    ('binding_challenge',binding_challenge_recheck,{'variant':'cleanAuto'}),
    ('binding_error_bound',binding_hints_error_bound,{}),
    ('binding_disabled',binding_readonly,{'variant':'disabledPin'}),
    ('binding_whole',binding_readonly,{'mode':'whole'}),
    ('binding_late_stale',binding_late_stale,{}),
    ('binding_mismatched_pipe',binding_mismatched_fresh_pipe,{'variant':'cleanAuto'}),
    ('binding_pending',binding_pending,{'variant':'cleanAuto'}),
    ('binding_runtime_readonly',binding_runtime_readonly,{}),
    ('compact_review',compact_review,{'lang':'ru','size':(380,320),'zoom':130,'theme':'dark','count':32}),
    ('menu_compact_anchor',menu_anchor_stability,{'lang':'ru','size':(380,320),'zoom':130,'count':32}),
    ('menu_desktop_anchor',menu_anchor_stability,{'lang':'en','size':(1100,720),'zoom':100,'count':32}),
]
if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--red-baseline',action='store_true')
    args.add_argument('cases',nargs='*')
    ns=args.parse_args();failed=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(EDGE),args=['--disable-background-networking','--no-first-run','--disable-features=OptimizationHints,MediaRouter'])
        try:
            if ns.red_baseline:red_baseline(browser)
            else:
                cases=[x for x in CASES if not ns.cases or x[0] in ns.cases]
                for name,run,opts in cases:
                    context,page,errors,external=fresh(browser,**opts);page.set_default_timeout(5000)
                    try:
                        run(page);healthy(page,errors,external)
                        print('PASS',name,flush=True)
                    except Exception as e:
                        print('FAIL',name,str(e).split('Aria snapshot:',1)[0],flush=True);failed.append(name)
                    finally:context.close()
                print(f'{len(cases)-len(failed)}/{len(cases)} independent synthetic browser cases; no native networking tested',flush=True)
        finally:browser.close()
    raise SystemExit(bool(failed))
