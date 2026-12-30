import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogue,normalizeFind,rankFind} from '../ui/js/settings-finder.js';
import {setLang} from '../ui/js/i18n.js';
test('finder is bilingual, ranks exact names, normalizes punctuation, rejects unmatched terms',()=>{
 globalThis.document??={documentElement:{}};
 for(const lang of ['ru','en']){
  setLang(lang);const list=catalogue(),ids=list.map(e=>e.id);
  assert.equal(ids.length,new Set(ids).size);assert.equal(list.filter(x=>x.route).length,10);
  for(const [q,target] of [['жирный','emphasis'],['размер иконок','dock-scale'],['bold','emphasis'],['gallery','gallery'],['закрытие','set.closeTray'],['cinematic','cinematic'],['WireGuard','page:connections']]){
   assert(rankFind(list,q).some(e=>e.id===target),q);
  }
  assert.equal(rankFind(list,'matches nothing here').length,0);
  assert.equal(rankFind(list,'').length,0);
  assert(list.every(e=>!(/^(set|motionLab|nav)\./.test(e.title))),JSON.stringify(list.filter(e=>e.title.includes('.'))));
 }
 assert.equal(normalizeFind('  ЁЖ / Кнопки '),'еж кнопки');
});
test('title beats description-only result and mixed words match across fields',()=>{
 const two=[{title:'Window',description:'Use a panel',group:'General'},{title:'Panel',keywords:'dock move',group:'Appearance'}];
 assert.equal(rankFind(two,'panel')[0],two[1]);assert.deepEqual(rankFind(two,'move panel'),[two[1]]);
});
