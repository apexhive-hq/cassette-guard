import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectCassette, isDetectedCassette } from '../src/detect.js';
import { findingsForCassette } from '../src/rules.js';
import { isAlreadyMasked, maskSecret, maskUrl } from '../src/mask.js';

/**
 * @param {string} text
 * @param {string} filename
 * @returns {import('../src/rules.js').Finding[]}
 */
function scan(text, filename) {
  const detected = detectCassette(text, filename);
  assert.equal(isDetectedCassette(detected), true, JSON.stringify(detected));
  if (!isDetectedCassette(detected)) return [];
  return findingsForCassette(filename, detected.format, detected.data);
}

test('flags unmasked sensitive headers in request and response', () => {
  const findings = scan(
    JSON.stringify({
      log: {
        version: '1.2',
        entries: [
          {
            request: {
              method: 'GET',
              url: 'https://example.com/x',
              headers: [
                { name: 'Authorization', value: 'Bearer super-secret-value' },
                { name: 'Proxy-Authorization', value: 'Basic abcdef' },
                { name: 'Cookie', value: 'sid=cookie-secret' },
                { name: 'X-API-Key', value: 'key-secret' },
                { name: 'X-Auth-Token', value: 'token-secret' },
              ],
            },
            response: {
              status: 200,
              headers: [{ name: 'Set-Cookie', value: 'sid=cookie-secret; Path=/' }],
            },
          },
        ],
      },
    }),
    'a.har',
  );
  const ids = findings.map((f) => f.id).sort();
  for (const id of [
    'header-authorization',
    'header-proxy-authorization',
    'header-cookie',
    'header-set-cookie',
    'header-x-api-key',
    'header-x-auth-token',
  ]) {
    assert.ok(ids.includes(id), `missing ${id}: ${ids.join(',')}`);
  }
  const blob = JSON.stringify(findings);
  assert.equal(blob.includes('super-secret-value'), false);
  assert.equal(blob.includes('cookie-secret'), false);
  assert.equal(blob.includes('key-secret'), false);
  assert.equal(blob.includes('token-secret'), false);
});

test('does not flag already-masked header values', () => {
  const findings = scan(
    JSON.stringify({
      log: {
        version: '1.2',
        entries: [
          {
            request: {
              method: 'GET',
              url: 'https://example.com/x',
              headers: [
                { name: 'Authorization', value: 'Bearer ***' },
                { name: 'Cookie', value: '[REDACTED]' },
              ],
            },
            response: { status: 200, headers: [{ name: 'Set-Cookie', value: '****' }] },
          },
        ],
      },
    }),
    'a.har',
  );
  assert.equal(findings.length, 0);
});

test('flags URL userinfo and sensitive query keys case-insensitively', () => {
  const url =
    'https://user:hunter2@example.com/v1?Access_Token=aaa&API_KEY=bbb&Token=ccc&Password=ddd&Signature=eee&Auth=fff';
  const findings = scan(
    JSON.stringify({
      log: { version: '1.2', entries: [{ request: { method: 'GET', url, headers: [] }, response: { status: 200, headers: [] } }] },
    }),
    'q.har',
  );
  const ids = new Set(findings.map((f) => f.id));
  for (const id of ['url-userinfo', 'query-access-token', 'query-api-key', 'query-token', 'query-password', 'query-signature', 'query-auth']) {
    assert.ok(ids.has(id), `missing ${id}`);
  }
  const blob = JSON.stringify(findings);
  assert.equal(blob.includes('hunter2'), false);
  assert.equal(blob.includes('aaa'), false);
  assert.equal(blob.includes('bbb'), false);
});

test('does not treat token_type as the token query key', () => {
  const findings = scan(
    JSON.stringify({
      log: {
        version: '1.2',
        entries: [{ request: { method: 'GET', url: 'https://example.com/v1?token_type=bearer&q=1', headers: [] } }],
      },
    }),
    'q.har',
  );
  assert.equal(findings.some((f) => f.id.startsWith('query-')), false);
});

test('flags file URLs and Windows / POSIX local paths in URL and headers', () => {
  const findings = scan(
    JSON.stringify({
      log: {
        version: '1.2',
        entries: [
          {
            request: {
              method: 'GET',
              url: 'file:///tmp/secrets/demo.env',
              headers: [{ name: 'X-File', value: 'C:\\Users\\demo\\secret.txt' }],
            },
          },
        ],
      },
    }),
    'p.har',
  );
  assert.ok(findings.some((f) => f.id === 'local-path'));
  const blob = JSON.stringify(findings);
  assert.equal(blob.includes('C:\\Users\\demo\\secret.txt'), false);
  assert.equal(blob.includes('/tmp/secrets/demo.env'), false);
});

test('does not treat an https pathname /home/me as a local file', () => {
  const findings = scan(
    JSON.stringify({
      log: {
        version: '1.2',
        entries: [{ request: { method: 'GET', url: 'https://example.com/home/me', headers: [] } }],
      },
    }),
    'w.har',
  );
  assert.equal(findings.some((f) => f.id === 'local-path'), false);
});

test('scans nock.back reqheaders and path queries', () => {
  const findings = scan(
    JSON.stringify([
      {
        scope: 'https://example.com:443',
        method: 'GET',
        path: '/v1?api_key=nock-secret-key',
        reqheaders: { authorization: 'Bearer nock-secret-bearer' },
        headers: { 'set-cookie': ['sid=nock-cookie'] },
      },
    ]),
    'nock.json',
  );
  const ids = new Set(findings.map((f) => f.id));
  assert.ok(ids.has('query-api-key'));
  assert.ok(ids.has('header-authorization'));
  assert.ok(ids.has('header-set-cookie'));
  const blob = JSON.stringify(findings);
  assert.equal(blob.includes('nock-secret-key'), false);
  assert.equal(blob.includes('nock-secret-bearer'), false);
  assert.equal(blob.includes('nock-cookie'), false);
});

test('scans VCR YAML headers and userinfo', () => {
  const findings = scan(
    `---
http_interactions:
- request:
    method: get
    uri: https://alice:vcr-pass@example.com/v1
    headers:
      Authorization:
      - Bearer vcr-secret
  response:
    status: {code: 200, message: OK}
    headers:
      Set-Cookie:
      - sid=vcr-cookie
`,
    'a.yml',
  );
  const ids = new Set(findings.map((f) => f.id));
  assert.ok(ids.has('url-userinfo'));
  assert.ok(ids.has('header-authorization'));
  assert.ok(ids.has('header-set-cookie'));
  const blob = JSON.stringify(findings);
  assert.equal(blob.includes('vcr-pass'), false);
  assert.equal(blob.includes('vcr-secret'), false);
  assert.equal(blob.includes('vcr-cookie'), false);
});

test('mask helpers never copy secret characters', () => {
  assert.equal(maskSecret('Bearer abcdef'), 'Bearer ***');
  assert.equal(maskSecret('just-a-secret'), '***');
  assert.equal(isAlreadyMasked('Bearer ***'), true);
  assert.equal(isAlreadyMasked('[REDACTED]'), true);
  assert.equal(isAlreadyMasked('Bearer live-token'), false);
  assert.equal(maskUrl('https://u:p@x.test/?token=abc', ['token']).includes('p@'), false);
  assert.equal(maskUrl('https://u:p@x.test/?token=abc', ['token']).includes('abc'), false);
});
