const SCHEME_RE = /^(Bearer|Basic|Token|Digest)\s+/i;
const PLACEHOLDER_RE =
  /^(?:\[?(?:REDACTED|FILTERED|MASKED|REMOVED)\]?|<(?:REDACTED|FILTERED|MASKED|REMOVED)>|\*+|•+|x{3,}|X{3,}|\u2026|\.\.\.)$/i;

/**
 * Strip a leading HTTP auth scheme (Bearer, Basic, Token, Digest).
 * @param {string} value
 * @returns {{ scheme: string, rest: string }}
 */
export function splitScheme(value) {
  const s = String(value);
  const m = s.match(SCHEME_RE);
  if (!m) return { scheme: '', rest: s };
  return { scheme: m[0], rest: s.slice(m[0].length) };
}

/**
 * True when a credential-bearing value is already a documented placeholder
 * and therefore must not be reported as unmasked.
 * @param {string} value
 * @returns {boolean}
 */
export function isAlreadyMasked(value) {
  if (value == null) return true;
  const { rest } = splitScheme(String(value));
  const trimmed = rest.trim();
  if (!trimmed) return true;
  if (PLACEHOLDER_RE.test(trimmed)) return true;
  if (trimmed === '***:***' || trimmed === '***') return true;
  return false;
}

/**
 * True when a URL userinfo component is already a placeholder.
 * @param {string} userinfo
 * @returns {boolean}
 */
export function isUserinfoMasked(userinfo) {
  const raw = String(userinfo || '');
  if (!raw) return true;
  const [user, ...passParts] = raw.split(':');
  const pass = passParts.length > 0 ? passParts.join(':') : '';
  const userOk = isAlreadyMasked(decodeSafe(user));
  if (passParts.length === 0) return userOk;
  return userOk && isAlreadyMasked(decodeSafe(pass));
}

/**
 * @param {string} value
 * @returns {string}
 */
function decodeSafe(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Replace a secret with a scheme-preserving placeholder. None of the secret
 * characters are copied into the result.
 * @param {string} value
 * @returns {string}
 */
export function maskSecret(value) {
  const { scheme } = splitScheme(String(value));
  return scheme ? `${scheme}***` : '***';
}

/**
 * Mask userinfo and sensitive query values in a URL string. Also masks
 * file:// paths and local absolute paths that appear in the string.
 * @param {string} url
 * @param {string[]} [sensitiveKeys]
 * @returns {string}
 */
export function maskUrl(url, sensitiveKeys = []) {
  let out = String(url);
  out = out.replace(/^([A-Za-z][A-Za-z0-9+.-]*:\/\/)([^@/?#]*)@/i, (full, prefix, userinfo) => {
    if (isUserinfoMasked(userinfo)) {
      return `${prefix}***@`;
    }
    return `${prefix}***@`;
  });
  out = out.replace(/([?&])([^=&#]+)=([^&#]*)/g, (full, sep, key, val) => {
    const k = decodeSafe(key).toLowerCase();
    if (sensitiveKeys.includes(k)) {
      return `${sep}${key}=***`;
    }
    if (looksLikeLocalPath(decodeSafe(val)) || /^file:/i.test(decodeSafe(val))) {
      return `${sep}${key}=***`;
    }
    return full;
  });
  out = out.replace(/file:\/\/[^\s"'<>]*/gi, 'file://***');
  out = out.replace(/(^|[^A-Za-z0-9+.-])([A-Za-z]:(?:\\|\/)[^\s"'<>]*)/g, '$1***');
  out = out.replace(/(^|[^A-Za-z0-9])(\\\\[^\\/]+\\[^\s"'<>]*)/g, '$1***');
  return out;
}


/**
 * Windows drive or UNC path. Must not match the "s://" in https://...
 * @param {string} value
 * @returns {boolean}
 */
export function looksLikeWindowsPath(value) {
  const s = String(value);
  if (/(?:^|[^A-Za-z0-9+.-])[A-Za-z]:[\\/]/.test(s)) return true;
  if (/(?:^|[^A-Za-z0-9])\\\\[^\\/]+\\/.test(s)) return true;
  return false;
}

/**
 * Whether a string looks like a Windows drive / UNC path or a documented
 * POSIX local absolute path. HTTP(S) URL pathnames are not local paths.
 * @param {string} value
 * @returns {boolean}
 */
export function looksLikeLocalPath(value) {
  const s = String(value).trim();
  if (!s) return false;
  if (/^file:/i.test(s)) return true;
  if (looksLikeWindowsPath(s)) return true;
  const lower = s.toLowerCase();
  // Imported lazily-safe list to avoid a circular import in typings; keep in sync
  // with POSIX_LOCAL_PREFIXES in constants.js.
  const prefixes = [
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
  return prefixes.some((p) => lower.startsWith(p));
}

/**
 * True when a URL string contains a file: scheme, a Windows/UNC path, or
 * (for non-http(s) URLs) a POSIX local absolute path.
 * @param {string} url
 * @returns {boolean}
 */
export function urlHasLocalPath(url) {
  const s = String(url);
  if (/file:/i.test(s)) return true;
  if (looksLikeWindowsPath(s)) return true;
  let parsed;
  try {
    parsed = new URL(s);
  } catch {
    return looksLikeLocalPath(s);
  }
  const protocol = parsed.protocol.toLowerCase();
  if (protocol === 'http:' || protocol === 'https:') {
    // Web pathnames such as https://example.com/home/me are not local files.
    // Still inspect query values and the raw string for embedded drive paths
    // (already handled above) and file: mid-string.
    for (const value of parsed.searchParams.values()) {
      if (looksLikeLocalPath(value) || /^file:/i.test(value)) return true;
    }
    return false;
  }
  return looksLikeLocalPath(parsed.pathname) || looksLikeLocalPath(s);
}
