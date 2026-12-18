import assert from 'node:assert/strict';
import { test } from 'node:test';
import { helpText, versionText } from '../src/helptext.js';
import { assertNoForbidden, assertNoSecrets, runCli } from './helpers.js';

test('--help is real, usable, and free of disallowed language', async () => {
  const result = await runCli(['--help']);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, helpText());
  assert.match(result.stdout, /cassette-guard check/);
  assert.match(result.stdout, /--demo/);
  assert.match(result.stdout, /--json/);
  assert.match(result.stdout, /--version/);
  assert.match(result.stdout, /Exit codes:/);
  assertNoForbidden(result.stdout, '--help');
  assert.equal(result.stderr, '');
});

test('--version prints the package version', async () => {
  const result = await runCli(['--version']);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, `${versionText()}\n`);
  assert.equal(result.stdout.trim(), '1.0.0');
});

test('missing command and unknown options exit 2', async () => {
  const none = await runCli([]);
  assert.equal(none.status, 2);
  assert.match(none.stderr, /missing command/);

  const unknown = await runCli(['--nope']);
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /unknown option/);

  const cmd = await runCli(['scan']);
  assert.equal(cmd.status, 2);
  assert.match(cmd.stderr, /unknown command/);
});

test('--demo proves examples/good passes and examples/bad is caught', async () => {
  const result = await runCli(['--demo']);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /Demo result: PASS/);
  assert.match(result.stdout, /examples\/good/);
  assert.match(result.stdout, /examples\/bad/);
  assert.match(result.stdout, /header-authorization/);
  assert.match(result.stdout, /url-userinfo/);
  assert.match(result.stdout, /local-path/);
  assert.doesNotMatch(result.stdout, /ENOENT/);
  assertNoForbidden(result.stdout, '--demo');
  assertNoSecrets(result.stdout, '--demo');
  assertNoSecrets(result.stderr, '--demo stderr');
});

test('--demo --json reports the same outcome without leaking secrets', async () => {
  const result = await runCli(['--demo', '--json']);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assertNoForbidden(result.stdout, '--demo --json');
  assertNoSecrets(result.stdout, '--demo --json');
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.exitCode, 0);
  assert.equal(payload.good.ok, true);
  assert.equal(payload.bad.ok, false);
  const ids = payload.bad.findings.map((/** @type {{ id: string }} */ f) => f.id);
  for (const id of payload.expectedBadIds) {
    assert.ok(ids.includes(id), `missing ${id}`);
  }
});
