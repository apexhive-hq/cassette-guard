import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { cleanupTemp, makeTemp, packageRoot } from './helpers.js';
import { packToDestination, pollutionForPackedPath } from '../scripts/pack-utils.mjs';

/** @type {string[]} */
const temps = [];
after(() => {
  for (const dir of temps) cleanupTemp(dir);
});

test('local pack of cassette-guard is clean (no publish)', () => {
  const dest = makeTemp('cassette-guard-pack-');
  temps.push(dest);
  const packed = packToDestination(packageRoot, dest);
  assert.equal(packed.ok, true, packed.detail);
  assert.ok(packed.tarball && existsSync(packed.tarball), packed.detail);
  const names = new Set(packed.files);
  for (const required of [
    'LICENSE',
    'README.md',
    'SECURITY.md',
    'CHANGELOG.md',
    'package.json',
    'bin/cassette-guard.js',
    'src/cli.js',
  ]) {
    assert.ok(names.has(required), `tarball missing ${required}: ${[...names].join(', ')}`);
  }
  for (const name of packed.files) {
    assert.equal(pollutionForPackedPath(name), null, `tarball contains polluted path ${name}`);
    assert.equal(name.startsWith('test/'), false, name);
    assert.equal(name.startsWith('tests/'), false, name);
    assert.equal(name.startsWith('examples/'), false, name);
    assert.equal(name.startsWith('.github/'), false, name);
    assert.equal(name.endsWith('pnpm-lock.yaml'), false, name);
    assert.equal(name.endsWith('.env'), false, name);
    assert.equal(/[^\x00-\x7F]/.test(name), false, `non-ASCII path in tarball: ${name}`);
  }
  const tarballName = packed.tarball.replace(/\\/g, '/').split('/').pop() || '';
  assert.match(tarballName, /cassette-guard-1\.0\.0/);
});

test('local pack works when the destination path contains spaces', () => {
  const parent = makeTemp('cassette-guard-pack-space-');
  temps.push(parent);
  const dest = join(parent, 'dest dir');
  mkdirSync(dest);
  const packed = packToDestination(packageRoot, dest);
  assert.equal(packed.ok, true, packed.detail);
  assert.ok(packed.tarball && existsSync(packed.tarball), packed.detail);
  assert.match(packed.tarball.replace(/\\/g, '/'), /dest dir\//);
  const tarballName = packed.tarball.replace(/\\/g, '/').split('/').pop() || '';
  assert.match(tarballName, /cassette-guard-1\.0\.0/);
});
