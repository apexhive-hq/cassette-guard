import assert from 'node:assert/strict';
import { test } from 'node:test';
import { claimsVcrYaml, parseYamlSubset, YamlParseError } from '../src/parse-yaml.js';

/**
 * @param {unknown} value
 * @returns {Record<string, any>}
 */
function asMap(value) {
  assert.equal(value != null && typeof value === 'object' && !Array.isArray(value), true);
  return /** @type {Record<string, any>} */ (value);
}


const RUBY_VCR = `---
http_interactions:
- request:
    method: get
    uri: https://api.example.com/v1/status
    body:
      encoding: UTF-8
      string: ''
    headers:
      Accept:
      - application/json
      Accept-Encoding:
      - gzip;q=1.0,deflate;q=0.6,identity;q=0.3
      User-Agent:
      - VCR/6.0.0
      Authorization:
      - Bearer demo
  response:
    status:
      code: 200
      message: OK
    headers:
      Content-Type:
      - application/json
      Set-Cookie:
      - sid=demo; path=/; HttpOnly
    body:
      encoding: UTF-8
      string: '{"ok":true}'
    http_version: '1.1'
  recorded_at: Thu, 01 Jan 2026 00:00:00 GMT
recorded_with: VCR 6.0.0
`;

const VCRPY = `interactions:
- request:
    body: null
    headers:
      Accept:
      - '*/*'
      Authorization:
      - Bearer demo
    method: GET
    uri: https://api.example.com/v1/status?token=demo
  response:
    body:
      encoding: utf-8
      string: '{"ok":true}'
    headers:
      Content-Type:
      - application/json
    status: {code: 200, message: OK}
version: 1
`;

test('parses a typical Ruby VCR http_interactions cassette', () => {
  const data = asMap(parseYamlSubset(RUBY_VCR));
  assert.equal(Array.isArray(data.http_interactions), true);
  const item = data.http_interactions[0];
  assert.equal(item.request.method, 'get');
  assert.equal(item.request.uri, 'https://api.example.com/v1/status');
  assert.deepEqual(item.request.headers.Authorization, ['Bearer demo']);
  assert.deepEqual(item.request.headers.Accept, ['application/json']);
  assert.equal(item.response.status.code, 200);
  assert.equal(item.response.status.message, 'OK');
  assert.deepEqual(item.response.headers['Set-Cookie'], ['sid=demo; path=/; HttpOnly']);
  assert.equal(item.response.body.string, '{"ok":true}');
  assert.equal(item.response.http_version, '1.1');
  assert.equal(item.recorded_at, 'Thu, 01 Jan 2026 00:00:00 GMT');
  assert.equal(data.recorded_with, 'VCR 6.0.0');
});

test('parses a typical VCR.py interactions cassette with flow mappings', () => {
  const data = asMap(parseYamlSubset(VCRPY));
  assert.equal(Array.isArray(data.interactions), true);
  const item = data.interactions[0];
  assert.equal(item.request.method, 'GET');
  assert.equal(item.request.body, null);
  assert.deepEqual(item.request.headers.Accept, ['*/*']);
  assert.equal(item.response.status.code, 200);
  assert.equal(item.response.status.message, 'OK');
  assert.equal(data.version, 1);
});

test('parses quoted keys, comments, and integers', () => {
  const data = asMap(parseYamlSubset(`
# comment
---
"quoted-key": 'single'
plain: 42
flag: true
empty: ~
list:
  - one
  - two
`));
  assert.equal(data['quoted-key'], 'single');
  assert.equal(data.plain, 42);
  assert.equal(data.flag, true);
  assert.equal(data.empty, null);
  assert.deepEqual(data.list, ['one', 'two']);
});

test('parses block scalars used for bodies', () => {
  const data = asMap(parseYamlSubset(`
body:
  string: |
    line1
    line2
`));
  assert.equal(data.body.string, 'line1\nline2\n');
});

test('rejects anchors, aliases, and tags', () => {
  assert.throws(() => parseYamlSubset('a: &id 1\nb: *id\n'), YamlParseError);
  assert.throws(() => parseYamlSubset('a: !!str hello\n'), YamlParseError);
});

test('claimsVcrYaml distinguishes VCR documents', () => {
  assert.equal(claimsVcrYaml(RUBY_VCR), true);
  assert.equal(claimsVcrYaml(VCRPY), true);
  assert.equal(claimsVcrYaml('name: hello\nvalues: [1]\n'), false);
  assert.equal(claimsVcrYaml('---\nfoo: 1\n'), false);
});

test('corrupt YAML fails clearly', () => {
  assert.throws(() => parseYamlSubset('http_interactions:\n- request:\n\tmethod: get\n'), YamlParseError);
  assert.throws(() => parseYamlSubset('http_interactions:\n- request:\n    uri: "unterminated\n'), YamlParseError);
});
