import { EXIT_USAGE } from './constants.js';
import { parseArgs } from './args.js';
import { helpText, versionText } from './helptext.js';
import { resolveTargetDir, runCheck } from './check.js';
import { runDemo } from './demo.js';
import { formatHuman, formatJson } from './report.js';

/**
 * @param {string[]} argv
 * @returns {Promise<number>}
 */
export async function runCli(argv) {
  const parsed = parseArgs(argv);
  if (parsed.command === 'help') {
    process.stdout.write(helpText());
    return 0;
  }
  if (parsed.command === 'version') {
    process.stdout.write(`${versionText()}\n`);
    return 0;
  }
  if (parsed.command === 'usage') {
    const msg = parsed.error ? `cassette-guard: ${parsed.error}\n` : 'cassette-guard: invalid arguments\n';
    process.stderr.write(msg);
    process.stderr.write('Use cassette-guard --help for usage.\n');
    return EXIT_USAGE;
  }
  if (parsed.command === 'demo') {
    return runDemo(parsed.json);
  }

  const dir = parsed.dir || '.';
  const resolved = resolveTargetDir(dir);
  if (!resolved.ok) {
    process.stderr.write(`cassette-guard: ${resolved.error}\n`);
    process.stderr.write('Use cassette-guard --help for usage.\n');
    return EXIT_USAGE;
  }

  const report = runCheck(dir);
  if (parsed.json) {
    process.stdout.write(formatJson(report));
  } else {
    process.stdout.write(formatHuman(report));
  }
  return report.exitCode;
}
