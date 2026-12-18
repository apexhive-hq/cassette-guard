# cassette-guard

[![CI](https://github.com/apexhive-hq/cassette-guard/actions/workflows/ci.yml/badge.svg)](https://github.com/apexhive-hq/cassette-guard/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/cassette-guard)](https://www.npmjs.com/package/cassette-guard)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Offline CLI (`1.0.0`, MIT) that scans recorded HTTP test fixtures (`HAR 1.2`, `nock.back`, Ruby `VCR` / `VCR.py` YAML, and `Polly.js` HAR-family recordings) for unmasked credentials. It only reads local directories and writes redacted reports: no traffic replay, no open listening ports, no outbound network requests, and no full secret values printed to output.

Contact: ApexHive Labs (`apexhive.hq@proton.me`).

## Requirements

- Node.js `>=24` (development and CI pin Node `24.20.0`)
- Zero runtime npm dependencies; built solely on Node.js built-in modules, with a bundled VCR-subset YAML parser (no `js-yaml` or third-party runtime packages).

## Install & Quick Start

Run directly from any directory via npm (no cloning required):

```bash
npx -y cassette-guard --demo
npx -y cassette-guard --help
```

Or install globally from npm:

```bash
npm install -g cassette-guard
cassette-guard check .
```

Or run from source:

```bash
git clone https://github.com/apexhive-hq/cassette-guard.git
cd cassette-guard
pnpm install --frozen-lockfile --ignore-scripts
node bin/cassette-guard.js --help
node bin/cassette-guard.js --demo
```

## CLI

```
cassette-guard 1.0.0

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
```

The block above matches `cassette-guard --help` (and `node bin/cassette-guard.js --help`) 1:1.

- `cassette-guard check` and `cassette-guard check --dir <path>` are equivalent; passing both a different positional path and `--dir` fails with exit code 2.
- `--json` works with both `check` and `--demo`.
- Running `cassette-guard` with no command prints a usage error and exits with exit code 2 instead of silently scanning the current directory. Non-existent or non-directory targets also fail with exit code 2.

## Scan Scope & Skip Rules

`check [dir]` recursively scans regular files inside the target directory and identifies fixture formats by content structure rather than extension alone. The following are skipped by default (case-insensitive):

- Directory segments: `node_modules`, `.git`, `.hg`, `.svn`, `dist`, `build`, `out`, `coverage`, `.next`, `target`, `.tmp`, `.cache`
- Archive filename suffixes: `.tgz`, `.tar.gz`, `.tar`, `.zip`
- Binary files (containing NUL bytes) and files larger than 32 MiB (recorded under skipped rather than treated as usage errors)

Symlinks never escape the scan root. Recordings inside skipped directories are intentionally ignored.

An empty directory (or a tree containing no supported fixtures) exits `0` with `scanned=0` and creates no files.

## Supported Formats

Detection is content-based; filename extensions are used only as hints when a file claims a cassette format but fails to parse:

- **HAR 1.2**: JSON object with `log` where `log.entries` is an array or `log.version` is present (including Playwright `.har` exports).
- **Polly.js (HAR-family)**: HAR structure with Polly markers such as `log._recordingName` or entry `_id` / `_order`.
- **nock.back**: JSON array where entries contain `scope` alongside `path` or `method`.
- **Ruby VCR**: YAML document with a top-level `http_interactions` sequence.
- **VCR.py**: YAML document with a top-level `interactions` sequence.

Non-cassette files (plain JSON configs, generic YAML, text files) are skipped cleanly.

If a file **claims** a supported format (for example `.har`, or JSON containing `"log"`/`"entries"`, or YAML with top-level `http_interactions`) but cannot be parsed or has a broken structure, `cassette-guard` fails with `cassette-corrupt` and exit code `1`.

## Credential Rules (Exit Code 1)

`cassette-guard` inspects request and response URLs and headers (including HAR `cookies`/`queryString`, nock `reqheaders`/`headers`, and VCR `headers`). It does not scan request/response bodies and is not a general source-code secret scanner.

Unmasked matches in the following categories fail with exit code `1`:

1. **Sensitive headers (case-insensitive):** `Authorization`, `Proxy-Authorization`, `Cookie`, `Set-Cookie`, `X-API-Key`, and `X-Auth-Token` (HAR `cookies` arrays map to `Cookie` / `Set-Cookie`).
2. **URL userinfo:** `https://user:pass@host/...`.
3. **Sensitive query parameters (case-insensitive exact key match, so `token_type` is ignored):** `access_token`, `api_key`, `token`, `password`, `signature`, `auth`.
4. **`file://` URLs and local absolute paths in URLs/headers:** Windows drive-letter paths (including user profile directories) and common POSIX root prefixes such as `/tmp/` or `/home/`. Web URL paths like `https://example.com/home/me` are not flagged.

Recognized placeholders such as `Bearer ***`, `****`, `[REDACTED]`, or `<FILTERED>` pass cleanly. Reports always print masked evidence (for example `Bearer ***` or redacted URLs) and never expose full credential values.

## Examples & Package Hygiene

In a cloned source checkout, `examples/` contains `examples/good` (clean/redacted fixtures plus intentionally ignored files inside `node_modules`/`dist`), `examples/bad` (expected credential failures), `examples/corrupt` (expected `cassette-corrupt` failures), and `examples/misc` (non-cassette files skipped with exit `0`):

```bash
node bin/cassette-guard.js check ./examples/good
node bin/cassette-guard.js check ./examples/bad
node bin/cassette-guard.js check ./examples/corrupt
node bin/cassette-guard.js --demo
```

`examples/` is intentionally excluded from `package.json` `files` so synthetic bad fixtures are not shipped inside the npm tarball. When `--demo` runs from a packed npm install without `examples/`, it writes synthetic demo fixtures in a temporary directory and deletes them immediately afterward, printing `examples/good` and `examples/bad` labels without exposing host absolute paths.

`package.json` `files` only ships `bin`, `src`, `LICENSE`, `README.md`, `SECURITY.md`, and `CHANGELOG.md`. Verify the tarball contents anytime with `pnpm pack --dry-run`.

## Development & Tests

```bash
pnpm install --frozen-lockfile --ignore-scripts
pnpm run typecheck
pnpm run build:prod
pnpm test
pnpm run test:e2e
```

- `typecheck` runs `tsc --noEmit -p tsconfig.json` (`allowJs`, `checkJs`, `noImplicitAny`, `strictNullChecks`).
- `build:prod` copies runtime assets into `dist/` and builds + verifies a clean tarball.
- `pnpm test` runs unit tests and `pnpm run test:e2e` runs end-to-end CLI checks against `examples/`.

See [`SECURITY.md`](SECURITY.md) for the security boundary and vulnerability reporting policy, and [`CHANGELOG.md`](CHANGELOG.md) for release notes.

## License

MIT. See [`LICENSE`](LICENSE).
