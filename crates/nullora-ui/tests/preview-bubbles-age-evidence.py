"""Actual Bubble page receipt aging, including peer/PID/whole-scope displays.

All status/policy replies are synthetic and local to an isolated browser.
The real page, Stage, coverage selectors and UI/API layers remain unchanged.
Run: python -B crates/nullora-ui/tests/preview-bubbles-age-evidence.py [--out PATH]
"""
import argparse,json,runpy,tempfile
from pathlib import Path
from urllib.parse import urlsplit

F=runpy.run_path(str(Path(__file__).with_name('preview-control-center-acceptance.py')))
MARK='const s=structuredClone(F.status);s.mode=F.policy.mode;'
assert F['FIXTURE'].count(MARK)==1
FIX=F['FIXTURE'].replace(MARK,"if(F.holdStatus)await new Promise(resolve=>{(F.statusWaiters??=[]).push(resolve)});"+MARK)
assert FIX.count('isVisible:async()=>true')==1
FIX=FIX.replace('isVisible:async()=>true','isVisible:async()=>F.visible!==false')
APP=r'C:\Fixture\Covered.exe'; AUTO=r'C:\Fixture\Auto.exe'; PEER=r'C:\Fixture\happ.exe'
BUBBLES=[
    {'id':'pinned','name':'Synthetic pinned','enabled':True,'apps':[{'name':'Covered','path':APP}],
     'vpnServer':{'address':'198.51.100.40','port':443,'proto':'tcp','programPath':PEER}},
    {'id':'auto','name':'Synthetic Auto','enabled':True,'apps':[{'name':'Auto','path':AUTO}]},
]
HEALTHY={'state':'OK','mode':'bubble','dryRun':False,'busy':None,'checksEnabled':True,
 'tunnel':{'alias':'happ-xray','description':'Synthetic adapter','luid':1,'index':7},
 'lastCheck':{'agoS':0,'ok':True,'viaTunnel':True,'ms':25},'lastFailure':None,'canary':{'agoS':0,'leaked':False},
 'rules':{'set':'normal','filters':2,'verified':True,'coveredApps':{'pinned':[APP],'auto':[AUTO]},
          'reservedApps':{'pinned':[],'auto':[]},'paths':[],'learned':{'pinned':4}},
 'bubble':{'processes':[{'bubble':'pinned','pid':7654,'name':'Covered.exe','path':APP}],
           'coveredProcesses':[7654]},'bubbleServers':{'pinned':True}}
SNAP="""async()=>{const m=await import('/js/store.js');const st=window.__ageEvidence;return {
 page:document.querySelector('#page').dataset.page,title:document.title,
 rawAge:m.store.status?.lastCheck?.agoS,raw:m.store.status?.state,rawProcesses:m.store.status?.bubble?.processes?.length,
 rawLearned:m.store.status?.rules?.learned?.pinned,rawBinding:m.store.status?.bubbleServers?.pinned,rawMode:m.store.status?.mode,
 policyFresh:m.store.policyFresh,receipt:m.store.statusReceivedAt,
 pending:(window.__centerQA.statusWaiters||[]).length,
 timers:st?.timers.size,maxTimers:st?.peak,
 currentCard:st?.first?.isConnected,focused:document.activeElement?.dataset.focusKey,
 cards:[...document.querySelectorAll('.bubble-card')].map(c=>({id:c.dataset.focusKey,
   stage:c.querySelector('.orb')?.dataset.verdict,config:c.querySelector('.binding-chip')?.dataset.bindingConfig,
   binding:c.querySelector('.binding-observation')?.dataset.bindingObserved,
   app:c.querySelector('.app-row .app-coverage')?.className,
   subt:c.querySelector('.top .sub')?.textContent,processes:c.querySelectorAll('.bubble-processes li').length,
   processTone:c.querySelector('.bubble-processes .app-coverage')?.className,
   expanded:c.querySelector('.bubble-processes')?.open,learned:c.querySelector('.learn-note')?.textContent})),
 allBubbleStages:(await import('/js/stage.js')).allStages().filter(x=>x.host.closest('.bubble-card')).length};}"""

def capture(p):return p.evaluate(SNAP)

def apply(p,status,mode='bubble'):
    p.evaluate("""async ({status,mode,bubbles})=>{
      const f=window.__centerQA,m=await import('/js/store.js');
      f.holdStatus=false;for(const release of f.statusWaiters??[])release();f.statusWaiters=[];
      Object.assign(f.policy,{mode,bubbles:structuredClone(bubbles)});Object.assign(f.status,status);
      await m.loadPolicy();for(let i=0;i<4;i++){await m.refresh();
        if(m.store.status?.state===status.state&&m.store.status?.mode===mode&&m.store.status?.lastCheck?.agoS===status.lastCheck.agoS&&m.store.policyFresh)return;}
      throw Error('Latest synthetic sample was not accepted');
    }""",{'status':status,'mode':mode,'bubbles':BUBBLES})
    p.clock.run_for(30)
    return capture(p)

def hold(p):p.evaluate("()=>{window.__centerQA.holdStatus=true;}")

def positive(card):
    return card['stage'] in ('active','compat') or 'on' in (card.get('app') or '').split()

def pinned(s):return next(c for c in s['cards'] if c['id']=='pinned')
def auto(s):return next(c for c in s['cards'] if c['id']=='auto')
def no_positive(s):
    assert not any(positive(c) for c in s['cards']),s

def run(browser,look,theme,size,lang,out):
    tag=f'{look}-{theme}-{size[0]}x{size[1]}'
    ctx=browser.new_context(viewport={'width':size[0],'height':size[1]},service_workers='block',reduced_motion='reduce')
    ctx.route('**/*',F['route_request'])
    prefs={**F['PREFS'],'lookStyle':look,'theme':theme,'lang':lang,'zoom':130 if size[0]<500 else 100,
           'size':'compact' if size[0]<500 else 'normal'}
    ctx.add_init_script("localStorage.setItem('nullora.prefs',"+json.dumps(json.dumps(prefs))+");"+FIX)
    rows=[];errors=[];external=[]
    try:
        p=ctx.new_page();p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('request',lambda r:external.append(r.url) if urlsplit(r.url).netloc not in ('nullora.test','') else None)
        p.clock.install();p.goto('https://nullora.test/')
        F['wait_state'](p,'window.__centerQA?.status&&window.__centerQA?.policy')
        boundary={**HEALTHY,'lastCheck':{**HEALTHY['lastCheck'],'agoS':90}}
        apply(p,boundary)
        # Instrument calls to this page's own age timer only. Delegates to the
        # virtual browser clock without replacing/capping its deadlines.
        p.evaluate("""()=>{const st=window.__ageEvidence={timers:new Set(),peak:0,first:null};
          const oldTo=window.setTimeout.bind(window),oldClear=window.clearTimeout.bind(window);
          window.setTimeout=(fn,ms,...args)=>{
            if(!(new Error().stack||'').includes('/js/pages/bubbles.js'))return oldTo(fn,ms,...args);
            const id=oldTo((...rest)=>{st.timers.delete(id);fn(...rest)},ms,...args);
            st.timers.add(id);st.peak=Math.max(st.peak,st.timers.size);return id;
          };
          window.clearTimeout=id=>{st.timers.delete(id);return oldClear(id)};
        }""")
        F['navigate'](p,'bubbles')
        def sample(label,s=None):
            s=s or capture(p);rows.append({'case':label,'data':s});return s
        s=sample('fresh-boundary')
        pin=pinned(s);a=auto(s)
        assert positive(pin) and positive(a) and pin['binding']=='reported' and a['binding']=='tunnel',s
        assert pin['processes']==1 and 'on' in pin['processTone'].split() and pin['config']=='pinned',s
        assert s['timers']==1 and s['maxTimers']==1,s
        p.locator('.bubble-card[data-focus-key=pinned] .bubble-processes summary').click()
        p.clock.run_for(50)
        p.locator('.bubble-card[data-focus-key=pinned] .app-row').focus()
        p.evaluate("window.__ageEvidence.first=document.querySelector('.bubble-card[data-focus-key=pinned]')")
        hold(p);p.clock.run_for(1200)
        s=sample('check-expired-reply-held')
        no_positive(s)
        pin=pinned(s);a=auto(s)
        assert pin['binding']=='unknown' and a['binding']=='tunnel',s
        assert pin['processes']==1 and 'unknown' in pin['processTone'].split() and pin['expanded'],s
        assert s['rawAge']==90 and s['rawProcesses']==1 and s['rawLearned']==4 and s['rawBinding'] is True,s
        assert not s['currentCard'] and s['focused']=='coverage-app:'+APP and s['timers']==1 and s['maxTimers']==1,s
        p.screenshot(path=str(out/(tag+'-check-aged.png')))
        # Receipt renewal with same semantic verdict must not rebuild the
        # card or let the previous scheduled expiry fire.
        s=sample('renewed-positive',apply(p,boundary));assert positive(pinned(s)),s
        p.evaluate("window.__ageEvidence.first=document.querySelector('.bubble-card[data-focus-key=pinned]')")
        p.clock.run_for(220);s=sample('fresh-same-verdict',apply(p,HEALTHY))
        assert s['currentCard'] and s['timers']==1 and s['maxTimers']==1,s
        hold(p);p.clock.run_for(1300);s=sample('fresh-old-deadline');assert positive(pinned(s)) and s['currentCard'],s
        # Full observation expiry removes old live process/learned claims and
        # the positive Auto adapter summary, while retaining configured rows.
        native_hidden=p.evaluate("""()=>{const f=window.__centerQA;f.visible=false;
            for(const x of f.events.filter(e=>e.name==='window-dismissed'))x.cb({payload:'os-hide'});
            return {hidden:document.hidden,handlers:f.events.filter(e=>e.name==='window-dismissed').length,
                    timers:window.__ageEvidence.timers.size};}""")
        assert native_hidden['hidden'] is False and native_hidden['handlers'] and native_hidden['timers']==0,native_hidden
        p.clock.fast_forward(93000);p.clock.run_for(60)
        # WebView still reports visible: no synthetic DOM visibilitychange.
        # Dispatch the actual native presentation listener registered by the
        # production first-frame bridge, and inspect before fresh IPC resolves.
        native_shown=p.evaluate("""()=>{const f=window.__centerQA;f.visible=true;
            for(const x of f.events.filter(e=>e.name==='window-presented'))x.cb({payload:'restore'});
            return {hidden:document.hidden,handlers:f.events.filter(e=>e.name==='window-presented').length};}""")
        assert native_shown['hidden'] is False and native_shown['handlers'],native_shown
        s=sample('full-receipt-expired-native-show')
        no_positive(s);pin=pinned(s);a=auto(s)
        assert pin['stage']=='unknown' and a['stage']=='unknown' and pin['binding']==a['binding']=='unknown',s
        assert pin['processes']==0 and pin['expanded'] is None and pin['subt']!=rows[0]['data']['cards'][0]['subt'],s
        assert pin['learned']!=rows[0]['data']['cards'][0]['learned'] and pin['config']=='pinned' and a['config']=='auto',s
        assert s['raw']=='OK' and s['rawAge']==0 and s['rawProcesses']==1 and s['rawLearned']==4 and s['rawBinding'] is True and s['timers']==0,s
        p.screenshot(path=str(out/(tag+'-receipt-expired.png')))
        s=sample('fresh-recovered',apply(p,HEALTHY))
        assert positive(pinned(s)) and pinned(s)['processes']==1 and pinned(s)['expanded'],s
        # Fresh Whole-PC coverage uses the existing scope logic, then follows
        # the exact same bounded check clock rather than a stale whole badge.
        s=sample('whole-boundary',apply(p,boundary,'whole'))
        assert positive(pinned(s)) and 'on' in pinned(s)['app'].split() and pinned(s)['binding']=='whole',s
        hold(p);p.clock.run_for(1200);s=sample('whole-check-aged');no_positive(s);assert s['rawMode']=='whole',s
        # A fresh alarm/lockdown is current until its accepted observation
        # expires. The old rules must not outlive that receipt as a live badge.
        lockdown={**HEALTHY,'state':'LOCKDOWN','rules':{**HEALTHY['rules'],'set':'lockdown'}}
        s=sample('whole-lockdown-current',apply(p,lockdown,'whole'))
        assert pinned(s)['stage']=='lockdown' and 'on' in pinned(s)['app'].split(),s
        hold(p);p.clock.fast_forward(93000);p.clock.run_for(100);s=sample('whole-lockdown-expired');no_positive(s)
        assert pinned(s)['stage']=='unknown' and 'unknown' in pinned(s)['app'].split() and s['raw']=='LOCKDOWN',s
        sample('before-unmount',apply(p,boundary))
        F['navigate'](p,'settings');hold(p);p.clock.run_for(1400);s=sample('after-unmount')
        assert s['page']=='settings' and s['cards']==[] and s['allBubbleStages']==0 and s['timers']==0,s
        F['no_mutation'](p);F['no_private'](p);assert not errors and not external,(errors,external)
        receipt={'tag':tag,'rows':rows}
        (out/(tag+'-evidence.json')).write_text(json.dumps(receipt,indent=1,ensure_ascii=False),encoding='utf8')
        print('PASS',tag,len(rows),'bounded observations',flush=True)
        return receipt
    finally:
        # The deliberately held synthetic IPC can leave browser promises
        # pending. Release the test fixture only AFTER all assertions.
        try:
            p.evaluate("""()=>{const f=window.__centerQA;if(f){f.holdStatus=false;
              for(const release of f.statusWaiters??[])release();f.statusWaiters=[];}}""")
        finally:ctx.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--out',type=Path);args=parser.parse_args()
    out=args.out or Path(tempfile.mkdtemp(prefix='nullora-bubbles-age-evidence-'));out.mkdir(parents=True,exist_ok=True)
    with F['sync_playwright']() as pw:
        b=pw.chromium.launch(executable_path=str(F['EDGE']),headless=True,args=['--disable-gpu','--disable-background-networking','--no-default-browser-check'])
        try:results=[run(b,*x,out) for x in [('glass','dark',(1100,720),'ru'),('classic','light',(420,640),'en')]]
        finally:b.close()
    (out/'bubbles-evidence-aging.json').write_text(json.dumps(results,indent=1,ensure_ascii=False),encoding='utf8')
    print('Bubbles evidence aging:',sum(len(x['rows']) for x in results),'observations PASS',out)
