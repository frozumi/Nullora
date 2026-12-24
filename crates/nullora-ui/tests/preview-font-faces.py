"""Actual WebView/Chromium font face evidence against an inert local fixture.

No Tauri bridge, external network, font installation or VPN/service operation.
Optional original verified bytes can be supplied from an approved temp source:
python tests/preview-font-faces.py --optional-dir <verified pinned font directory>
Without that flag the bundled real faces are tested and optional cache misses
must fallback. The mock download uses intercepted local fixture bytes only.
"""
import argparse
import hashlib
import json
import mimetypes
import os
from pathlib import Path
import tempfile
from urllib.parse import unquote,urlsplit
from playwright.sync_api import sync_playwright

UI=Path(__file__).resolve().parents[1]/'ui'
CAT=json.loads((UI/'fonts/catalog.json').read_text(encoding='utf-8'))
EDGE=Path(os.environ.get('ProgramFiles(x86)',r'C:\Program Files (x86)'))/'Microsoft/Edge/Application/msedge.exe'
HOST='https://font-fixture.invalid'
HTML='''<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/css/base.css"><link rel="stylesheet" href="/css/typography-lab.css">
<style>body{display:grid;place-items:start center;background:var(--paper);color:var(--ink);height:100vh;overflow:auto;padding:14px}
main{width:min(920px,100%);min-width:0}#titlebar,#nav{padding:9px 12px;border-bottom:1px solid var(--line);margin-bottom:5px}
#page{border:1px solid var(--line);background:var(--plane);border-radius:14px;padding:14px;min-width:0}
.page-head {margin:0 0 12px}.page-head h1{font:600 26px/1.2 var(--font-display)}.page-head p{margin:8px 0;color:var(--ink-2)}
.reader{padding:12px;border:1px solid var(--line);border-radius:9px;overflow-wrap:anywhere;line-height:1.55}.reader p{margin:0 0 7px}
.hold-confirm{background:var(--plane-3);border:1px solid var(--line-2);border-radius:8px;padding:8px 14px;font:600 14px/20px var(--font-display);margin-top:9px}
#evidence{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:7px;margin-top:12px}
.spec{padding:8px;border:1px solid var(--line-2);border-radius:8px;min-width:0}.spec span{display:block;overflow-wrap:anywhere}.spec b{display:block;margin-bottom:5px}
.sample-weights{display:grid;gap:3px}.app-row .path{display:block;overflow-wrap:anywhere;color:var(--ink-2)}@media(max-width:420px){body{padding:8px}#page{padding:10px}}
</style>
<main><header id="titlebar">Nullora · проверочная форма</header><nav id="nav">Главная · Настройки · Пузыри</nav>
<section id="page" data-page="bubbles"><div class="page-head"><h1 id="heading">Типографика Nullora</h1><p id="body-sample">Проверка соединения: Ёж, № 42, Wi-Fi. Только демонстрация.</p></div>
<div class="reader"><p id="reader-sample">Различимость кириллицы и латиницы: Ёё, Йй, Жж, Щщ, 0123456789, «Безопасность».</p>
<code id="mono-sample">C:\\Demo\\Telegram.exe — № 42</code></div>
<div class="app-row"><span class="path">C:\\Demo\\Программа.exe</span></div><button id="hold-sample" class="hold-confirm">Аварийное действие</button></section>
<section id="evidence" aria-label="Font face evidence"></section></main>
<script type="module">
import { createFontRuntime } from '/js/font-runtime.js';
import { prepareTypographyActivation, validateTypographyActivation } from '/js/typography-policy.js';
const url=new URL(location.href);document.documentElement.dataset.theme=url.searchParams.get('theme')||'dark';
const wantOptional=url.searchParams.get('optional')==='1';const downloads=[],cached=new Set(),reads=[];
const manifest=await fetch('/fonts/catalog.json').then(r=>r.json());const byId=new Map(manifest.fonts.map(f=>[f.id,f]));
const native={async fontCacheStatus(id){return cached.has(id)?{id,status:'ready',sha256:byId.get(id).sha256}:{id,status:'missing'}},
 async downloadFont(id){downloads.push(id);if(!wantOptional)return {id,status:'unreachable'};cached.add(id);return {id,status:'ready',sha256:byId.get(id).sha256}},
 async fontBytes(id){reads.push(id);if(!cached.has(id))return {status:'missing',bytes:null};const res=await fetch('/fixture-fonts/'+byId.get(id).filename);return res.ok?{status:'ready',bytes:new Uint8Array(await res.arrayBuffer())}:{status:'missing',bytes:null}}};
const runtime=createFontRuntime({doc:document,FontFaceCtor:FontFace,cryptoObject:crypto,readCatalog:async()=>manifest,readBundled:async filename=>new Uint8Array(await fetch('/fonts/'+filename).then(r=>r.arrayBuffer())),native});
window.fixture={runtime,manifest,downloads,reads,prepareTypographyActivation,validateTypographyActivation,wantOptional};
</script>'''

def router(optional_dir):
    optional_names={f['filename']:f for f in CAT['fonts'] if f['mode']=='optional'}
    def route(r):
        u=urlsplit(r.request.url)
        if u.scheme!='https' or u.netloc!='font-fixture.invalid' or r.request.method!='GET':r.abort();return
        if u.path=='/':r.fulfill(status=200,content_type='text/html',body=HTML);return
        if u.path.startswith('/fixture-fonts/'):
            name=unquote(u.path.rsplit('/',1)[-1]);entry=optional_names.get(name)
            if not entry or optional_dir is None:r.fulfill(status=404,body='');return
            f=optional_dir/name
            # The supplied fixture must contain the actual pinned, verified bytes.
            b=f.read_bytes();assert len(b)==entry['size'] and hashlib.sha256(b).hexdigest()==entry['sha256'],name
            r.fulfill(status=200,content_type='font/ttf',body=b);return
        f=(UI/unquote(u.path).lstrip('/')).resolve()
        if not f.is_relative_to(UI.resolve()) or not f.is_file():r.fulfill(status=404,body='');return
        mime='text/javascript' if f.suffix=='.js' else mimetypes.guess_type(str(f))[0] or 'application/octet-stream'
        r.fulfill(status=200,content_type=mime,path=str(f))
    return route

LOAD='''async()=>{
  const {runtime,manifest,downloads,reads,wantOptional}=window.fixture;
  const latin='Nullora VPN ABC abc 0123456789 — …';
  const ru='Ёё Йй Жж Щщ Ъъ Ыы Ээ Юю Яя № ₽ «Проверка» — …';
  const box=document.querySelector('#evidence'),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  const samples=[];
  for(const entry of manifest.fonts){
    if(entry.mode==='system')continue;
    let result=await runtime.ensure(entry.id);
    if(entry.mode==='optional'){
      if(result.status!=='missing'||downloads.length!==samples.filter(x=>x.optional).map(x=>x.id).filter((x,i,a)=>a.indexOf(x)===i).length)throw Error('automatic optional load '+entry.id+' '+result.status);
      if(!wantOptional)continue;
      result=await runtime.download(entry.id);
    }
    if(result.status!=='loaded'||!result.verified||result.sha256!==entry.sha256)throw Error('face '+entry.id+' '+JSON.stringify(result));
    const card=document.createElement('article');card.className='spec';const label=document.createElement('b');label.textContent=entry.family;card.append(label);box.append(card);
    const weights=[400,500,600,700].filter(weight=>weight>=entry.weightMin&&weight<=entry.weightMax);
    for(const weight of weights)for(const [script,text] of [['latin',latin],['ru',ru]]){
      const span=document.createElement('span');span.id=`sample-${entry.id}-${weight}-${script}`;span.textContent=text;span.style.fontFamily=runtime.fontStack(entry.id,entry.roles[0]);span.style.fontWeight=String(weight);span.style.fontSize='15px';card.append(span);
      const matched=await document.fonts.load(`${weight} 15px "NulloraLab-${entry.id}"`,text);
      if(!matched.some(f=>f.status==='loaded'&&f.family===`NulloraLab-${entry.id}`))throw Error('specific weight not loaded');
      ctx.font=`${weight} 15px "NulloraLab-${entry.id}"`;const measure=ctx.measureText(text).width;
      ctx.font=`${weight} 15px system-ui`;const fallback=ctx.measureText(text).width;
      samples.push({id:entry.id,family:entry.family,weight,script,selector:'#'+span.id,measure,fallback,optional:entry.mode==='optional',computed:getComputedStyle(span).fontWeight});
    }
  }
  return {samples,downloads,reads};
}'''

def evidence(page,cdp):
    loaded=page.evaluate(LOAD)
    expected=12 if page.evaluate('window.fixture.wantOptional') else 7
    assert len(loaded['samples'])==expected*8,loaded
    assert len(loaded['downloads'])==(5 if expected==12 else 0),loaded
    doc=cdp.send('DOM.getDocument')['root']['nodeId'];evidence=[]
    for sample in loaded['samples']:
        node=cdp.send('DOM.querySelector',{'nodeId':doc,'selector':sample['selector']})['nodeId']
        actual=cdp.send('CSS.getPlatformFontsForNode',{'nodeId':node})['fonts']
        assert actual and all(f['isCustomFont'] and f['glyphCount']>0 for f in actual),(sample,actual)
        assert sample['computed']==str(sample['weight']) and sample['measure']>0,sample
        evidence.append({**sample,'platformFonts':actual})
    for id in {x['id'] for x in evidence}:
        group=[x for x in evidence if x['id']==id]
        assert any(abs(x['measure']-x['fallback'])>.05 for x in group),group
    return evidence

def apply_roles(page,optional):
    roles=page.evaluate('''async optional=>{
      const {runtime,manifest,prepareTypographyActivation,validateTypographyActivation}=window.fixture;
      const before=Object.fromEntries(['#titlebar','#nav','#hold-sample'].map(s=>[s,[getComputedStyle(document.querySelector(s)).fontFamily,getComputedStyle(document.querySelector(s)).fontSize]]));
      const roles={body:{id:'sourcesans3',weight:500,scale:110},heading:{id:'exo2',weight:700,scale:115},reader:{id:optional?'ibmplexsans':'rubik',weight:400,scale:110},mono:optional?{id:'jetbrainsmono',weight:500,scale:110}:{id:'system',weight:null,scale:110}};
      const config={version:1,enabled:true,roles};const prepared=prepareTypographyActivation(config,manifest,9);if(!prepared.ok)throw Error(JSON.stringify(prepared));
      const proof=await runtime.verify(prepared.request);const verdict=validateTypographyActivation(prepared.request,proof);if(!verdict.ok)throw Error(JSON.stringify({proof,verdict}));
      await runtime.apply(config,{legacyFont:'inter'});const state=runtime.snapshot().effective;
      const actual=Object.fromEntries(['#heading','#body-sample','#reader-sample','#mono-sample','#titlebar','#nav','#hold-sample'].map(s=>[s,[getComputedStyle(document.querySelector(s)).fontFamily,getComputedStyle(document.querySelector(s)).fontSize]]));
      return {state,actual,before};
    }''',optional)
    assert roles['state']['status']=='active',roles
    for selector,id in [('#heading','exo2'),('#body-sample','sourcesans3'),('#reader-sample','ibmplexsans' if optional else 'rubik')]:assert 'NulloraLab-'+id in roles['actual'][selector][0],roles
    for selector in ['#titlebar','#nav','#hold-sample']:
        assert 'NulloraLab-' not in roles['actual'][selector][0] and roles['before'][selector][1]==roles['actual'][selector][1],roles
    if optional:assert 'NulloraLab-jetbrainsmono' in roles['actual']['#mono-sample'][0],roles
    return roles

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--optional-dir',type=Path);args=parser.parse_args()
    optional_dir=args.optional_dir.resolve() if args.optional_dir else None
    if optional_dir:
        for f in CAT['fonts']:
            if f['mode']=='optional':
                b=(optional_dir/f['filename']).read_bytes();assert len(b)==f['size'] and hashlib.sha256(b).hexdigest()==f['sha256'],f['id']
    out=Path(tempfile.gettempdir())/'nullora-1.11-font-face-evidence';out.mkdir(exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=str(EDGE),args=['--disable-background-networking','--no-first-run','--disable-features=OptimizationHints,MediaRouter'])
        try:
            for w,h,theme in [(1100,720,'dark'),(380,320,'light')]:
                ctx=browser.new_context(viewport={'width':w,'height':h},color_scheme=theme,reduced_motion='reduce',service_workers='block')
                ctx.route('**/*',router(optional_dir));page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                try:
                    page.goto(HOST+'/?theme='+theme+'&optional='+('1' if optional_dir else '0'));page.wait_for_function('!!window.fixture');page.evaluate('document.fonts.ready')
                    cdp=ctx.new_cdp_session(page);cdp.send('DOM.enable');cdp.send('CSS.enable')
                    observed=evidence(page,cdp);roles=apply_roles(page,bool(optional_dir))
                    assert not errors,errors
                    page.locator('#evidence').evaluate('e=>e.remove()');page.screenshot(path=str(out/f'{theme}-{w}x{h}-roles.png'))
                    (out/f'{theme}-evidence.json').write_text(json.dumps({'samples':observed,'roles':roles},ensure_ascii=False,indent=2),encoding='utf-8')
                    print(f'PASS {w}x{h} {theme}: {len(observed)} actual custom-font script/weight CDP checks; critical family/size unchanged',flush=True)
                finally:ctx.close()
        finally:browser.close()
    print('Optional source bytes:', 'verified local test fixture, no real download' if optional_dir else 'not supplied; verified missing/fallback only', '\nEvidence:',out,flush=True)
