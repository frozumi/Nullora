// Original vector artwork and finite scores. Each entry pairs two drawn paths:
// the main glass engraving and its moving reflection. No remote images,
// templates from apps, arbitrary SVG markup or status/route claims.
const shot=(id,chapter,en,ru,ms,score,mark,pace,body,echo)=>
  Object.freeze({id,chapter,en,ru,ms,score,mark,pace,body,echo});
export const STUDIO_SHOTS=Object.freeze([
  shot('window-arrival','window','Opening bloom','Раскрытие окна',2680,'bloom','meniscus','swell','M10 47Q29 49 50 18Q56 9 62 18Q84 49 102 47 M30 48Q44 43 56 26Q67 43 82 48','M16 50Q37 51 52 36M60 36Q76 51 96 50'),
  shot('window-return','window','Returning horizon','Возврат горизонта',2260,'rise','tide','float','M8 41Q32 41 46 27T70 27T104 35 M24 48H88','M34 38Q53 36 59 24Q68 18 75 26'),
  shot('window-leave','window','Closing iris','Смыкание лепестков',1740,'fold','prism','settling','M13 31Q35 5 56 14Q81 7 99 31Q78 55 56 49Q30 54 13 31Z','M25 31Q56 50 87 31M25 31Q56 18 87 31'),
  shot('window-minimize','window','Fold into the rail','Сворачивание в линию',1620,'sink','rim','snap','M17 11H95L80 28H32ZM32 28L43 41H69L80 28','M37 49H75M48 53H64'),
  shot('window-enlarge','window','Room to breathe','Расширение пространства',2180,'unfold','doublet','spring','M13 30V13H36M76 13H99V30M99 35V52H76M36 52H13V35','M39 23H30V32M73 42H82V33'),
  shot('window-tray','window','Harbour light','Огонёк в трее',1850,'coast','droplet','drift','M8 27Q39 11 62 34T98 34 M67 49H96L101 41','M19 19Q34 14 44 19M76 42Q84 45 92 40'),
  shot('dock-expand','dock','Unfurl the dock','Разворачивание панели',2050,'unfold','rim','spring','M9 34Q27 20 55 21T103 33M9 39Q34 27 56 28T103 39','M25 42V49M43 38V46M61 37V45M79 39V47'),
  shot('dock-collapse','dock','Gather the dock','Сжатие панели',1720,'fold','doublet','settling','M9 19Q33 21 54 39Q73 22 103 19 M18 12Q36 14 54 29Q77 15 95 12','M41 46H70M48 51H63'),
  shot('dock-dock','dock','Corner transfer','Переход через угол',2320,'coast','tide','flow','M12 46H47Q66 46 66 29V12M24 51H52Q76 51 76 27V11','M37 39H46Q58 39 58 26M82 15H92'),
  shot('dock-scale','dock','Variable pitch','Шаг делений',1900,'spread','prism','ease','M14 43V30M27 43V25M43 43V20M62 43V15M84 43V9 M9 49H96','M14 22V19M28 18V15M44 13V10M62 8V5'),
  shot('dock-magnet','dock','Magnetic berth','Магнитный причал',2510,'orbit','lens','float','M18 44V29A18 18 0 0 1 54 29V40M26 43V29A10 10 0 0 1 46 29V40','M66 19Q78 15 91 22M66 29Q82 25 101 34M65 40Q78 38 88 43'),
  shot('dock-beacon','dock','Travelling marker','Бегущий указатель',2080,'cross','caustic','flow','M10 43H102M25 34L46 16L63 34Z','M51 34L68 21L83 34M84 35L92 29L99 35'),
  shot('visor-search','mascot','Searching eyes','Ищущий взгляд',2380,'scan','lens','drift','M15 35Q29 16 49 29M63 29Q79 16 97 33 M26 34Q36 29 45 33M67 33Q78 29 87 34','M37 15Q56 7 78 14M45 47Q58 43 70 47'),
  shot('visor-break','mascot','Parting signal','Разрыв сигнала',1650,'split','prism','snap','M10 32H31L39 20L48 42L54 30M64 34L72 24L81 36H101','M53 14L49 22M59 41L55 50M62 18L59 24'),
  shot('visor-lock','mascot','Closing visor','Закрытие визора',2170,'fold','doublet','settling','M16 21L48 29L48 39L16 31ZM96 21L64 29V39L96 31Z','M43 46Q56 52 69 46M51 17H61'),
  shot('visor-fade','mascot','Distant echo','Дальнее эхо',2440,'sink','meniscus','drift','M12 31Q28 18 45 28M68 28Q83 18 100 31 M20 40Q30 34 42 37M70 37Q83 34 93 40','M37 48Q56 43 75 48M44 15Q56 12 68 15'),
  shot('visor-recover','mascot','Return of the eyes','Возвращение взгляда',2150,'rise','droplet','spring','M12 38Q30 10 49 32Q34 28 20 38M99 38Q81 10 63 32Q77 28 92 38','M33 46Q54 55 78 44M49 20Q55 17 62 20'),
  shot('visor-listen','mascot','Listening glass','Прислушивание',2780,'orbit','caustic','float','M45 20Q55 9 67 18Q78 30 65 39Q57 41 56 49M52 25Q62 19 65 27Q66 32 59 34','M29 18Q15 31 28 43M85 17Q98 30 87 44'),
  shot('desk-page','workspace','Turning a leaf','Поворот листа',2260,'turn','rim','flow','M16 16Q37 8 55 20V50Q39 37 16 43ZM55 20Q76 8 96 16V43Q75 38 55 50','M26 23Q36 20 46 25M67 26Q78 20 86 22'),
  shot('desk-filter','workspace','Sifting light','Фильтр света',1950,'fall','caustic','ease','M11 16H101M20 24H92M30 32H82M42 40H70M51 48H61','M25 9V13M52 6V13M84 8V13'),
  shot('desk-type','workspace','Type specimen','Начертание букв',2310,'draw','prism','settling','M20 45L35 13L50 45M26 33H44M59 45V18H74Q91 18 86 28Q83 33 70 33H60','M15 51H95M34 8V10M59 13V15'),
  shot('desk-switch','workspace','Two surfaces','Смена поверхностей',2040,'cross','doublet','flow','M12 23L47 13L73 29L38 38ZM40 42L74 33L100 43L65 53Z','M21 27L38 35M55 45L65 49L83 44'),
  shot('desk-fold','workspace','Accordion crease','Складка гармошки',2180,'fold','tide','snap','M11 43L26 18L41 44L56 16L71 43L86 18L101 42','M17 49L27 32L40 52M72 50L86 31L95 47'),
  shot('desk-focus','workspace','Etched focus','Гравированный фокус',2400,'draw','meniscus','swell','M11 31Q30 10 56 10Q82 10 101 31Q82 53 56 53Q30 53 11 31Z','M39 32A17 17 0 1 1 73 32A17 17 0 1 1 39 32Z M49 32A7 7 0 1 1 63 32')
]);
const lookup=new Map(STUDIO_SHOTS.map(s=>[s.id,s]));
export const studioShot=id=>lookup.get(id)??null;
export const studioText=(id,lang)=>studioShot(id)?.[lang==='ru'?'ru':'en']??null;
// [progress, x(px), y(px), scaleX, scaleY, turn(deg), opacity].
// These scores animate *only the drawing*, never the semantic host.
const scores=Object.freeze({
  bloom:[[0,0,9,.22,.45,-9,0],[.24,-3,-2,1.08,.8,3,.84],[.58,1,0,.96,1.08,-1,1],[1,0,-5,1.14,1.02,0,0]],
  rise:[[0,-6,13,.75,.35,-5,0],[.3,-1,0,.91,.94,1,1],[.72,2,-2,1.03,1.02,0,.88],[1,4,-6,1.12,.93,0,0]],
  fold:[[0,0,-2,1.12,1.12,0,.88],[.29,0,1,.98,.83,-3,1],[.72,2,2,.68,.31,3,.75],[1,0,3,.28,.06,0,0]],
  sink:[[0,-4,-8,1.1,1.03,0,.75],[.22,0,-3,1,1,0,1],[.7,3,6,.8,.45,2,.79],[1,7,13,.36,.07,0,0]],
  unfold:[[0,0,2,.14,.36,-5,0],[.3,-2,-1,.75,.87,2,.9],[.56,2,0,1.12,1.05,-1,1],[1,0,-1,.99,1,0,0]],
  coast:[[0,-14,5,.76,.83,-6,0],[.31,-4,3,.96,.9,-1,.9],[.63,5,-2,1.06,.98,4,1],[1,15,-6,.88,.84,8,0]],
  spread:[[0,0,0,.22,.88,0,0],[.3,0,-2,.68,1.05,0,.89],[.72,0,1,1.1,.97,0,1],[1,0,0,1.21,1,0,0]],
  orbit:[[0,-8,1,.7,.7,-19,0],[.24,-3,-5,.91,.85,-8,.82],[.58,6,-2,1,1,8,1],[.79,5,2,.95,.98,15,.7],[1,0,5,.82,.83,19,0]],
  cross:[[0,-16,0,.76,.96,0,0],[.23,-8,1,.96,1,0,.92],[.59,3,0,1.09,1.02,0,1],[1,16,-1,.72,.94,0,0]],
  scan:[[0,-9,0,.91,.72,-3,0],[.24,-6,-1,.97,.94,0,.9],[.52,7,0,1,1,2,1],[.75,0,1,.96,.87,0,.83],[1,-3,0,.93,.7,-1,0]],
  split:[[0,0,0,1,1,0,.94],[.25,-1,0,.98,1.06,-1,1],[.45,6,1,1.12,.84,5,.85],[.76,12,3,1.16,.6,10,.52],[1,17,5,1.21,.4,15,0]],
  turn:[[0,-6,1,.23,1,-10,0],[.27,-4,-2,.71,.94,-6,.83],[.55,1,-1,1.09,1.02,3,1],[1,8,1,.77,1,8,0]],
  fall:[[0,0,-14,1.08,.7,0,0],[.34,1,-4,1,.96,0,.9],[.6,-1,2,.9,1.12,0,1],[1,0,10,.52,.9,1,0]],
  draw:[[0,-7,2,.74,.93,-3,0],[.2,-4,0,.9,.98,-1,.83],[.68,0,0,1,1,0,1],[1,6,-2,1.05,1.02,1,0]]
});
export function studioFrames(id,echo=false,level=1,sign=1,axis='x'){
  const s=studioShot(id);if(!s)return null;
  return scores[s.score].map(([offset,x,y,w,h,turn,opacity])=>{
    const k=echo?-.73:1, t=echo&&offset>0&&offset<1?offset+(1-offset)*.11:offset;
    x*=k*sign*level;y*=k*level;
    if(axis==='y')[x,y]=[y,x];
    return {offset:t,opacity:opacity*(echo?.69:.91),
      transform:`translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotate(${(turn*k*sign).toFixed(2)}deg) scale(${w},${h})`};
  });
}
export function drawStudioPath(container,shot,echo=false){
  const doc=container.ownerDocument;if(!shot||!doc?.createElementNS)return;
  const ns='http://www.w3.org/2000/svg',svg=doc.createElementNS(ns,'svg'),p=doc.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 112 64');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  p.setAttribute('d',echo?shot.echo:shot.body);svg.append(p);container.append(svg);
}
