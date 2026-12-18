# Security Policy

cassette-guard is MIT-licensed software that you run on your own machine. It reads locally recorded HTTP test fixtures (HAR 1.2, nock.back, Ruby VCR / VCR.py YAML, and Polly.js HAR-family recordings) and reports unmasked credentials in request/response headers and URLs. It does not replay those recordings, open listening ports, or make network requests. This document describes the intended security boundary and how to report problems. It is not a guarantee that the software is free of defects, and the software is provided without warranty as stated in the LICENSE.

## Supported versions

The current release is 1.0.0. Security reports against this version are accepted.

## Threat model

cassette-guard is a local, report-only fixture scanner. It is not a traffic proxy, a secret vault, a general source-code secret detector, or a registry client.

- **Local inputs only.** The target is a directory you pass to `cassette-guard check` or `--dir`. The checker never sends the cassette contents anywhere and does not call `npm view` or any other network service as part of the core path.
- **No replay and no ports.** Recorded requests are inspected as files. The tool does not start a mock server, bind a port, or re-issue recorded HTTP calls.
- **Reports are redacted.** Findings printed to stdout, including `--json`, replace credential values and local file paths with placeholders such as `***`. A passing or failing report is not an invitation to paste live secrets into a ticket or a log.
- **What a pass means.** A passing check means that, at that moment, the scanned tree did not contain unmasked values for the documented header, URL userinfo, query-key, and local-path rules, and that no cassette claimed a supported format while being corrupt. It is not a proof that a project is free of secrets in request bodies, source files, or formats this tool does not support.
- **Fixtures are fake.** Files under `examples/bad` (and equivalent `--demo` fixtures) use synthetic tokens. They are not live credentials. Do not replace them with real recordings in the published examples.
- **Temporary files.** `--demo` may reconstruct bundled fixtures in a temporary directory when `examples/` is absent from a packed install, and deletes that directory afterwards.
- **No privileged install.** cassette-guard does not install certificates, drivers, or background services.

## Reporting a vulnerability

Please report security issues privately to ApexHive Labs at apexhive.hq@proton.me.

- Do not include live credentials, production cassettes, or session cookies in the report if you can avoid it. Prefer redacted fixtures that still reproduce the issue.
- Do not assume a public issue tracker exists for this package.
- Include the cassette-guard version (`cassette-guard --version`), the Node.js version, and enough context to reproduce the problem.

We will try to acknowledge reports and to fix confirmed issues in a subsequent release of this source tree.
