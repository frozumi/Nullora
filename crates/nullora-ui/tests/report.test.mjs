import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reportText, historyText } from '../ui/js/report-text.js';

test('both report sizes omit raw diagnostic and configuration data', () => {
  const now = new Date('2026-12-18T10:00:00Z').getTime();
  const sensitive = ['Fixture User', '198.51.100.77', 'synthetic-probe-marker', 'custom-app.exe'];
  const sample = {
    offline: false,
    status: {
      state: 'OK',
      version: '1.3.2',
      mode: 'bubble',
      tunnel: { alias: sensitive[0] },
      lastCheck: { ok: true, target: sensitive[1] },
      rules: { set: 'normal', filters: 4, verified: true, paths: [sensitive[3]] },
    },
    log: sensitive.map((value, i) => ({
      t: now - 1000 - i, code: i === 1 ? 'state' : 'check', level: 'warn', text: value,
    })),
  };
  for (const full of [false, true]) {
    const report = reportText(full, sample, now);
    assert.match(report, /1\.3\.2/);
    assert.ok(report.split('\n').length > 8);
    for (const value of sensitive) assert.ok(!report.includes(value));
  }
});

test('both report sizes give the actual verdict rather than converting service OK to protection', () => {
  const snapshot = {log:[], offline:false, policy:{bubbles:[]},status:{
    mode:'whole', state:'OK', checksEnabled:true, dryRun:false, tunnel:{alias:'happ'}, lastCheck:{ok:true,viaTunnel:false,agoS:0},
    rules:{set:'normal',filters:6,verified:false},
  }};
  for(const full of [false,true]) {
    const output=reportText(full,snapshot);
    assert.ok(output.includes('Protection is only partly on'));
    assert.doesNotMatch(output, /Protection is on$/m);
    assert.ok(!output.includes('Rules are in place'));
    assert.ok(output.includes(full ? 'The last check found a problem' : 'Protection is only partly on'));
  }
  snapshot.status.rules.verified=true;
  snapshot.status.lastCheck={ok:true,viaTunnel:true,agoS:91};
  assert.ok(reportText(true,snapshot).includes('Protection is only partly on'));
  assert.ok(reportText(true,snapshot).includes('The last check is out of date'));
});

test('copied journal contains only timestamps, levels and allowlisted events', () => {
  const now = 1760000000000;
  const privateText = 'Fixture Person /synthetic/path \\\\fixture-share\\private https://example.invalid/?fixture=marker %APPDATA%';
  const lines = historyText([
    { t: now, code: 'check.end', level: 'warn', text: privateText },
    { t: now, code: 'machine', level: 'info', text: privateText },
    { t: now, code: 'new-event.' + privateText, level: privateText, text: privateText },
  ], now);
  assert.equal(lines.split('\n').length, 2);
  for (const token of ['Fixture Person', 'synthetic', 'fixture-share', 'example.invalid', 'marker', 'APPDATA', 'new-event'])
    assert.ok(!lines.includes(token));
});

test('reports do not claim new rules or scope when settings are unconfirmed', () => {
  const sample = {log:[], offline:false, policy:{mode:'whole',bubbles:[]},status:{
    mode:'whole', state:'OK', checksEnabled:true, dryRun:false, tunnel:{alias:'happ'}, lastCheck:{ok:true,viaTunnel:true,agoS:0},
    rules:{set:'normal',filters:6,verified:true},
  }};
  for (const full of [false,true]) {
    assert.match(reportText(full,sample), /Protection is on/m);
    for (const changed of [
      {...sample,policyPending:true},
      {...sample,status:{...sample.status,busy:true}},
      {...sample,policy:{mode:'bubble',bubbles:[]}},
    ]) {
      const output=reportText(full,changed);
      assert.match(output,/Protection is only partly on/);
      assert.doesNotMatch(output,/Protection is on$/m);
      assert.match(output,/The current rules could not be confirmed yet/);
    }
  }
});