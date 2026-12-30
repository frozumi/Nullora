"""Independent exact legacy Stage regression in synthetic production entry only.

Use the actual previous renderer's receipt, not timings inferred from the
candidate. No executable launch, native/real IPC, VPN or system changes.
"""
from pathlib import Path
import argparse
import json
import runpy
import sys

TESTS=Path(__file__).resolve().parent
ORACLE=json.loads((TESTS/'legacy-stage-oracle.json').read_text(encoding='utf8'))

def core_tracks(tracks):
    return [dict(duration=t['duration'],easing=t['easing'],keyframes=t['keyframes'],target=t['target'].lower()) for t in tracks]

CAPTURE="""async look=>{
    const {allStages,Stage}=await import('./js/stage.js');
    const s=allStages().find(s=>s.host.classList.contains(look==='glass'?'historical-glass-stage':'hero-stage'));
    if(!s||!(s instanceof Stage))throw Error('Home is not using the actual Stage renderer');
    const {sceneFor,VERDICT_IDS}=await import('./js/stage-states.js'),rec=window.__motionFixture.animations;
    const take=from=>rec.slice(from).filter(a=>s.host.contains(a.target)).map(a=>({
        target:a.target.tagName,cls:a.target.getAttribute('class'),duration:a.options.duration,easing:a.options.easing,
        keyframes:a.frames.map(f=>({offset:f.offset,computedOffset:f.computedOffset,easing:f.easing,transform:f.transform,opacity:f.opacity,strokeDashoffset:f.strokeDashoffset}))}));
    const put=id=>s.set(look==='glass'?{id,face:id==='diagnosing'?'checking':id,tone:sceneFor(id).tone}:{id});
    const r={tier:s.tier(),cues:{},states:[],transitions:[]};
    put('active');s.snap();s.stopEffects();
    for(const name of ['bounce','blink','glint','intro','shake','glitch']){
        const n=rec.length;s.symbol[name]();r.cues[name]=take(n);
    }
    for(const id of ['active','compat','partial','checking','down','recovering','paused','lockdown','breach','dry','setup','released','error','unknown','diagnosing']){
        put(id);s.snap();s.stopEffects();s.draw(performance.now());r.states.push({id,target:{...s.target},face:s.symbol.el.dataset.face,tone:s.symbol.el.dataset.tone});
    }
    for(const [from,to] of [['active','down'],['down','active'],['active','paused'],['active','lockdown'],['active','breach'],['active','error'],['active','checking'],['setup','active'],['active','compat'],['partial','active']]){
        put(from);s.stopEffects();const n=rec.length;put(to);
        r.transitions.push({from,to,ripples:s.ripples.map(q=>q.power),particleCount:s.particles.length,life:s.particles[0]?.life??null,waapi:take(n)});
    }
    put('active');s.stopEffects();const n=rec.length;s.wakeUp();
    r.wake={waapi:take(n),ripple:s.ripples.at(-1)?.power};
    // Actual pulse objects, not a gallery cue.
    s.pulse(true);s.pulse(false);r.pulses=s.pulses.map(q=>({t:q.t,fail:q.fail,sparked:q.sparked}));r.beat=s.beat;
    put('lockdown');const at=rec.length;s.symbol.bounce();s.symbol.shake();s.symbol.glitch();s.symbol.glint();s.symbol.blink();
    r.criticalDirectWAAPI=take(at);
    // A service reread with the same pose must not replay a gesture.
    put('active');s.stopEffects();const repeatAt=rec.length;
    put('active');put('active');put('active');r.sameState={waapi:take(repeatAt),ripples:s.ripples.length};
    // Rapid adversarial transition while a calm animation is still running.
    s.symbol.bounce();s.symbol.blink();s.symbol.glint();put('breach');
    r.interrupt={running:rec.filter(x=>s.host.contains(x.target)&&x.animation.playState==='running').length,
      particles:s.particles.length,pulses:s.pulses.length,ripples:s.ripples.length,face:s.symbol.el.dataset.face};
    r.allTransitions=[];
    for(const from of VERDICT_IDS)for(const to of VERDICT_IDS){
        rec.length=0;put(from);s.stopEffects();const n=rec.length;put(to);
        r.allTransitions.push([from,to,s.ripples.map(q=>q.power),s.particles.length,s.particles[0]?.life??null,
            rec.slice(n).filter(a=>s.host.contains(a.target)).map(a=>a.options.duration)]);
    }
    return r;
}"""

def match(page,look,failures):
    page.wait_for_function("""async look=>{const {allStages}=await import('./js/stage.js');return allStages().some(s=>s.host.classList.contains(look==='glass'?'historical-glass-stage':'hero-stage')&&s.tier()===3)}""",arg=look)
    current=page.evaluate(CAPTURE,look)
    for key,expected in ORACLE['cues'].items():
        if core_tracks(current['cues'][key])!=core_tracks(expected):
            failures.append((look,'WAAPI',key,current['cues'][key],expected))
    for state,expected in zip(current['states'],ORACLE['states'],strict=True):
        if (state['id'],state['target'],state['tone'])!=(expected['id'],expected['target'],expected['tone']):
            failures.append((look,'state',state,expected))
        if look=='classic' and state['face']!=expected['face']:
            failures.append((look,'face',state,expected))
    for transition,expected in zip(current['transitions'],ORACLE['transitions'],strict=True):
        keys=['from','to','ripples','particleCount','life']
        if {k:transition[k] for k in keys}!={k:expected[k] for k in keys}:
            failures.append((look,'transition',transition,expected))
        if core_tracks(transition['waapi'])!=core_tracks(expected['waapi']):
            failures.append((look,'transition-WAAPI',transition['from'],transition['to'],[x['duration'] for x in transition['waapi']],[x['duration'] for x in expected['waapi']]))
    for row,expected in zip(current['allTransitions'],ORACLE['allTransitions'],strict=True):
        if row!=expected:failures.append((look,'all transitions',row,expected))
    # Input wake uses exactly the same recorded timing and ripple.
    if core_tracks(current['wake']['waapi'])!=core_tracks(ORACLE['wake']['waapi']) or current['wake']['ripple']!=ORACLE['wake']['ripple']:
        failures.append((look,'wake',current['wake']))
    for key in ('pulses','beat','criticalDirectWAAPI'):
        if current[key]!=ORACLE[key]:failures.append((look,key,current[key],ORACLE[key]))
    assert current['sameState']=={'waapi':[],'ripples':0},current['sameState']
    assert current['interrupt']['running']==current['interrupt']['particles']==current['interrupt']['pulses']==current['interrupt']['ripples']==0,current['interrupt']
    print(look,'6 exact motion calls /15 scene vectors /225 ordered transition cases /wake /pulse /same-state /interruption checked',flush=True)

def real_entry_remount(p,look):
    return p.evaluate("""async look=>{
      const {allStages}=await import('./js/stage.js');
      const {setPref}=await import('./js/store.js'),{applyPrefs,go}=await import('./js/main.js');
      const find=()=>allStages().find(s=>s.host.classList.contains('historical-glass-stage')||s.host.classList.contains('hero-stage'));
      const old=find();
      setPref('theme','light');applyPrefs();
      const themeStage=find();const theme=document.documentElement.dataset.theme;
      const dropped=!old.host.isConnected&&!allStages().includes(old);
      setPref('lookStyle',look==='glass'?'classic':'glass');applyPrefs();
      const other=find(),otherLook=document.documentElement.dataset.lookStyle;
      const otherDropped=!themeStage.host.isConnected&&!allStages().includes(themeStage);
      // Route away and return, keeping preferences but not a dead Stage object.
      go('settings');const closed=!other.host.isConnected&&!allStages().includes(other);
      go('home');const final=find();
      return {theme,dropped,otherLook,otherDropped,closed,one:allStages().filter(s=>s.host.classList.contains('hero-stage')||s.host.classList.contains('historical-glass-stage')).length,final:!!final,anyOld:allStages().includes(old)||allStages().includes(themeStage)||allStages().includes(other)};
    }""",look)

def main():
    arg=argparse.ArgumentParser()
    arg.add_argument('--target-tests',type=Path,default=TESTS)
    a=arg.parse_args()
    h=runpy.run_path(str(a.target_tests/'preview-motion-lab-acceptance.py'))
    failed=[]
    with h['sync_playwright']() as pw:
      b=pw.chromium.launch(executable_path=str(h['EDGE']),headless=True,args=['--disable-background-networking','--no-first-run'])
      try:
        for look in ['classic','glass']:
          c,p,errors=h['fresh'](b,size=(1100,720),lang='en',mode='max',count=2,extra={'theme':'dark','lookStyle':look})
          try:
            match(p,look,failed)
            dropped=real_entry_remount(p,look)
            assert dropped=={'theme':'light','dropped':True,'otherLook':'classic' if look=='glass' else 'glass','otherDropped':True,'closed':True,'one':1,'final':True,'anyOld':False}, dropped
            assert not errors,errors
            assert all(x['cmd'] in ('policyGet','status','log') for x in h['commands'](p)),h['commands'](p)
            print(look,'actual theme/appearance and Home remount cleaned three prior Stage objects',flush=True)
          finally:c.close()
      finally:b.close()
    for f in failed:print('DRIFT',json.dumps(f,ensure_ascii=False),flush=True)
    assert not failed,'Exact legacy timing drift: '+str(len(failed))+' discrepancies'
    print('PASS exact reference Stage geometry and timing, both appearances, no real native operation.')
if __name__=='__main__':main()
