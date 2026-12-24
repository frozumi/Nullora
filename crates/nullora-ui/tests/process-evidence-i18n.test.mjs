import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EN2, RU2 } from '../ui/js/strings.js';

const dynamic = {
  state: ['ready','partial','stale','retained','unavailable','disabled','whole','mismatch','offline','busy','test','invalid'],
  filter: ['all','configured','descendant','shared'],
  role: ['configured','descendant'],
  family: ['browser','interpreterOrSystem'],
  rule: ['verifiedPath','notInPlan','unknown'],
  stat: ['observed','configured','descendant','shared','verifiedPath','notInPlan','unknown','configuredSelectors'],
};
test('Inspector dynamically selected states, role, rule and filter labels exist in both languages',()=>{
  for(const [section,suffixes] of Object.entries(dynamic)) {
    for(const dict of [EN2,RU2]) {
      const values=suffixes.map(key=>dict[`evidence.${section}.${key}`]);
      assert.ok(values.every(x=>typeof x==='string' && x.trim().length>0), section);
      assert.equal(new Set(values).size,values.length, section);
    }
  }
});
test('Inspector keeps observation, configuration, rule and network vocabulary distinct',()=>{
  for (const dict of [EN2,RU2]) {
    assert.notEqual(dict['evidence.noObserved'],dict['evidence.noRows']);
    assert.notEqual(dict['evidence.filterEmpty'],dict['evidence.noRows']);
    assert.notEqual(dict['evidence.stat.configuredSelectors'],dict['evidence.stat.configured']);
    assert.notEqual(dict['evidence.multiBubble'],dict['evidence.knownFamily']);
    assert.match(dict['evidence.rule.verifiedPath'], /path|путь/i);
    assert.doesNotMatch(dict['evidence.rule.verifiedPath'], /protected|защищ[её]н|маршрут|route/i);
    assert.match(dict['evidence.reportOmitted'], /identif|идентификатор/i);
  }
});

test('Inspector view copy and action labels resolve through its local translation helper',()=>{
  const src=readFileSync(new URL('../ui/js/process-evidence-view.js',import.meta.url),'utf8');
  // Composite keys such as state.<state> are verified above. Pure literals
  // used through the view's helpers are not covered by the generic t() scan.
  const refs=new Set([...src.matchAll(/\b(?:tr|button)\(\s*'([a-zA-Z][\w.]*)'\s*(?=[,)])/g)].map(m=>m[1]));
  assert.ok(refs.has('refresh')&&refs.has('reportOmitted'));
  for(const name of refs) for(const dict of [RU2,EN2])
    assert.ok(dict['evidence.'+name],name);
});