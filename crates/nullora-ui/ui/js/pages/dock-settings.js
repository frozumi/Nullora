import { changeDockLayout, getDockLayout } from '../dock-runtime.js';
import { store } from '../store.js';

const WORDS = {
  en: {
    edge:'Panel position', edgeHint:'Drag the grip to an edge, or choose one here. In small windows a side panel fits along the bottom until there is room.',
    scale:'Buttons and icons', scaleHint:'Choose the size of navigation targets independently of the rest of the window.',
    labels:'Navigation labels', labelsHint:'Enlarge destination names without changing the page text.',
    folded:'Collapse navigation', foldedHint:'Leave a small handle at the edge. Select it to bring back every section.',
    bottom:'Bottom',top:'Top',left:'Left',right:'Right',standard:'Standard',large:'Large',
  },
  ru: {
    edge:'Положение панели', edgeHint:'Перетащите ручку к краю окна или выберите край здесь. В тесном окне боковая панель временно располагается снизу.',
    scale:'Кнопки и значки', scaleHint:'Увеличьте кнопки разделов, не меняя размер остального окна.',
    labels:'Подписи разделов', labelsHint:'Увеличьте названия разделов, не меняя текст страниц.',
    folded:'Свернуть панель', foldedHint:'У края окна останется ручка. Нажмите её, чтобы вернуть все разделы.',
    bottom:'Снизу',top:'Сверху',left:'Слева',right:'Справа',standard:'Обычные',large:'Крупные',
  },
};
export function dockSettingsRows({row,control}) {
  const s = WORDS[store.prefs.lang === 'ru' ? 'ru' : 'en'], p = getDockLayout();
  const shared = 'dock panel layout navigation menu mini compact положение панель навигация меню мини';
  return [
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
    const r = row(s[key],s[key+'Hint'],ctl,{keys:shared+' '+keys});
    r.dataset.settingId = id;
    return r;
  });
}
