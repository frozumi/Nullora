import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDock, dockGeometry, edgeAt } from '../ui/js/dock-model.js';

test('new and old settings get a labelled, expanded bottom dock', () => {
  for(const v of [undefined,null,false,{},['left'],{edge:'screen:x',labels:'href',folded:'true'}]) {
    assert.deepEqual(normalizeDock(v),{edge:'bottom',scale:'standard',labels:'standard',folded:false});
  }
});
test('saved presentation survives compact fallback without changing its meaning',() => {
  const p=normalizeDock({edge:'left',scale:'large',labels:'large',folded:false});
  assert.equal(dockGeometry(p,292,246).effective,'bottom');
  assert.equal(p.edge,'left');
  assert.deepEqual(dockGeometry(p,950,520),{effective:'left',vertical:true,twin:true,fallback:false});
  assert.equal(dockGeometry(p,1000,810).twin,false);
  assert.equal(dockGeometry({...p,folded:true},292,246).effective,'left');
});
test('moving grip snaps to one edge rather than arbitrary coordinates',() => {
  const r={left:30,top:20,right:930,bottom:720};
  for(const [x,y,edge] of [[31,300,'left'],[929,300,'right'],[500,21,'top'],[500,719,'bottom']]) assert.equal(edgeAt(x,y,r),edge);
  assert.equal(edgeAt(0,0,{}),null);
  assert.equal(edgeAt(0,0,{...r,right:1}),null);
});
