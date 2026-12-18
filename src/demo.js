import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXIT_FAIL, EXIT_OK } from './constants.js';
import { runCheck } from './check.js';
import { formatHuman, formatJson } from './report.js';

const EXPECTED_BAD_IDS = [
  'header-authorization',
  'header-cookie',
  'header-set-cookie',
  'header-x-api-key',
  'header-x-auth-token',
  'header-proxy-authorization',
  'query-access-token',
  'query-api-key',
  'query-token',
  'query-password',
  'query-signature',
  'query-auth',
  'url-userinfo',
  'local-path',
];

/**
 * @param {string} startDir
 * @returns {string | null}
 */
function findExamplesDir(startDir) {
  const direct = join(startDir, 'examples');
  if (existsSync(join(direct, 'good')) && existsSync(join(direct, 'bad'))) {
    return direct;
  }
  return null;
}

/**
 * @param {import('./report.js').CheckReport} report
 * @param {string[]} requiredIds
 * @returns {string[]}
 */
function missingIds(report, requiredIds) {
  const have = new Set(report.findings.filter((f) => f.severity === 'error').map((f) => f.id));
  return requiredIds.filter((id) => !have.has(id));
}

/**
 * Public demo output must not print host absolute paths.
 * @param {import('./report.js').CheckReport} report
 * @param {string} label
 * @returns {import('./report.js').CheckReport}
 */
function publicReport(report, label) {
  const error = report.error ? String(report.error).split(report.dir).join(label) : report.error;
  return { ...report, dir: label, error };
}

/**
 * @param {boolean} asJson
 * @returns {Promise<number>}
 */
export async function runDemo(asJson) {
  const selfRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
  const bundled = findExamplesDir(selfRoot);
  /** @type {string | null} */
  let temp = null;
  /** @type {string} */
  let examplesDir;
  if (bundled) {
    examplesDir = bundled;
  } else {
    const { writeExampleTree } = await import('./example-fixtures.js');
    temp = mkdtempSync(join(tmpdir(), 'cassette-guard-demo-'));
    writeExampleTree(temp);
    examplesDir = temp;
  }

  try {
    const good = runCheck(join(examplesDir, 'good'));
    const bad = runCheck(join(examplesDir, 'bad'));
    const missing = missingIds(bad, EXPECTED_BAD_IDS);
    const goodOk = good.ok && good.exitCode === EXIT_OK && good.scanned > 0;
    const badOk = !bad.ok && bad.exitCode === EXIT_FAIL && missing.length === 0;
    const ok = goodOk && badOk;

    const goodPub = publicReport(good, 'examples/good');
    const badPub = publicReport(bad, 'examples/bad');

    if (asJson) {
      const payload = {
        ok,
        exitCode: ok ? EXIT_OK : EXIT_FAIL,
        good: goodPub,
        bad: badPub,
        expectedBadIds: EXPECTED_BAD_IDS,
        missingBadIds: missing,
        examplesSource: bundled ? 'bundled' : 'temp-fixtures',
      };
      process.stdout.write(formatJson(payload));
      return ok ? EXIT_OK : EXIT_FAIL;
    }

    const lines = [
      'cassette-guard --demo',
      '',
      '1) examples/good (expected: PASS)',
      formatHuman(goodPub).trimEnd(),
      '',
      '2) examples/bad (expected: FAIL with unmasked credentials)',
      formatHuman(badPub).trimEnd(),
      '',
    ];
    if (!goodOk) {
      lines.push('Demo error: examples/good did not pass.');
    }
    if (!badOk) {
      if (missing.length > 0) {
        lines.push(`Demo error: examples/bad did not report expected findings: ${missing.join(', ')}`);
      } else if (bad.ok) {
        lines.push('Demo error: examples/bad passed, but it must fail.');
      }
    }
    if (ok) {
      lines.push('Demo result: PASS (examples/good passed; examples/bad failed for unmasked credentials).');
    } else {
      lines.push('Demo result: FAIL');
    }
    process.stdout.write(`${lines.join('\n')}\n`);
    return ok ? EXIT_OK : EXIT_FAIL;
  } finally {
    if (temp) {
      rmSync(temp, { recursive: true, force: true });
    }
  }
}

export { EXPECTED_BAD_IDS };
