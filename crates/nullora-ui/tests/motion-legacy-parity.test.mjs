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
 const actual=createHash('sha256').update(raw.slice(a,b)).digest('hex');
 assert.equal(actual,sha);
});
