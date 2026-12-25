// The adviser uses only local status and configuration. It never schedules a
// check, reads process history, or performs an action when listing suggestions.
import { t } from '../i18n.js';
import { svc } from '../api.js';
import { motion } from '../motion-lab.js';
import { currentPage, go, legalFooter } from '../main.js';
import { privacyRecommendations, planPrivacyRecommendation, revalidatePrivacyPlan, normalizeHistoryRetention, planHistoryRetention, revalidateHistoryRetention, historyRetentionActionApplied } from '../privacy-planner.js';
import { loadPolicy, on, refresh, setPref, store } from '../store.js';
import { dialog } from '../ui.js';

const tr=(key,values)=>t(`pc.${key}`,values);
function node(tag,cls='',value=''){const e=document.createElement(tag);e.className=cls;e.textContent=value;return e;}
function button(text,mark,handler){
  const b=node('button','btn',text);b.type='button';b.setAttribute('data-privacy-'+mark,'');
  b.addEventListener('click',handler);return b;
}
const age=()=>Number.isFinite(store.statusReceivedAt)?Math.max(0,Math.ceil(performance.now()-store.statusReceivedAt)):Number.MAX_SAFE_INTEGER;
const options=()=>({elapsedMs:age()});
const NAV=Object.freeze({
  openCheck:['check',{}],openSafety:['safety',{}],openConnections:['connections',{}],openSettings:['settings',{section:'privacy'}],
});
const decorate=(target,id)=>{try{motion.play(target,id,{scope:'privacy-center'});}catch{/* decorative */}};
const displayedRetention=r=>r.configuredDays===null?tr('retentionOptionOff'):tr('retentionOptionDays',{n:r.configuredDays});

export function mount(root){
  const page=node('div','page-inner privacy-center');page.setAttribute('data-privacy-center','');
  const head=node('header','page-head'),intro=node('div','');
  intro.append(node('h1','',tr('title')),node('p','',tr('lead')));
  let disposed=false,busy=false,modal=null,lastSignature='',retentionSignature='',retentionChoice=null,viewNonce=0;
  const alive=()=>!disposed&&currentPage()==='privacy'&&page.isConnected;
  const result=node('p','connection-meta');result.setAttribute('role','status');result.setAttribute('data-privacy-result','');
  const hdrRefresh=button(tr('refresh'),'refresh',async()=>{
    if(!alive()||busy)return;
    busy=true;draw();
    try{await refresh();await loadPolicy();if(alive())result.textContent=tr(store.offline||!store.policyFresh?'unavailable':'refreshed');}
    finally{busy=false;if(alive())draw();}
  });
  head.append(intro,hdrRefresh);
  const section=node('section','connection-card privacy-adviser');
  section.append(node('h2','',tr('adviser')),node('p','connection-meta',tr('adviserHint')));
  const list=node('ul','connection-list privacy-recommendations');list.setAttribute('data-privacy-recommendations','');
  section.append(list,result);
  const data=node('section','connection-card privacy-inventory');
  data.append(node('h2','',tr('inventory')),node('p','connection-meta',tr('inventoryHint')));
  const entries=node('ul','connection-list');
  const local=(id,target,params={})=>{
    const row=node('li','connection-profile');const copy=node('div','connection-copy');
    copy.append(node('strong','',tr('data.'+id)),node('p','connection-meta',tr('dataHint.'+id)));
    row.append(copy,button(tr('manage'),'manage-'+id,()=>go(target,params)));
    return row;
  };
  entries.append(local('checks','settings',{section:'connection'}),local('profiles','connections'),
    local('updates','about',{updates:true}),local('fonts','settings',{section:'appearance'}));
  const history=local('journal','history');
  const retention=node('section','connection-card');retention.setAttribute('data-history-retention','');
  const retentionState=node('p','connection-meta'),actions=node('div','connection-actions');
  const select=node('select','field'),custom=node('input','field');select.setAttribute('data-history-days','');
  select.setAttribute('aria-label',tr('retentionDays'));
  for(const [v,label] of [['off',tr('retentionOptionOff')],...([7,30,90].map(n=>[String(n),tr('retentionOptionDays',{n})])),['custom',tr('retentionCustom')]])
    select.add(new Option(label,v));
  custom.type='number';custom.min='7';custom.max='90';custom.step='1';
  custom.setAttribute('data-history-custom','');custom.setAttribute('aria-label',tr('retentionDays'));custom.hidden=true;
  const retentionResult=node('p','connection-meta');retentionResult.setAttribute('role','status');
  const reviewDays=button(tr('retentionReview'),'retention-review',()=>void reviewRetention());reviewDays.setAttribute('data-history-review','');
  actions.append(select,custom,reviewDays);
  retention.append(node('h2','',tr('retentionTitle')),node('p','connection-meta',tr('retentionHint')),retentionState,actions,retentionResult);
  const chosen=()=>select.value==='off'?null:select.value==='custom'?(custom.value===''?NaN:Number(custom.value)):Number(select.value);
  select.addEventListener('change',()=>{custom.hidden=select.value!=='custom';if(!custom.hidden&&!custom.value)custom.value='30';retentionChoice=chosen();drawRetention();});
  custom.addEventListener('input',()=>{retentionChoice=chosen();drawRetention();});
  entries.append(history);data.append(entries);
  page.append(head,section,retention,data,legalFooter());root.replaceChildren(page);decorate(section,'privacy-reveal');
  function draw(){
    if(!alive())return;
    hdrRefresh.disabled=busy;
    drawRetention();
    const recs=privacyRecommendations(store,options());
    const unavailable=store.offline||store.forbidden||!store.status||age()>5000||store.status?.dryRun!==false;
    const sig=JSON.stringify([recs,busy,unavailable]);
    if(sig===lastSignature)return;lastSignature=sig;
    const prior=list.contains(document.activeElement)?document.activeElement?.dataset.privacyReview:null;
    list.replaceChildren();
    for(const rec of recs){
      const row=node('li','connection-profile');row.dataset.privacySuggestion=rec.id;
      const copy=node('div','connection-copy');copy.append(node('strong','',tr('rec.'+rec.id)),node('p','connection-meta',tr('reason.'+rec.id)));
      row.append(copy);
      if(rec.canReview){
        const open=button(tr('review'),'review',()=>void review(rec.id));open.dataset.privacyReview=rec.id;open.disabled=busy;
        row.append(open);
      }
      list.append(row);
    }
    if(!recs.length)list.append(node('li','connection-meta',tr(unavailable?'unavailable':'noSuggestions')));
    if(prior&&!busy){const target=[...list.querySelectorAll('[data-privacy-review]')].find(x=>x.dataset.privacyReview===prior);
      (target||hdrRefresh).focus({preventScroll:true});}
  }
  function drawRetention(){
    if(!alive())return;
    const r=normalizeHistoryRetention(store.status?.historyRetention);
    const fresh=!store.offline&&!store.forbidden&&store.status?.dryRun===false&&age()<=5000;
    const state=fresh?r.state:'unavailable';
    retention.dataset.historyRetention=state;
    const canChoose=fresh&&['off','active','cleanupPending'].includes(state)&&!store.status?.busy&&!store.policyPending;
    retentionState.textContent=tr('retentionState.'+state,{n:r.days??r.configuredDays??0});
    const sig=JSON.stringify([store.pipe,r.revision,r.configuredDays,state]);
    if(sig!==retentionSignature){
      retentionSignature=sig;retentionChoice=r.configuredDays;
      select.value=retentionChoice===null?'off':[7,30,90].includes(retentionChoice)?String(retentionChoice):'custom';
      custom.hidden=select.value!=='custom';if(!custom.hidden)custom.value=String(retentionChoice);
    }
    select.disabled=custom.disabled=busy||!canChoose;
    reviewDays.disabled=busy||!canChoose||!planHistoryRetention(store,retentionChoice,options());
  }
  async function applyRetention(plan,request,existing,output){
    if(!existing()||!request||request.cmd!=='setHistoryRetention')return;
    // The local service performs the authoritative revision check when applying.
    // Do not retry on uncertain delivery; mandate a separate fresh review.
    let confirmed='unknown';
    try{const response=await svc(request);
      if(existing()&&response?.pipe===store.pipe)confirmed=historyRetentionActionApplied(plan,response.data);
    }catch{/* stale or failed IPC: reload but never infer success from later state */}
    if(!existing())return;
    await refresh();if(!existing())return;
    const observed=historyRetentionActionApplied(plan,store.status?.historyRetention);
    const current=!store.offline&&!store.forbidden&&age()<=5000;
    output.textContent=tr(confirmed==='applied'&&current&&observed==='applied'?'retentionApplied':
      ['applied','pending'].includes(confirmed)&&current&&observed==='pending'?'retentionPending':'uncertain');
  }
  async function reviewRetention(){
    if(!alive()||busy)return;
    const plan=planHistoryRetention(store,retentionChoice,options());if(!plan)return;
    busy=true;const nonce=++viewNonce;draw();
    const existing=()=>alive()&&viewNonce===nonce;
    const body=node('div','connection-review');modal=body;body.setAttribute('data-history-retention-plan','');
    body.append(node('p','connection-meta',tr('retentionBeforeAfter',{before:displayedRetention({configuredDays:plan.beforeDays}),after:displayedRetention({configuredDays:plan.days})})),
      node('p','connection-meta',tr(plan.days===null?'retentionDisableHint':'retentionDiscardWarning')));
    try{
      const answer=await dialog({title:tr('retentionReview'),body,actions:[
        {label:tr('cancel'),value:false,initialFocus:true},{label:tr('approve'),value:true,kind:'solid'}]});
      if(!existing()||answer!==true)return;
      await refresh();if(!existing())return;
      const req=revalidateHistoryRetention(plan,store,options());
      if(!req){retentionResult.textContent=tr('stale');return;}
      await applyRetention(plan,req,existing,retentionResult);
    }catch{if(existing())retentionResult.textContent=tr('uncertain');}
    finally{modal=null;busy=false;if(existing()){draw();(reviewDays.disabled?select:reviewDays).focus({preventScroll:true});}}
  }
  async function review(id){
    if(!alive()||busy)return;
    const plan=planPrivacyRecommendation(store,id,options());
    if(!plan){result.textContent=tr('stale');draw();return;}
    busy=true;const nonce=++viewNonce;draw();
    const body=node('div','connection-review privacy-plan');modal=body;body.dataset.privacyPlan=id;
    body.append(node('h3','',tr('rec.'+id)),node('p','connection-meta',tr('reason.'+id)),
      node('h4','',tr('evidence')),node('p','connection-meta',tr('source.'+plan.evidence.source)),
      node('h4','',tr('plan')),node('p','connection-meta',tr('action.'+plan.action)),
      node('p','connection-meta',tr('risk.'+plan.risk)));
    const existing=()=>alive()&&viewNonce===nonce;
    try{
      const showing=dialog({title:tr('reviewTitle'),body,wide:true,actions:[
        {label:tr('cancel'),value:false,initialFocus:true},{label:tr('approve'),value:true,kind:'solid'}]});
      decorate(body,'plan-review');const answer=await showing;
      if(!existing()||answer!==true)return;
      // Refresh only already-local cached state, never request network tests.
      await refresh();await loadPolicy();if(!existing())return;
      const checked=revalidatePrivacyPlan(plan,store,options());
      if(!checked){result.textContent=tr('stale');return;}
      if(Object.hasOwn(NAV,checked.action)){
        const [target,params]=NAV[checked.action];go(target,params);return;
      }
      if(checked.action==='enableAlerts'&&checked.patch?.notify===true&&store.prefs.notify===false){
        setPref('notify',true);result.textContent=tr('alertsEnabled');return;
      }
      if(checked.action==='setHistoryRetention'&&checked.retentionPlan&&checked.request){
        await applyRetention(checked.retentionPlan,checked.request,existing,result);return;
      }
      result.textContent=tr('stale');
    }catch{if(existing())result.textContent=tr('uncertain');}
    finally{modal=null;busy=false;if(existing()){
      draw();const b=[...list.querySelectorAll('[data-privacy-review]')].find(x=>x.dataset.privacyReview===id);
      (b||hdrRefresh).focus({preventScroll:true});}}
  }
  const off=on(event=>{if(['status','policy','prefs'].includes(event))draw();});
  const timer=setInterval(draw,1000);draw();
  return ()=>{disposed=true;viewNonce++;off();clearInterval(timer);modal?.closest('.backdrop')?.close?.(null);};
}
