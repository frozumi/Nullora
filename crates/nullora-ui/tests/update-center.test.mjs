import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createUpdateCenter, normalizeUpdateReply } from '../ui/js/update-center.js';

const base = {
  status: 'available', currentVersion: '1.5.0', repository: 'frozumi/Nullora',
  checkedAt: 1760000000000, latestVersion: '1.5.1', tag: 'v1.5.1',
  name: 'Release notes', publishedAt: '2025-10-10T12:00:00Z',
  notes: '<img src=x onerror=alert(1)> [link](https://bad.invalid)',
  releaseUrl: 'https://bad.invalid/never-used',
};
const now = () => 1760000001234;

test('only validated newer/current/ahead stable releases expose a tag; arbitrary URL is ignored', () => {
  const valid = normalizeUpdateReply(base, now());
  assert.equal(valid.status, 'available');
  assert.equal(valid.latest, '1.5.1');
  assert.equal(valid.release.tag, 'v1.5.1');
  assert.equal(valid.release.notes, base.notes);
  assert.equal(valid.release.url, undefined);
  for (const patch of [
    { repository: 'other/Nullora' }, { tag: 'v1.5.1?evil=1' }, { tag: '1.05.1' },
    { latestVersion: '1.5.2' }, { currentVersion: '1.5.2', status: 'available' },
    { tag: 'v1.5.1-rc.3' }, { tag: 'v4294967296.0.0', latestVersion: '4294967296.0.0' },
  ]) assert.equal(normalizeUpdateReply({...base, ...patch}, now()).release, null);
  const ahead = normalizeUpdateReply({...base, status:'ahead', currentVersion:'1.6.0'}, now());
  assert.equal(ahead.status, 'ahead');
  assert.equal(ahead.release.tag, 'v1.5.1');
  const current = normalizeUpdateReply({...base, status:'current', currentVersion:'1.5.1'}, now());
  assert.equal(current.status, 'current');
  assert.equal(current.release.tag, 'v1.5.1');
});

test('minor versions beyond nine are compared numerically, not lexically', () => {
  const available=normalizeUpdateReply({...base,currentVersion:'1.9.0',latestVersion:'1.10.0',tag:'v1.10.0',status:'available'},now());
  assert.equal(available.status,'available');
  assert.equal(available.release.tag,'v1.10.0');
  const ahead=normalizeUpdateReply({...base,currentVersion:'1.10.0',latestVersion:'1.9.0',tag:'v1.9.0',status:'ahead'},now());
  assert.equal(ahead.status,'ahead');
  assert.equal(normalizeUpdateReply({...base,currentVersion:'1.10.0',latestVersion:'1.9.0',tag:'v1.9.0',status:'available'},now()).release,null);
});

test('release text is bounded, absent notes safe, and diagnostics never include arbitrary/raw errors or stale metadata', () => {
  const long = normalizeUpdateReply({...base, notes:'x'.repeat(100000)}, now());
  assert.ok(long.release.notes.length <= 16000);
  assert.equal(long.release.notesTruncated,true);
  const empty = normalizeUpdateReply({...base, notes:null, publishedAt:'invalid'}, now());
  assert.equal(empty.release.notes,'');
  assert.equal(empty.release.publishedAt,null);
  for (const status of ['unpublished','unconfigured','unreachable','rate_limited','invalid','busy','error','unknown']) {
    const r = normalizeUpdateReply({...base,status},now());
    assert.equal(r.latest,null);
    assert.equal(r.release,null);
  }
  assert.equal(normalizeUpdateReply({status:'unknown',checkedAt:Infinity},now()).checkedAt,now());
});

test('check is explicit and serialized; navigation unsubscribe/remount preserves the result, opens only the validated tag', async () => {
  let checks = 0, finish, opened = [];
  const center = createUpdateCenter({check:()=>{checks++;return new Promise(resolve=>{finish=resolve;});},open:async tag=>opened.push(tag),now});
  assert.equal(center.get().status,'idle');
  assert.equal(checks,0);
  center.setInstalled('1.5.0');
  assert.equal(center.get().installed,'1.5.0');
  let view1=[], view2=[];
  const unsubscribe = center.subscribe(s=>view1.push(s.status));
  assert.equal(await center.openRelease(),false);
  const pending = center.checkNow();
  assert.equal(center.get().status,'checking');
  assert.equal(await center.checkNow(),false);
  assert.equal(checks,1);
  unsubscribe();
  center.subscribe(s=>view2.push(s.status));
  finish(base);
  assert.equal(await pending,true);
  assert.deepEqual(view1,['idle','checking']);
  assert.deepEqual(view2,['checking','available']);
  assert.equal(center.get().checkedAt,base.checkedAt);
  assert.deepEqual(opened,[]);
  assert.equal(await center.openRelease(),true);
  assert.deepEqual(opened,['v1.5.1']);
});

test('failed recheck clears last release, preserves installed version and records a local attempt timestamp', async () => {
  let attempt=0, opened=0;
  const center=createUpdateCenter({check:async()=>{if(attempt++===0)return base;throw new Error('unreachable');},open:async()=>{opened++;},now});
  await center.checkNow();
  assert.equal(center.get().status,'available');
  await center.checkNow();
  assert.equal(center.get().status,'unreachable');
  assert.equal(center.get().checkedAt,now());
  assert.equal(center.get().installed,'1.5.0');
  assert.equal(center.get().release,null);
  assert.equal(await center.openRelease(),false);
  assert.equal(opened,0);
});

test('opener failure is distinct from check failure; notes remain and retries require clicks', async () => {
  let openCount=0;
  const center=createUpdateCenter({check:async()=>base,open:async()=>{if(openCount++===0)throw new Error('failure');},now});
  await center.checkNow();
  assert.equal(await center.openRelease(),false);
  assert.equal(center.get().status,'available');
  assert.equal(center.get().openError,true);
  assert.equal(center.get().release.tag,'v1.5.1');
  assert.equal(await center.openRelease(),true);
  assert.equal(center.get().openError,false);
  assert.equal(openCount,2);
});

test('local Cargo prerelease and build metadata use the same comparison rules as native metadata parser', () => {
  const stable = {...base, tag:'v1.5.0', latestVersion:'1.5.0'};
  assert.equal(normalizeUpdateReply({...stable,currentVersion:'1.5.0-rc.2'},now()).status,'available');
  assert.equal(normalizeUpdateReply({...stable,currentVersion:'1.5.0-rc.2+build.03'},now()).status,'available');
  assert.equal(normalizeUpdateReply({...stable,status:'current',currentVersion:'1.5.0+build.123'},now()).status,'current');
  for (const currentVersion of ['1.5.0-rc.01','1.5.0-','1.5.0+','1.5.0+build+extra','1.5.0-alpha_1']) {
    assert.equal(normalizeUpdateReply({...stable,currentVersion},now()).release,null);
  }
  assert.equal(normalizeUpdateReply({...stable,currentVersion:'1.4.0',tag:'v1.5.0\\n'},now()).release,null);
});

test('2.0 beta offers a real published same-core stable, never a prerelease opener', () => {
  const data={...base,currentVersion:'2.0.0-beta.4',latestVersion:'2.0.0',tag:'v2.0.0',status:'available'};
  assert.equal(normalizeUpdateReply(data,now()).status,'available');
  assert.equal(normalizeUpdateReply({...data,status:'current'},now()).release,null);
  assert.equal(normalizeUpdateReply({...data,tag:'v2.0.0-beta.3'},now()).release,null);
  assert.equal(normalizeUpdateReply({...data,tag:'v2.0.0-beta.4'},now()).release,null);
});
