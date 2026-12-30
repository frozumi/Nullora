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
from pathlib import Path
from urllib.parse import unquote,urlsplit
from playwright.async_api import async_playwright
from playwright.sync_api import sync_playwright

if hasattr(sys.stdout,"reconfigure"):sys.stdout.reconfigure(errors="backslashreplace")
HERE=Path(__file__).parent
UI=(HERE.parent/'ui').resolve()
M=runpy.run_path(str(HERE/'preview-motion-lab-acceptance.py'))
EDGE=os.getenv('NULLORA_QA_CHROMIUM') or (str(M['EDGE']) if M['EDGE'].is_file() else shutil.which('chromium'))
ARGS=['--disable-background-networking','--no-first-run','--no-default-browser-check']
assert EDGE,'Set NULLORA_QA_CHROMIUM to a local Chromium/Edge executable.'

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
        await r.fulfill(status=200,content_type=content or 'application/octet-stream',body=f.read_bytes())
    await ctx.route('**/*',route)
    prefs=dict(lang=lang,theme=theme,lookStyle='glass',closeToTray=not quit_app,fxMode='adaptive')
    await ctx.add_init_script("""(p=>{
        localStorage.setItem('nullora.prefs',JSON.stringify(p));
        const q=window.__windowProof={commands:[],errors:[],events:{}};
        const note=(name,args)=>q.commands.push({name,keys:Object.keys(args||{}),at:performance.now(),state:document.readyState});
        window.__TAURI__={
          event:{listen:async(name,fn)=>{q.events[name]=fn;return ()=>delete q.events[name];}},
          core:{invoke:async(name,args)=>{
            if(!['window_shell_ready','exit_app'].includes(name)){q.errors.push(name);throw Error('Unexpected '+name);}
            note(name,args);
          }},
          window:{getCurrentWindow:()=>({hide:async()=>{note('hide');}})}
        };
    })("""+json.dumps(prefs)+');')
    page=await ctx.new_page()
    try:
        await page.goto('https://nullora.test/',wait_until='commit')
        await page.wait_for_function("window.__windowProof.commands.some(x=>x.name==='window_shell_ready')",timeout=5000)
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
        await page.locator('[data-window-close]').click()
        exp='exit_app' if quit_app else 'hide'
        assert await page.evaluate('x=>window.__windowProof.commands.filter(c=>c.name===x).length',exp)==1
        await page.wait_for_function("document.querySelector('#window-veil').dataset.phase==='unavailable'",timeout=8000)
        retry=page.locator('[data-window-retry]')
        assert await retry.is_visible()
        assert await retry.text_content()==('Try again' if lang=='en' else '\u041f\u043e\u0432\u0442\u043e\u0440\u0438\u0442\u044c')
        if out:await page.screenshot(path=str(out/f'{tag}-retry.png'))
        assert not external and not await page.evaluate('window.__windowProof.errors'),external
        return dict(test='blocked-main',native=False,tag=tag,readyMs=round(state['ready'][0]['at']),close=exp)
    finally:
        allow_main.set();await asyncio.sleep(.025);await ctx.close()

async def static_suite(out):
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=EDGE,headless=True,args=ARGS)
        try:
            return await asyncio.gather(
                blocked_modules(b,lang='ru',theme='dark',width=1100,height=720,reduced=False,quit_app=True,out=out),
                blocked_modules(b,lang='en',theme='light',width=380,height=320,reduced=True,quit_app=False,out=out))
        finally:await b.close()

def live_suite(browser, *,theme,lang,size,cinema=False):
    settings={'theme':theme,'lookStyle':'glass'}
    if cinema:settings['motionLab']={**M['lab_config'](),'cinematic':True}
    ctx,p,errors=M['fresh'](browser,size=size,lang=lang,mode='max',extra=settings)
    try:
        rows=p.evaluate("""async()=>{const m=await import('./js/store.js');await m.refresh();
          window.__nullora.fx.setMode('adaptive');window.__nullora.fx.setMode('max');
          const x=document.querySelector('#window-veil'),skin=x.querySelector('.window-skin'),mark=x.querySelector('.window-lockup');
          const btn=document.querySelector('#titlebar [data-act=close]');btn.click();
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

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--out',type=Path);args=parser.parse_args()
    if args.out:args.out.mkdir(parents=True,exist_ok=True)
    result=asyncio.run(static_suite(args.out))
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=EDGE,headless=True,args=ARGS)
        try:
            result+=[live_suite(b,theme='dark',lang='ru',size=(1100,720)),
                live_suite(b,theme='light',lang='en',size=(420,640),cinema=True),busy_diagnostics(b)]
        finally:b.close()
    print(json.dumps(result,ensure_ascii=True,indent=2))
    if args.out:(args.out/'web-lifecycle.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
if __name__=='__main__':main()
