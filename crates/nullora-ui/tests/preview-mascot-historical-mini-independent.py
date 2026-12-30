"""Expired historical alarm in all true mini dock placements with real hit tests."""
from pathlib import Path
import json,sys,runpy
r=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(exist_ok=True,parents=True);F=runpy.run_path(str(r/'crates/nullora-ui/tests/preview-control-center-acceptance.py'))
fi=F['FIXTURE'].replace("F.status.canary={leaked:false,agoS:1};return legacy;","F.status.canary={leaked:false,agoS:1};F.policy.mode='whole';F.status.state='BREACH';F.status.canary={leaked:true,agoS:1};return legacy;")
rows=[];bad=[]
with F['sync_playwright']() as pw:
 b=pw.chromium.launch(executable_path=str(F['EDGE']),headless=True,args=['--disable-sync','--disable-background-networking','--disable-gpu'])
 try:
  for edge in ('bottom','top','left','right'):
   c=b.new_context(viewport={'width':380,'height':320},device_scale_factor=1.5,service_workers='block',reduced_motion='reduce');c.route('**/*',F['route_request']);pref={**F['PREFS'],'lookStyle':'glass','theme':'dark','lang':'ru','zoom':130,'size':'mini','dockLayout':{'edge':edge,'scale':'large','labels':'large'}}
   c.add_init_script("localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(pref))+");"+fi)
   try:
    p=c.new_page();p.clock.install();p.goto('https://nullora.test/');F['wait_state'](p,'window.__centerQA?.status&&window.__centerQA?.policy');p.evaluate("async()=>{const m=await import('/js/store.js');await m.loadPolicy();await m.refresh();Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));}");p.clock.fast_forward(93000);p.clock.run_for(400)
    data=p.evaluate("""()=>{const page=document.querySelector('#page'),head=page.querySelector('.state-title'),text=page.querySelector('.state-text'),detail=page.querySelector('.home-details'),r=e=>e?.getBoundingClientRect(),pr=r(page);
     const vis=e=>!!e&&e.checkVisibility({checkOpacity:true})&&r(e).width>0&&r(e).height>0;
     const crit=[...page.querySelectorAll('.home-check,.home-whole,.home-recovery')].map(e=>{let b=r(e);return {name:e.className,hit:e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)),inside:b.x>=pr.x-1&&b.right<=pr.right+1&&b.y>=pr.y-1&&b.bottom<=pr.bottom+1}});
     return {edge:document.querySelector('#app').dataset.dockEdge,heading:head.textContent,headColor:getComputedStyle(head).color,reading:page.querySelector('.live-mascot').dataset.reading,title:document.title,note:text.textContent,noteVisible:vis(text),details:detail.innerText,detailsTitle:detail.getAttribute('aria-label')||detail.title||'',noteAria:head.getAttribute('aria-description'),overflow:[page.scrollWidth-page.clientWidth,page.scrollHeight-page.clientHeight],crit};
    }""")
    rows.append(data);p.screenshot(path=str(out/(edge+'.png')),animations='disabled')
    if data['edge']!=edge or data['reading']!='stale' or max(data['overflow'])>2 or len(data['crit'])!=3 or not all(x['hit'] and x['inside'] for x in data['crit']):bad.append([edge,data])
    if not data['noteVisible'] and 'тревог' not in data['details'].lower():bad.append([edge,'cached caution not visible',data])
    F['no_mutation'](p);F['no_private'](p)
   finally:c.close()
 finally:b.close()
(out/'historical-mini.json').write_text(json.dumps({'rows':rows,'issues':bad},ensure_ascii=False,indent=1),encoding='utf8');print('4 mini layouts',len(rows),'issues',len(bad),flush=True)
if bad:raise SystemExit(1)
