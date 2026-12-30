// A finite presentation of the real window, separate from Motion Studio.
// The shell, status, input and every service operation are mounted immediately.
// No transition promise participates in startup, shutdown or evidence handling.
export const ENTRY_MS = 760;
export const CINEMATIC_ENTRY_MS = 1080;
export const RESTORE_MS = 420;
export const CAPTION_EXIT_MS = 270;
export const CINEMATIC_EXIT_MS = 390;

const nonnegative=x=>Number.isFinite(x)&&x>=0;

// This predicate gates optional *UI time*, never a protection/readiness claim.
// Explicit, recent SETUP with no installed filters may have configured (but
// inactive) bubbles and no VPN. It is ordinary UI, not a lost active connection.
export function ordinaryDeparture(snapshot, verdictId, now, freshCheckS) {
  const s=snapshot?.status, p=snapshot?.policy, stamp=snapshot?.statusReceivedAt;
  if(!s||!p||snapshot.offline||snapshot.forbidden||snapshot.policyPending||
     snapshot.policyFresh!==true||s.busy||s.lastFailure||s.canary?.leaked||
     !nonnegative(stamp)||!nonnegative(now-stamp)||now-stamp>3000||
     !['whole','bubble'].includes(s.mode)||s.mode!==p.mode||!Array.isArray(p.bubbles))return false;
  if(['active','compat'].includes(verdictId)) {
    const age=s.lastCheck?.agoS;
    return s.state==='OK'&&s.dryRun===false&&s.checksEnabled===true&&s.lastCheck?.ok===true&&
      s.lastCheck?.viaTunnel===true&&nonnegative(age)&&age+(now-stamp)/1000<=freshCheckS;
  }
  // No decoration for an unknown, failing, busy, expired or active loss.
  if(s.dryRun!==false||s.rules?.set!=='off'||s.rules?.filters!==0)return false;
  if(s.state==='SETUP')return ['setup','released'].includes(verdictId);
  if(s.state==='PAUSED')return verdictId==='paused';
  if(s.state==='OFF')return s.mode==='bubble'&&verdictId==='down'&&p.bubbles.every(b=>b&&b.enabled===false);
  return s.state==='DOWN'&&s.mode==='bubble'&&verdictId==='down'&&p.bubbles.every(b=>b&&b.enabled===false);
}

export function createWindowSurface(doc, {canMove=()=>true,cinematic=()=>false,isShown=null}={}) {
  const win=doc.defaultView,root=doc.documentElement,veil=doc.getElementById('window-veil');
  if(!veil)return {mount(){},cancel(){},sync(){},present(){},drawExit(){return null;}};
  const skin=veil.querySelector('.window-skin'),
    rim=veil.querySelector('.window-rim'),mark=veil.querySelector('.window-lockup'),
    line=veil.querySelector('.window-motion-line');
  const works=()=>typeof veil.animate==='function'&&canMove()&&!doc.hidden&&
    win.getComputedStyle(veil).getPropertyValue('--wl-lifecycle-assets').trim()==='1';
  let seq=0, live=[], timeout=0, raf1=0, raf2=0, mounted=false, opening=false,
    bootAwaiting=false, coldAfterTimeout=false, waitingView=0, lastRestore=-Infinity;
  function stopFrames(){
    if(raf1)win.cancelAnimationFrame(raf1);if(raf2)win.cancelAnimationFrame(raf2);
    raf1=raf2=0;
    win.clearTimeout(timeout);win.clearTimeout(waitingView);waitingView=timeout=0;
    for(const animation of live){try{animation.cancel();}catch{}}
    live=[];seq++;
  }
  function cancel(){
    if(!mounted)return;
    stopFrames();opening=false;bootAwaiting=false;coldAfterTimeout=false;
    veil.hidden=true;veil.dataset.phase='idle';
    veil.setAttribute('aria-hidden','true');
  }
  function step(el,frames,duration,easing='cubic-bezier(.19,.78,.27,1)') {
    if(!el?.animate)return;
    const effect=el.animate(frames,{duration,easing,fill:'both'});
    live.push(effect);effect.finished.catch(()=>{});
  }
  function place(){
    const home=doc.querySelector('#page[data-page=home] .glass-visual,#page[data-page=home] .hero-visual');
    const box=home?.getBoundingClientRect();
    const set=(k,x)=>veil.style.setProperty('--wl-'+k,Math.round(x||0)+'px');
    set('left',box?.left);set('top',box?.top);set('width',box?.width);set('height',box?.height);
  }
  function arrive(kind) {
    if(!mounted)return;
    stopFrames();opening=false;bootAwaiting=false;
    if(!works()){cancel();return;}
    place();veil.dataset.phase=kind;veil.hidden=false;veil.setAttribute('aria-hidden','true');
    const rich=cinematic(), ms=kind==='restore'?(rich?600:RESTORE_MS):(rich?CINEMATIC_ENTRY_MS:ENTRY_MS);
    const which=seq;opening=true;
    try {
      // The silver horizon pulls apart; a narrow optical sweep crosses the
      // window while the emblem's two cut corners settle around the actual
      // hero slot. No writing/target is scaled, moved, blurred or held inert.
      step(skin,[{opacity:kind==='restore'?.16:.24},{opacity:.05,offset:.38},{opacity:0}],ms*.67);
      step(rim,[{transform:'scale(.91,.72)',opacity:.77},{transform:'scale(.985,.96)',opacity:.50,offset:.43},
        {transform:'scale(1.085,1.14)',opacity:0}],ms);
      step(line,[{transform:'translateX(-62%)',opacity:0},{opacity:.85,offset:.22},
        {opacity:.73,offset:.58},{transform:'translateX(70%)',opacity:0}],ms*(rich?1:.86),'cubic-bezier(.28,.52,.4,1)');
      step(mark,[{transform:'scale(.66)',opacity:0},{transform:'scale(.88)',opacity:.9,offset:.27},
        {transform:'scale(1)',opacity:.52,offset:.68},{transform:'scale(1.12)',opacity:0}],ms);
      timeout=win.setTimeout(()=>{if(seq===which)cancel();},ms+16);
    } catch { cancel(); }
  }
  function firstPaint(){
    if(!bootAwaiting)return;
    bootAwaiting=false;
    win.clearTimeout(waitingView);waitingView=0;
    if(!works()){cancel();return;}
    const which=seq;
    // Leave the *real* boot mark visible for a composited frame, even with a
    // warm module cache. Never wait on an unfocused/hidden RAF indefinitely.
    const start=()=>{if(seq===which)arrive('enter');};
    raf1=win.requestAnimationFrame(()=>{raf1=0;raf2=win.requestAnimationFrame(()=>{raf2=0;start();});});
    timeout=win.setTimeout(start,86);
  }
  function mount(){
    if(mounted)return;
    mounted=true;bootAwaiting=true;
    doc.dispatchEvent(new CustomEvent('nullora:shell-mounted'));
    const native=typeof isShown==='function';
    // An early native "cold" notification means HWND show was requested,
    // not that WebView2's visibility/tier sampler has caught up yet.
    if(!native){firstPaint();return;}
    // A restore / WebView visibility event may arrive before or after mount.
    // Confirm the actual native window when available. Never show it from JS.
    const which=seq;
    const check=()=>Promise.resolve().then(isShown).then(visible=>{
      if(seq!==which||!bootAwaiting)return;
      if(visible===true)firstPaint();
    }).catch(()=>{});
    void check();
    waitingView=win.setTimeout(()=>{
      if(!bootAwaiting||seq!==which)return;
      // No host reply/hidden autostart: remove the cover. Eventual native
      // restore has its own entrance; a missing listener can never trap UI.
      if(!doc.hidden&&works()&&root.dataset.windowPresentation!=='hidden')firstPaint();
      else {cancel();coldAfterTimeout=root.dataset.windowPresentation!=='hidden';}
    },220);
  }
  function present(kind) {
    if(!mounted||!['cold','restore','visible'].includes(kind))return;
    if(bootAwaiting){firstPaint();return;}
    if(kind==='cold'){
      if(coldAfterTimeout&&works()){coldAfterTimeout=false;arrive('enter');}
      return;
    }
    if(opening&&veil.dataset.phase==='enter')return;
    const now=win.performance.now();
    if(now-lastRestore<220)return;
    lastRestore=now;arrive('restore');
  }
  function drawExit(ms,kind) {
    if(!mounted||!works())return null;
    cancel();
    const phase=kind==='hide'?'hide':'exit';
    const which=seq;veil.hidden=false;veil.dataset.phase=phase;veil.setAttribute('aria-hidden','true');
    try {
      // A real whole-window closing gesture. Track-to-tray sweeps down; quitting
      // closes inward. keep the command independent of WAAPI completion.
      // Draw the sheet before revealing its engraving. Two readable faces
      // (the live hero and the branded end-mark) must never straddle a label.
      step(skin,[{opacity:0},{opacity:.16,offset:.22},{opacity:.84,offset:.55},
        {opacity:1,offset:.76},{opacity:1}],ms,'linear');
      step(rim,[{opacity:.08,transform:'scale(1.035,1.04)'},{opacity:.67,offset:.46},
        {opacity:.65,transform:phase==='hide'?'translate(0,17%) scale(.72,.48)':'scale(.73,.60)'}],ms);
      const finish=phase==='hide'?'translateY(clamp(18px,7vh,64px)) scale(.66)':'scale(.88)';
      step(mark,[{opacity:0,transform:'scale(1.04)'},{opacity:0,transform:'scale(1.04)',offset:.52},
        {opacity:.84,offset:.81},{opacity:.97,transform:finish}],ms,'linear');
    }catch{cancel();return null;}
    return ()=>{if(seq===which)cancel();};
  }
  function sync(){if(opening&&!works())cancel();}
  return {mount,present,cancel,sync,drawExit};
}
