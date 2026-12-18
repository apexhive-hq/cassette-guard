# Changelog

## 1.0.0 — 2026-11-30

Initial MIT release of the cassette-guard CLI.

- `check [dir]` scans a local directory for recorded HTTP fixtures and reports unmasked credentials. Supported formats are detected from content: HAR 1.2 (including Playwright exports), nock.back JSON, Ruby VCR / VCR.py YAML (`http_interactions` / `interactions`), and Polly.js HAR-family recordings.
- Error-level rules cover request/response `Authorization`, `Proxy-Authorization`, `Cookie`, `Set-Cookie`, `X-API-Key`, and `X-Auth-Token` headers; URL userinfo; query keys `access_token`, `api_key`, `token`, `password`, `signature`, and `auth` (case-insensitive exact keys); and `file://` or local absolute paths in URLs and headers. Already-redacted placeholders are not flagged. Request/response bodies are out of scope.
- Reports mask secret values. Full credentials are not written to human or JSON output.
- Files that are not a supported format are skipped. Files that claim a supported format but are corrupt fail with `cassette-corrupt`.
- Default scan skips `node_modules`, `.git`, and common pack artifacts such as `dist` and `.tgz`. An empty directory (or a tree with no cassettes) exits 0 with `scanned=0` and leaves no new files. A missing command or a missing / non-directory path exits 2 and does not silently audit the current directory.
- `--json`, `--demo`, `--help`, and `--version` are supported. Exit codes are 0 (clean, including scanned=0, or successful help / version / demo), 1 (unmasked credentials, corrupt cassette, or demo failure), and 2 (usage error).
- `examples/good`, `examples/bad`, `examples/corrupt`, and `examples/misc` are provided in the source tree for acceptance. They are not included in the published file set. `--demo` recreates the good / bad fixtures in a temporary directory when the bundled examples are absent, then deletes them.
- YAML is parsed by a built-in subset parser for typical VCR cassettes. There are no runtime npm dependencies. JSON uses the Node.js built-in parser.
- Tooling: Node.js >= 24 (CI pins 24.20.0), pnpm 12.5.1, `typecheck`, `build:prod`, `test`, and `test:e2e`. The CI workflow does not publish. Tarball bit-for-bit reproducibility is not claimed.

Security and vulnerability reports: ApexHive Labs <apexhive.hq@proton.me>.
