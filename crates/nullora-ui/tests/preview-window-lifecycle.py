"""A reproducible isolated regression for the real desktop entry, not the VPN.
1. Hold the main module while serving the unmodified CSS/markup/head script,
   on a synthetic read-only bridge. The native-ready signal, early controls
   and localized retry must not depend on main's DOMContentLoaded or a VPN.
2. Test the production shell and real buttons with the existing local preview
   backend. Sample authentic WAAPI frames in-page; this is not a native film.
No Nullora executable, real IPC, service, external requests or user profile.
Run: python -B crates/nullora-ui/tests/preview-window-lifecycle.py [--out PATH]
"""
import argparse
import asyncio
import json
import mimetypes
import os
import runpy
import shutil
import sys
import time
from pathlib import Path
from urllib.parse import unquote,urlsplit
from playwright.async_api import async_playwright,Error as PlaywrightError
from playwright.sync_api import sync_playwright

if hasattr(sys.stdout,"reconfigure"):sys.stdout.reconfigure(errors="backslashreplace")
HERE=Path(__file__).parent
UI=(HERE.parent/'ui').resolve()
M=runpy.run_path(str(HERE/'preview-motion-lab-acceptance.py'))
EDGE=os.getenv('NULLORA_QA_CHROMIUM') or (str(M['EDGE']) if M['EDGE'].is_file() else shutil.which('chromium'))
ARGS=['--disable-background-networking','--no-first-run','--no-default-browser-check']
assert EDGE,'Set NULLORA_QA_CHROMIUM to a local Chromium/Edge executable.'

async def until(page, expression, timeout):
    # wait_for_function uses in-page eval, deliberately forbidden by the
    # production CSP. Evaluate as a DevTools observation instead of relaxing it.
    deadline=time.monotonic()+timeout/1000
    while time.monotonic()<deadline:
        try:
            if await page.evaluate(expression):return
        except PlaywrightError:
            pass
        await asyncio.sleep(.04)
    raise AssertionError(f'Deadline: {expression}')

async def blocked_modules(browser, *,lang,theme,width,height,reduced,quit_app,out):
    tag=f'{theme}-{lang}-{width}x{height}'
    ctx=await browser.new_context(viewport={'width':width,'height':height},service_workers='block',
        reduced_motion='reduce' if reduced else 'no-preference',color_scheme=theme)
    allow_main=asyncio.Event();external=[];blocked=[]
    async def route(r):
        u=urlsplit(r.request.url)
        if u.scheme!='https' or u.hostname!='nullora.test':
            external.append(r.request.url);return await r.abort()
        rel=unquote(u.path).lstrip('/') or 'index.html'
        if rel=='js/main.js':
            blocked.append('pending')
            await allow_main.wait()
            return await r.abort()
        f=(UI/rel).resolve()
        if not f.is_relative_to(UI) or not f.is_file():return await r.fulfill(status=404,body='')
        content={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.html':'text/html'}.get(f.suffix) or mimetypes.guess_type(f.name)[0]
        await r.fulfill(status=200,content_type=content or 'application/octet-stream',body=f.read_bytes(),
                        headers={'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'"} if f.suffix=='.html' else None)
    await ctx.route('**/*',route)
    prefs=dict(lang=lang,theme=theme,lookStyle='glass',closeToTray=not quit_app,fxMode='adaptive')
    await ctx.add_init_script("""(p=>{
        localStorage.setItem('nullora.prefs',JSON.stringify(p));
        const q=window.__windowProof={commands:[],errors:[],events:{}};
        const note=(name,args)=>q.commands.push({name,keys:Object.keys(args||{}),ticket:args?.ticket,at:performance.now(),state:document.readyState});
        window.__TAURI__={
          event:{listen:async(name,fn)=>{q.events[name]=fn;return ()=>delete q.events[name];}},
          core:{invoke:async(name,args)=>{
            if(!['window_shell_ready','exit_app','window_hide'].includes(name)){q.errors.push(name);throw Error('Unexpected '+name);}
            note(name,args);
            if(name==='window_shell_ready'){await new Promise(r=>setTimeout(r,160));return '0';}
            if(Object.keys(args||{}).join()!=='ticket'||args.ticket!=='7'){q.errors.push(name+':ticket');throw Error('window:stale');}
          }},
          window:{getCurrentWindow:()=>({hide:async()=>{note('hide');}})}
        };
    })("""+json.dumps(prefs)+');')
    page=await ctx.new_page()
    try:
        await page.goto('https://nullora.test/',wait_until='commit')
        await until(page,"window.__windowProof.commands.some(x=>x.name==='window_shell_ready')",timeout=5000)
        state=await page.evaluate("""()=>{const x=document.querySelector('#window-veil'),s=x.querySelector('.window-sign'),
                close=document.querySelector('[data-window-close]'),r=s.getBoundingClientRect(),a=close.getBoundingClientRect();
              return {phase:x.dataset.phase,theme:document.documentElement.dataset.theme,lang:document.documentElement.lang,
                status:x.querySelector('[data-window-status]').innerText,position:getComputedStyle(x).position,
                width:r.width,inside:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,
                close:document.elementFromPoint(a.left+a.width/2,a.top+a.height/2)?.closest('[data-window-close]')===close,
                ready:[...window.__windowProof.commands],anims:s.querySelector('.wl-outline').getAnimations().length};}""")
        assert blocked and not allow_main.is_set() and state['phase']=='boot' and state['position']=='fixed',state
        assert state['theme']==theme and state['lang']==lang and state['inside'] and state['close'] and state['width']>=64,state
        assert state['ready'][0]['keys']==[] and state['ready'][0]['at']<1400,state
        assert ('Opening app' if lang=='en' else '\u041e\u0442\u043a\u0440\u044b\u0442\u0438\u0435') in state['status'],state
        assert state['status']==('Opening app\u2026' if lang=='en' else '\u041e\u0442\u043a\u0440\u044b\u0442\u0438\u0435 \u043f\u0440\u0438\u043b\u043e\u0436\u0435\u043d\u0438\u044f\u2026'),state
        if reduced:assert state['anims']==0,state
        if out:await page.screenshot(path=str(out/f'{tag}-cold.png'))
        # An explicit Open can overtake both an older event and the original
        # readiness response. Both must leave the larger native ticket intact.
        await page.evaluate("""()=>{const e=window.__windowProof.events;e['window-presented']({payload:{kind:'restore',ticket:'7'}});
            e['window-dismissed']({payload:{kind:'os-hide',ticket:'6'}});}""")
        await asyncio.sleep(.22) # Older ready result '0' arrives after ticket 7.
        assert await page.evaluate("document.documentElement.dataset.windowTicket")=='7'
        await page.evaluate("document.querySelector('[data-window-close]').addEventListener('click',()=>window.__windowProof.clickedAt=performance.now(),{capture:true,once:true})")
        await page.locator('[data-window-close]').click()
        exp='exit_app' if quit_app else 'window_hide'
        timing=await page.evaluate("x=>{const q=window.__windowProof,m=q.commands.filter(c=>c.name===x&&c.ticket==='7');return {count:m.length,delta:m[0]?.at-q.clickedAt};}",exp)
        assert timing['count']==1 and 0<=timing['delta']<50,timing
        await until(page,"document.querySelector('#window-veil').dataset.phase==='unavailable'",timeout=8000)
        retry=page.locator('[data-window-retry]')
        assert await retry.is_visible()
        assert await retry.text_content()==('Try again' if lang=='en' else '\u041f\u043e\u0432\u0442\u043e\u0440\u0438\u0442\u044c')
        if out:await page.screenshot(path=str(out/f'{tag}-retry.png'))
        assert not external and not await page.evaluate('window.__windowProof.errors'),external
        return dict(test='blocked-main',native=False,tag=tag,readyMs=round(state['ready'][0]['at']),close=exp)
    finally:
        allow_main.set();await asyncio.sleep(.025);await ctx.close()

async def missing_boot_assets(browser, *, lang, reduced, out):
    """No JS listeners, no lifecycle stylesheet: native watchdog is external.
    A visible static recovery link must work regardless of decoration preferences."""
    theme='light' if reduced else 'dark'
    tag=f'{theme}-{lang}-no-bootstrap'
    ctx=await browser.new_context(viewport={'width':380,'height':320},service_workers='block',
        reduced_motion='reduce' if reduced else 'no-preference',color_scheme=theme)
    dropped={'js/window-first-frame.js','js/main.js','css/window-lifecycle.css'}
    seen=[];requests=[];recoverable=False
    async def route(r):
        u=urlsplit(r.request.url)
        if u.scheme!='https' or u.hostname!='nullora.test':
            requests.append(r.request.url);return await r.abort()
        rel=unquote(u.path).lstrip('/') or 'index.html'
        if rel in dropped and not recoverable:
            seen.append(rel);return await r.abort()
        f=(UI/rel).resolve()
        if not f.is_relative_to(UI) or not f.is_file():return await r.fulfill(status=404,body='')
        content={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.html':'text/html'}.get(f.suffix) or mimetypes.guess_type(f.name)[0]
        await r.fulfill(status=200,content_type=content or 'application/octet-stream',body=f.read_bytes(),
                        headers={'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'"} if f.suffix=='.html' else None)
    await ctx.route('**/*',route)
    # Language chosen via native/packaged fallback default if the tiny script
    # cannot be loaded. Exercise both document locales explicitly; no service.
    await ctx.add_init_script("(lang=>document.addEventListener('readystatechange',()=>{if(document.documentElement)document.documentElement.lang=lang;}))("+json.dumps(lang)+');')
    p=await ctx.new_page()
    try:
        await p.goto('https://nullora.test/')
        assert set(seen)==dropped,seen
        link=p.locator('[data-window-static-recovery]')
        await link.wait_for(state='visible',timeout=9000)
        state=await p.evaluate("""()=>{const x=document.querySelector('#window-veil'),l=x.querySelector('[data-window-static-recovery]'),r=l.getBoundingClientRect(),m=x.querySelector('.window-sign').getBoundingClientRect();
          return {label:l.innerText,phase:x.dataset.phase,position:getComputedStyle(x).position,pointHit:l.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),
            inside:r.top>=0&&r.left>=0&&r.bottom<=innerHeight&&r.right<=innerWidth,mark:m.width>=64,commands:!!window.__TAURI__};}""")
        assert state['phase']=='boot' and state['position']=='fixed' and state['pointHit'] and state['inside'] and state['mark'] and not state['commands'],state
        assert 'Reload interface' in state['label'] and '\u041f\u043e\u0432\u0442\u043e\u0440\u0438\u0442\u044c' in state['label'],state
        if out:await p.screenshot(path=str(out/f'{tag}.png'))
        recoverable=True
        await link.click()
        await until(p,"document.querySelector('#window-veil')?.dataset.phase==='idle'&&window.__nullora",timeout=10000)
        assert not requests,requests
        return dict(test='boot-bootstrap-and-css-missing',native=False,tag=tag,staticRecovery=True)
    finally:await ctx.close()

async def static_suite(out):
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=EDGE,headless=True,args=ARGS)
        try:
            return await asyncio.gather(
                blocked_modules(b,lang='ru',theme='dark',width=1100,height=720,reduced=False,quit_app=True,out=out),
                blocked_modules(b,lang='en',theme='light',width=380,height=320,reduced=True,quit_app=False,out=out),
                missing_boot_assets(b,lang='en',reduced=False,out=out),
                missing_boot_assets(b,lang='ru',reduced=True,out=out))
        finally:await b.close()

def live_suite(browser, *,theme,lang,size,cinema=False):
    settings={'theme':theme,'lookStyle':'glass'}
    if cinema:settings['motionLab']={**M['lab_config'](),'cinematic':True}
    ctx,p,errors=M['fresh'](browser,size=size,lang=lang,mode='max',extra=settings)
    try:
        rows=p.evaluate("""async()=>{const m=await import('./js/store.js');await m.refresh();
          window.__nullora.fx.setMode('adaptive');window.__nullora.fx.setMode('max');
          const x=document.querySelector('#window-veil'),skin=x.querySelector('.window-skin'),mark=x.querySelector('.window-lockup');
          const btn=document.querySelector('#titlebar [data-act=close]');
          document.documentElement.dataset.windowTicket='11';btn.click();
          // Simulate the delayed asynchronous native notification without
          // its eventual cancellation signal; dispatch must keep gesture 11.
          document.documentElement.dataset.windowTicket='12';
          const anims=x.getAnimations({subtree:true}),ms=anims[0]?.effect.getTiming().duration;
          const name=x.dataset.phase;const rows=[];
          for(const part of [0,.25,.50,.60,.82,1]){
              anims.forEach(a=>{a.pause();a.currentTime=a.effect.getTiming().duration*part;});
              rows.push({part,skin:Number(getComputedStyle(skin).opacity),mark:Number(getComputedStyle(mark).opacity)});
          }
          let hit=null;const safety=document.querySelector('#nav button[data-page=safety]');if(safety){
              const r=safety.getBoundingClientRect();if(r.width&&r.height)hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===safety;
          }
          return {name,ms,rows,hit,commands:window.__motionFixture.commands.filter(c=>c.cmd==='exit_app').length};}""")
        ms=390 if cinema else 270
        assert rows['name']=='exit' and rows['ms']==ms and rows['commands']==0 and rows['hit']!=False,rows
        assert rows['rows'][2]['mark']<=.001 and rows['rows'][4]['skin']>=.998 and rows['rows'][-1]['mark']>=.9,rows
        p.wait_for_function("window.__motionFixture.commands.filter(c=>c.cmd==='exit_app').length===1",timeout=2000)
        assert p.evaluate("window.__motionFixture.commands.find(c=>c.cmd==='exit_app').ticket")=='11'
        assert not errors,errors
        return dict(test='actual-click',native=False,theme=theme,lang=lang,ms=ms,
                    width=size[0],height=size[1],samples=rows['rows'])
    finally:ctx.close()

def busy_diagnostics(browser):
    ctx,p,errors=M['fresh'](browser,size=(1100,720),mode='max',extra={'theme':'dark','lookStyle':'glass'})
    try:
        M['nav'](p,'check')
        r=p.evaluate('''async()=>{const m=await import('./js/store.js');await m.refresh();
            window.__motionFixture.diagnoseDelay=800;
            document.querySelector('.verdict .btn').click();
            const before=performance.now(),inFlight=document.querySelector('.verdict').dataset.diagnosticState;
            document.querySelector('#titlebar [data-act=close]').click();
            const call=window.__motionFixture.commands.find(c=>c.cmd==='exit_app');
            return {inFlight,delta:call?call.time-before:null,phase:document.querySelector('#window-veil').dataset.phase};}''')
        assert r['inFlight']=='checking' and r['delta'] is not None and r['delta']<25 and r['phase']!='exit',r
        assert not errors,errors
        return dict(test='live-inflight-diagnosis',native=False,**r)
    finally:ctx.close()

def missing_classic_bootstrap(browser, *, missing_css):
    """Main graph remains healthy when separate classic head script 404s.
    A mounted native-style shell recovers current generation, even if its
    decorative stylesheet is absent."""
    C=runpy.run_path(str(HERE/'preview-control-center-acceptance.py'))
    ctx=browser.new_context(viewport={'width':420,'height':640},service_workers='block',reduced_motion='reduce')
    gone={'/js/window-first-frame.js'}
    if missing_css:gone.add('/css/window-lifecycle.css')
    seen=[];external=[]
    def route(r):
        u=urlsplit(r.request.url)
        if u.hostname=='nullora.test' and u.path in gone:
            seen.append(u.path);return r.fulfill(status=404,body='')
        if u.hostname!='nullora.test':external.append(r.request.url);return r.abort()
        return C['route_request'](r)
    ctx.route('**/*',route)
    fixture=C['FIXTURE']
    marker="      case 'window_shell_ready':"
    assert fixture.count(marker)==1
    fixture=fixture.replace(marker,"      case 'window_shell_ready': return '13';\n      case 'exit_app':\n        if(Object.keys(args).join()!=='ticket'||args.ticket!=='15'){F.forbidden.push('exit_app:ticket');throw Error('window:stale');}\n        return true;\n      case '__unused_generic_ready':")
    p0={**C['PREFS'],'closeToTray':False,'size':'compact','theme':'dark','fxMode':'static','onboarded':True,'lookStyle':'glass'}
    ctx.add_init_script("localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(p0))+");"+fixture)
    page=ctx.new_page();errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    try:
        page.goto('https://nullora.test/')
        page.wait_for_function("document.querySelector('#page')?.dataset.page==='home' && document.documentElement.dataset.windowTicket==='13'")
        assert set(seen)==gone,seen
        assert page.locator('#window-veil').is_hidden()
        assert page.locator('#titlebar [data-act=close]').is_visible()
        page.evaluate("""()=>{const f=window.__centerQA;
          const emit=(name,kind,ticket)=>f.events.filter(e=>e.name===name).forEach(e=>e.cb({payload:{kind,ticket}}));
          emit('window-dismissed','os-hide','14');emit('window-presented','restore','15');
          emit('window-dismissed','os-hide','14');}""")
        assert page.evaluate("document.documentElement.dataset.windowTicket")=='15'
        page.locator('#titlebar [data-act=close]').click()
        sent=page.evaluate("window.__centerQA.calls.filter(c=>['window_shell_ready','exit_app'].includes(c.cmd))")
        assert sent==[{'cmd':'window_shell_ready','args':{}},{'cmd':'exit_app','args':{'ticket':'15'}}],sent
        assert not errors and not external and not page.evaluate("window.__centerQA.forbidden"),(errors,external)
        return dict(test='classic-bootstrap-missing',native=False,missingCSS=missing_css,acceptedTicket='15',mainHome=True)
    finally:ctx.close()

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--out',type=Path);args=parser.parse_args()
    if args.out:args.out.mkdir(parents=True,exist_ok=True)
    result=asyncio.run(static_suite(args.out))
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=EDGE,headless=True,args=ARGS)
        try:
            result+=[live_suite(b,theme='dark',lang='ru',size=(1100,720)),
                live_suite(b,theme='light',lang='en',size=(420,640),cinema=True),busy_diagnostics(b),missing_classic_bootstrap(b,missing_css=False),missing_classic_bootstrap(b,missing_css=True)]
        finally:b.close()
    print(json.dumps(result,ensure_ascii=True,indent=2))
    if args.out:(args.out/'web-lifecycle.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
if __name__=='__main__':main()
