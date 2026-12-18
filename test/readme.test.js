import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { helpText } from '../src/helptext.js';
import { FORBIDDEN, packageRoot, SECRET_VALUES } from './helpers.js';

test('public README is professional and does not leak internal wording or host paths', () => {
  const readme = readFileSync(join(packageRoot, 'README.md'), 'utf8');
  assert.match(readme, /# cassette-guard/);
  assert.match(readme, /node bin\/cassette-guard\.js --help/);
  assert.match(readme, /--demo/);
  assert.match(readme, /--json/);
  assert.match(readme, /examples\/good/);
  assert.match(readme, /examples\/bad/);
  assert.match(readme, /MIT/);
  assert.match(readme, /pnpm install --frozen-lockfile --ignore-scripts/);
  assert.match(readme, /typecheck/);
  assert.match(readme, /build:prod/);
  assert.match(readme, /test:e2e/);
  assert.match(readme, /SECURITY\.md/);
  assert.match(readme, /CHANGELOG\.md/);
  assert.match(readme, /exit code 2|exit code \*\*2\*\*/i);
  for (const phrase of FORBIDDEN) {
    assert.equal(readme.includes(phrase), false, `README contains forbidden phrase: ${phrase}`);
  }
  for (const secret of SECRET_VALUES) {
    assert.equal(readme.includes(secret), false, `README leaked a demo secret`);
  }
});

test('SECURITY.md and CHANGELOG.md are professional and do not leak internal wording or host paths', () => {
  for (const name of ['SECURITY.md', 'CHANGELOG.md']) {
    const path = join(packageRoot, name);
    assert.equal(existsSync(path), true, `missing ${name}`);
    const text = readFileSync(path, 'utf8');
    assert.match(text, /1\.0\.0/);
    assert.match(text, /apexhive\.hq@proton\.me/);
    for (const phrase of FORBIDDEN) {
      assert.equal(text.includes(phrase), false, `${name} contains forbidden phrase: ${phrase}`);
    }
    for (const secret of SECRET_VALUES) {
      assert.equal(text.includes(secret), false, `${name} leaked a demo secret`);
    }
  }
});

test('README CLI fence is 1:1 with --help output', () => {
  const readme = readFileSync(join(packageRoot, 'README.md'), 'utf8').replace(/\r\n/g, '\n');
  const start = readme.indexOf('## CLI');
  assert.ok(start >= 0);
  const fenceStart = readme.indexOf('```\n', start);
  const fenceEnd = readme.indexOf('\n```', fenceStart + 4);
  assert.ok(fenceStart >= 0 && fenceEnd > fenceStart);
  const fence = readme.slice(fenceStart + 4, fenceEnd);
  assert.equal(fence, helpText().replace(/\r\n/g, '\n').replace(/\n$/, ''));
});
