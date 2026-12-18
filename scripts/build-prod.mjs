import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packToDestination, pollutionForPackedPath } from './pack-utils.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const runtimeItems = ['bin', 'src', 'LICENSE', 'README.md', 'SECURITY.md', 'CHANGELOG.md', 'package.json'];

/**
 * @param {string} dir
 * @param {string} [prefix]
 * @returns {string[]}
 */
function listFiles(dir, prefix = '') {
  /** @type {string[]} */
  const names = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) names.push(...listFiles(join(dir, entry.name), rel));
    else names.push(rel);
  }
  return names.sort();
}

if (existsSync(dist)) {
  rmSync(dist, { recursive: true, force: true });
}
mkdirSync(dist, { recursive: true });

for (const item of runtimeItems) {
  const from = join(root, item);
  if (!existsSync(from)) throw new Error(`build:prod missing source item: ${item}`);
  cpSync(from, join(dist, item), { recursive: true });
}

const packed = packToDestination(root, dist);
if (!packed.ok || !packed.tarball) {
  throw new Error(`build:prod pack failed: ${packed.detail}`);
}

const tarballName = packed.tarball.replace(/\\/g, '/').split('/').pop() || '';
if (!tarballName.startsWith('cassette-guard-1.0.0') || !tarballName.endsWith('.tgz')) {
  throw new Error(`build:prod unexpected tarball name: ${tarballName}`);
}
if (!existsSync(packed.tarball) || statSync(packed.tarball).size < 1000) {
  throw new Error('build:prod did not write a usable cassette-guard-1.0.0 tarball');
}

const required = [
  'bin/cassette-guard.js',
  'LICENSE',
  'README.md',
  'SECURITY.md',
  'CHANGELOG.md',
  'package.json',
  'src/cli.js',
];
const missing = required.filter((name) => !packed.files.includes(name));
if (missing.length > 0) {
  throw new Error(`build:prod tarball missing: ${missing.join(', ')}`);
}

const forbidden = packed.files.filter((name) => pollutionForPackedPath(name));
if (forbidden.length > 0) {
  throw new Error(`build:prod tarball is not clean: ${forbidden.join(', ')}`);
}
const mustStayOut = packed.files.filter(
  (name) =>
    name.startsWith('test/') ||
    name.startsWith('tests/') ||
    name.startsWith('examples/') ||
    name.startsWith('.github/') ||
    name.endsWith('.env') ||
    name.endsWith('.tgz') ||
    name === 'pnpm-lock.yaml',
);
if (mustStayOut.length > 0) {
  throw new Error(`build:prod tarball must not include ${mustStayOut.join(', ')}`);
}

const files = listFiles(dist);
const info = {
  name: 'cassette-guard',
  version: '1.0.0',
  artifactDir: 'dist',
  tarball: tarballName,
  tarballBytes: statSync(packed.tarball).size,
  packedFiles: packed.files,
  files,
};
writeFileSync(join(dist, 'BUILDINFO.json'), `${JSON.stringify(info, null, 2)}\n`, 'utf8');
process.stdout.write(
  `build:prod wrote ${files.length} artifact(s) under dist/, including ${tarballName} (${info.tarballBytes} bytes, ${packed.files.length} packed files)\n`,
);
