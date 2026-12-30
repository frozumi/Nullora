"""Independent Motion Lab acceptance through the real inert browser UI.
Synthetic preview service and window calls only; every request intercepted.
Run from repo root: python -B crates/nullora-ui/tests/preview-motion-lab-acceptance.py
Use --red-baseline before applying the Motion Lab source changes.
"""
import argparse
import shutil
import os
import json
import runpy
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlsplit

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(errors='backslashreplace')
helper = runpy.run_path(str(Path(__file__).with_name('preview-functional.py')))
EDGE, UI, PREFS = (helper[key] for key in ('EDGE', 'UI', 'PREFS'))
sync_playwright, expect = (helper[key] for key in ('sync_playwright', 'expect'))
NAV_JS = """
  (id)=>{document.querySelector('#nav [data-page='+id+']').click();}
"""
def nav(page,name):
    page.evaluate(NAV_JS,name)
    expect(page.locator('#page')).to_have_attribute('data-page',name)


INIT = r"""
Object.defineProperty(window,'__TAURI__',{value:undefined,writable:false});
window.__motionFixture={commands:[], timers:[], hidden:false, battery:{charging:true,level:1}, frames:[]};
const tracker=window.__motionFixture;
tracker.animations=[];tracker.events=[];
const originalAnimate=Element.prototype.animate;
Element.prototype.animate=function(frames,options){
  const a=originalAnimate.call(this,frames,options);
  if(tracker.animations.length>=500)tracker.animations.shift();
  const recipe=this.getAttribute('data-recipe');
  tracker.animations.push({recipe,target:this,animation:a,time:performance.now(),frames:a.effect?.getKeyframes?.(),options:a.effect?.getTiming?.()});
  if(tracker.pinRecipe===recipe){a.pause();a.currentTime=0;}
  return a;
};
const originalTimeout=window.setTimeout.bind(window);
window.setTimeout=(fn,ms,...args)=>{
  if(fn?.name==='play')tracker.timers.push({name:fn.name,ms,time:performance.now()});
  return originalTimeout(fn,ms,...args);
};
Object.defineProperty(document,'hidden',{configurable:true,get:()=>tracker.hidden});
Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>tracker.hidden?'hidden':'visible'});
tracker.setHidden=value=>{tracker.hidden=value;document.dispatchEvent(new Event('visibilitychange'));};
const battery=Object.assign(new EventTarget(),tracker.battery);
Object.defineProperty(navigator,'getBattery',{configurable:true,value:()=>Promise.resolve(battery)});
tracker.setBattery=(level,charging)=>{battery.level=level;battery.charging=charging;battery.dispatchEvent(new Event('levelchange'));battery.dispatchEvent(new Event('chargingchange'));};
Object.defineProperty(navigator,'hardwareConcurrency',{configurable:true,get:()=>16});
Object.defineProperty(navigator,'deviceMemory',{configurable:true,get:()=>16});
"""

def route_request(route):
    parsed=urlsplit(route.request.url)
    if parsed.scheme!='https' or parsed.netloc!='nullora.test' or parsed.path not in ('/js/preview.js','/js/api.js'):
        return helper['route_request'](route)
    script=(UI/parsed.path.removeprefix('/')).read_text(encoding='utf-8')
    if parsed.path.endswith('/preview.js'):
        marker='async svc(req) {'
        assert script.count(marker)==1
        script=script.replace(marker, marker+"\n      window.__motionFixture.commands.push({cmd:req.cmd,confirm:req.confirm,time:performance.now()}); if(req.cmd==='diagnose'&&window.__motionFixture.diagnoseDelay)await new Promise(r=>setTimeout(r,window.__motionFixture.diagnoseDelay));")
        marker='window.__mock = status;'
        assert script.count(marker)==1
        script=script.replace(marker,marker+"""
  window.__motionFixture.configure=(count=2)=>{
    policy.bubbles=Array.from({length:count},(_,i)=>({id:'m'+i,name:'Synthetic bubble '+i,enabled:true,preset:null,apps:[{name:'Mock application '+i,path:'Fixture'+i+'.exe'}]}));
    Object.assign(status,{state:'OK',mode:'bubble',busy:null,dryRun:false,checksEnabled:true,lastCheck:{ok:true,viaTunnel:true,agoS:2,ms:12},tunnel:{alias:'fixture-vpn'},bubbleServers:{},lastFailure:null,canary:null,rules:{set:'normal',filters:20,verified:true,coveredApps:Object.fromEntries(policy.bubbles.map(b=>[b.id,b.apps.map(a=>a.path)])),reservedApps:Object.fromEntries(policy.bubbles.map(b=>[b.id,[]])),paths:[],learned:{}},bubble:{processes:[],coveredProcesses:[]}});
  };
""")
        script=script.replace('data: status }','data: structuredClone(status) }').replace('data: policy }','data: structuredClone(policy) }')
    else:
        # Observe exit/hide at the UI/API boundary without a Tauri bridge or actual OS calls.
        marker='export function exitApp(ticket=captureWindowTicket()) {'
        assert script.count(marker)==1
        script=script.replace(marker,marker+"\n  window.__motionFixture.commands.push({cmd:'exit_app',ticket,time:performance.now()});")
    route.fulfill(status=200,content_type='text/javascript',body=script)

def fresh(browser, size=(860,680), lang='en', zoom=100, mode='adaptive', reduced='no-preference', count=2, extra=None):
    context=browser.new_context(viewport={'width':size[0],'height':size[1]},service_workers='block',reduced_motion=reduced)
    context.route('**/*',route_request)
    initial={**PREFS,'fxMode':mode,'lang':lang,'zoom':zoom,'size':'compact' if size[0]<=420 else 'normal','closeToTray':False,**(extra or {})}
    context.add_init_script(INIT+'\nif(!sessionStorage.getItem(\'motion-fixture-init\')){localStorage.setItem(\'nullora.prefs\','+json.dumps(json.dumps(initial))+');sessionStorage.setItem(\'motion-fixture-init\',\'1\');}')
    page=context.new_page();errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto('https://nullora.test/')
    page.wait_for_function('window.__nullora && window.__nullora.store.policy && !window.__TAURI__')
    page.evaluate('''async count=>{const m=await import('./js/store.js');window.__motionFixture.configure(count);await m.loadPolicy();await m.refresh();}''',count)
    return context,page,errors

def commands(page, names=None):
    calls=page.evaluate('window.__motionFixture.commands')
    return [c for c in calls if names is None or c['cmd'] in names]

def settings_motion(page):
    nav(page,'settings')
    compact=page.locator('.set-compact-nav')
    if compact.is_visible():compact.select_option('motion')
    else:page.locator('.set-nav-item[data-id=motion]').click()
    expect(page.locator('#set-motion')).to_be_visible()


def red_baseline(browser):
    failures=[]
    context,page,errors=fresh(browser,mode='max',reduced='reduce')
    try:
        actual=page.evaluate('window.__nullora.fx.snapshot()')
        if actual['tier']!=0: failures.append('Manual Max under OS reduce has effective tier='+str(actual['tier']))
        settings_motion(page)
        preview_tier=page.locator('.fxp-stage').get_attribute('data-tier')
        if preview_tier not in (None,'0'): failures.append('Forced preview Stage under OS reduce tier='+preview_tier)
        page.wait_for_timeout(800)
        timers=page.evaluate('window.__motionFixture.timers')
        if len(timers)>0: failures.append('Preview schedules autonomous demo playback without explicit Play: '+repr(timers))
        assert not errors,errors
    finally: context.close()
    for failure in failures: print('RED',failure,flush=True)
    assert len(failures)>=2,'Expected existing independent behavioral regressions'
    print('Baseline RED confirmed:',len(failures),'gaps',flush=True)


FAMILIES=('navigation','surfaces','controls','state','loading','feedbackLifecycle')
STYLES=('fluid','elastic','orbital','aperture','cinematic')
INTENSITIES=('subtle','expressive','showcase')
EFFECT='.motion-lab-effect[data-recipe]'

def prefs(page):
    return page.evaluate('structuredClone(window.__nullora.store.prefs)')

def lab_config(style='cinematic',intensity='showcase',enabled=True):
    return {'version':1,'enabled':enabled,'families':{f:{'style':style,'intensity':intensity} for f in FAMILIES}}

def state(page):
    return page.evaluate("async()=> (await import('./js/motion-lab.js')).motion.snapshot()")

def subscribe(page):
    page.evaluate("async()=>{const {motion}=await import('./js/motion-lab.js');window.__motionFixture.off?.();window.__motionFixture.off=motion.on(e=>window.__motionFixture.events.push({...e,time:performance.now()}));}")

def recordings(page):
    return page.evaluate("window.__motionFixture.animations.filter(a=>a.recipe).map(({recipe,time,frames,options})=>({recipe,time,frames,options}))")

def assert_no_change(page, initial, baseline_commands):
    assert prefs(page)==initial, 'Preview or draft changed local preferences without Apply'
    current=[c for c in commands(page) if c['cmd'] not in ('status','policyGet','log')]
    assert current==baseline_commands, ('Unexpected service or OS action',current)


def visible_effect(page):
    expect(page.locator(EFFECT).first).to_be_attached(timeout=2000)
    page.wait_for_function("document.querySelector('.motion-lab-effect[data-recipe]')?.getAnimations().length>0")

def screenshot(page, output, label):
    if output:
        output.mkdir(parents=True,exist_ok=True)
        page.screenshot(path=str(output/(label+'.png')),animations='allow')

def compare_three_frames(page,output,label):
    visible_effect(page)
    samples=page.evaluate("""()=>{const e=[...document.querySelectorAll('.motion-lab-effect[data-recipe]')].at(-1),a=e?.getAnimations()[0];if(!a)return [];const duration=Number(a.effect.getTiming().duration);const take=f=>{a.pause();a.currentTime=duration*f;const c=getComputedStyle(e),b=e.getBoundingClientRect();return {recipe:e.dataset.recipe,transform:c.transform,opacity:c.opacity,filter:c.filter,pointerEvents:c.pointerEvents,rect:[b.x,b.y,b.width,b.height],duration,frames:a.effect.getKeyframes()};};const values=[take(0),take(.42),take(.9)];take(.42);return values;}""")
    assert len(samples)==3, ('No actual WAAPI animation',label)
    assert all(x['pointerEvents']=='none' and 0<x['duration']<=550 for x in samples),samples
    assert len({(x['transform'],x['opacity'],x['filter'],tuple(x['rect'])) for x in samples})>=2,('No measured movement',label,samples)
    screenshot(page,output,label+'-mid')
    return samples

def current_dialog(page):
    return page.locator('.dialog:not(.leaving)').last

def open_gallery(page):
    page.locator('[data-motion-lab-gallery]').click()
    gallery=page.locator('.motion-lab-gallery')
    expect(gallery).to_be_visible()
    return gallery


def default_reduced(browser,output):
    context,page,errors=fresh(browser,mode='max',reduced='reduce',count=1)
    try:
        assert page.evaluate('window.__nullora.fx.snapshot().tier')==0,'Manual Max must not bypass OS reduce'
        assert not prefs(page).get('motionLab',{}).get('enabled',False)
        settings_motion(page)
        preview=page.locator('.fxp-stage')
        if preview.count():
            assert preview.get_attribute('data-tier')=='0','Forced Stage preview bypasses OS reduce'
        page.wait_for_timeout(800)
        assert not page.evaluate('window.__motionFixture.timers'),'Autoplay without explicit Play'
        assert page.locator(EFFECT).count()==0
        screenshot(page,output,'normal-reduced-settings')
        assert not errors,errors
    finally: context.close()

def draft_apply_preview(browser,output):
    context,page,errors=fresh(browser,mode='max',count=1)
    try:
        initial=prefs(page)
        assert not initial.get('motionLab',{}).get('enabled',False)
        baseline=[c for c in commands(page) if c['cmd'] not in ('status','policyGet','log')]
        settings_motion(page)
        lab=page.locator('.motion-lab')
        expect(lab).to_be_visible()
        lab.locator('[data-motion-lab-enabled]').check()
        # Draft pack/intensity selectors must offer real alternatives.
        for selector in ('[data-motion-lab-pack]','[data-motion-lab-intensity]'):
            control=lab.locator(selector)
            options=control.locator('option:not(:disabled)').evaluate_all('els=>els.map(e=>e.value)')
            assert len(options)>=3,(selector,options)
            control.select_option(options[-1])
        advanced=lab.locator('.motion-lab-mix')
        if advanced.count() and advanced.evaluate("e=>e.tagName==='DETAILS'&&!e.open"):
            advanced.locator('summary').click()
        for family in FAMILIES:
            row=lab.locator(f'[data-motion-family="{family}"]')
            style=row.locator('[data-motion-style]')
            intensity=row.locator('[data-motion-intensity]')
            assert len(style.locator('option:not(:disabled)').all())>=4,family
            assert len(intensity.locator('option:not(:disabled)').all())>=3,family
            style.select_option('orbital' if family=='controls' else 'elastic')
            intensity.select_option('showcase')
        assert_no_change(page,initial,baseline)
        gallery=open_gallery(page)
        assert page.locator(EFFECT).count()==0,'Gallery should be idle until explicit Play'
        recipe=gallery.locator('[data-motion-recipe]')
        available=recipe.locator('option:not(:disabled)').evaluate_all('els=>els.map(e=>e.value).filter(Boolean)')
        assert len(set(available))>=8,available
        recipe.select_option(available[0]);screenshot(page,output,'lab-preview-before')
        page.evaluate('id=>window.__motionFixture.pinRecipe=id',available[0]);gallery.locator('[data-motion-preview-play]').click()
        samples=compare_three_frames(page,output,'lab-preview')
        page.evaluate('window.__motionFixture.pinRecipe=null')
        # A finite short specimen has a real cleanup timeout even while its
        # WAAPI timeline is pinned for sampling. Stop atomically if still
        # playing, or prove natural cleanup already removed every effect.
        stopped=gallery.locator('[data-motion-preview-stop]').evaluate("""b=>{
          if(!b.disabled){b.click();return 'clicked';}
          if(document.querySelector('.motion-lab-effect[data-recipe]'))throw Error('Disabled Stop with surviving specimen');
          return 'already-ended';
        }""")
        assert stopped in ('clicked','already-ended'),stopped
        expect(page.locator(EFFECT)).to_have_count(0,timeout=2000)
        screenshot(page,output,'lab-preview-after-stop')
        # A real, intentionally long specimen keeps a meaningful pointer
        # target alive without relaxing the production cleanup timeout.
        recipe.select_option('window-arrival')
        gallery.locator('[data-sample-immersive]').set_checked(True)
        gallery.locator('[data-motion-preview-play]').click()
        visible_effect(page)
        assert stop_visible_or_scroll(page,gallery)=='pointer-stop'
        gallery.locator('[data-sample-immersive]').set_checked(False)
        # Restore the original first specimen after the separate long Stop
        # probe. Play All starts at the top of the list; settle real geometry
        # before the independent sequence playback check.
        recipe.select_option(available[0])
        page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
        marker=page.evaluate('performance.now()');gallery.locator('[data-motion-preview-all]').click()
        try:
            page.wait_for_function("start=>new Set(window.__motionFixture.animations.filter(a=>a.recipe&&a.time>=start).map(a=>a.recipe)).size>=2",arg=marker,timeout=5000)
        except Exception:
            print('Play All failure trace:',page.evaluate("""start=>({
              status:document.querySelector('[data-motion-preview-status]')?.textContent,
              enabled:!document.querySelector('[data-motion-preview-stop]')?.disabled,
              selected:document.querySelector('[data-motion-recipe]')?.value,
              cues:window.__motionFixture.animations.filter(a=>a.recipe&&a.time>=start).map(a=>({id:a.recipe,time:a.time,ms:a.options?.duration,state:a.animation.playState})),
              effects:document.querySelectorAll('.motion-lab-effect[data-recipe]').length})""",marker),flush=True)
            raise
        # Stop real Play All through the visible pointer target as well.
        assert stop_visible_or_scroll(page,gallery)=='pointer-stop'
        stopped_count=len(recordings(page));page.wait_for_timeout(650)
        assert len(recordings(page))==stopped_count,'Play All continued beyond explicit Stop'
        assert_no_change(page,initial,baseline)
        page.keyboard.press('Escape')
        expect(gallery).not_to_be_visible()
        lab.locator('[data-motion-lab-cancel]').click()
        assert prefs(page)==initial
        expect(lab.locator('[data-motion-lab-enabled]')).not_to_be_checked()
        lab.locator('[data-motion-lab-enabled]').check()
        mixed={f:STYLES[i%len(STYLES)] for i,f in enumerate(FAMILIES)}
        for family,style_name in mixed.items():
            row=lab.locator(f'[data-motion-family="{family}"]')
            row.locator('[data-motion-style]').select_option(style_name)
            row.locator('[data-motion-intensity]').select_option(INTENSITIES[1])
        lab.locator('[data-motion-lab-apply]').click()
        page.wait_for_function('window.__nullora.store.prefs.motionLab?.enabled===true')
        applied=prefs(page)['motionLab']
        assert {k:v['style'] for k,v in applied['families'].items()}==mixed
        assert applied['enabled']
        # Real persistence survives navigation/reload. Reset must be staged, not instantly committed.
        page.reload();page.wait_for_function('window.__nullora?.store?.policy')
        assert prefs(page)['motionLab']==applied, 'Applied laboratory preference not persisted'
        settings_motion(page);lab=page.locator('.motion-lab')
        lab.locator('[data-motion-lab-reset]').click()
        assert prefs(page)['motionLab']==applied, 'Reset applied without explicit Apply'
        lab.locator('[data-motion-lab-apply]').click()
        page.wait_for_function('window.__nullora.store.prefs.motionLab?.enabled===false')
        assert prefs(page)['fxMode']=='adaptive'
        assert not errors,errors
        print('Preview trajectory:',[(s['transform'],s['opacity']) for s in samples],flush=True)
    finally: context.close()

def appearance_import_no_optin(browser,output):
    context,page,errors=fresh(browser,mode='static',count=1)
    try:
        nav(page,'settings')
        initial=prefs(page)
        payload={'format':'nullora-appearance','version':1,'appearance':{
            'theme':'dark','font':'inter','accent':'','windowTint':'','zoom':100,'contrast':False,'fxMode':'max','motionLab':lab_config(),
        }}
        page.locator('.appearance-transfer input[type=file]').set_input_files({'name':'synthetic-appearance.json','mimeType':'application/json','buffer':json.dumps(payload).encode()})
        confirm=current_dialog(page)
        expect(confirm).to_be_visible()
        confirm.locator('.dialog-actions button').last.click()
        page.wait_for_function("window.__nullora.store.prefs.theme==='dark'")
        assert not prefs(page).get('motionLab',{}).get('enabled',False),'Appearance import bypassed experimental opt-in'
        assert not [c for c in commands(page) if c['cmd'] not in ('status','policyGet','log')]
        assert not errors,errors
    finally: context.close()

def recipe_catalog(browser,output):
    context,page,errors=fresh(browser,mode='max',count=1)
    try:
        report=page.evaluate("""async()=>{
          const {MOTION_RECIPES,recipeFor}=await import('./js/motion-recipes.js');
          const families=['navigation','surfaces','controls','state','loading','feedbackLifecycle'];
          const styles=['fluid','elastic','orbital','aperture','cinematic'],intensities=['subtle','expressive','showcase'];
          const ids=MOTION_RECIPES.map(r=>r.id),out={ids,families:{},variants:0};
          for(const family of families){
            const group=MOTION_RECIPES.filter(r=>r.family===family);
            let minStyles=Infinity,minIntensity=Infinity;
            for(const r of group){
              const samples=styles.map(style=>intensities.map(intensity=>recipeFor(r.id,{style,intensity})));
              const fingerprint=x=>JSON.stringify([x?.shape,x?.frames,x?.options]);
              minStyles=Math.min(minStyles,new Set(samples.map(s=>fingerprint(s[1]))).size);
              minIntensity=Math.min(minIntensity,...samples.map(s=>new Set(s.map(fingerprint)).size));
              out.variants+=new Set(samples.flat().map(fingerprint)).size;
            }
            out.families[family]={count:group.length,minStyles:Number.isFinite(minStyles)?minStyles:0,minIntensity:Number.isFinite(minIntensity)?minIntensity:0};
          }
          return out;
        }""")
        assert len(report['ids'])==len(set(report['ids']))>=8,report
        assert all(v['count']>0 and v['minStyles']>=4 and v['minIntensity']>=3 for v in report['families'].values()),report
        print('Recipe definitions and parameter variants (not distinct wired animations):',json.dumps(report,ensure_ascii=True),flush=True)
        if output:(output/'recipe-catalog.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
        assert not errors,errors
    finally: context.close()

def critical_actions(browser,output):
    traces={}
    for enabled,reduced,cinematic in ((False,'no-preference',False),(True,'no-preference',False),(True,'reduce',False),(True,'no-preference',True)):
        context,page,errors=fresh(browser,mode='max',count=1,reduced=reduced,extra={'motionLab':{**lab_config(enabled=enabled),'cinematic':cinematic}})
        try:
            page.locator('.home-recovery').click()
            hold=current_dialog(page).locator('.hold-confirm')
            expect(hold).to_be_visible();hold.focus()
            page.keyboard.down('Space');page.wait_for_timeout(160);page.keyboard.up('Space')
            assert not commands(page,{'emergencyRelease'}),'Short hold released protection in mock'
            hold.focus();page.keyboard.down('Enter');page.evaluate("window.dispatchEvent(new Event('blur'))");page.keyboard.up('Enter')
            assert not commands(page,{'emergencyRelease'}),'Blur did not cancel hold'
            hold.focus();page.keyboard.down('Space');page.evaluate("window.__motionFixture.setHidden(true)")
            page.keyboard.up('Space');page.evaluate("window.__motionFixture.setHidden(false)")
            assert not commands(page,{'emergencyRelease'}),'Hidden hold did not cancel'
            # Genuine hold retains the policy's real timer, not an animation completion.
            hold.focus();start=page.evaluate('performance.now()');page.keyboard.down('Space')
            page.wait_for_timeout(1150)
            assert not commands(page,{'emergencyRelease'}),'Emergency release before 2s'
            page.wait_for_function("window.__motionFixture.commands.filter(c=>c.cmd==='emergencyRelease').length===1",timeout=3500)
            page.keyboard.up('Space')
            release=commands(page,{'emergencyRelease'})[0]
            elapsed=release['time']-start
            assert 1950<=elapsed<=2850,('Hold timer changed',enabled,elapsed)
            assert release.get('confirm') is True
            summary=current_dialog(page)
            expect(summary).to_be_visible()
            if summary.locator('.hold-confirm').count():
                page.wait_for_function("!![...document.querySelectorAll('.dialog:not(.leaving)')].find(x=>!x.querySelector('.hold-confirm'))")
                summary=current_dialog(page)
            summary.locator('.dialog-actions button').first.click()
            # The emergency action and its 2s hold are never animation-gated.
            # AFTER its result dialog is gone, an explicitly released and
            # freshly observed off/zero workspace is ordinary again. Exercise
            # that contract instead of assuming healthy-only or a fake instant.
            expect(page.locator('.backdrop,.dialog')).to_have_count(0)
            trace=page.evaluate("""async()=>{const m=await import('./js/store.js');await m.refresh();
              window.__nullora.fx.setMode('adaptive');window.__nullora.fx.setMode('max');
              const s=m.store.status,before=performance.now();document.querySelector('[data-act=close]').click();
              return {before,state:s.state,reason:s.setupReason,filters:s.rules.filters,tier:window.__nullora.fx.tier(),
                phase:document.querySelector('#window-veil').dataset.phase};}""")
            assert trace['state']=='SETUP' and trace['reason']=='released' and trace['filters']==0,trace
            page.wait_for_function("window.__motionFixture.commands.some(c=>c.cmd==='exit_app')",timeout=1800)
            call=page.evaluate("window.__motionFixture.commands.find(c=>c.cmd==='exit_app')")
            delta=call['time']-trace['before']
            if reduced=='reduce':
                assert trace['phase']!='exit' and delta<50,trace
            else:
                ms=390 if cinematic else 270
                assert trace['tier']>=2 and trace['phase']=='exit' and ms-16<=delta<=ms+120,(trace,delta)
            action_trace=[(c['cmd'],c.get('confirm')) for c in commands(page) if c['cmd'] in ('emergencyRelease','exit_app','policySet','setupDone')]
            assert action_trace==[('emergencyRelease',True),('exit_app',None)],action_trace
            traces[f'{enabled}:{reduced}:cinema={cinematic}']={'commands':action_trace,'holdMs':elapsed,'exitMs':delta}
            assert not errors,errors
        finally: context.close()
    assert all(t['commands']==next(iter(traces.values()))['commands'] for t in traces.values())
    print('Critical action parity',json.dumps(traces),flush=True)

def runtime_limits(browser,output):
    context,page,errors=fresh(browser,mode='max',count=32,extra={'motionLab':lab_config()})
    try:
        subscribe(page)
        page.evaluate(NAV_JS,'bubbles')
        expect(page.locator('#page')).to_have_attribute('data-page','bubbles')
        visible_effect(page)
        page.evaluate('window.__motionFixture.setHidden(true)')
        expect(page.locator(EFFECT)).to_have_count(0,timeout=2000)
        assert state(page)['activeCount']==0
        page.evaluate('window.__motionFixture.setHidden(false)')
        before=len(recordings(page));page.wait_for_timeout(140)
        after=recordings(page)[before:]
        assert all(r['recipe']=='shell-wake' for r in after),('Resuming visibility replayed stale decoration',after)
        page.wait_for_timeout(550)
        page.evaluate(NAV_JS,'home')
        visible_effect(page)
        page.emulate_media(reduced_motion='reduce')
        try:
            page.wait_for_function('window.__nullora.fx.snapshot().tier===0',polling=50,timeout=4000)
        except Exception:
            print('Dynamic reduce diagnostic:',page.evaluate("async()=>({direct:matchMedia('(prefers-reduced-motion: reduce)').matches,fx:window.__nullora.fx.snapshot(),effective:(await import('./js/motion-lab.js')).motion.snapshot(),overlays:document.querySelectorAll('.motion-lab-effect').length,visibility:document.visibilityState})"),flush=True)
            raise
        expect(page.locator(EFFECT)).to_have_count(0,timeout=2000)
        page.evaluate(NAV_JS,'bubbles')
        expect(page.locator('#page')).to_have_attribute('data-page','bubbles')
        assert page.locator(EFFECT).count()==0
        page.emulate_media(reduced_motion='no-preference')
        try:
            page.wait_for_function('window.__nullora.fx.snapshot().tier>0',polling=50,timeout=4000)
        except Exception:
            print('Dynamic motion restore diagnostics:',page.evaluate("async()=>({direct:matchMedia('(prefers-reduced-motion: reduce)').matches,hidden:document.hidden,fx:window.__nullora.fx.snapshot(),effective:(await import('./js/motion-lab.js')).motion.snapshot()})"),flush=True)
            raise
        page.evaluate(NAV_JS,'home')
        visible_effect(page)
        page.evaluate('window.__motionFixture.setBattery(.1,false)')
        page.wait_for_function('window.__nullora.fx.snapshot().tier<=1')
        expect(page.locator(EFFECT)).to_have_count(0,timeout=2000)
        page.evaluate(NAV_JS,'bubbles')
        assert state(page)['activeCount']<=1
        assert page.locator(EFFECT).count()<=1
        page.evaluate('window.__motionFixture.setBattery(1,true)')
        page.wait_for_function('window.__nullora.fx.snapshot().tier>1')
        # Rapid changes execute real nav handlers, must not queue delayed stale page swaps.
        rapid=page.evaluate("""()=>{const results=[];for(let i=0;i<20;i++){const id=i%2?'bubbles':'home';document.querySelector('#nav [data-page='+id+']').click();results.push({id,page:document.querySelector('#page').dataset.page,effects:document.querySelectorAll('.motion-lab-effect').length});}return results;}""")
        assert all(r['id']==r['page'] for r in rapid),('Stale page swap',rapid)
        assert max(r['effects'] for r in rapid)<=6,('Transient budget exceeded',rapid)
        expect(page.locator('#page')).to_have_attribute('data-page','bubbles')
        page.wait_for_timeout(850)
        assert state(page)['activeCount']==0
        assert page.locator(EFFECT).count()==0
        offscreen=page.evaluate("async()=>{const {motion}=await import('./js/motion-lab.js');const e=document.createElement('div');Object.assign(e.style,{position:'fixed',left:'-1000px',top:'-1000px',width:'100px',height:'100px'});document.body.append(e);const result=motion.play(e,'card-enter');e.remove();return result===null;}")
        assert offscreen,'Offscreen target started decoration'
        assert not errors,errors
        print('Lifecycle bounds: 20 immediate route swaps, peak overlays',max(r['effects'] for r in rapid),flush=True)
    finally: context.close()

def status_truth(browser,output):
    context,page,errors=fresh(browser,mode='max',count=1,extra={'motionLab':lab_config()})
    try:
        initial=page.locator('.state-title').inner_text()
        await_result=page.evaluate("""async()=>{const m=await import('./js/store.js'),{verdict}=await import('./js/verdict.js'),{t}=await import('./js/i18n.js');Object.assign(window.__mock,{state:'DOWN',lastCheck:{ok:false,viaTunnel:false,agoS:1},tunnel:null});await m.refresh();return {text:document.querySelector('.state-title').textContent,wanted:t('v.'+verdict(m.store).id+'.title'),id:verdict(m.store).id};}""")
        assert await_result['text']==await_result['wanted'] and await_result['text']!=initial,('Stale protected status during cosmetic effect',await_result,initial)
        screenshot(page,output,'lab-down-real')
        page.mouse.move(1,1);page.locator('.home-check').hover()
        visible_effect(page)
        alarm=page.evaluate("async()=>{const m=await import('./js/store.js');window.__mock.state='BREACH';await m.refresh();return document.querySelector('.state-title').textContent;}")
        assert alarm!=initial and alarm!=await_result['text']
        expect(page.locator(EFFECT)).to_have_count(0,timeout=2000)
        # No animation-completion-derived network status. A new accepted service snapshot wins at once.
        latest=page.evaluate("""async()=>{const m=await import('./js/store.js'),{verdict}=await import('./js/verdict.js'),{t}=await import('./js/i18n.js');m.store.offline=true;m.emit('status');return {text:document.querySelector('.state-title').textContent,wanted:t('v.'+verdict({...m.store,status:null}).id+'.title')};}""")
        assert latest['text']==latest['wanted']
        assert not page.locator('.state-title').evaluate("el=>{for(let n=el;n;n=n.parentElement){if(getComputedStyle(n).filter.includes('blur('))return true;}return false;}"),'State text is blurred by an ancestor'
        assert not errors,errors
    finally: context.close()

def stop_visible_or_scroll(page,gallery,allow_scroll=False):
    # Read the real enabled target, active specimen and its viewport hit in
    # one browser turn. A compact viewport may need to scroll to Stop; that
    # actual scroll must immediately cancel pinned decoration by design.
    target=gallery.locator('[data-motion-preview-stop]')
    state=target.evaluate("""(b,allow)=>{
      const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,
        hit=b.contains(document.elementFromPoint(x,y)), active=!!document.querySelector('.motion-lab-effect[data-recipe]'),
        scroller=b.closest('.dialog-body'),before=scroller.scrollTop;
      if(hit&&!b.disabled&&active){
        window.__motionFixture.stopReceipt=null;
        b.addEventListener('click',e=>{window.__motionFixture.stopReceipt={trusted:e.isTrusted};},{once:true});
      }else if(!b.disabled&&active&&!hit&&allow)b.scrollIntoView({block:'nearest',behavior:'instant'});
      return {enabled:!b.disabled,active,hit,x,y,before,after:scroller.scrollTop};
    }""",allow_scroll)
    assert state['enabled'] and state['active'],('Stop tested outside real active preview',state)
    if state['hit']:
        # Exact hit-tested pointer: don't ask Playwright to scroll or retry
        # after the real Stop handler has disabled the button.
        page.mouse.click(state['x'],state['y'])
        assert page.evaluate('window.__motionFixture.stopReceipt?.trusted===true'),'No trusted Stop click received'
        result='pointer-stop'
    else:
        assert allow_scroll and state['before']!=state['after'],('Stop neither hittable nor scroll reachable',state)
        result='scroll-cancel'
    expect(page.locator(EFFECT)).to_have_count(0,timeout=1000)
    expect(target).to_be_disabled(timeout=1000)
    print('Visible preview cancellation:',result,flush=True)
    return result


def compact_layout(browser,output):
    for lang in ('ru','en'):
        context,page,errors=fresh(browser,size=(380,320),lang=lang,zoom=130,mode='max',count=32,extra={'motionLab':lab_config()})
        try:
            home=page.evaluate("""()=>{const e=document.querySelector('#page'),bounds=e.getBoundingClientRect();const buttons=[...document.querySelectorAll('.home-dock button')].filter(x=>x.getClientRects().length).map(b=>{const r=b.getBoundingClientRect();return {text:b.textContent,hit:b.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2)),inside:r.left>=bounds.left-1&&r.right<=bounds.right+1&&r.top>=bounds.top-1&&r.bottom<=bounds.bottom+1};});return {width:e.scrollWidth-e.clientWidth,height:e.scrollHeight-e.clientHeight,buttons};}""")
            assert home['width']<=1 and home['height']<=1 and all(b['inside'] and b['hit'] for b in home['buttons']),home
            screenshot(page,output,f'lab-{lang}-compact-home')
            settings_motion(page)
            lab=page.locator('.motion-lab');expect(lab).to_be_visible()
            width=page.locator('.set-scroll').evaluate('e=>e.scrollWidth-e.clientWidth')
            assert width<=1,('Settings horizontal overflow',lang,width)
            gallery=open_gallery(page)
            current=current_dialog(page)
            geometry=current.evaluate("""d=>{const r=d.getBoundingClientRect(),a=d.querySelector('.dialog-actions').getBoundingClientRect();return {within:r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1,footer:a.bottom<=innerHeight+1,width:d.scrollWidth-d.clientWidth,actions:[...d.querySelectorAll('.dialog-actions button')].map(b=>{const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2));})};}""")
            assert geometry['within'] and geometry['footer'] and geometry['width']<=1 and all(geometry['actions']),geometry
            screenshot(page,output,f'lab-{lang}-compact-gallery')
            # Stop must be hit-tested while something is actually playing.
            # A short default specimen can naturally finish during a CI screenshot.
            # Select a real long specimen, not a forced click on a disabled button.
            gallery.locator('[data-motion-recipe]').select_option('window-arrival')
            gallery.locator('[data-sample-immersive]').set_checked(True)
            gallery.locator('[data-motion-preview-play]').click()
            visible_effect(page)
            screenshot(page,output,f'lab-{lang}-compact-gallery-playing')
            # Replay if the screenshot outlasted the specimen. The actual
            # cancellation check still demands an active measured specimen.
            if not page.locator(EFFECT).count():
                gallery.locator('[data-motion-preview-play]').click()
                visible_effect(page)
            stop_visible_or_scroll(page,gallery,allow_scroll=True)
            # Compact Done must close an actually running specimen even when
            # the separate Stop is below the fold.
            gallery.locator('[data-motion-preview-play]').click()
            visible_effect(page)
            done=current.locator('.dialog-actions button').last
            hit=done.evaluate("""b=>{const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}""")
            assert hit,('Compact Done not hit-testable',lang)
            done.click()
            expect(gallery).not_to_be_visible()
            expect(page.locator(EFFECT)).to_have_count(0,timeout=1000)
            gallery=open_gallery(page)
            page.keyboard.press('Escape')
            expect(gallery).not_to_be_visible()
            assert not errors,errors
        finally: context.close()

def sample_real(page, recipe, action, output=None):
    # Wait natural cleanup of unrelated previous decoration, then pin only the
    # expected real animation at time zero to sample its actual rendered frames.
    page.wait_for_function("document.querySelectorAll('.motion-lab-effect[data-recipe]').length===0",timeout=3000)
    marker=page.evaluate("id=>{window.__motionFixture.pinRecipe=id;return performance.now();}",recipe)
    action()
    page.wait_for_function("a=>window.__motionFixture.animations.some(x=>x.recipe===a.recipe&&x.time>=a.marker)",arg={'recipe':recipe,'marker':marker},timeout=2000)
    result=page.evaluate("""a=>{
      const record=window.__motionFixture.animations.findLast(x=>x.recipe===a.recipe&&x.time>=a.marker);
      if(!record?.target?.isConnected)return null;
      const anim=record.animation, target=record.target, duration=Number(anim.effect.getTiming().duration);
      const sample=f=>{anim.pause();anim.currentTime=duration*f;const c=getComputedStyle(target),b=target.getBoundingClientRect();return {transform:c.transform,opacity:Number(c.opacity),filter:c.filter,rect:[b.x,b.y,b.width,b.height],pointerEvents:c.pointerEvents};};
      const samples=[sample(0),sample(.48),sample(.83)];sample(.48);
      return {recipe:a.recipe,duration,frames:anim.effect.getKeyframes(),samples,family:target.dataset.family,style:target.dataset.style,intensity:target.dataset.intensity,diagnosticState:document.querySelector('.verdict')?.dataset.diagnosticState};
    }""",{'recipe':recipe,'marker':marker})
    assert result,('Real cue not rendered',recipe)
    assert 60<=result['duration']<=550,('Unbounded real cue',result)
    assert all(x['pointerEvents']=='none' and x['filter']=='none' for x in result['samples']),result
    assert result['samples'][1]['opacity']>0.03,result
    assert len({(x['transform'],x['opacity']) for x in result['samples']})>=2,result
    assert result['samples'][1]['rect'][2]>0 and result['samples'][1]['rect'][3]>0,result
    screenshot(page,output,recipe+'-real-mid')
    page.evaluate("""id=>{const f=window.__motionFixture;f.pinRecipe=null;f.animations.findLast(x=>x.recipe===id)?.animation.cancel();}""",recipe)
    return result

def real_trigger_samples(browser,output):
    config=lab_config()
    for i,family in enumerate(FAMILIES):config['families'][family]['style']=STYLES[i%len(STYLES)]
    context,page,errors=fresh(browser,mode='max',count=1,extra={'motionLab':config})
    results=[]
    try:
        subscribe(page)
        screenshot(page,output,'lab-home-idle')
        results.append(sample_real(page,'route-enter',lambda:page.evaluate(NAV_JS,'bubbles'),output))
        expect(page.locator('#page')).to_have_attribute('data-page','bubbles')
        results.append(sample_real(page,'menu-enter',lambda:page.evaluate("document.querySelector('.bubble-card [data-act=more]').click()"),output))
        expect(page.locator('.menu')).to_be_visible()
        page.keyboard.press('Escape')
        results.append(sample_real(page,'dialog-enter',lambda:page.evaluate("document.querySelector('[data-act=create]').click()"),output))
        expect(current_dialog(page)).to_be_visible()
        results.append(sample_real(page,'dialog-exit',lambda:page.keyboard.press('Escape'),output))
        expect(page.locator('.dialog')).to_have_count(0)
        create=page.locator('[data-act=create]')
        page.mouse.move(1,1)
        results.append(sample_real(page,'button-hover',lambda:create.hover(),output))
        # A real pointer press without activating the create action.
        results.append(sample_real(page,'button-press',lambda:page.mouse.down(),output))
        page.mouse.move(1,1);page.mouse.up()
        # A real icon button press: move to exact control, hold, sample, and release away.
        more=page.locator('.bubble-card [data-act=more]').first
        more.hover()
        results.append(sample_real(page,'icon-action',lambda:page.mouse.down(),output))
        page.mouse.move(1,1);page.mouse.up()
        # Real explicit window-close cue on pointerdown only. Native close is mocked
        # and tested separately; release away to avoid issuing it in this visual test.
        close=page.locator('[data-act=close]');close.hover()
        results.append(sample_real(page,'exit-cue',lambda:page.mouse.down(),output))
        page.mouse.move(1,1);page.mouse.up()
        nav(page,'home')
        # A genuine observed status transition, not a decorative fake recovery.
        page.evaluate("async()=>{const m=await import('./js/store.js');window.__motionFixture.savedStatus=structuredClone(window.__mock);Object.assign(window.__mock,{state:'DOWN',lastCheck:{ok:false,viaTunnel:false,agoS:1},tunnel:null});await m.refresh();}")
        results.append(sample_real(page,'status-recovery',lambda:page.evaluate("async()=>{const m=await import('./js/store.js');Object.assign(window.__mock,window.__motionFixture.savedStatus);await m.refresh();}"),output))
        nav(page,'check')
        page.evaluate('window.__motionFixture.diagnoseDelay=700')
        results.append(sample_real(page,'loading-start',lambda:page.evaluate("document.querySelector('.verdict .btn').click()"),output))
        page.wait_for_function("!document.querySelector('.verdict .btn').disabled",timeout=5000)
        results.append(sample_real(page,'loading-step',lambda:page.evaluate("document.querySelector('.verdict .btn').click()"),output))
        assert results[-1]['diagnosticState']=='checking',('First response became fake progress/success',results[-1])
        page.wait_for_function("!document.querySelector('.verdict .btn').disabled",timeout=5000)
        def stale_run():
            page.evaluate("async()=>{const m=await import('./js/store.js');document.querySelector('.verdict .btn').click();setTimeout(()=>{m.store.policyFresh=false;m.emit('policy');},85);}")
        results.append(sample_real(page,'loading-cancel',stale_run,output))
        assert results[-1]['diagnosticState']=='stale',('Discarded report painted a success cue',results[-1])
        assert len({r['recipe'] for r in results})>=12,results
        assert {r['family'] for r in results}==set(FAMILIES),results
        assert all(r['style']==config['families'][r['family']]['style'] for r in results),results
        nonpoll=[c['cmd'] for c in commands(page) if c['cmd'] not in ('status','policyGet','log')]
        assert nonpoll==['diagnose','diagnose','diagnose'],nonpoll
        if output:(output/'real-trigger-frames.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
        print('Actual rendered UI trigger recipes:',', '.join(r['recipe'] for r in results),flush=True)
        assert not errors,errors
    finally: context.close()

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--red-baseline',action='store_true')
    parser.add_argument('--output',type=Path)
    parser.add_argument('--case',choices=['default_reduced','draft_apply_preview','appearance_import_no_optin','recipe_catalog','critical_actions','runtime_limits','status_truth','compact_layout','real_trigger_samples'],action='append')
    args=parser.parse_args()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('NULLORA_QA_CHROMIUM') or (str(EDGE) if EDGE.is_file() else shutil.which('chromium')),headless=True,args=['--disable-background-networking','--no-default-browser-check'])
        try:
            if args.red_baseline: red_baseline(browser)
            else:
                output=args.output or Path(tempfile.mkdtemp(prefix='nullora-motion-acceptance-'))
                output.mkdir(parents=True,exist_ok=True)
                print('Synthetic screenshots:',output,flush=True)
                cases=args.case or ['default_reduced','draft_apply_preview','appearance_import_no_optin','recipe_catalog','critical_actions','runtime_limits','status_truth','compact_layout','real_trigger_samples']
                failures=[]
                for name in cases:
                    try:
                        globals()[name](browser,output)
                        print('PASS',name,flush=True)
                    except Exception as error:
                        import traceback
                        failures.append(name);print('FAIL',name,repr(error),flush=True);traceback.print_exc()
                print('Motion Lab acceptance:',len(cases)-len(failures),'/',len(cases),'passed',flush=True)
                if failures: raise SystemExit(1)
        finally: browser.close()

if __name__=='__main__': main()
