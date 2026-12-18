import { EXIT_FAIL, EXIT_OK } from './constants.js';

/**
 * @param {import('./rules.js').Finding[]} findings
 * @param {{ parseErrors?: object[] }} [extra]
 * @returns {number}
 */
export function exitCodeForReport(findings, extra = {}) {
  if (findings.some((f) => f.severity === 'error')) return EXIT_FAIL;
  if (extra.parseErrors && extra.parseErrors.length > 0) return EXIT_FAIL;
  return EXIT_OK;
}

/**
 * @typedef {object} CheckReport
 * @property {string} dir
 * @property {boolean} ok
 * @property {number} exitCode
 * @property {number} scanned
 * @property {number} skipped
 * @property {number} corrupt
 * @property {{ path: string, format: string }[]} cassettes
 * @property {{ path: string, reason: string }[]} skippedFiles
 * @property {{ path: string, claimed: string, message: string }[]} parseErrors
 * @property {import('./rules.js').Finding[]} findings
 * @property {string} [error]
 */

/**
 * @param {CheckReport} report
 * @returns {string}
 */
export function formatHuman(report) {
  const lines = [];
  lines.push('cassette-guard check');
  lines.push(`Directory: ${report.dir}`);
  lines.push(`Scanned: ${report.scanned}  Skipped: ${report.skipped}  Corrupt: ${report.corrupt}`);
  if (report.error) {
    lines.push(`Error: ${report.error}`);
  }
  lines.push('');
  if (!report.findings || report.findings.length === 0) {
    if (report.scanned === 0 && (!report.parseErrors || report.parseErrors.length === 0)) {
      lines.push('No cassettes found (scanned=0).');
    } else {
      lines.push('No findings.');
    }
  } else {
    for (const finding of report.findings) {
      const loc = finding.location ? ` ${finding.location}` : '';
      lines.push(`ERROR ${finding.id} [${finding.path}]${loc}: ${finding.message}`);
    }
  }
  lines.push('');
  // parseErrors are also represented as cassette-corrupt findings; do not count twice.
  const errors = (report.findings || []).length;
  if (report.ok) {
    lines.push(report.scanned === 0 ? 'Result: PASS (scanned=0)' : 'Result: PASS');
  } else {
    lines.push(`Result: FAIL (${errors} error${errors === 1 ? '' : 's'})`);
  }
  return `${lines.join('\n')}\n`;
}

/**
 * @param {object} report
 * @returns {string}
 */
export function formatJson(report) {
  return `${JSON.stringify(report, null, 2)}\n`;
}
