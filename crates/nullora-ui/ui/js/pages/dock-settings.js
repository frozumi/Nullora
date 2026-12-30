import { changeDockLayout, getDockLayout } from '../dock-runtime.js';
import { DOCK_DESTINATIONS, moveDockItem } from '../dock-model.js';
import { store } from '../store.js';
import { t } from '../i18n.js';

const WORDS = {
  en: {
    edge:'Panel position', edgeHint:'Drag the grip to an edge, or choose one here. If the window is smaller than Mini, a side panel may move to the bottom.',
    scale:'Buttons and icons', scaleHint:'Choose the size of navigation targets independently of the rest of the window.',
    labels:'Navigation labels', labelsHint:'Enlarge destination names without changing the page text.',
    folded:'Collapse navigation', foldedHint:'Leave a small handle at the edge. Select it to bring back every section.',
    bottom:'Bottom',top:'Top',left:'Left',right:'Right',standard:'Standard',large:'Large',
    order:'Order of sections',orderHint:'Pick a section and move it earlier or later on the panel.',
    earlier:'Earlier',later:'Later',reset:'Default order',pick:'Section to move',
  },
  ru: {
    edge:'Положение панели', edgeHint:'Перетащите ручку к краю окна или выберите край здесь. Если окно меньше мини-режима, боковая панель может временно переместиться вниз.',
    scale:'Кнопки и значки', scaleHint:'Увеличьте кнопки разделов, не меняя размер остального окна.',
    labels:'Подписи разделов', labelsHint:'Увеличьте названия разделов, не меняя текст страниц.',
    folded:'Свернуть панель', foldedHint:'У края окна останется ручка. Нажмите её, чтобы вернуть все разделы.',
    bottom:'Снизу',top:'Сверху',left:'Слева',right:'Справа',standard:'Обычные',large:'Крупные',
    order:'Порядок разделов',orderHint:'Выберите раздел и передвиньте его ближе к началу или концу панели.',
    earlier:'Раньше',later:'Позже',reset:'Исходный порядок',pick:'Какой раздел переместить',
  },
};

function orderEditor(s) {
  const box = document.createElement('div'); box.className = 'dock-order-editor';
  const pick = document.createElement('select');
  pick.setAttribute('aria-label',s.pick); pick.dataset.dockOrder = 'select';
  const actions = document.createElement('div');
  actions.className = 'dock-order-actions';
  const announce = document.createElement('span');
  announce.className = 'dock-order-live'; announce.setAttribute('role','status');
  let id = 'home';
  const buttons = {};
  const sync = () => {
    const order = getDockLayout().order;
    pick.replaceChildren(...order.map((v,i) => new Option((i+1)+'. '+t(`nav.${v}`),v,false,v===id)));
    const i = order.indexOf(id);
    buttons.earlier.disabled = i < 1;
    buttons.later.disabled = i === order.length-1;
    buttons.reset.disabled = order.every((v,j) => v === DOCK_DESTINATIONS[j]);
  };
  for (const name of ['earlier','later','reset']) {
    const b = document.createElement('button'); b.type='button'; b.className='btn quiet'; b.textContent=s[name];
    b.dataset.dockOrder=name; buttons[name]=b; actions.append(b);
    b.addEventListener('click',() => {
      const order = name === 'reset' ? [...DOCK_DESTINATIONS] : moveDockItem(getDockLayout().order,id,name==='earlier'?-1:1);
      changeDockLayout({order});
      if (!box.isConnected) return;
      sync(); announce.textContent = pick.selectedOptions[0]?.textContent || '';
      if (b.disabled) pick.focus({preventScroll:true});
    });
  }
  pick.addEventListener('change',() => { id=pick.value; sync(); });
  box.append(pick,actions,announce); sync(); return box;
}

export function dockSettingsRows({row,control}) {
  const s = WORDS[store.prefs.lang === 'ru' ? 'ru' : 'en'], p = getDockLayout();
  const shared = 'dock panel layout navigation menu mini compact положение панель навигация меню мини';
  const rows = [
    ['edge','dock-edge',['bottom','top','left','right'],'position side bottom top left right drag edge перенос край расположение'],
    ['scale','dock-scale',['standard','large'],'size icons buttons large targets размер значки кнопки крупнее'],
    ['labels','dock-labels',['standard','large'],'size labels text font captions шрифт подписи крупнее'],
    ['folded','dock-folded',null,'collapse hide restore expand свернуть скрыть показать развернуть'],
  ].map(([key,id,values,keys]) => {
    const ctl = control(values ? 'select' : 'toggle',{
      label:s[key],value:p[key], options:values?.map(v => [v,s[v]]),
      on:v => changeDockLayout({[key]:v}),
    });
    ctl.dataset.dockPref = key;
    const classicNote = key==='edge' && store.prefs.lookStyle==='classic' ?
      (store.prefs.lang==='ru'?' Эти настройки действуют в стиле Glass.':' These controls apply to the Glass style.') : '';
    const r = row(s[key],s[key+'Hint']+classicNote,ctl,{keys:shared+' '+keys});
    r.dataset.settingId = id;
    return r;
  });
  const sort = row(s.order,s.orderHint,orderEditor(s),{keys:shared+' order reorder sequence sequence sorting переставить разделы сортировка'});
  sort.dataset.settingId='dock-order';
  return [...rows,sort];
}
