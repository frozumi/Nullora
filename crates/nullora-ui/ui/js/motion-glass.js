import { STUDIO_SHOTS, studioShot, studioFrames } from './motion-studio.js';
// Offline optical motion. A finite path changes only the clipped perimeter decoration,
// never text, controls, policy state or an actual application action.
export const MOTION_PACES=Object.freeze(['ease','spring','drift','snap','float','settling','flow','swell']);
export const MOTION_MARKS=Object.freeze(['rim','caustic','meniscus','doublet','droplet','tide','lens','prism']);
export const GLASS_SCENES=Object.freeze({
  ...Object.fromEntries(STUDIO_SHOTS.map(s=>[s.id,Object.freeze({ms:s.ms,pace:s.pace,mark:s.mark,accent:'rim'})])),
  'glass-awaken':Object.freeze({ms:2810,pace:'spring',mark:'meniscus',accent:'rim'}),
  'glass-glide':Object.freeze({ms:2160,pace:'flow',mark:'tide',accent:'prism'}),
  'glass-focus':Object.freeze({ms:2470,pace:'float',mark:'lens',accent:'doublet'}),
  'glass-seal':Object.freeze({ms:1900,pace:'settling',mark:'droplet',accent:'caustic'}),
  'glass-release':Object.freeze({ms:2640,pace:'drift',mark:'prism',accent:'meniscus'})
});
const pulses=Object.freeze({ease:[.25,.70],spring:[.14,.52],drift:[.31,.84],snap:[.09,.48],float:[.40,.86],settling:[.21,.60],flow:[.34,.73],swell:[.51,.87]});
const pulse=id=>Object.hasOwn(pulses,id)?pulses[id]:null;
function warp(t,[a,b]){
  if(t===0||t===1)return t;
  return t<=1/3?t*3*a:t<=2/3?a+(t-1/3)*3*(b-a):b+(t-2/3)*3*(1-b);
}
export function paceFrames(frames,pace){
  const p=pulse(pace);
  return p?frames.map(f=>({...f,offset:warp(f.offset,p)})):frames;
}
// Projection of one moving highlight onto a narrow rim. Normal displacement is
// bounded to a few pixels, making a soft arc on a stationary material surface.
function reflect(axis,sign,amplitude,travel,bend,length,girth=1){
  const along=sign*amplitude*travel, normal=bend*Math.min(2.5,amplitude*.23);
  const vertical=axis==='y';
  return `translate3d(${vertical?normal:along}px,${vertical?along:normal}px,0) scale(${vertical?girth:length},${vertical?length:girth})`;
}
function glassMark(mark,pace,{axis,sign,amplitude,opacity,counter=false}){
  const p=pulse(pace);
  if(!p||!MOTION_MARKS.includes(mark))return null;
  const [a,b]=p;
  const attack=counter?Math.min(.67,a+.09):a;
  const release=counter?Math.min(.94,b+.05):b;
  const opticalProfile={
    rim:[.74,.15],caustic:[.42,.96],meniscus:[.92,-.7],doublet:[.64,-.35],
    droplet:[.28,.58],tide:[.88,.83],lens:[.49,-.89],prism:[.57,.45]
  }[mark];
  const [width,bend]=opticalProfile;
  return {mark,frames:[
    {offset:0,opacity:0,transform:reflect(axis,sign,amplitude,-1,-bend,.19,.63)},
    {offset:attack,opacity:opacity*.77,transform:reflect(axis,sign,amplitude,-.3,bend,width,.9)},
    {offset:release,opacity,transform:reflect(axis,sign,amplitude,.22,-bend*.33,1,1.05)},
    {offset:1,opacity:0,transform:reflect(axis,sign,amplitude,.77,bend*.15,.78,.85)}
  ]};
}
export function glassDuration(id,intensity){
  const level={subtle:.65,expressive:1,showcase:1.3}[intensity]??0;
  return Object.hasOwn(GLASS_SCENES,id)&&level?Math.round(Math.min(3600,Math.max(1200,GLASS_SCENES[id].ms*level))):0;
}
// [time, light intensity, axial width, tangential travel, surface-normal arc].
// Independent of the base cue: cast glass rising, a sliding dock glint, focusing
// caustic, settling drop, and light retreating. All finish fully transparent.
const tracks=Object.freeze({
  'glass-awaken':[[0,0,.04,-1,-.8],[.13,.27,.32,-.67,.82],[.38,.98,1.04,.06,1],[.61,.86,.91,.21,-.4],[.84,.37,1,.38,.12],[1,0,.82,.51,0]],
  'glass-glide':[[0,0,.16,-1,.2],[.17,.62,.42,-.77,.54],[.42,1,.88,-.17,1],[.71,.77,.98,.53,-.58],[1,0,.36,1,-.12]],
  'glass-focus':[[0,0,.98,-.05,-1],[.22,.52,.77,-.26,.81],[.47,.96,.48,.05,-.62],[.68,.88,.54,-.06,.2],[.82,.61,.58,.03,-.08],[1,0,.61,.04,0]],
  'glass-seal':[[0,0,.36,-.23,-.61],[.20,.79,.58,-.11,.8],[.42,1,1.09,.16,1],[.62,.72,.86,-.09,-.64],[.83,.48,.98,.04,.19],[1,0,.94,0,0]],
  'glass-release':[[0,0,.94,0,0],[.19,.77,.98,-.07,.36],[.42,.89,.82,.14,.7],[.67,.55,.49,.69,.31],[1,0,.04,1.32,-.86]]
});
export function accentPlan(id,{pace,mark,axis,sign,level,intensity,cinematic}){
  const scene=Object.hasOwn(GLASS_SCENES,id)?GLASS_SCENES[id]:null;
  if(!pace&&!mark&&!scene)return null;
  const rhythm=pace??scene?.pace??'ease',motif=mark??scene?.mark??'rim';
  const amplitude=Math.min(14,level.amplitude*.82),opacity=level.opacity*.84;
  let primary=glassMark(motif,rhythm,{axis,sign,amplitude,opacity});
  if(!primary)return null;
  if(cinematic&&scene&&!studioShot(id))primary={...primary,frames:paceFrames(tracks[id].map(([offset,light,w,x,y])=>({offset,opacity:light*opacity,transform:reflect(axis,sign,amplitude,x,y,w,.72+w*.28)})),rhythm)};
  const counter=cinematic&&scene?glassMark(scene.accent,rhythm,{axis:axis==='x'?'y':'x',sign:-sign,amplitude:amplitude*.74,opacity:opacity*.72,counter:true}):null;
  const shot=studioShot(id);
  if(cinematic&&shot){
    const factor={subtle:.62,expressive:.83,showcase:1}[intensity];
    primary={...primary,frames:paceFrames(studioFrames(id,false,factor,sign,axis),rhythm)};
    counter.frames=paceFrames(studioFrames(id,true,factor,sign,axis),rhythm);
  }
  return {pace:rhythm,mark:motif,primary,counter,scene:Boolean(scene),duration:cinematic&&scene?glassDuration(id,intensity):0};
}
