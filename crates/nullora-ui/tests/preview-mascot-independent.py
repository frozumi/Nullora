"""Independent screenshot-level test of the Glass Home mascot; mocked IPC only.
Each transition uses the same already mounted Home. No UI object is substituted.
"""
import argparse, hashlib, io, json, runpy
from pathlib import Path
from PIL import Image
from urllib.parse import urlsplit
HERE=Path(__file__).resolve().parent
ap=argparse.ArgumentParser();ap.add_argument('--root',type=Path,default=HERE.parents[2]);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--baseline',action='store_true');a=ap.parse_args();a.output.mkdir(parents=True,exist_ok=True)
F=runpy.run_path(str(a.root/'crates/nullora-ui/tests/preview-control-center-acceptance.py'))
def init(browser,lang,theme,w,h,window):
    ctx=browser.new_context(viewport={'width':w,'height':h},service_workers='block',reduced_motion='reduce');ctx.route('**/*',F['route_request'])
    init=F['FIXTURE'];needle='F.status.canary={leaked:false,agoS:1};return legacy;'
    assert init.count(needle)==1
    init=init.replace(needle,"F.status.canary={leaked:false,agoS:1}; F.policy.mode='whole';F.status.tunnel=null;F.status.lastCheck=null;return legacy;")
    prefs={**F['PREFS'],'lang':lang,'size':window,'theme':theme,'lookStyle':'glass','zoom':130 if w<600 else 100}
    ctx.add_init_script("localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(prefs))+");"+init)
    p=ctx.new_page();err=[];net=[];p.on('pageerror',lambda e:err.append(str(e)));p.on('request',lambda req:net.append(req.url) if urlsplit(req.url).netloc not in ('nullora.test','') else None)
    p.goto('https://nullora.test/');F['wait_state'](p,'window.__centerQA?.status && window.__centerQA?.policy')
    p.wait_for_selector('#page[data-page=home]');p.evaluate("async()=>{let s=await import('/js/store.js');await s.loadPolicy();await s.refresh();await document.fonts.ready}")
    return ctx,p,err,net
def rect_info(p):
    return p.evaluate("""() => {
      const pool=[...document.querySelectorAll('.live-mascot'),...document.querySelectorAll('.glass-visual .symbol')];
      const e=pool.find(e=>{let b=e.getBoundingClientRect();return e.checkVisibility({checkOpacity:true})&&b.width>=12&&b.height>=12&&b.x>=-1&&b.y>=-1&&b.right<=innerWidth+1&&b.bottom<=innerHeight+1});
      if(!e)return null;
      const b=e.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height,tag:e.className||e.tagName,stateKeys:[e,...e.querySelectorAll('[data-pose],[data-state],[data-mascot-state],[data-face][class*=symbol]')].map(n=>({...n.dataset})).slice(0,8)};
    }""")
STEPS=[
 ('initial-no-vpn','',None),
 ('malformed',"""s.state='OK';s.tunnel={};s.lastCheck=null;""",None),
 ('observed',"""s.state='OK';s.tunnel={alias:'happ-xray',description:'Happ Tunnel',index:7,luid:42};s.lastCheck={ok:true,viaTunnel:true,agoS:2,ms:30};""",'active'),
 ('aged',"""s.lastCheck.agoS=999999;""",'partial'),
 ('down',"""s.state='DOWN';s.tunnel=null;s.lastCheck={ok:false,viaTunnel:false,agoS:1,ms:60};""",'down'),
 ('unknown',"""s.state='NOCTRL';""",'unknown'),
 ('missing-after-break',"""s.state='OK';s.lastCheck=null;s.tunnel=null;""",'partial'),
 ('back',"""s.state='OK';s.tunnel={alias:'happ-xray',description:'Happ Tunnel',index:7,luid:42};s.lastCheck={ok:true,viaTunnel:true,agoS:2,ms:30};""",'active'),
 ('breach',"""s.state='BREACH';s.lastFailure='fixture-incident';""",'breach'),
 ('pause',"""s.state='PAUSED';s.lastFailure=null;s.pauseLeftS=90;""",'paused')]
def scan(browser):
    rows=[];issues=[]
    for lang,theme,w,h,mode in [('ru','dark',1100,720,'normal'),('en','light',1100,720,'normal'),('ru','dark',380,320,'mini'),('en','light',420,640,'compact')]:
        prefix=f'{lang}-{theme}-{w}-{mode}';ctx,p,err,net=init(browser,lang,theme,w,h,mode);by={}
        try:
            for label,js,ev in STEPS:
                snap=p.evaluate("async()=>{const s=window.__centerQA.status;"+js+";const m=await import('/js/store.js');await m.refresh();const v=(await import('/js/verdict.js')).verdict(m.store);return {id:v.id,headline:document.querySelector('.state-title').textContent};}")
                if ev and snap['id']!=ev:issues.append([prefix,label,'fixture',snap,ev]);continue
                p.wait_for_timeout(60);rect=rect_info(p);rec={'scenario':prefix,'step':label,'verdict':snap,'visible':bool(rect),'geometry':rect};rows.append(rec)
                expected_pose={'initial-no-vpn':'missing','malformed':'unknown','observed':'active','aged':'stale','down':'lost','unknown':'unknown','missing-after-break':'missing','back':'active','breach':'breach','pause':'paused'}[label]
                if not a.baseline and rect and rect['stateKeys'][0].get('reading')!=expected_pose:issues.append([prefix,label,'wrong reading',expected_pose,rect['stateKeys']])
                if not rect:
                    issues.append([prefix,label,'visible mascot missing']);continue
                png=p.screenshot(clip={k:rect[k] for k in ('x','y','width','height')},animations='disabled');(a.output/(prefix+'-'+label+'.png')).write_bytes(png)
                with Image.open(io.BytesIO(png)) as img:digest=hashlib.sha256(img.convert('RGB').tobytes()).hexdigest()
                rec['pixelDigest']=by[label]=digest
            checks=[('initial-no-vpn','down'),('observed','aged'),('observed','breach'),('observed','down'),('down','unknown'),('unknown','pause'),('malformed','observed')]
            for left,right in checks:
                if left in by and right in by and by[left]==by[right]:issues.append([prefix,'indistinguishable static icon',left,right])

            if err or net:issues.append([prefix,err,net])
            F['no_mutation'](p);F['no_private'](p)
            print(prefix,len(by),'visible',len(set(by.values())),'different poses',flush=True)
        finally:ctx.close()
    return rows,issues
with F['sync_playwright']() as pw:
    b=pw.chromium.launch(executable_path=str(F['EDGE']),headless=True,args=['--disable-background-networking','--disable-sync','--disable-component-update','--disable-gpu']);
    try:rows,issues=scan(b)
    finally:b.close()
(a.output/'mascot-metrics.json').write_text(json.dumps({'rows':rows,'issues':issues},ensure_ascii=False,indent=1),encoding='utf8')
print('TOTAL',len(rows),'issues',len(issues),issues[:4]);
if issues and not a.baseline:raise SystemExit(1)
