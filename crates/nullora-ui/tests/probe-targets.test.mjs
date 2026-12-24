import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseProbeTargets } from '../ui/js/probe-targets.js';

test('valid targets preserve original URLs, order and an intentionally empty list', () => {
  const targets = [
    'https://www.cloudflare.com/cdn-cgi/trace',
    'https://checkip.amazonaws.com',
    'https://API.IPIFY.ORG.:8443/status',
    'https://203.0.113.1:443/',
    'https://[2001:db8::1]:8443/status',
  ];
  assert.deepEqual(parseProbeTargets(targets.join(' \n')), { ok: true, targets });
  assert.deepEqual(parseProbeTargets(' \r\n'), { ok: true, targets: [] });
});

test('rejects invalid entries without trimming them out or producing a partial list', () => {
  const invalid = [
    'https://', 'http://example.org/', 'HTTPS://example.org',
    'https://user@example.org', 'https://user:pw@example.org',
    'https://api.ipify.org?x=1', 'https://example.org/ip?x=1',
    'https://example.org/#part', 'https://example.org:0/',
    'https://example.org:65536/', 'https://example.org:/',
    'https://example.org:not-a-port/', 'https://example..org/',
    'https://-bad.org/', 'https://example.org\\path',
    'https://example.org/\u007f', 'https://localhost',
    'https://machine.local', 'https://test.internal',
    'https://node.localhost.', 'https://node.home.arpa',
    'https://[not-ipv6]/', 'https://[2001:db8::1',
    'https://[2001:db8::1]:oops/', 'https://999.1.1.1/',
    'https://example.org/' + 'я'.repeat(130),
  ];
  for (const url of invalid) {
    assert.deepEqual(parseProbeTargets('https://api.ipify.org\n' + url), { ok: false, code: 'INVALID_URL', index: 2 }, url);
  }
  assert.deepEqual(parseProbeTargets('https://example.org/a b'), { ok: false, code: 'INVALID_URL', index: 2 });
});

test('rejects more than five entries rather than silently discarding them', () => {
  assert.deepEqual(parseProbeTargets(Array.from({ length: 6 }, (_, index) => 'https://probe' + index + '.example.org').join('\n')), { ok: false, code: 'TOO_MANY' });
});
