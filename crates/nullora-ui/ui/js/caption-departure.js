// Only a deliberate caption Close/Hide command may reserve a short visual
// interval. Never used for OS close, emergency, policy, tray Quit or shutdown.
import {CAPTION_EXIT_MS,CINEMATIC_EXIT_MS} from './window-lifecycle.js';
export {CAPTION_EXIT_MS,CINEMATIC_EXIT_MS};

export function createCaptionDeparture({eligible,draw,duration=()=>CAPTION_EXIT_MS,clock=globalThis,
  now=()=>performance.now()}) {
  let pending=null,held=null,skipUntil=-Infinity;
  function releaseHeld(){
    const old=held;if(!old)return;
    held=null;clock.clearTimeout(old.fallback);
    try{old.cleanup?.();}catch{}
  }
  function take(){
    const item=pending;if(!item)return null;
    pending=null;clock.clearTimeout(item.deadline);return item;
  }
  function cancel(){
    const item=take();releaseHeld();
    try{item?.cleanup?.();}catch{}
  }
  function finish(immediate=false){
    const item=take();if(!item)return;
    skipUntil=now()+180;
    if(immediate){try{item.cleanup?.();}catch{}item.cleanup=null;}
    let result;
    try {result=item.dispatch();} catch {try{item.cleanup?.();}catch{}return;}
    // Keep the final frame until the real hide IPC completed, not until the
    // JS timer fired (which would flash Home again before the HWND hides).
    if(!item.cleanup){if(result&&typeof result.then==='function')Promise.resolve(result).catch(()=>{});return;}
    if(!result||typeof result.then!=='function'){try{item.cleanup();}catch{}return;}
    const h={cleanup:item.cleanup,fallback:0};held=h;
    const done=()=>{if(held===h)releaseHeld();};
    h.fallback=clock.setTimeout(done,400);
    // A fulfilled invoke can mean only that the native operation was queued.
    // The HWND may still be on screen. Hold through actual visibility/restore
    // (or the short recovery timeout); don't reveal Home at the ACK boundary.
    Promise.resolve(result).catch(done);
  }
  function immediateDispatch(dispatch){
    try {const value=dispatch();if(value&&typeof value.then==='function')Promise.resolve(value).catch(()=>{});}catch{}
  }
  function allowed(){try{return eligible()===true;}catch{return false;}}
  function request(dispatch,kind='exit'){
    if(pending){finish(true);return;}
    // A long native queue can outlive the click debounce. A second caption
    // gesture must not send a second Quit while the first is still in flight;
    // a real restore, failure or short recovery watchdog releases this latch.
    if(held||now()<skipUntil)return;
    if(!allowed()){skipUntil=now()+180;immediateDispatch(dispatch);return;}
    let ms=CAPTION_EXIT_MS;
    try{if(duration()===CINEMATIC_EXIT_MS)ms=CINEMATIC_EXIT_MS;}catch{}
    const item={dispatch,deadline:0,cleanup:null};
    pending=item;
    try {
      item.deadline=clock.setTimeout(()=>finish(),ms);
      item.cleanup=draw(ms,kind);
      if(typeof item.cleanup!=='function')finish(true);
    } catch {finish(true);}
  }
  return {request,finish:()=>finish(true),cancel,sync(){if((pending||held)&&!allowed()){if(pending)finish(true);else releaseHeld();}},
    get waiting(){return !!pending;},get holding(){return !!held;}};
}
