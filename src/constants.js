export const EXIT_OK = 0;
export const EXIT_FAIL = 1;
export const EXIT_USAGE = 2;

/** Maximum size of a fixture file that will be read (32 MiB). Larger files are skipped. */
export const MAX_FILE_BYTES = 32 * 1024 * 1024;

/**
 * Directory path segments that are skipped during a scan.
 * Matching is case-insensitive and applies to any segment in the relative path.
 */
export const SKIP_DIR_SEGMENTS = [
  'node_modules',
  '.git',
  '.hg',
  '.svn',
  'dist',
  'build',
  'out',
  'coverage',
  '.next',
  'target',
  '.tmp',
  '.cache',
];

/**
 * File names / suffixes treated as pack artifacts and skipped.
 * Matching is case-insensitive.
 */
export const SKIP_FILE_SUFFIXES = ['.tgz', '.tar.gz', '.tar', '.zip'];

export const SKIP_FILE_NAMES = ['.ds_store', 'thumbs.db'];

/** Header names (lowercase) that must not appear unmasked in request or response. */
export const SENSITIVE_HEADERS = {
  authorization: 'header-authorization',
  'proxy-authorization': 'header-proxy-authorization',
  cookie: 'header-cookie',
  'set-cookie': 'header-set-cookie',
  'x-api-key': 'header-x-api-key',
  'x-auth-token': 'header-x-auth-token',
};

/** Query parameter keys (lowercase) that must not appear unmasked. Exact key match. */
export const SENSITIVE_QUERY_KEYS = {
  access_token: 'query-access-token',
  api_key: 'query-api-key',
  token: 'query-token',
  password: 'query-password',
  signature: 'query-signature',
  auth: 'query-auth',
};

/** POSIX prefixes that, in a header value or a non-http(s) URL, count as a local absolute path. */
export const POSIX_LOCAL_PREFIXES = [
  '/home/',
  '/users/',
  '/etc/',
  '/var/',
  '/tmp/',
  '/root/',
  '/opt/',
  '/usr/',
  '/private/',
  '/system/',
  '/library/',
  '/mnt/',
  '/media/',
];
