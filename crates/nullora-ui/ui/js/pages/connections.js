import { connectionCatalog, inspectConnectionProfile, previewConnectionImport, commitConnectionImport, cancelConnectionImport,
  removeConnectionProfile, renameConnectionProfile } from '../api.js';
import { connectionCenter, normalizeConnectionCatalog, normalizeConnectionImport, planCatalogAction,
  revalidateCatalogAction, catalogActionApplied } from '../connection-center-model.js';
import { t } from '../i18n.js';
import { motion } from '../motion-lab.js';
const decorate=(target,id)=>{try{motion.play(target,id,{scope:'connection-center'});}catch{/* decorative */}};
import { go, legalFooter } from '../main.js';
import { on, refresh, store } from '../store.js';
import { dialog, toast } from '../ui.js';

const tr=(key,values)=>t(`conn.${key}`,values);
const node=(tag,cls='',text='')=>{
  const n=document.createElement(tag);if(cls)n.className=cls;if(text!=='')n.textContent=text;return n;
};
const button=(key,mark,action)=>{
  const b=node('button','btn',tr(key));b.type='button';b.setAttribute('data-connection-'+mark,'');
  if(action)b.addEventListener('click',action);return b;
};
const elapsed=()=>Number.isFinite(store.statusReceivedAt)?Math.max(0,Math.ceil(performance.now()-store.statusReceivedAt)):Number.MAX_SAFE_INTEGER;
const cleanupToken=raw=>typeof raw?.draftId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(raw.draftId)?raw.draftId:null;
async function cancelDraft(id){if(id)try{await cancelConnectionImport(id);}catch{/* Native expiry owns final cleanup. */}}
const commands=Object.freeze({commit:commitConnectionImport,remove:removeConnectionProfile,rename:renameConnectionProfile});
const CHUNK=20;

// The catalog carries sanitized metadata only. Never read or echo clipboard
// data here (nor parse native error messages or route URLs in the WebView).
function profileCopy(p){
  const copy=node('div','connection-copy');
  copy.append(node('strong','',p.name),
    node('p','connection-meta',[tr('kind.'+p.kind),p.security?tr('security.'+p.security):null,
      p.transport?tr('transport.'+p.transport):null].filter(Boolean).join(' · ')),
    node('p','connection-meta',tr(p.kind==='subscription'?'subscriptionStored':'storedOnly')));
  return copy;
}

export function mount(root){
  const page=node('div','page-inner connection-center');page.setAttribute('data-connection-center','');
  const header=node('header','page-head'),head=node('div');
  head.append(node('h1','',tr('title')),node('p','',tr('lead')));header.append(head);
  const refreshButton=button('refresh','refresh',()=>void refreshAll());header.append(refreshButton);
  const grid=node('div','connection-grid');
  const external=node('section','connection-card');external.setAttribute('data-connection-external','');
  const externalState=node('strong','connection-state'),externalInfo=node('p','connection-meta');
  const externalList=node('ul','connection-list');
  external.append(node('h2','',tr('external')),externalState,node('p','connection-meta',tr('externalHint')),externalInfo,externalList);
  externalState.setAttribute('role','status');
  const guard=node('section','connection-card'),guardState=node('strong','connection-state');
  guard.setAttribute('data-connection-guard','');
  const guardRule=node('p','connection-meta'),guardRoute=node('p','connection-meta');
  guard.append(node('h2','',tr('guard')),guardState,node('p','connection-meta',tr('guardHint')),guardRule,guardRoute,
    button('check','check',()=>go('check')));
  grid.append(external,guard);
  const section=node('section','connection-card connection-catalog');section.setAttribute('data-connection-catalog','');
  const catalogState=node('strong','connection-state'),importButton=button('import','import',()=>void importFlow());
  const actionRow=node('div','connection-actions');actionRow.append(importButton);
  const resultLine=node('p','connection-meta');resultLine.setAttribute('role','status');resultLine.setAttribute('data-connection-result','');
  const list=node('ul','connection-list'),more=button('more','more',()=>{limit+=CHUNK;drawCatalog();});
  section.append(node('h2','',tr('catalog')),node('p','connection-meta',tr('catalogLead')),
    node('p','connection-meta',tr('managedUnavailable')),catalogState,actionRow,node('p','connection-meta',tr('importHint')),
    resultLine,list,more);
  catalogState.setAttribute('role','status');
  const experiment=node('section','connection-card');
  experiment.append(node('h2','',tr('experimentalTitle')),node('p','connection-meta',tr('experimentalUnavailable')));
  page.append(header,grid,section,experiment,legalFooter());
  root.replaceChildren(page);decorate(grid,'connection-reveal');
  let disposed=false,busy=false,loading=true,limit=CHUNK,job=0,catalog=normalizeConnectionCatalog(null),modal=null;
  let externalSignature='';
  const active=()=>!disposed&&root.dataset.page==='connections';
  const notice=key=>{if(active())resultLine.textContent=tr(key);};
  const rememberFocus=()=>{
    const activeElement=document.activeElement;
    if(activeElement?.matches('[data-connection-import]'))return {kind:'import'};
    const row=activeElement?.closest('[data-connection-profile]');
    if(!row)return null;
    return {kind:activeElement.matches('[data-connection-remove]')?'remove':activeElement.matches('[data-connection-inspect]')?'inspect':'rename',key:row.dataset.connectionProfile};
  };
  function restoreFocus(ref){
    if(!ref||!active())return;
    if(ref.kind==='import'){importButton.focus({preventScroll:true});return;}
    const r=[...list.children].find(r=>r.dataset.connectionProfile===ref.key);
    const target=r?.querySelector('[data-connection-'+ref.kind+']')||importButton;
    if(!target.disabled)target.focus({preventScroll:true});
  }
  function drawExternal(){
    if(!active())return;
    const model=connectionCenter(store,catalog,{elapsedMs:elapsed()});
    const {external:e,guard:g}=model;
    external.dataset.connectionExternal=e.state;guard.dataset.connectionGuard=g.state;
    const state=tr('externalState.'+e.state);
    if(externalState.textContent!==state)externalState.textContent=state;
    const count=Number.isSafeInteger(e.candidateCount)?tr('candidateCount',{n:e.candidateCount}):'';
    externalInfo.textContent=[count,e.truncated?tr('truncated'):''].filter(Boolean).join(' ');
    const signature=JSON.stringify(e.candidates);
    if(externalSignature!==signature){
      externalSignature=signature;
      externalList.replaceChildren(...e.candidates.map(c=>{
        const item=node('li','connection-profile');
        item.append(node('strong','',c.name),node('p','connection-meta',
          [tr('candidateKind.'+c.kind),c.selected?tr('externalSelected'):''].filter(Boolean).join(' · ')));
        return item;
      }));
    }
    externalList.hidden=!e.candidates.length;
    guardState.textContent=tr('guardState.'+g.state);
    guardRule.textContent=tr('ruleEvidence')+': '+tr('rule.'+g.rule);
    guardRoute.textContent=tr('routeEvidence')+': '+tr('route.'+g.check);
  }
  function drawCatalog(){
    if(!active())return;
    section.dataset.connectionCatalog=loading?'loading':catalog.state;
    catalogState.textContent=loading?tr('loading'):tr('catalogState.'+catalog.state);
    importButton.disabled=busy||loading||catalog.state!=='ready'||catalog.capabilities.clipboardImport!==true;
    refreshButton.disabled=busy||loading;
    const focus=rememberFocus();
    list.replaceChildren();
    for(const entry of catalog.profiles.slice(0,limit)){
      const row=node('li','connection-profile');row.dataset.connectionProfile=entry.id;
      const actions=node('div','connection-actions');
      const rename=button('rename','rename',()=>void changeFlow('rename',entry));
      const remove=button('remove','remove',()=>void changeFlow('remove',entry));
      rename.disabled=remove.disabled=busy||loading;
      if(entry.kind==='vless'&&entry.transport==='tcp'){
        const inspect=button('inspect','inspect',()=>void inspectFlow(entry));
        inspect.disabled=busy||loading;actions.append(inspect);
      }
      actions.append(rename,remove);row.append(profileCopy(entry),actions);list.append(row);
    }
    if(!loading&&catalog.state==='ready'&&!catalog.profiles.length)list.append(node('li','connection-meta',tr('empty')));
    more.hidden=limit>=catalog.profiles.length;
    restoreFocus(focus);
  }
  async function inspectFlow(entry){
    if(!active()||busy||loading||catalog.state!=='ready')return;
    const {session,revision}=catalog;
    busy=true;resultLine.textContent='';drawCatalog();
    try{
      // No engine, settings writes or network. The native response is a closed
      // status, never a URI, executable path, exception or generated config.
      const reply=await inspectConnectionProfile({id:entry.id,session,revision});
      const now=await queryCatalog();
      if(!active())return;
      catalog=now;
      if(now.state!=='ready'||now.revision!==revision||now.session!==session||
         !now.profiles.some(p=>p.id===entry.id&&p.kind===entry.kind&&p.transport===entry.transport)){notice('changed');return;}
      notice(reply==='prepared'?'inspectPrepared':reply==='unsupported'?'inspectUnsupported':'inspectUnknown');
    }catch{if(active())notice('inspectUnknown');}
    finally{
      busy=false;
      if(active()){
        const ref=document.activeElement;
        const returnFocus=ref===document.body||ref?.matches('[data-connection-inspect]')&&ref.closest('[data-connection-profile]')?.dataset.connectionProfile===entry.id;
        drawCatalog();if(returnFocus)restoreFocus({kind:'inspect',key:entry.id});
      }
    }
  }
  async function queryCatalog(){
    try{return normalizeConnectionCatalog(await connectionCatalog());}
    catch{return normalizeConnectionCatalog(null);}
  }
  async function refreshAll(initial=false){
    if(!active()||busy||(!initial&&loading))return;
    loading=true;const ticket=++job;drawCatalog();
    const [next]=await Promise.all([queryCatalog(),initial?Promise.resolve():refresh().catch(()=>{})]);
    if(!active()||ticket!==job)return;
    catalog=next;loading=false;drawCatalog();drawExternal();
  }
  function runDialog(opts,body){
    modal=body;
    const shown=dialog({...opts,body,wide:true});if(body.hasAttribute('data-connection-draft'))decorate(body,'catalog-import');
    return shown.finally(()=>{if(modal===body)modal=null;});
  }
  async function execute(plan){
    if(!active()||!plan)return;
    const current=await queryCatalog();
    if(!active())return;
    catalog=current;
    const checked=revalidateCatalogAction(plan,current);
    if(!checked||!Object.hasOwn(commands,checked.action)){notice('changed');return;}
    // One explicitly reviewed invocation. On lost or malformed reply, do
    // not retry, and do not infer success from an unrelated catalog change.
    try{
      const answer=normalizeConnectionCatalog(await commands[checked.action](checked.args));
      if(!active())return;
      catalog=answer;
      if(catalogActionApplied(plan,answer)){notice(checked.action==='commit'?'saved':checked.action==='rename'?'renamed':'removed');decorate(resultLine,checked.action==='commit'?'catalog-save':checked.action==='rename'?'catalog-rename':'catalog-remove');}
      else {notice('uncertain');catalog=await queryCatalog();}
    }catch(error){
      if(!active())return;
      notice(String(error?.message??error)==='connections:stale-review'?'changed':'uncertain');
      catalog=await queryCatalog();
    }
  }
  async function importFlow(){
    if(!active()||busy||loading||catalog.state!=='ready')return;
    busy=true;notice('importing');drawCatalog();let draftToken=null;
    try{
      const baseline=catalog;
      let raw;
      try{raw=await previewConnectionImport();draftToken=cleanupToken(raw);}
      catch{notice('invalidInput');return;}
      if(!active())return;
      const draft=normalizeConnectionImport(raw,baseline);
      if(!draft){notice('invalidInput');return;}
      const plan=planCatalogAction(baseline,{kind:'commit',draft});
      if(!plan){notice('changed');return;}
      const review=node('div','connection-review');review.setAttribute('data-connection-draft','');review.setAttribute('data-connection-review','');
      review.append(node('p','connection-meta',tr('importReviewHint')));
      if(draft.skipped)review.append(node('p','connection-meta',tr('skipped',{n:draft.skipped})));
      const items=node('ul','connection-list');
      items.append(...draft.profiles.map(entry=>{const li=node('li','connection-profile');li.append(profileCopy(entry));return li;}));
      review.append(items);
      const accepted=await runDialog({title:tr('importReview'),actions:[
        {label:tr('cancel'),value:false,initialFocus:true},{label:tr('importConfirm'),value:true,kind:'solid'}]},review);
      if(accepted!==true||!active()){notice('cancelled');return;}
      await execute(plan);
    }finally{
      await cancelDraft(draftToken);busy=false;
      if(active()){drawCatalog();restoreFocus({kind:'import'});}
    }
  }
  async function changeFlow(kind,entry){
    if(!active()||busy||loading||catalog.state!=='ready')return;
    busy=true;resultLine.textContent='';drawCatalog();
    try{
      const baseline=catalog,review=node('div','connection-review');
      review.setAttribute('data-connection-review',kind);
      review.append(profileCopy(entry),node('p','connection-meta',tr(kind+'Hint')));
      let nameInput=null,plan=null;
      if(kind==='rename'){
        const label=node('label','connection-input',tr('name'));
        nameInput=node('input','field');nameInput.type='text';nameInput.maxLength=80;nameInput.value=entry.name;
        nameInput.setAttribute('data-connection-name','');label.append(nameInput);review.append(label);
      }
      const makePlan=()=>planCatalogAction(baseline,kind==='remove'?{kind,id:entry.id}:{kind,id:entry.id,name:nameInput.value.trim()});
      const ok=await runDialog({title:tr(kind+'Review'),actions:[
        {label:tr('cancel'),value:false,initialFocus:true},
        {label:tr(kind),value:true,kind:kind==='remove'?'danger':'solid',
          enabled:()=>!!makePlan(),validate:()=>!!(plan=makePlan())}]},review);
      if(ok===true&&active())await execute(plan);
    }finally{busy=false;if(active()){drawCatalog();restoreFocus({kind,key:entry.id});}}
  }
  drawExternal();drawCatalog();void refreshAll(true);
  const off=on(event=>{if(event==='status'||event==='policy')drawExternal();});
  const ticker=setInterval(drawExternal,1000);
  return ()=>{
    disposed=true;job++;off();clearInterval(ticker);
    modal?.closest('.backdrop')?.close?.(null);
  };
}
