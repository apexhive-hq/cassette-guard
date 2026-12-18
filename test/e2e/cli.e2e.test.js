import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { helpText } from '../../src/helptext.js';
import {
  assertNoForbidden,
  assertNoSecrets,
  cleanupTemp,
  examplesDir,
  makeTemp,
  runCli,
} from '../helpers.js';

/** @type {string[]} */
const temps = [];
after(() => {
  for (const dir of temps) cleanupTemp(dir);
});

test('e2e: --help matches the README contract and --version is 1.0.0', async () => {
  const help = await runCli(['--help']);
  assert.equal(help.status, 0);
  assert.equal(help.stdout, helpText());
  const ver = await runCli(['--version']);
  assert.equal(ver.status, 0);
  assert.equal(ver.stdout.trim(), '1.0.0');
});

test('e2e: good fixtures exit 0 and bad fixtures exit 1', async () => {
  const good = await runCli(['check', join(examplesDir, 'good')]);
  assert.equal(good.status, 0, good.stdout + good.stderr);
  assert.match(good.stdout, /Result: PASS/);
  assertNoSecrets(good.stdout, 'good stdout');

  const bad = await runCli(['check', join(examplesDir, 'bad')]);
  assert.equal(bad.status, 1, bad.stdout + bad.stderr);
  assert.match(bad.stdout, /Result: FAIL/);
  assertNoSecrets(bad.stdout, 'bad stdout');
  assertNoSecrets(bad.stderr, 'bad stderr');
});

test('e2e: missing path exits 2 and a missing command exits 2', async () => {
  const missing = await runCli(['check', join(examplesDir, 'definitely-not-here')]);
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /does not exist/);
  const none = await runCli([]);
  assert.equal(none.status, 2);
  assert.match(none.stderr, /missing command/);
});

test('e2e: empty directory exits 0 with scanned=0 and leaves no leftovers', async () => {
  const dir = makeTemp('cassette-guard-e2e-empty-');
  temps.push(dir);
  const before = readdirSync(dir);
  const result = await runCli(['check', dir]);
  const after = readdirSync(dir);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /scanned=0/);
  assert.deepEqual(before, []);
  assert.deepEqual(after, []);
});

test('e2e: --json for bad fixtures contains no unmasked secrets', async () => {
  const result = await runCli(['check', join(examplesDir, 'bad'), '--json']);
  assert.equal(result.status, 1);
  assertNoSecrets(result.stdout, '--json bad');
  assertNoSecrets(result.stderr, '--json bad stderr');
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, false);
  assert.equal(report.exitCode, 1);
  assert.ok(Array.isArray(report.findings) && report.findings.length > 0);
  assert.equal(JSON.stringify(report).includes('cgdemo_'), false);
});

test('e2e: --demo does not leave temp leftovers outside a cleaned prefix', async () => {
  const marker = 'cassette-guard-demo-';
  const before = new Set(readdirSync(tmpdir()).filter((n) => n.startsWith(marker)));
  const result = await runCli(['--demo']);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assertNoForbidden(result.stdout, 'e2e --demo');
  assertNoSecrets(result.stdout, 'e2e --demo');
  const after = readdirSync(tmpdir()).filter((n) => n.startsWith(marker));
  const leftover = after.filter((n) => !before.has(n));
  assert.deepEqual(leftover, []);
});

test('e2e: corrupt cassettes exit 1; skipped non-cassettes do not', async () => {
  const corrupt = await runCli(['check', join(examplesDir, 'corrupt')]);
  assert.equal(corrupt.status, 1);
  assert.match(corrupt.stdout, /cassette-corrupt/);
  const misc = await runCli(['check', join(examplesDir, 'misc')]);
  assert.equal(misc.status, 0);
  assert.match(misc.stdout, /scanned=0/);
});
