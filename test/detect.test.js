import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectCassette, isDetectedCassette } from '../src/detect.js';

test('detects Playwright HAR 1.2 by structure, not only extension', () => {
  const text = JSON.stringify({
    log: {
      version: '1.2',
      creator: { name: 'Playwright', version: '1.49.0' },
      entries: [{ request: { method: 'GET', url: 'https://example.com/' }, response: { status: 200 } }],
    },
  });
  const r = detectCassette(text, 'export.txt');
  assert.equal(isDetectedCassette(r), true);
  if (isDetectedCassette(r)) assert.equal(r.format, 'har');
});

test('detects Polly.js HAR-family recordings via _recordingName / _id', () => {
  const text = JSON.stringify({
    log: {
      version: '1.2',
      _recordingName: 'users',
      entries: [{ _id: 'abc', request: { method: 'GET', url: 'https://example.com/' } }],
    },
  });
  const r = detectCassette(text, 'recording.json');
  assert.equal(isDetectedCassette(r), true);
  if (isDetectedCassette(r)) assert.equal(r.format, 'polly-har');
});

test('detects nock.back JSON arrays', () => {
  const text = JSON.stringify([
    { scope: 'https://example.com:443', method: 'GET', path: '/v1', status: 200, response: {} },
  ]);
  const r = detectCassette(text, 'nock.json');
  assert.equal(isDetectedCassette(r), true);
  if (isDetectedCassette(r)) assert.equal(r.format, 'nock');
});

test('detects Ruby VCR and VCR.py YAML', () => {
  const vcr = detectCassette('---\nhttp_interactions:\n- request:\n    method: get\n    uri: https://example.com/\n', 'x.yml');
  assert.equal(isDetectedCassette(vcr), true);
  if (isDetectedCassette(vcr)) assert.equal(vcr.format, 'vcr');
  const py = detectCassette('interactions:\n- request:\n    method: GET\n    uri: https://example.com/\nversion: 1\n', 'c.yaml');
  assert.equal(isDetectedCassette(py), true);
  if (isDetectedCassette(py)) assert.equal(py.format, 'vcrpy');
});

test('skips files that are not a supported format', () => {
  const json = detectCassette('{"name":"nope","ok":true}', 'notes.json');
  assert.equal('kind' in json && json.kind === 'skip', true);
  const txt = detectCassette('just a text file\n', 'notes.txt');
  assert.equal('kind' in txt && txt.kind === 'skip', true);
  const yaml = detectCassette('foo: bar\nlist: [1, 2]\n', 'config.yml');
  assert.equal('kind' in yaml && yaml.kind === 'skip', true);
});

test('claims HAR / VCR / nock but is corrupt → fail, not skip', () => {
  const har = detectCassette('{"log":{"version":"1.2","entries":[', 'broken.har');
  assert.equal('kind' in har && har.kind === 'corrupt', true);
  if ('kind' in har && har.kind === 'corrupt') assert.equal(har.claimed, 'har');

  const nock = detectCassette('[{"scope":"https://example.com","method":"GET",', 'nock.json');
  assert.equal('kind' in nock && nock.kind === 'corrupt', true);
  if ('kind' in nock && nock.kind === 'corrupt') assert.equal(nock.claimed, 'nock');

  const vcr = detectCassette('---\nhttp_interactions:\n- request:\n    uri: [broken: yaml\n', 'x.yml');
  assert.equal('kind' in vcr && vcr.kind === 'corrupt', true);
  if ('kind' in vcr && vcr.kind === 'corrupt') assert.match(vcr.claimed, /vcr/);

  const notHar = detectCassette('{"log":"nope"}', 'data.json');
  assert.equal('kind' in notHar && notHar.kind === 'corrupt', true);
});

test('empty and .har that is not HAR JSON are classified clearly', () => {
  const empty = detectCassette('  \n', 'empty.har');
  assert.equal('kind' in empty && empty.kind === 'skip', true);
  const wrong = detectCassette('{"foo":1}', 'capture.har');
  assert.equal('kind' in wrong && wrong.kind === 'corrupt', true);
});
