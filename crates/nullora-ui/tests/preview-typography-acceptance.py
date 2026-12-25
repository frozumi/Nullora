"""Independent Typography Lab acceptance in the inert local browser preview.
No external requests, native font download/install, system font changes, VPN,
firewall, service or admin actions. Synthetic app-only download/cache replies.
Run from repo root: python -B crates/nullora-ui/tests/preview-typography-acceptance.py
Use --red-baseline before applying the 1.11 frontend changes.
"""
import argparse
import base64
import hashlib
import os
import re
import json
import mimetypes
import runpy
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlsplit,unquote

if hasattr(sys.stdout,'reconfigure'):sys.stdout.reconfigure(errors='backslashreplace')
helper=runpy.run_path(str(Path(__file__).with_name('preview-functional.py')))
EDGE,UI,PREFS=(helper[key] for key in ('EDGE','UI','PREFS'))
sync_playwright,expect,nav=(helper[key] for key in ('sync_playwright','expect','nav'))

INIT=r"""
Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false});
window.__fontFixture={commands:[],downloads:[],reads:[],statusCalls:[],cancels:[],mode:'success',delay:0,installed:JSON.parse(sessionStorage.getItem('mockFontCache')||'{}'),requests:[]};
"""

OPTIONAL_ID='ibmplexsans'
REAL_SHA='3b031aa4216174205bd8471f88a49b91f093169e9e87bd5262242bc5967fe2e3'

def fixture_asset():
    # The actual independent acceptance run uses the exact verified upstream
    # optional font from the team's app-owned temporary provenance folder.
    # A portable offline rerun may use a clearly synthetic catalog override.
    path=Path(os.environ.get('NULLORA_FONT_TEST_BYTES',str(Path(tempfile.gettempdir())/'nullora-1.11-font-verified'/'IBMPlexSans.ttf')))
    if path.is_file():
        data=path.read_bytes()
        assert len(data)==537244 and hashlib.sha256(data).hexdigest()==REAL_SHA,'Optional QA bytes not exact pinned font'
        return data,REAL_SHA,'IBM Plex Sans',True
    data=(UI/'fonts'/'GolosText.ttf').read_bytes()
    return data,hashlib.sha256(data).hexdigest(),'Golos Text',False


def route_request(route):
    parsed=urlsplit(route.request.url)
    if parsed.scheme!='https' or parsed.netloc!='nullora.test':
        route.abort();return
    if parsed.path=='/fonts/catalog.json':
        catalog=json.loads((UI/'fonts/catalog.json').read_text(encoding='utf-8-sig'))
        data,sha,family,real=fixture_asset()
        if not real:
            item=next(f for f in catalog['fonts'] if f['id']==OPTIONAL_ID)
            item.update(family=family+' (synthetic QA)',size=len(data),sha256=sha,weightMin=400,weightMax=900)
        route.fulfill(status=200,content_type='application/json',body=json.dumps(catalog));return
    if parsed.path=='/js/preview.js':
        script=(UI/'js/preview.js').read_text(encoding='utf-8')
        marker='async svc(req) {';assert script.count(marker)==1
        script=script.replace(marker,marker+"\n      window.__fontFixture.commands.push({cmd:req.cmd,time:performance.now()});")
        script=script.replace('data: policy };','data: structuredClone(policy) };').replace('data: status };','data: structuredClone(status) };')
        marker='window.__mock = status;';assert script.count(marker)==1
        data,sha,family,real=fixture_asset()
        payload=base64.b64encode(data).decode('ascii')
        fixture="""
  const F=window.__fontFixture;const expectedId='ID_PLACEHOLDER', expectedSha='SHA_PLACEHOLDER', fontData='BYTES_PLACEHOLDER';
  F.configure=count=>{policy.bubbles=Array.from({length:count},(_,i)=>({id:'f'+i,name:'Synthetic bubble '+i,enabled:true,preset:null,apps:[{name:'Mock application '+i,path:'Fixture'+i+'.exe'}]}));Object.assign(status,{state:'OK',mode:'bubble',busy:null,dryRun:false,checksEnabled:true,lastCheck:{ok:true,viaTunnel:true,agoS:2,ms:12},tunnel:{alias:'fixture-vpn'},bubbleServers:{},lastFailure:null,canary:null,rules:{set:'normal',filters:20,verified:true,coveredApps:Object.fromEntries(policy.bubbles.map(b=>[b.id,b.apps.map(a=>a.path)])),reservedApps:Object.fromEntries(policy.bubbles.map(b=>[b.id,[]])),paths:[],learned:{}},bubble:{processes:[],coveredProcesses:[]}});};
  F.save=()=>sessionStorage.setItem('mockFontCache',JSON.stringify(F.installed));
  F.setInstalled=(id,state)=>{F.installed[id]=state;F.save();};
  F.fontStatus=async id=>{F.statusCalls.push(id);const state=F.installed[id]||'missing';return state==='ready'?{id,status:'ready',sha256:expectedSha}:{id,status:state};};
  F.download=async id=>{
    F.downloads.push({id,time:performance.now()});
    const mode=F.mode; if(F.delay)await new Promise(r=>setTimeout(r,F.delay));
    if(id!==expectedId)return {id,status:'invalid'};
    if(mode==='badHashReply')return {id,status:'ready',sha256:'0'.repeat(64)};
    if(mode!=='success')return {id,status:mode};
    F.setInstalled(id,'ready');return {id,status:'ready',sha256:expectedSha};
  };
  F.read=async id=>{
    F.reads.push(id);const state=F.installed[id]||'missing';
    if(id!==expectedId||state!=='ready')return {status:state,bytes:null};
    if(F.readDelay)await new Promise(r=>setTimeout(r,F.readDelay));
    if(F.mode==='decodeError')return {status:'ready',bytes:new Uint8Array([0,1,0,0,9,9,9])};
    const bytes=Uint8Array.from(atob(fontData),c=>c.charCodeAt(0));
    if(F.mode==='tamperedBytes')bytes[bytes.length-1]^=1;
    return {status:'ready',bytes};
  };
""".replace('ID_PLACEHOLDER',OPTIONAL_ID).replace('SHA_PLACEHOLDER',sha).replace('BYTES_PLACEHOLDER',payload)
        script=script.replace(marker,marker+fixture)
        for name,method in (('fontCacheStatus','fontStatus'),('downloadFont','download'),('fontBytes','read')):
            pattern=rf'(async\s+{name}\(\s*([_$A-Za-z][_$\w]*)\s*\)\s*\{{)'
            script=re.sub(pattern,lambda m:m.group(1)+f' return await F.{method}({m.group(2)});',script,count=1)
        route.fulfill(status=200,content_type='text/javascript',body=script);return
    helper['route_request'](route)

def fresh(browser,size=(860,680),lang='en',zoom=100,extra=None,reduced='reduce',cache=None,count=None):
    context=browser.new_context(viewport={'width':size[0],'height':size[1]},service_workers='block',reduced_motion=reduced)
    context.route('**/*',route_request)
    initial={**PREFS,'font':'inter','lang':lang,'zoom':zoom,'size':'compact' if size[0]<=440 else 'normal',**(extra or {})}
    context.add_init_script('if(!sessionStorage.getItem(\'font-fixture-init\'))sessionStorage.setItem(\'mockFontCache\','+json.dumps(json.dumps(cache or {}))+');\n'+INIT+'\nif(!sessionStorage.getItem(\'font-fixture-init\')){localStorage.setItem(\'nullora.prefs\','+json.dumps(json.dumps(initial))+');sessionStorage.setItem(\'font-fixture-init\',\'1\');}')
    page=context.new_page();errors=[];external=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:external.append(r.url) if urlsplit(r.url).netloc not in ('nullora.test','') else None)
    page.goto('https://nullora.test/')
    page.wait_for_function('window.__nullora&&window.__nullora.store.policy&&!window.__TAURI__')
    if count is not None:page.evaluate("async count=>{const m=await import('./js/store.js');window.__fontFixture.configure(count);await m.loadPolicy();await m.refresh();}",count)
    return context,page,errors,external

def appearance(page):
    nav(page,'settings')
    compact=page.locator('.set-compact-nav')
    if compact.is_visible(): compact.select_option('appearance')
    else:page.locator('.set-nav-item[data-id=appearance]').click()
    expect(page.locator('#set-appearance')).to_be_visible()

def prefs(page):return page.evaluate('structuredClone(window.__nullora.store.prefs)')

def red_baseline(browser):
    context,page,errors,external=fresh(browser)
    try:
        appearance(page)
        font=page.get_by_role('button',name='Golos Text',exact=True)
        expect(font).to_be_visible()
        before=prefs(page)
        font.click()
        page.wait_for_function("window.__nullora.store.prefs.font==='golos'")
        actual=page.locator('html').get_attribute('data-font')
        assert before['font']=='inter' and actual=='golos'
        assert page.locator('[data-typography-open]').count()==0
        assert page.locator('[data-font-download]').count()==0
        assert not errors and not external,(errors,external)
        print('RED legacy quick selection immediately mutates font=prefs/root; no separate gallery/preview/draft or optional download workflow',flush=True)
    finally:context.close()

ROLES=('body','heading','reader','mono')
CATALOG_IDS={'inter','golos','onest','manrope','sourcesans3','rubik','exo2','ibmplexsans','nunitosans','montserrat','literata','jetbrainsmono','system'}


def typography_config(page):
    p=prefs(page)
    return p.get('typography',p.get('typographyLab',{}))


def profile(enabled=True,**roles):
    return {'version':1,'enabled':enabled,'roles':{role:{'id':'legacy','weight':None,'scale':100,**roles.get(role,{})} for role in ROLES}}


def current_dialog(page):return page.locator('.dialog:not(.leaving)').last

def lab_open(page,go=True):
    if go:appearance(page)
    page.locator('[data-typography-open]').click()
    lab=page.locator('.typography-lab')
    expect(lab).to_be_visible()
    return lab


def role(lab,name):
    lab.locator('[data-typography-role]').select_option(name)


def card(lab,id):return lab.locator(f'[data-font-id="{id}"]')


def choose(lab,id):
    option=card(lab,id).locator('[data-font-select]')
    expect(option).to_be_visible(timeout=5000)
    expect(option).to_be_enabled(timeout=5000)
    option.click()


def enable(lab):
    check=lab.locator('[data-typography-enabled]')
    if not check.is_checked():check.check()


def action(page,apply=True):
    actions=current_dialog(page).locator('.dialog-actions button')
    b=actions.last if apply else actions.first
    expect(b).to_be_enabled(timeout=5000);b.click()


def screenshot(page,output,label):
    if output:
        output.mkdir(parents=True,exist_ok=True)
        page.screenshot(path=str(output/(label+'.png')),animations='allow')


def requests(page):return page.evaluate('structuredClone(window.__fontFixture.downloads)')

def assert_safe(page,errors,external):
    assert not errors,errors
    assert not external,('External request attempted',external)
    calls=page.evaluate('window.__fontFixture.commands.map(c=>c.cmd)')
    assert not set(calls)-{'status','policyGet','log'},calls


def wait_font(page):
    page.wait_for_function("document.fonts.status==='loaded'",timeout=5000)

def wait_effective(page,role,id):
    page.wait_for_function("async x=>{const f=(await import('./js/font-runtime.js')).fontRuntime.snapshot().effective;return f?.roles?.[x.role]?.effectiveId===x.id;}",arg={'role':role,'id':id},timeout=7000)


def platform_fonts(page,selector):
    session=page.context.new_cdp_session(page)
    try:
        session.send('DOM.enable');session.send('CSS.enable')
        root=session.send('DOM.getDocument')['root']['nodeId']
        node=session.send('DOM.querySelector',{'nodeId':root,'selector':selector})['nodeId']
        assert node,('Missing font sample selector',selector)
        return session.send('CSS.getPlatformFontsForNode',{'nodeId':node})['fonts']
    finally:session.detach()


def font_name_match(font,name):
    def key(s):return re.sub(r'[^a-z0-9]','',s.lower())
    wanted=key(name)
    return wanted in key(font.get('familyName','')) or wanted in key(font.get('postScriptName',''))


def assert_platform(page,selector,name,custom=True):
    page.wait_for_function("document.fonts.status==='loaded'",timeout=5000)
    fonts=platform_fonts(page,selector)
    assert any(font_name_match(f,name) and (not custom or f.get('isCustomFont')) and f.get('glyphCount',0)>0 for f in fonts),(selector,name,fonts)
    return fonts


def assert_safe_platform(page,selector,chosen,legacy='Inter'):
    wait_font(page);fonts=platform_fonts(page,selector)
    assert any((font_name_match(f,chosen) or font_name_match(f,legacy)) and f.get('isCustomFont') and f.get('glyphCount',0)>0 for f in fonts),(selector,chosen,legacy,fonts)
    assert not any(font_name_match(f,'Exo 2') or font_name_match(f,'Montserrat') or font_name_match(f,'Literata') or font_name_match(f,'JetBrains Mono') for f in fonts),('Decorative/mono font applied to critical control',selector,fonts)
    return fonts

def specimen_font(page,name,role='body'):
    # Separate actual visible Latin and Cyrillic nodes prove there is no silent
    # per-script fallback behind a merely correct CSS family declaration.
    if role!='body':
        return [assert_platform(page,f'.typography-specimen[data-specimen="draft"] [data-specimen-role="{role}"]',name)]
    candidates=['.typography-specimen[data-specimen="draft"] [data-specimen-script="ru"]','.typography-specimen[data-specimen="draft"] [data-specimen-script="en"]']
    if not page.locator(candidates[0]).count():
        candidates=['.typography-specimen [data-specimen-script="ru"]','.typography-specimen [data-specimen-script="en"]']
    results=[]
    for selector in candidates:
        assert page.locator(selector).count(),('Missing explicit bilingual specimen',selector)
        results.append(assert_platform(page,selector,name))
    return results


def measure(page,selector):
    return page.locator(selector).evaluate("""el=>{const c=getComputedStyle(el),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');ctx.font=`${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;return {family:c.fontFamily,weight:c.fontWeight,size:c.fontSize,width:ctx.measureText('Nullora Защита Ёё 0123456789 №').width};}""")


def catalog_draft(browser,output):
    context,page,errors,external=fresh(browser)
    try:
        wait_font(page);baseline=prefs(page);root_before=page.locator('html').get_attribute('data-font')
        assert root_before=='inter'
        assert_platform(page,'.state-title','Inter')
        lab=lab_open(page);assert requests(page)==[]
        rejected=page.evaluate("async()=>{const {fontRuntime}=await import('./js/font-runtime.js');return await fontRuntime.download('https://evil.invalid/font.ttf');}")
        assert rejected['status']=='invalid' and requests(page)==[],'Arbitrary URL reached font downloader'
        enable(lab)
        ids=set()
        for name in ROLES:
            role(lab,name)
            ids.update(lab.locator('[data-font-id]').evaluate_all('els=>els.map(e=>e.dataset.fontId)'))
        assert CATALOG_IDS<=ids,('Catalog missing real family IDs',sorted(ids))
        role(lab,'body')
        search=lab.locator('[data-font-search]');search.fill('Rubik')
        expect(card(lab,'rubik')).to_be_visible()
        search.fill('')
        # Display-only face cannot silently become the UI/critical face.
        exo=card(lab,'exo2').locator('[data-font-select]')
        assert not exo.count() or not exo.is_visible() or exo.is_disabled(), 'Display-only font allowed in body role'
        choose(lab,'sourcesans3');wait_font(page)
        specimen_font(page,'Source Sans 3')
        assert prefs(page)==baseline and page.locator('html').get_attribute('data-font')==root_before
        role(lab,'heading');choose(lab,'exo2');wait_font(page)
        specimen_font(page,'Exo 2','heading')
        assert prefs(page)==baseline;assert requests(page)==[]
        screenshot(page,output,'typography-draft-catalog')
        page.keyboard.press('Escape');expect(lab).not_to_be_visible()
        assert prefs(page)==baseline and requests(page)==[]
        assert_safe(page,errors,external)
    finally:context.close()


def apply_roles_reset(browser,output):
    context,page,errors,external=fresh(browser)
    try:
        nav(page,'bubbles');wait_font(page);before=measure(page,'.page-head p');lab=lab_open(page);enable(lab)
        roles={'body':'sourcesans3','heading':'exo2','reader':'rubik'}
        for name,id in roles.items():
            role(lab,name);choose(lab,id)
            weights=lab.locator('[data-font-weight]');scales=lab.locator('[data-font-scale]')
            if weights.count():weights.select_option('600')
            if scales.count():scales.select_option('105')
        expected_before=typography_config(page)
        action(page);page.wait_for_function("(window.__nullora.store.prefs.typography||window.__nullora.store.prefs.typographyLab)?.enabled===true")
        applied=typography_config(page)
        assert all(applied['roles'][r]['id']==id for r,id in roles.items()),applied
        nav(page,'home');wait_effective(page,'body','sourcesans3');wait_font(page)
        assert_safe_platform(page,'.state-title','Source Sans 3')
        assert_safe_platform(page,'.home-recovery-label','Source Sans 3')
        screenshot(page,output,'typography-applied-home')
        nav(page,'bubbles');wait_font(page)
        assert_platform(page,'.page-head h1','Exo 2')
        assert_platform(page,'.page-head p','Source Sans 3')
        actual=measure(page,'.page-head p')
        assert actual['family']!=before['family'] and abs(actual['width']-before['width'])>1,(before,actual)
        screenshot(page,output,'typography-applied-bubbles')
        page.reload();page.wait_for_function('window.__nullora?.store?.policy');wait_font(page)
        assert typography_config(page)==applied
        wait_effective(page,'body','sourcesans3')
        assert_safe_platform(page,'.state-title','Source Sans 3')
        nav(page,'bubbles');assert_platform(page,'.page-head p','Source Sans 3')
        assert requests(page)==[],'Restart auto-downloaded a font'
        lab=lab_open(page);lab.locator('[data-typography-reset]').click()
        assert typography_config(page)==applied,'Reset bypassed explicit Apply'
        action(page);page.wait_for_function("(window.__nullora.store.prefs.typography||window.__nullora.store.prefs.typographyLab)?.enabled===false")
        nav(page,'home');assert_platform(page,'.state-title','Inter')
        assert_safe(page,errors,external)
        print('Actual body font metrics',json.dumps({'before':before,'after':actual}),flush=True)
    finally:context.close()


def open_download(page,lab,id=OPTIONAL_ID):
    button=card(lab,id).locator('[data-font-download]')
    expect(button).to_be_visible(timeout=5000);expect(button).to_be_enabled(timeout=5000)
    button.click();confirm=current_dialog(page)
    expect(confirm).to_be_visible()
    assert not confirm.locator('.typography-lab').count(),'No separate contact/source confirmation'
    return confirm


def explicit_download_apply(browser,output):
    context,page,errors,external=fresh(browser)
    try:
        baseline=prefs(page);lab=lab_open(page);enable(lab);role(lab,'body')
        expect(card(lab,OPTIONAL_ID)).to_have_attribute('data-font-status','missing',timeout=5000)
        expect(card(lab,OPTIONAL_ID).locator('.sample-unavailable')).to_be_visible()
        confirm=open_download(page,lab);assert requests(page)==[]
        assert 'GitHub' in confirm.inner_text() or 'raw.githubusercontent.com' in confirm.inner_text()
        confirm.locator('.dialog-actions button').first.click();assert requests(page)==[]
        confirm=open_download(page,lab);confirm.locator('.dialog-actions button').last.click()
        page.wait_for_function("window.__fontFixture.installed.ibmplexsans==='ready'",timeout=5000)
        assert [x['id'] for x in requests(page)]==[OPTIONAL_ID]
        assert prefs(page)==baseline and page.locator('html').get_attribute('data-type-body')!='active','Download auto-applied or changed draft prefs'
        choose(lab,OPTIONAL_ID);wait_font(page)
        data,sha,family,real=fixture_asset();specimen_font(page,family)
        assert prefs(page)==baseline
        screenshot(page,output,'typography-optional-verified-preview')
        action(page);page.wait_for_function("(window.__nullora.store.prefs.typography||window.__nullora.store.prefs.typographyLab)?.roles?.body?.id==='ibmplexsans'")
        wait_effective(page,'body',OPTIONAL_ID);nav(page,'bubbles');assert_platform(page,'.page-head p',family)
        page.reload();page.wait_for_function('window.__nullora?.store?.policy');wait_font(page)
        wait_effective(page,'body',OPTIONAL_ID);nav(page,'bubbles');assert_platform(page,'.page-head p',family)
        assert requests(page)==[],'Downloaded font caused startup network request'
        assert OPTIONAL_ID in page.evaluate('window.__fontFixture.reads'),'Startup did not load from verified local cache'
        assert_safe(page,errors,external)
        print('Optional source used:',family,'exact pinned fixture' if real else 'synthetic local verified fixture',len(data),sha,flush=True)
    finally:context.close()


def rejected_downloads_late_close(browser,output):
    context,page,errors,external=fresh(browser)
    try:
        baseline=prefs(page);lab=lab_open(page);enable(lab);role(lab,'body')
        reasons=('unreachable','timeout','tooLarge','sizeMismatch','hashMismatch','format','cacheError','invalid','badHashReply')
        for i,reason in enumerate(reasons,1):
            page.evaluate('mode=>window.__fontFixture.mode=mode',reason)
            confirm=open_download(page,lab);assert len(requests(page))==i-1
            confirm.locator('.dialog-actions button').last.click()
            page.wait_for_function('n=>window.__fontFixture.downloads.length===n',arg=i)
            # Terminal failed download must never be treated as installed/selectable.
            expect(card(lab,OPTIONAL_ID)).to_have_attribute('data-font-status','hashMismatch' if reason=='badHashReply' else reason,timeout=5000)
            expect(card(lab,OPTIONAL_ID).locator('[data-font-download]')).to_be_enabled(timeout=5000)
            assert not page.evaluate("window.__fontFixture.installed.ibmplexsans==='ready'")
            assert prefs(page)==baseline
            select=card(lab,OPTIONAL_ID).locator('[data-font-select]')
            assert not select.count() or not select.is_visible() or select.is_disabled(),reason
        assert OPTIONAL_ID not in page.evaluate('window.__fontFixture.reads'),'Invalid download decoded before validation'
        page.evaluate("Object.assign(window.__fontFixture,{mode:'success',delay:600})")
        confirm=open_download(page,lab);confirm.locator('.dialog-actions button').last.click()
        page.wait_for_function('n=>window.__fontFixture.downloads.length===n',arg=len(reasons)+1)
        page.keyboard.press('Escape');expect(lab).not_to_be_visible()
        page.wait_for_function("window.__fontFixture.installed.ibmplexsans==='ready'",timeout=5000)
        assert prefs(page)==baseline,'Late completion applied after closing Lab'
        lab=lab_open(page,go=False);role(lab,'body')
        expect(card(lab,OPTIONAL_ID).locator('[data-font-select]')).to_be_enabled(timeout=5000)
        assert prefs(page)==baseline
        page.keyboard.press('Escape');assert_safe(page,errors,external)
    finally:context.close()


def corrupt_cache_fallback(browser,output):
    selected=profile(body={'id':OPTIONAL_ID,'weight':600,'scale':100})
    context,page,errors,external=fresh(browser,extra={'typography':selected},cache={OPTIONAL_ID:'corrupt'})
    try:
        page.wait_for_function("async()=>['partial','fallback'].includes((await import('./js/font-runtime.js')).fontRuntime.snapshot().effective?.status)",timeout=7000)
        wait_font(page);assert_platform(page,'.state-title','Inter')
        assert requests(page)==[],'Corrupt cache silently downloaded a replacement'
        lab=lab_open(page);role(lab,'body')
        expect(card(lab,OPTIONAL_ID)).to_have_attribute('data-font-status','corrupt',timeout=5000)
        select=card(lab,OPTIONAL_ID).locator('[data-font-select]')
        assert not select.count() or not select.is_visible() or select.is_disabled()
        screenshot(page,output,'typography-corrupt-fallback')
        assert requests(page)==[];assert_safe(page,errors,external)
    finally:context.close()


def optional_recheck_before_apply(browser,output):
    context,page,errors,external=fresh(browser,cache={OPTIONAL_ID:'ready'})
    try:
        baseline=prefs(page);lab=lab_open(page);enable(lab);role(lab,'body')
        choose(lab,OPTIONAL_ID);wait_font(page)
        _,_,family,_=fixture_asset();specimen_font(page,family)
        # Bytes changed after preview; the dedicated Apply proof must rehash.
        page.evaluate("window.__fontFixture.mode='tamperedBytes'")
        action(page)
        page.wait_for_function("async()=>{const f=(await import('./js/font-runtime.js')).fontRuntime.snapshot();return f.statuses?.ibmplexsans?.status==='hashMismatch';}",timeout=7000)
        assert prefs(page)==baseline,'Apply accepted stale/altered cache bytes after preview'
        assert requests(page)==[],'Apply attempted an automatic network repair'
        assert_safe(page,errors,external)
    finally:context.close()


def import_no_auto_activation(browser,output):
    context,page,errors,external=fresh(browser)
    try:
        appearance(page);initial=typography_config(page)
        look={'theme':'dark','font':'golos','accent':'','windowTint':'','zoom':100,'contrast':False,'fxMode':'static'}
        injected=profile(body={'id':OPTIONAL_ID,'weight':600,'scale':110})
        malicious={'format':'nullora-appearance','version':1,'appearance':{**look,'typography':injected}}
        page.locator('.appearance-transfer input[type=file]').set_input_files({'name':'synthetic-appearance.json','mimeType':'application/json','buffer':json.dumps(malicious).encode()})
        page.wait_for_timeout(200)
        if current_dialog(page).count() and current_dialog(page).is_visible():current_dialog(page).locator('.dialog-actions button').last.click()
        page.wait_for_timeout(150)
        assert typography_config(page)==initial and requests(page)==[],'Appearance import activated Lab/downloaded optional font'
        # Valid v1 appearance remains backward-compatible.
        appearance(page)
        valid={'format':'nullora-appearance','version':1,'appearance':look}
        page.locator('.appearance-transfer input[type=file]').set_input_files({'name':'legacy-appearance.json','mimeType':'application/json','buffer':json.dumps(valid).encode()})
        confirm=current_dialog(page);expect(confirm).to_be_visible();confirm.locator('.dialog-actions button').last.click()
        page.wait_for_function("window.__nullora.store.prefs.theme==='dark'&&window.__nullora.store.prefs.font==='golos'")
        assert typography_config(page)==initial and requests(page)==[]
        # Whole profile's strict version-1 appearance schema rejects injected Lab.
        nav(page,'settings');compact=page.locator('.set-compact-nav')
        if compact.is_visible():compact.select_option('backup')
        else:page.locator('.set-nav-item[data-id=backup]').click()
        page.locator('#set-backup .row button').last.click()
        source=current_dialog(page);expect(source.locator('.profile-import-source')).to_be_visible()
        baseline=prefs(page)
        payload={'format':'nullora-profile','version':1,'appearance':{**look,'typography':injected}}
        source.locator('textarea').fill(json.dumps(payload));source.locator('.dialog-actions button.solid').click()
        page.wait_for_timeout(250)
        assert not page.locator('.profile-import-review').count(),'Profile accepted injected typography fields'
        assert prefs(page)==baseline and requests(page)==[]
        page.keyboard.press('Escape');assert_safe(page,errors,external)
    finally:context.close()


def compact_motion_layout(browser,output):
    motion={'version':1,'enabled':True,'families':{f:{'style':'cinematic','intensity':'showcase'} for f in ('navigation','surfaces','controls','state','loading','feedbackLifecycle')}}
    ty=profile(body={'id':'rubik','weight':600,'scale':120},heading={'id':'exo2','weight':700,'scale':115},reader={'id':'sourcesans3','weight':500,'scale':110})
    for lang in ('ru','en'):
        context,page,errors,external=fresh(browser,size=(380,320),lang=lang,zoom=130,count=32,reduced='no-preference' if lang=='ru' else 'reduce',extra={'typography':ty,'motionLab':motion,'fxMode':'max'})
        try:
            wait_effective(page,'body','rubik');assert_safe_platform(page,'.state-title','Rubik')
            geometry=page.evaluate("""()=>{const p=document.querySelector('#page'),bounds=p.getBoundingClientRect();const buttons=[...p.querySelectorAll('.home-dock button')].filter(e=>e.getClientRects().length).map(b=>{const r=b.getBoundingClientRect();return {text:b.textContent,inside:r.left>=bounds.left-1&&r.right<=bounds.right+1&&r.top>=bounds.top-1&&r.bottom<=bounds.bottom+1,hit:b.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2)),overflow:b.scrollWidth-b.clientWidth};});return {width:p.scrollWidth-p.clientWidth,height:p.scrollHeight-p.clientHeight,buttons};}""")
            assert geometry['width']<=1 and geometry['height']<=1 and all(b['inside'] and b['hit'] and b['overflow']<=2 for b in geometry['buttons']),geometry
            assert not page.locator('.state-title').evaluate("el=>{for(let n=el;n;n=n.parentElement){if(getComputedStyle(n).filter.includes('blur('))return true;}return false;}"),'Critical title blurred'
            screenshot(page,output,f'typography-{lang}-compact-home')
            lab=lab_open(page);role(lab,'body')
            d=current_dialog(page)
            metrics=d.evaluate("""d=>{const r=d.getBoundingClientRect(),a=d.querySelector('.dialog-actions').getBoundingClientRect();return {within:r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1,footer:a.bottom<=innerHeight+1,width:d.scrollWidth-d.clientWidth,actions:[...d.querySelectorAll('.dialog-actions button')].map(b=>{const t=b.getBoundingClientRect();return !b.disabled&&b.contains(document.elementFromPoint((t.left+t.right)/2,(t.top+t.bottom)/2))||b.disabled;})};}""")
            assert metrics['within'] and metrics['footer'] and metrics['width']<=1 and all(metrics['actions']),metrics
            screenshot(page,output,f'typography-{lang}-compact-catalog')
            search=lab.locator('[data-font-search]');search.fill('Rubik');expect(card(lab,'rubik')).to_be_visible()
            page.keyboard.press('Escape');expect(lab).not_to_be_visible()
            assert requests(page)==[];assert_safe(page,errors,external)
        finally:context.close()


def asset_manifest(browser,output):
    catalog=json.loads((UI/'fonts/catalog.json').read_text(encoding='utf-8-sig'))
    ids={f['id'] for f in catalog['fonts']}
    assert ids==CATALOG_IDS,ids
    bundled=[x for x in catalog['fonts'] if x['mode']=='bundled'];optional=[x for x in catalog['fonts'] if x['mode']=='optional']
    assert len(bundled)==7 and len(optional)==5
    for f in bundled:
        raw=(UI/'fonts'/f['filename']).read_bytes()
        assert len(raw)==f['size'] and hashlib.sha256(raw).hexdigest()==f['sha256'],f['id']
    for f in bundled+optional:
        lic=(UI/'fonts'/f['licenseFilename']).read_bytes()
        assert len(lic)==f['licenseSize'] and hashlib.sha256(lic).hexdigest()==f['licenseSha256'],f['id']
        assert 'SIL OPEN FONT LICENSE Version 1.1' in lic.decode('utf-8-sig') or 'SIL Open Font License, Version 1.1' in lic.decode('utf-8-sig')
    for f in optional:
        assert not (UI/'fonts'/f['filename']).exists(),'Optional font accidentally bundled into app'
        assert f['url'].startswith('https://raw.githubusercontent.com/google/fonts/99c71a05dd6b9e1224bd42d3ecef52ad91f72f65/ofl/') and 0<f['size']<=1048576
    print('Manifest:',len(bundled),'bundled +',len(optional),'explicit optional + system; exact bundled bytes and all licenses verified',flush=True)


def main():
    cases=['asset_manifest','catalog_draft','apply_roles_reset','explicit_download_apply','rejected_downloads_late_close','corrupt_cache_fallback','optional_recheck_before_apply','import_no_auto_activation','compact_motion_layout']
    parser=argparse.ArgumentParser();parser.add_argument('--red-baseline',action='store_true');parser.add_argument('--output',type=Path);parser.add_argument('--case',choices=cases,action='append');args=parser.parse_args()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=str(EDGE),headless=True,args=['--disable-background-networking','--no-default-browser-check'])
        try:
            if args.red_baseline:red_baseline(browser)
            else:
                output=args.output or Path(tempfile.mkdtemp(prefix='nullora-typography-acceptance-'))
                output.mkdir(parents=True,exist_ok=True);print('Synthetic UI screenshots:',output,flush=True)
                failed=[];selected=args.case or cases
                for name in selected:
                    try:globals()[name](browser,output);print('PASS',name,flush=True)
                    except Exception as e:
                        import traceback
                        failed.append(name);print('FAIL',name,repr(e),flush=True);traceback.print_exc()
                print(f'Typography acceptance: {len(selected)-len(failed)}/{len(selected)} passed',flush=True)
                if failed:raise SystemExit(1)
        finally:browser.close()

if __name__=='__main__':main()
