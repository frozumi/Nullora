"""Finite animation compositor QA in an isolated synthetic local document.

No native bridge/service/OS access, application boot or external requests. The
actual production engine, recipes and CSS render the inert fixture. Sampling
WAAPI currentTime is a deterministic visual test, not a hardware FPS claim.
Run python tests/preview-motion-recipes.py from crates/nullora-ui.
"""
import json
import os
from pathlib import Path
import tempfile
from urllib.parse import urlsplit
import mimetypes
from playwright.sync_api import sync_playwright

UI=Path(__file__).resolve().parents[1]/'ui'
EDGE=Path(os.environ.get('ProgramFiles(x86)',r'C:\Program Files (x86)'))/'Microsoft/Edge/Application/msedge.exe'
HOST='https://motion-fixture.invalid'
HTML='''<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/css/base.css"><link rel="stylesheet" href="/css/motion-lab.css">
<style>body{display:grid;place-items:center;background:var(--paper);color:var(--ink);font:500 14px/1.4 var(--font);padding:16px}
main{width:min(500px,100%);min-width:0}h1{font-size:20px;margin:0 0 3px}p{margin:0 0 14px;color:var(--ink-2)}
#stage{width:100%;border:1px solid var(--line-2);background:var(--plane-2);border-radius:16px;padding:18px;display:grid;gap:12px;min-width:0}
#stage strong{font-size:16px}.row{display:flex;justify-content:space-between;align-items:center;gap:8px;min-width:0;border-bottom:1px solid var(--line);padding:8px 0}
button{padding:9px 16px;border:1px solid var(--line-2);border-radius:8px;background:var(--plane-3);color:var(--ink)}
small{color:var(--ink-2)}@media(max-width:420px){main{width:100%}#stage{padding:12px;gap:6px}h1{font-size:16px}p{margin-bottom:8px}.row{padding:4px 0}}</style>
<main><h1>Motion Lab · local visual fixture</h1><p id="caption">Synthetic preview, no VPN or service.</p>
<section id="stage"><strong>Nullora · Demo surface</strong><div class="row" id="row"><span>Demo application</span><small>Waiting for action</small></div>
<div class="row" id="status"><span>Observed status</span><small>Fixture only</small></div><button id="button">Demo control</button></section></main>
<script type="module">
import { createMotionEngine } from '/js/motion-lab.js';
import { MOTION_RECIPES, recipeFor } from '/js/motion-recipes.js';
import { defaultMotionLab, MOTION_STYLES, MOTION_INTENSITIES, MOTION_FAMILIES } from '/js/motion-policy.js';
document.documentElement.dataset.theme = new URLSearchParams(location.search).get('theme') || 'dark';
const env={tier:3,ceiling:3,visible:true,reducedMotion:false,supported:true};
const engine=createMotionEngine({doc:document,win:window,environment:()=>env});
function config(style,intensity){const value=defaultMotionLab();value.enabled=true;for(const f of MOTION_FAMILIES)value.families[f]={style,intensity};return value}
const targetFor=family=>document.querySelector(family==='controls'?'#button':family==='state'||family==='loading'?'#status':'#stage');
window.fixture={engine,env,recipes:MOTION_RECIPES,styles:MOTION_STYLES,intensities:MOTION_INTENSITIES,recipeFor,config,targetFor};
</script>'''

def route(r):
    p=urlsplit(r.request.url)
    if p.scheme!='https' or p.netloc!='motion-fixture.invalid' or r.request.method!='GET':
        r.abort();return
    if p.path=='/':r.fulfill(status=200,content_type='text/html',body=HTML);return
    f=(UI/p.path.lstrip('/')).resolve()
    if not f.is_relative_to(UI.resolve()) or not f.is_file():r.fulfill(status=404,body='');return
    mime='text/javascript' if f.suffix=='.js' else mimetypes.guess_type(str(f))[0] or 'application/octet-stream'
    r.fulfill(status=200,content_type=mime,path=str(f))

def make_page(browser,w,h,theme):
    ctx=browser.new_context(viewport={'width':w,'height':h},color_scheme=theme,reduced_motion='no-preference',service_workers='block')
    ctx.route('**/*',route)
    page=ctx.new_page(); errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(HOST+'/?theme='+theme);page.wait_for_function('!!window.fixture');page.evaluate('document.fonts.ready')
    return ctx,page,errors

SAMPLE='''async()=>{
  const {engine,recipes,styles,intensities,config,targetFor}=window.fixture;
  const representative={navigation:'route-enter',surfaces:'card-enter',controls:'button-press',state:'shield-halo',loading:'loading-start',feedbackLifecycle:'shell-reveal'};
  const results=[];
  async function sample(recipe,style,intensity){
    const target=targetFor(recipe.family);engine.setConfig(config(style,intensity));
    const before=target.getBoundingClientRect().toJSON();const a=engine.play(target,recipe.id);
    if(!a)throw Error('Missing effect '+recipe.id+'/'+style+'/'+intensity);
    a.pause();await a.ready;const duration=a.effect.getTiming().duration;
    const effect=document.querySelector('.motion-lab-effect[data-recipe="'+recipe.id+'"]');
    const values=[];
    for(const t of [.22,.48,.76]){a.currentTime=duration*t;const s=getComputedStyle(effect);values.push([s.transform,s.opacity,s.borderRadius,s.backgroundImage]);}
    const after=target.getBoundingClientRect().toJSON();const safe=effect.getAttribute('aria-hidden')==='true'&&getComputedStyle(effect).pointerEvents==='none';
    const geometry=effect.parentElement.getBoundingClientRect();const fits=geometry.left>=-1&&geometry.top>=-1&&geometry.right<=innerWidth+1&&geometry.bottom<=innerHeight+1;
    const shape=effect.dataset.shape;engine.cancelAll();await Promise.resolve();
    return {recipe:recipe.id,style,intensity,duration,shape,values,safe,fits,unchanged:JSON.stringify(before)===JSON.stringify(after),clean:!document.querySelector('.motion-lab-overlay')&&engine.snapshot().activeCount===0};
  }
  for(const [family,id] of Object.entries(representative))for(const style of styles)for(const intensity of intensities){results.push(await sample(recipes.find(x=>x.id===id),style,intensity))}
  for(const recipe of recipes)results.push(await sample(recipe,'cinematic','showcase'));
  return results;
}'''

def sample(page):
    results=page.evaluate(SAMPLE)
    assert len(results)==122,len(results)
    for r in results:
        assert r['safe'] and r['fits'] and r['unchanged'] and r['clean'],r
        assert len({v[0] for v in r['values']})>=2,r
        assert max(float(v[1]) for v in r['values'])>0.15,r
    rep=results[:90]
    for family in range(6):
        batch=rep[family*15:(family+1)*15]
        for intensity in ['subtle','expressive','showcase']:
            matches=[r for r in batch if r['intensity']==intensity]
            assert len({(r['shape'],json.dumps(r['values'])) for r in matches})==5,matches
        for style in ['fluid','elastic','orbital','aperture','cinematic']:
            matches=[r for r in batch if r['style']==style]
            assert len({(r['duration'],json.dumps(r['values'])) for r in matches})==3,matches
    return results

def visuals(page,theme,out):
    for style in ['fluid','elastic','orbital','aperture','cinematic']:
        page.evaluate('''async style=>{
          const {engine,config}=window.fixture;engine.setConfig(config(style,'showcase'));
          document.querySelector('#caption').textContent='Showcase · '+style+' · actual paused recipe frame';
          const a=engine.play(document.querySelector('#stage'),'card-enter');a.pause();await a.ready;
          a.currentTime=a.effect.getTiming().duration*.44;
        }''',style)
        page.screenshot(path=str(out/f'{theme}-{style}.png'),animations='allow')
        assert page.locator('.motion-lab-effect').count()==1,style
        page.evaluate('window.fixture.engine.cancelAll()')

def stress(page):
    result=page.evaluate('''async()=>{
      const {engine,env,config}=window.fixture;engine.setConfig(config('cinematic','subtle'));
      const original=window.requestAnimationFrame;let frameRequests=0;window.requestAnimationFrame=(...args)=>{frameRequests++;return original(...args)};
      let peak=0;const start=performance.now();
      const ids=['route-enter','card-enter','button-press','badge-count','loading-start','copy-success'];
      const hosts=[document.querySelector('#stage'),document.querySelector('#row'),document.querySelector('#button'),document.querySelector('#status')];
      let detached=false,scrolled=false,reduced=false;
      try {
        for(let i=0;i<50;i++){engine.play(hosts[i%hosts.length],ids[i%ids.length]);peak=Math.max(peak,engine.snapshot().activeCount);}
        engine.cancelAll();await Promise.resolve();
        const temporary=document.createElement('span');temporary.textContent='Fixture';document.querySelector('#stage').append(temporary);
        engine.play(temporary,'icon-action');temporary.remove();await Promise.resolve();await Promise.resolve();
        detached=engine.snapshot().activeCount===0;
        engine.play(hosts[0],'card-enter');window.dispatchEvent(new Event('scroll'));scrolled=engine.snapshot().activeCount===0;
        engine.play(hosts[0],'card-enter');env.reducedMotion=true;engine.syncGate();reduced=engine.snapshot().activeCount===0;env.reducedMotion=false;engine.syncGate();
        const burstMs=performance.now()-start;
        await new Promise(resolve=>setTimeout(resolve,200));
        return {peak,burstMs,frameRequests,detached,scrolled,reduced,idle:engine.snapshot().activeCount===0&&!document.querySelector('.motion-lab-overlay')};
      } finally {window.requestAnimationFrame=original;engine.cancelAll();}
    }''')
    assert 0<result['peak']<=3 and result['frameRequests']==0 and result['detached'] and result['scrolled'] and result['reduced'] and result['idle'],result
    return result

if __name__=='__main__':
    out=Path(tempfile.gettempdir())/'nullora-1.10-motion-engine';out.mkdir(exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(EDGE),args=['--disable-background-networking','--no-first-run','--disable-features=OptimizationHints,MediaRouter'])
        try:
            for w,h,theme in [(1100,720,'dark'),(380,320,'light')]:
                ctx,page,errors=make_page(browser,w,h,theme)
                try:
                    result=sample(page);visuals(page,theme,out);perf=stress(page)
                    assert not errors,errors
                    (out/f'{theme}-samples.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
                    (out/f'{theme}-stress.json').write_text(json.dumps(perf,indent=2),encoding='utf-8')
                    print(f'PASS {w}x{h} {theme}: 122 actual sampled finite trajectories + 5 visual frames; 50 rapid triggers, peak {perf["peak"]}, JS RAF {perf["frameRequests"]}',flush=True)
                finally:ctx.close()
        finally:browser.close()
    print('244 actual runtime samplings, 10 screenshots; fixture only:',out,flush=True)
