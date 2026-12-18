import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Built-in fixtures used by --demo when the source-tree examples/ directory
 * is not present (for example after a packed install). Secrets in the bad
 * tree are synthetic and must never appear unmasked in CLI output.
 *
 * Token values are long, unique, and obviously fake so tests can assert
 * they never leak into reports.
 */
export const DEMO_SECRETS = {
  bearer: 'cgdemo_Bearer_NOTREAL_7f3a9c2e1b84d650',
  cookie: 'cgdemo_Cookie_NOTREAL_sid_aa11bb22cc33',
  apiKey: 'cgdemo_ApiKey_NOTREAL_xk9m2p4q8r',
  authToken: 'cgdemo_AuthToken_NOTREAL_55ee66',
  accessToken: 'cgdemo_AccessToken_NOTREAL_zz99yy88',
  queryToken: 'cgdemo_QueryToken_NOTREAL_tt00',
  password: 'cgdemo_Password_NOTREAL_hunter-demo',
  signature: 'cgdemo_Signature_NOTREAL_deadbeef',
  authQuery: 'cgdemo_AuthQuery_NOTREAL_ok',
  proxy: 'Basic cgdemo_Proxy_NOTREAL_dXNlcjpwYXNz',
  user: 'cgdemo-user',
  pass: 'cgdemo_UserinfoPass_NOTREAL',
  localHeader: 'C:\\Users\\cgdemo\\not-a-real-secret.txt',
  fileUrl: 'file:///tmp/cgdemo/not-a-real-secret.env',
};

export const GOOD_FILES = {
  'har-clean.har': `${JSON.stringify(
    {
      log: {
        version: '1.2',
        creator: { name: 'Playwright', version: '1.49.0' },
        entries: [
          {
            startedDateTime: '2026-01-01T00:00:00.000Z',
            request: {
              method: 'GET',
              url: 'https://api.example.com/v1/status',
              headers: [
                { name: 'Accept', value: 'application/json' },
                { name: 'Authorization', value: 'Bearer ***' },
              ],
              queryString: [],
              cookies: [],
            },
            response: {
              status: 200,
              statusText: 'OK',
              headers: [{ name: 'Content-Type', value: 'application/json' }],
              cookies: [],
            },
          },
        ],
      },
    },
    null,
    2,
  )}\n`,
  'nock-clean.json': `${JSON.stringify(
    [
      {
        scope: 'https://api.example.com:443',
        method: 'GET',
        path: '/v1/status',
        body: '',
        status: 200,
        response: { ok: true },
        reqheaders: { accept: 'application/json', authorization: 'Bearer ***' },
        headers: { 'content-type': 'application/json' },
      },
    ],
    null,
    2,
  )}\n`,
  'vcr-clean.yml': `---
http_interactions:
- request:
    method: get
    uri: https://api.example.com/v1/status
    body:
      encoding: UTF-8
      string: ''
    headers:
      Accept:
      - application/json
      Authorization:
      - Bearer ***
  response:
    status:
      code: 200
      message: OK
    headers:
      Content-Type:
      - application/json
    body:
      encoding: UTF-8
      string: '{"ok":true}'
  recorded_at: Thu, 01 Jan 2026 00:00:00 GMT
recorded_with: VCR 6.0.0
`,
  'vcrpy-clean.yml': `interactions:
- request:
    body: null
    headers:
      Accept:
      - application/json
      Authorization:
      - Bearer ***
    method: GET
    uri: https://api.example.com/v1/status
  response:
    body:
      encoding: utf-8
      string: '{"ok":true}'
    headers:
      Content-Type:
      - application/json
    status: {code: 200, message: OK}
version: 1
`,
  'polly-clean.har': `${JSON.stringify(
    {
      log: {
        version: '1.2',
        _recordingName: 'status',
        entries: [
          {
            _id: 'demo-1',
            _order: 0,
            request: {
              method: 'GET',
              url: 'https://api.example.com/v1/status',
              headers: [{ name: 'Accept', value: 'application/json' }],
              queryString: [],
            },
            response: {
              status: 200,
              headers: [{ name: 'Content-Type', value: 'application/json' }],
            },
          },
        ],
      },
    },
    null,
    2,
  )}\n`,
};

export const IGNORED_SECRET_FILES = {
  'node_modules/fake/leaked.har': `${JSON.stringify({
    log: {
      version: '1.2',
      entries: [
        {
          request: {
            method: 'GET',
            url: 'https://api.example.com/v1/hidden?token=SHOULD_NOT_BE_SCANNED_DEMO',
            headers: [{ name: 'Authorization', value: 'Bearer SHOULD_NOT_BE_SCANNED_DEMO' }],
          },
          response: { status: 200, headers: [] },
        },
      ],
    },
  })}\n`,
  'dist/leaked.har': `${JSON.stringify({
    log: {
      version: '1.2',
      entries: [
        {
          request: {
            method: 'GET',
            url: 'https://api.example.com/v1/hidden?api_key=SHOULD_NOT_BE_SCANNED_DEMO',
            headers: [],
          },
          response: { status: 200, headers: [] },
        },
      ],
    },
  })}\n`,
};

export const BAD_FILES = {
  'har-authorization.har': JSON.stringify(
    {
      log: {
        version: '1.2',
        creator: { name: 'Playwright', version: '1.49.0' },
        entries: [
          {
            request: {
              method: 'GET',
              url: 'https://api.example.com/v1/profile',
              headers: [{ name: 'Authorization', value: `Bearer ${DEMO_SECRETS.bearer}` }],
              queryString: [],
            },
            response: { status: 200, headers: [], cookies: [] },
          },
        ],
      },
    },
    null,
    2,
  ) + '\n',
  'har-cookie-and-set-cookie.har': JSON.stringify(
    {
      log: {
        version: '1.2',
        entries: [
          {
            request: {
              method: 'GET',
              url: 'https://api.example.com/v1/session',
              headers: [{ name: 'Cookie', value: `sid=${DEMO_SECRETS.cookie}` }],
            },
            response: {
              status: 200,
              headers: [{ name: 'Set-Cookie', value: `sid=${DEMO_SECRETS.cookie}; Path=/; HttpOnly` }],
            },
          },
        ],
      },
    },
    null,
    2,
  ) + '\n',
  'nock-query-and-headers.json': JSON.stringify(
    [
      {
        scope: 'https://api.example.com:443',
        method: 'GET',
        path: `/v1/search?access_token=${DEMO_SECRETS.accessToken}&api_key=${DEMO_SECRETS.apiKey}&token=${DEMO_SECRETS.queryToken}&password=${DEMO_SECRETS.password}&signature=${DEMO_SECRETS.signature}&auth=${DEMO_SECRETS.authQuery}`,
        body: '',
        status: 200,
        response: { ok: true },
        reqheaders: {
          'X-API-Key': DEMO_SECRETS.apiKey,
          'X-Auth-Token': DEMO_SECRETS.authToken,
          'Proxy-Authorization': DEMO_SECRETS.proxy,
        },
        headers: {},
      },
    ],
    null,
    2,
  ) + '\n',
  'vcr-set-cookie.yml': `---
http_interactions:
- request:
    method: get
    uri: https://${DEMO_SECRETS.user}:${DEMO_SECRETS.pass}@api.example.com/v1/login
    body:
      encoding: UTF-8
      string: ''
    headers:
      Accept:
      - application/json
  response:
    status:
      code: 200
      message: OK
    headers:
      Set-Cookie:
      - sid=${DEMO_SECRETS.cookie}; path=/; HttpOnly
    body:
      encoding: UTF-8
      string: '{}'
  recorded_at: Thu, 01 Jan 2026 00:00:00 GMT
recorded_with: VCR 6.0.0
`,
  'polly-local-path.har': JSON.stringify(
    {
      log: {
        version: '1.2',
        _recordingName: 'local-file',
        entries: [
          {
            _id: 'demo-local',
            request: {
              method: 'GET',
              url: DEMO_SECRETS.fileUrl,
              headers: [
                { name: 'X-Debug-File', value: DEMO_SECRETS.localHeader },
                { name: 'Accept', value: '*/*' },
              ],
            },
            response: { status: 200, headers: [] },
          },
        ],
      },
    },
    null,
    2,
  ) + '\n',
};

export const CORRUPT_FILES = {
  'broken.har': `{
  "log": {
    "version": "1.2",
    "entries": [
      { "request": { "method": "GET", "url": "https://api.example.com/v1" }
    ]
  }
`,
  'broken-vcr.yml': `---
http_interactions:
- request:
    method: get
    uri: https://api.example.com/v1/status
    headers:
      Accept:
      - application/json
  response:
    status: [this is not: valid: yaml
`,
};

export const MISC_FILES = {
  'notes.txt': 'This is not a cassette.\n',
  'random.json': `${JSON.stringify({ name: 'not-a-cassette', values: [1, 2, 3] }, null, 2)}\n`,
};

/**
 * @param {string} root
 * @param {Record<string, string>} files
 */
export function writeTree(root, files) {
  for (const [rel, body] of Object.entries(files)) {
    const dest = join(root, ...rel.split('/'));
    mkdirSync(join(dest, '..'), { recursive: true });
    writeFileSync(dest, body, 'utf8');
  }
}

/**
 * Materialize the same layout as examples/ for --demo fallback.
 * @param {string} root
 */
export function writeExampleTree(root) {
  writeTree(join(root, 'good'), { ...GOOD_FILES, ...IGNORED_SECRET_FILES });
  writeTree(join(root, 'bad'), BAD_FILES);
  writeTree(join(root, 'corrupt'), CORRUPT_FILES);
  writeTree(join(root, 'misc'), MISC_FILES);
}
