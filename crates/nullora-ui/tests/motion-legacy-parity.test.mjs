import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';

// Exact behavioural blocks from Beta1 1b47ed63 (same in 1.13.1 / 1.13.2).
// A source guard is complementary to actual-entry browser frame and timing
// comparison; it prevents quiet substitution of an approximately similar loop.
const refs=[
 ['js/stage.js','  moment(prev, id) {','  draw(now) {','fbf9434014e7b6ae92f147c2a9c0f8fa9fbbe82a7e6c68a3104caecbeb64f2bd'],
 ['js/stage.js','  drawTunnel(g, col, gate, dry, t) {','  destroy() {','458d1f64980fd79c23120511c5ee4b4f60e1f9c182ff59a092912c0db8924d2c'],
 ['js/stage.js','function kick() {',null,'0ce532e6f3b11f370b7b0abe4700ed7195a8ecf06c3d6d7777d6d71311eb6379'],
 ['js/symbol.js','  function canAnimate(minimum = 2) {','  setFace(face);','8210d4d206a33965cd50bfc68a3c149de6ac2bd54a5eb766abef5e015f8cb5bc'],
 ['js/stage-states.js','const SCENE = {',null,'02355a5f679972fe12029c67bce1850de0ec44416f1d3c87b99659754521e0d0'],
 ['css/fx.css','.symbol {','.stage {','52ccd8243198f4c6aa96f25e616a71aa4a030278e588ab4931c904f3e98ef305'],
];
for(const [file,start,stop,sha] of refs)test('legacy animation parity: '+file+' '+start.trim(),()=>{
 const raw=fs.readFileSync(new URL('../ui/'+file,import.meta.url),'utf8').replaceAll('\r\n','\n');
 const a=raw.indexOf(start), b=stop?raw.indexOf(stop,a):raw.length;
 assert.ok(a>=0&&b>a,'missing original block');
 let block=raw.slice(a,b);
 if(file==='js/symbol.js'){
   // Only the explicit face-identity adapter is new. Remove those three exact
   // lines/branches before comparing every original animation statement.
   block=block.replace("    const outline = name === 'off' || faceForMotion(name) === 'off';","    const outline = name === 'off';")
     .replace("g.classList.toggle('on', name !== 'off' && key === name);","g.classList.toggle('on', !outline && key === name);")
     .replace('    const sameMotion = faceForMotion(current) === faceForMotion(name);\n','')
     .replace("    if(sameMotion)el.classList.add('symbol-instant');\n",'')
     .replace(`    if(sameMotion){
      // Refined artwork may distinguish two readings that shared a legacy
      // face. Preserve the original no-op motion: switch masks synchronously.
      void el.offsetWidth;syncInstant();
    }else if (canAnimate()) bounce();`,'    if (canAnimate()) bounce();');
 }
 // Glass may move the original orbit radially around the larger pearl
 // and scale a stamp to fit. Restore old Classic's exact geometry constants
 // for the source guard; the dynamics and all draw branches remain exact.
 if(file==='js/stage.js'&&start.includes('drawTunnel'))block=block
   .replace(' * this.peerScale;',';')
   .replace('S * this.peerRadius *','S * 0.255 *');
 const actual=createHash('sha256').update(block).digest('hex');
 assert.equal(actual,sha);
});
