import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { runCheck } from '../src/check.js';
import { cleanupTemp, examplesDir, makeTemp } from './helpers.js';

/** @type {string[]} */
const temps = [];
after(() => {
  for (const dir of temps) cleanupTemp(dir);
});

test('examples/good passes and ignores secrets under node_modules and dist', () => {
  const report = runCheck(join(examplesDir, 'good'));
  assert.equal(report.exitCode, 0, JSON.stringify(report.findings, null, 2));
  assert.equal(report.ok, true);
  assert.ok(report.scanned >= 5);
  assert.equal(report.findings.length, 0);
  assert.equal(report.findings.some((f) => String(f.path).includes('node_modules')), false);
  assert.equal(report.findings.some((f) => String(f.path).includes('dist/')), false);
});

test('examples/bad fails with unmasked credentials and never echoes them', () => {
  const report = runCheck(join(examplesDir, 'bad'));
  assert.equal(report.exitCode, 1);
  assert.equal(report.ok, false);
  assert.ok(report.findings.length > 0);
  const blob = JSON.stringify(report);
  assert.equal(blob.includes('cgdemo_'), false);
  assert.equal(blob.includes('C:\\Users\\cgdemo'), false);
});

test('examples/corrupt fails as cassette-corrupt, not as a skip', () => {
  const report = runCheck(join(examplesDir, 'corrupt'));
  assert.equal(report.exitCode, 1);
  assert.ok(report.corrupt >= 2);
  assert.ok(report.findings.some((f) => f.id === 'cassette-corrupt' && f.path === 'broken.har'));
  assert.ok(report.findings.some((f) => f.id === 'cassette-corrupt' && f.path === 'broken-vcr.yml'));
});

test('examples/misc is skipped (not a supported format) and exits 0', () => {
  const report = runCheck(join(examplesDir, 'misc'));
  assert.equal(report.exitCode, 0);
  assert.equal(report.scanned, 0);
  assert.ok(report.skipped >= 2);
  assert.equal(report.corrupt, 0);
});

test('empty directory exits 0 with scanned=0 and leaves no files', () => {
  const dir = makeTemp('cassette-guard-empty-');
  temps.push(dir);
  const before = readdirSync(dir);
  const report = runCheck(dir);
  const after = readdirSync(dir);
  assert.equal(report.exitCode, 0);
  assert.equal(report.ok, true);
  assert.equal(report.scanned, 0);
  assert.deepEqual(before, []);
  assert.deepEqual(after, []);
});

test('missing path is classified as a usage error (exit 2) by resolve/check', () => {
  const dir = join(makeTemp('cassette-guard-missing-parent-'), 'does-not-exist');
  temps.push(join(dir, '..'));
  const report = runCheck(dir);
  assert.equal(report.exitCode, 2);
  assert.match(report.error || '', /does not exist/);
});

test('a file path is a usage error', () => {
  const dir = makeTemp('cassette-guard-file-');
  temps.push(dir);
  const file = join(dir, 'only.txt');
  writeFileSync(file, 'x\n');
  const report = runCheck(file);
  assert.equal(report.exitCode, 2);
  assert.match(report.error || '', /not a directory/);
});

test('pack artifacts such as tgz are skipped', () => {
  const dir = makeTemp('cassette-guard-tgz-');
  temps.push(dir);
  writeFileSync(join(dir, 'package.tgz'), 'not-a-real-tarball');
  mkdirSync(join(dir, 'ok'), { recursive: true });
  writeFileSync(
    join(dir, 'ok', 'clean.har'),
    JSON.stringify({
      log: { version: '1.2', entries: [{ request: { method: 'GET', url: 'https://example.com/', headers: [] } }] },
    }),
  );
  const report = runCheck(dir);
  assert.equal(report.exitCode, 0);
  assert.equal(report.scanned, 1);
  assert.equal(report.cassettes.some((c) => c.path.endsWith('package.tgz')), false);
});
