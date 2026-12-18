import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function packageRoot() {
  return join(dirname(fileURLToPath(import.meta.url)), '..');
}

export function packageInfo() {
  const pkgPath = join(packageRoot(), 'package.json');
  return JSON.parse(readFileSync(pkgPath, 'utf8'));
}

export function helpText() {
  const { version } = packageInfo();
  return `cassette-guard ${version}

Offline checker for recorded HTTP test fixtures (HAR 1.2, nock.back,
Ruby VCR / VCR.py YAML, and Polly.js HAR-family recordings). Reports
unmasked credentials in request/response headers and URLs. It does not
replay traffic, open ports, or make network requests.

Usage:
  cassette-guard <command> [options]
  cassette-guard --demo
  cassette-guard --help
  cassette-guard --version

Commands:
  check [dir]        Scan fixtures under [dir] (default: current directory)

Options:
  --dir <path>       Scan directory (alternative to the check operand)
  --json             Print the report as JSON
  --help, -h         Show this help
  --version, -v      Show the version
  --demo             Run the built-in good / bad fixture walkthrough

Exit codes:
  0   No unmasked credentials (including an empty tree with scanned=0),
      or --help / --version / --demo succeeded
  1   Unmasked credentials, a corrupt cassette, or --demo did not
      observe the expected good pass and bad failures
  2   Usage error (missing command, missing path, unknown option, or
      conflicting arguments)

Examples:
  cassette-guard check
  cassette-guard check .
  cassette-guard check ./examples/good
  cassette-guard check --dir ./examples/bad --json
  cassette-guard --demo
`;
}

export function versionText() {
  return packageInfo().version;
}
