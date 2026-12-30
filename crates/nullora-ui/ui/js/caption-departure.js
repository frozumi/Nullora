// Exclusive to the explicit caption Close button. Never installed on an OS
// close/shutdown event, minimize, emergency, or a service/policy command.
// A second activation skips the visual. A newer user action can supersede it.
export const CAPTION_EXIT_MS=110;
export function createCaptionDeparture({eligible,draw,clock=globalThis,now=()=>performance.now()}){
  let pending=null,skipUntil=-Infinity;
  function cancel(){
    const item=pending;if(!item)return null;
    pending=null;clock.clearTimeout(item.deadline);
    try{item.cleanup?.();}catch{/* optional decoration */}return item;
  }
  function finish(){
    const item=cancel();if(!item)return;
    // Coalesce pointerdown/keyup/click repeat even if the first dispatch
    // happens on the timer boundary. No user-action task is queued after it.
    skipUntil=now()+180;item.dispatch();
  }
  function allowed(){try{return eligible()===true;}catch{return false;}}
  function request(dispatch){
    if(pending){finish();return;}
    if(now()<skipUntil)return;
    if(!allowed()){dispatch();return;}
    const item={dispatch,deadline:0,cleanup:null};
    pending=item;
    try{
      // Install the bounded fallback FIRST. Never await a WAAPI promise.
      item.deadline=clock.setTimeout(finish,CAPTION_EXIT_MS);
      item.cleanup=draw(CAPTION_EXIT_MS);
      if(typeof item.cleanup!=='function')finish();
    }catch{finish();}
  }
  return {request,finish,cancel,sync(){if(pending&&!allowed())finish();},get waiting(){return !!pending;}};
}
export function drawCaptionDeparture(doc,duration){
  const node=doc.createElement('div');node.className='caption-departure';
  node.setAttribute('aria-hidden','true');doc.body.append(node);
  try{
    if(typeof node.animate!=='function'){node.remove();return null;}
    const anim=node.animate([
      {opacity:.12,transform:'scale(1)'},{offset:.58,opacity:.92,transform:'scale(.987,.976)'},
      {opacity:.24,transform:'scale(.976,.958)'}
    ],{duration,fill:'none',easing:'cubic-bezier(.22,.62,.4,1)'});
    anim.finished.catch(()=>{});
    return ()=>{try{anim.cancel();}finally{node.remove();}};
  }catch{node.remove();return null;}
}
