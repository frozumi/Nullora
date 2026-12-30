"""Actual-entry temporal comparison of the historical Stage and the pearl port.
All status responses are synthetic; no native app, live VPN or external network.
Render a time-aligned side-by-side movie of screenshots, with measured capture
timestamps retained separately (not a hardware FPS benchmark or a native video).
"""
import argparse, io, json, runpy, subprocess, time
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser()
p.add_argument('--reference',type=Path,required=True,help='Clean exact Beta1 source checkout')
p.add_argument('--candidate',type=Path,default=Path(__file__).resolve().parents[3])
p.add_argument('--output',type=Path,required=True);p.add_argument('--ffmpeg',required=True)
p.add_argument('--theme',choices=['dark','light'],default='dark')
args=p.parse_args();args.output.mkdir(parents=True,exist_ok=True)
assert subprocess.check_output(['git','-C',str(args.reference),'rev-parse','HEAD'],text=True).strip()=='1b47ed63eaed69f77317557a98e49d20e82397fc'
def helper(root):
    return runpy.run_path(str(root/'crates/nullora-ui/tests/preview-motion-lab-acceptance.py'))
refs=(helper(args.reference),helper(args.candidate))
healthy={'state':'OK','tunnel':{'alias':'happ'},'lastCheck':{'ok':True,'viaTunnel':True,'agoS':1,'ms':12}}
events=[
 ('Probe passes',{'state':'OK','lastCheck':{'ok':True,'viaTunnel':True,'agoS':0,'ms':12}}),
 ('VPN disconnected',{'state':'DOWN','tunnel':None,'lastCheck':{'ok':False,'viaTunnel':False,'agoS':0,'ms':12}}),
 ('Recovering',{'state':'STALE','tunnel':{'alias':'happ'},'lastCheck':{'ok':False,'viaTunnel':False,'agoS':0,'ms':12}}),
 ('Confirmed return',healthy),
 ('Checking',{'state':'CHECKING'}),
 ('Paused',{'state':'PAUSED','pauseLeftS':60}),
 ('Locked',{'state':'LOCKDOWN'}),
 ('Confirmed return',healthy),
]
def sample(browser,H,port):
    c,page,errors=H['fresh'](browser,size=(1100,720),lang='en',mode='max',count=3,
      extra={'lookStyle':'glass','theme':args.theme,'notify':False})
    records=[]
    def apply(f):
        page.evaluate("""async f=>{const m=await import('./js/store.js');Object.assign(window.__mock,f);await m.refresh()}""",f)
    try:
        target=page.locator('.glass-visual.historical-glass-stage' if port else '.hero-stage')
        assert target.count()==1
        apply(healthy);page.wait_for_timeout(620)
        for name,fields in events:
            page.evaluate("window.__nullora.fx.setMode('adaptive');window.__nullora.fx.setMode('max')")
            r=target.bounding_box();assert r and r['width']>=100 and r['height']>=100,(name,r)
            apply(fields)
            anchor=time.perf_counter();frames=[]
            for slot in range(14):
                remaining=anchor+slot/10-time.perf_counter()
                if remaining>0:time.sleep(remaining)
                at=time.perf_counter()-anchor
                raw=page.screenshot(clip=r,animations='allow',timeout=6000)
                im=Image.open(io.BytesIO(raw)).convert('RGB')
                frames.append((round(at,4),im))
            records.append((name,frames))
        assert not errors,errors
    finally:c.close()
    return records
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path=str(refs[1]['EDGE']),
        args=['--disable-background-networking','--no-default-browser-check','--no-first-run'])
    try:old=sample(browser,refs[0],False);new=sample(browser,refs[1],True)
    finally:browser.close()
frame_dir=args.output/'frames';frame_dir.mkdir(exist_ok=True)
bg=(16,16,16) if args.theme=='dark' else (239,241,244)
fg=(236,236,236) if args.theme=='dark' else (31,32,35)
font=ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf',22)
small=ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf',15)
metrics=[];i=0
for (name,aa),(n,bb) in zip(old,new):
    assert name==n
    for j,((ta,a),(tb,b)) in enumerate(zip(aa,bb)):
        tile=Image.new('RGB',(880,518),bg);draw=ImageDraw.Draw(tile)
        draw.text((24,13),name,font=font,fill=fg)
        draw.text((24,43),'Synthetic status • actual Home render • time-aligned screenshot samples',font=small,fill=fg)
        draw.text((28,82),f'Legacy (Beta 1) — {ta*1000:.0f} ms',font=small,fill=fg)
        draw.text((464,82),f'Pearl port — {tb*1000:.0f} ms',font=small,fill=fg)
        for x,im in ((30,a),(466,b)):
            im=im.resize((384,384),Image.Resampling.LANCZOS)
            tile.paste(im,(x,113))
        tile.save(frame_dir/f'frame-{i:04d}.png')
        metrics.append({'event':name,'frame':i,'slot':j,'legacy_s':ta,'port_s':tb})
        i+=1
(args.output/'timing.json').write_text(json.dumps(metrics,indent=2),encoding='utf8')
movie=args.output/'legacy-stage-comparison.mp4'
subprocess.run([args.ffmpeg,'-hide_banner','-loglevel','error','-y','-framerate','10','-i',str(frame_dir/'frame-%04d.png'),'-c:v','libx264','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart',str(movie)],check=True)
print('PASS',len(metrics),'paired actual rendered screenshot frames',movie,flush=True)
