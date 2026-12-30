// Read-only destinations. Selection never applies a policy, runs a check or toggles a preference.
import { __dictionaries, getLang, t } from './i18n.js';
export const emphasisMode = p => ['standard','strong'].includes(p?.textEmphasis) ? p.textEmphasis : p?.lookStyle==='classic'?'standard':'strong';
const lex = {
  quick:['Quick access','Быстрый доступ'], quickDock:['Panel','Панель'], quickMotion:['Motion','Движение'],quickText:['Text','Текст'],
  find:['Find in Nullora','Найти в Nullora'], search:['Find a setting or page','Найти настройку или раздел'],
  compact:['Search','Поиск'], clear:['Clear search','Очистить поиск'], pages:['Pages','Разделы'], settings:['Settings','Настройки'],
  result:['Results','Результаты'], none:['No matches','Совпадений нет'], hint:['Try a page name, a setting or a shorter word.','Попробуйте название раздела, настройки или часть слова.'],
  window:['Window & appearance','Окно и оформление'], guard:['Protection','Защита'], data:['Data & recovery','Данные и восстановление'], tools:['Tools','Инструменты'],
  important:['Emphasize important text','Выделять главное жирным'], importantHint:['Use heavier type for status, headings and setting names. Descriptions stay regular.','Статус, заголовки и названия настроек будут жирнее. Пояснения останутся обычными.'],
  cinematic:['Cinematic motion','Кинематографические эффекты'], missing:['This setting is not available in the current state.','Эта настройка недоступна в текущем состоянии.'],
  done:['Close','Закрыть'], allSettings:['Search all available settings','Искать во всех доступных настройках'], level:['Advanced','Расширенные'],
};
export const label = id => lex[id]?.[getLang()==='ru'?1:0] || '';
export const GROUPS = [
  ['window',['general','appearance','motion','access']], ['guard',['apps','connection','security','service']],
  ['data',['privacy','logging','backup','reset']], ['tools',['notify','diag','emergency']],
];
const routed = [
  ['home','home start status shield mascot главная статус щит талисман'],['bubbles','app program browser application bubbles программы пузыри приложения'],
  ['connections','vpn wireguard profile happ tunnel подключение профиль туннель впн'],['check','diagnose diagnostics проверка диагностика'],
  ['history','event log журнал события история'],['privacy','privacy adviser local automation история приватность автоматизация'],
  ['safety','emergency recovery защита восстановление авария'],['settings','preferences settings настройки параметры'],['help','help faq guide справка помощь вопросы'],
  ['about','version build release about версия сборка выпуск'],
];
const titleKeys = {
 general:'set.lang set.level set.closeTray set.startup about.updates.title set.wizard',
 appearance:'set.lookStyle set.theme set.accent set.tint set.font typography.title set.lookTransfer set.size set.zoom',
 access:'set.contrast set.reduce set.keys', apps:'set.appsRow set.interp',
 connection:'set.scope set.speed set.lan set.ipv6 security.netOption set.ownVds set.targets',
 security:'set.action set.autoq set.confirmWeak', service:'set.svcState',
 notify:'set.notify', privacy:'set.privNone set.privWhere set.privClear',
 logging:'set.logCopy set.logWhere', diag:'set.diagRun set.diagReport', emergency:'set.releaseRow',
 backup:'set.profileExport set.export import.sourceTitle',reset:'set.resetLook set.resetPolicy',
};
const EXTRA = {
 'set.zoom':'scale bigger enlarge text масштаб размер текста увеличить',
 'set.size':'mini compact window маленький мини размер окно',
 'set.closeTray':'exit close tray выход закрытие трей спрятать выход закрыть',
 'set.reduce':'reduced motion accessibility fewer effects отмена снизить анимации отключить движение',
 'set.font':'шрифт fonts typography гарнитура', 'about.updates.title':'обновления update release download скачать',
 'set.scope':'весь компьютер режим пузырей whole pc bubble mode',
 'set.lookStyle':'glass classic classic layout стекло классический прежний интерфейс',
};
const pairs=(key)=>Object.values(__dictionaries()).map(d=>d[key]||'').join(' ');
// Stable identities are internal only. Never use query text as an HTML or CSS selector.
export function catalogue() {
 const all=routed.map(([route,alias])=>({id:'page:'+route,route,title:t(`nav.${route}`),group:label('pages'),keywords:pairs('nav.'+route)+' '+alias}));
 const add=(section,id,title,keywords,extra={})=>all.push({id,section,title,group:t(`set.s.${section}`),keywords,...extra});
 for(const [section,keys] of Object.entries(titleKeys)) for(const key of keys.split(' '))add(section,key,t(key),pairs(key)+' '+(EXTRA[key]||''),{key});
 add('appearance','emphasis',label('important'),lex.important.join(' ')+' bold type weight main text heading жирный жирным выделение главное заголовок толщина');
 const ru=getLang()==='ru';
 for(const [id,en,russian,terms] of [
   ['dock-edge','Panel position','Положение панели','dock edge position top bottom sides move layout панель снизу сверху сбоку переместить раскладка'],
   ['dock-scale','Buttons and icons','Кнопки и значки','dock size buttons icons bigger mini compact large панель кнопки размер иконки иконок значки значков больше увеличить крупные крупнее мини'],
   ['dock-labels','Navigation labels','Подписи разделов','dock labels size text navigation подписи текст размер панели мини'],
   ['dock-order','Order of sections','Порядок разделов','reorder move earlier later arrangement порядок сортировка переставить разделы очередность'],
   ['dock-folded','Collapse navigation','Свернуть панель','dock collapse fold unfold hide restore navigation скрыть свернуть показать вернуть раскрыть панель'],
 ]) add('appearance',id,ru?russian:en,en+' '+russian+' '+terms);
 add('motion','gallery',t('motionLab.openGallery'),pairs('motionLab.openGallery')+' gallery scenes presets animation animation gallery галерея движений сцены просмотр animation вход выход открытие закрытие',{selector:'[data-motion-lab-gallery]'});
 add('motion','cinematic',label('cinematic'),lex.cinematic.join(' ')+' experimental cinematic mode экспериментальный кинорежим эффекты при входе выходе закрытие',{selector:'[data-motion-lab-cinematic]'});
 add('motion','motionlab',t('motionLab.enable'),pairs('motionLab.enable')+' motion lab advanced effects анимации лаборатория движение',{selector:'[data-motion-lab-enabled]'});
 return all;
}
export function normalizeFind(s){return String(s||'').normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();}
export function rankFind(entries,query){
 const input=normalizeFind(String(query||'').slice(0,160));if(!input)return [];
 const words=[...new Set(input.split(/\s+/))];
 return entries.map((e,index)=>{
  const title=normalizeFind(e.title),keys=normalizeFind(e.keywords),group=normalizeFind(e.group),desc=normalizeFind(e.description);
  const all=[title,keys,group,desc].join(' ');if(!words.every(s=>all.includes(s)))return null;
  const score=(title===input?200:0)+(title.startsWith(input)?50:0)+words.reduce((v,s)=>v+(title.includes(s)?20:keys.includes(s)?12:group.includes(s)?6:1),0);
  return {e,index,score};
 }).filter(Boolean).sort((a,b)=>b.score-a.score||a.index-b.index).map(({e})=>e);
}
