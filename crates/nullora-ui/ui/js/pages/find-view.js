import {catalogue,label,rankFind} from '../settings-finder.js';
import {dialog,el,esc} from '../ui.js';
import {icon} from '../icons.js';
import {t} from '../i18n.js';

// Reuse the same focus trap as the rest of the app: Escape returns to the sender
// without rebuilding its page or discarding an open draft.
export async function openFinder(navigate){
 if(document.querySelector('.backdrop,.onboarding,[aria-modal="true"]'))return;
 const content=el('<div class="app-find"></div>');
 const search=el('<label class="search app-find-field">'+icon('search')+'<input type="search" maxlength="160"></label>');
 const input=search.querySelector('input');input.placeholder=label('search');input.setAttribute('aria-label',label('search'));
 const results=el('<div class="set-find-results"></div>'), live=el('<div class="find-count" role="status" aria-live="polite"></div>');
 content.append(search,live,results);
 const entries=catalogue(),choose=e=>content.closest('.backdrop')?.close(e);
 const paint=()=>{
  const q=input.value.trim(); const matches=q?rankFind(entries,q):entries.filter(e=>['gallery','dock-edge','emphasis','page:bubbles','page:connections'].includes(e.id));
  live.textContent=q?label('result')+': '+matches.length:'';
  const rows=matches.map(entry=>resultButton(entry,()=>choose(entry)));
  if(q)rows.push(resultButton({id:'all-settings',title:label('allSettings'),group:t('nav.settings')},()=>choose({query:q})));
  results.replaceChildren(...rows);
 };
 input.addEventListener('input',paint);bindResultKeys(input,results);paint();
 const picked=await dialog({title:label('find'),body:content,actions:[{label:label('done'),value:null}]});
 if(picked)navigate(picked);
}
export function bindResultKeys(input,list){
 input.addEventListener('keydown',e=>{
   if(e.isComposing||e.ctrlKey||e.altKey||e.metaKey)return;
   const b=list.querySelector('[data-find-result]');if(!b)return;
   if(e.key==='ArrowDown'){e.preventDefault();b.focus();}
   else if(e.key==='Enter'&&input.value.trim()){e.preventDefault();b.click();}
 });
 list.addEventListener('keydown',e=>{
   if(e.isComposing||e.ctrlKey||e.altKey||e.metaKey||!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
   const bs=[...list.querySelectorAll('[data-find-result]')],i=bs.indexOf(document.activeElement);
   if(i<0)return;e.preventDefault();const j=e.key==='Home'?0:e.key==='End'?bs.length-1:e.key==='ArrowUp'?i-1:Math.min(i+1,bs.length-1);
   (bs[j]||input).focus();
 });
}
export function resultButton(entry,select){
 const b=el('<button type="button" class="find-hit" data-find-result="'+esc(entry.id)+'"><span class="find-hit-main"></span><span class="find-hit-where"></span></button>');
 b.querySelector('.find-hit-main').textContent=entry.title;
 b.querySelector('.find-hit-where').textContent=entry.group;
 b.addEventListener('click',select);return b;
}
