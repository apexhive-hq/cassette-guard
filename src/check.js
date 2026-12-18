import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { EXIT_FAIL, EXIT_OK, EXIT_USAGE } from './constants.js';
import { detectCassette, isDetectedCassette } from './detect.js';
import { findingsForCassette } from './rules.js';
import { listScanTargets } from './scan.js';
import { exitCodeForReport } from './report.js';

/**
 * Classify a target path before scanning.
 * @param {string} inputDir
 * @returns {{ ok: true, dir: string } | { ok: false, dir: string, exitCode: number, error: string }}
 */
export function resolveTargetDir(inputDir) {
  const dir = resolve(inputDir || '.');
  if (!existsSync(dir)) {
    return { ok: false, dir, exitCode: EXIT_USAGE, error: `path does not exist: ${dir}` };
  }
  let isDir = false;
  try {
    isDir = statSync(dir).isDirectory();
  } catch {
    isDir = false;
  }
  if (!isDir) {
    return { ok: false, dir, exitCode: EXIT_USAGE, error: `path is not a directory: ${dir}` };
  }
  return { ok: true, dir };
}

/**
 * @param {string} inputDir
 * @returns {import('./report.js').CheckReport}
 */
export function runCheck(inputDir) {
  const resolved = resolveTargetDir(inputDir);
  if (!resolved.ok) {
    return {
      dir: resolved.dir,
      ok: false,
      exitCode: resolved.exitCode,
      scanned: 0,
      skipped: 0,
      corrupt: 0,
      cassettes: [],
      skippedFiles: [],
      parseErrors: [],
      findings: [],
      error: resolved.error,
    };
  }
  const { dir } = resolved;
  const targets = listScanTargets(dir);
  /** @type {import('./report.js').CheckReport['cassettes']} */
  const cassettes = [];
  /** @type {import('./report.js').CheckReport['skippedFiles']} */
  const skippedFiles = [];
  /** @type {import('./report.js').CheckReport['parseErrors']} */
  const parseErrors = [];
  /** @type {import('./rules.js').Finding[]} */
  const findings = [];

  for (const target of targets) {
    if (target.skipReason || target.text == null) {
      skippedFiles.push({ path: target.rel, reason: target.skipReason || 'unreadable' });
      continue;
    }
    const detected = detectCassette(target.text, target.rel);
    if (isDetectedCassette(detected)) {
      cassettes.push({ path: target.rel, format: detected.format });
      findings.push(...findingsForCassette(target.rel, detected.format, detected.data));
      continue;
    }
    if (detected.kind === 'corrupt') {
      parseErrors.push({
        path: target.rel,
        claimed: detected.claimed,
        message: detected.message,
      });
      findings.push({
        id: 'cassette-corrupt',
        severity: 'error',
        path: target.rel,
        message: detected.message,
      });
      continue;
    }
    skippedFiles.push({ path: target.rel, reason: detected.reason });
  }

  const scanned = cassettes.length;
  const corrupt = parseErrors.length;
  const skipped = skippedFiles.length;
  const exitCode = exitCodeForReport(findings, { parseErrors });
  return {
    dir,
    ok: exitCode === EXIT_OK,
    exitCode,
    scanned,
    skipped,
    corrupt,
    cassettes,
    skippedFiles,
    parseErrors,
    findings,
  };
}

export { EXIT_FAIL, EXIT_OK, EXIT_USAGE };
