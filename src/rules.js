import { POSIX_LOCAL_PREFIXES, SENSITIVE_HEADERS, SENSITIVE_QUERY_KEYS } from './constants.js';
import { isAlreadyMasked, isUserinfoMasked, looksLikeLocalPath, maskSecret, maskUrl, urlHasLocalPath } from './mask.js';
import { isPlainObject } from './detect.js';

/**
 * @typedef {object} Finding
 * @property {string} id
 * @property {'error'} severity
 * @property {string} path
 * @property {string} [location]
 * @property {string} message
 * @property {string} [evidence]
 */

/**
 * @param {string} path
 * @param {import('./detect.js').CassetteFormat} format
 * @param {unknown} data
 * @returns {Finding[]}
 */
export function findingsForCassette(path, format, data) {
  if (format === 'har' || format === 'polly-har') {
    return scanHar(path, data);
  }
  if (format === 'nock') {
    return scanNock(path, data);
  }
  if (format === 'vcr' || format === 'vcrpy') {
    return scanVcr(path, format, data);
  }
  return [];
}

/**
 * @param {string} path
 * @param {unknown} data
 * @returns {Finding[]}
 */
function scanHar(path, data) {
  /** @type {Finding[]} */
  const out = [];
  if (!isPlainObject(data) || !isPlainObject(data.log) || !Array.isArray(data.log.entries)) {
    return out;
  }
  data.log.entries.forEach((entry, index) => {
    if (!isPlainObject(entry)) return;
    const loc = `log.entries[${index}]`;
    if (isPlainObject(entry.request)) {
      scanHarMessage(out, path, `${loc}.request`, entry.request, 'request');
    }
    if (isPlainObject(entry.response)) {
      scanHarMessage(out, path, `${loc}.response`, entry.response, 'response');
    }
  });
  return out;
}

/**
 * @param {Finding[]} out
 * @param {string} path
 * @param {string} loc
 * @param {Record<string, unknown>} msg
 * @param {'request' | 'response'} side
 */
function scanHarMessage(out, path, loc, msg, side) {
  if (typeof msg.url === 'string') {
    scanUrl(out, path, `${loc}.url`, msg.url);
  }
  const headers = Array.isArray(msg.headers) ? msg.headers : [];
  headers.forEach((header, i) => {
    if (!isPlainObject(header)) return;
    const name = typeof header.name === 'string' ? header.name : '';
    const value = header.value == null ? '' : String(header.value);
    scanHeader(out, path, `${loc}.headers[${i}]`, name, value);
  });
  const cookies = Array.isArray(msg.cookies) ? msg.cookies : [];
  cookies.forEach((cookie, i) => {
    if (!isPlainObject(cookie)) return;
    const name = typeof cookie.name === 'string' ? cookie.name : '';
    const value = cookie.value == null ? '' : String(cookie.value);
    if (isAlreadyMasked(value) && isAlreadyMasked(name)) return;
    const id = side === 'response' ? 'header-set-cookie' : 'header-cookie';
    const headerName = side === 'response' ? 'Set-Cookie' : 'Cookie';
    out.push(
      makeFinding(
        id,
        path,
        `${loc}.cookies[${i}]`,
        `Unmasked ${headerName} cookie ${name || '(unnamed)'}: ${maskSecret(value)}`,
        maskSecret(value),
      ),
    );
  });
  if (Array.isArray(msg.queryString)) {
    msg.queryString.forEach((pair, i) => {
      if (!isPlainObject(pair)) return;
      const name = typeof pair.name === 'string' ? pair.name : '';
      const value = pair.value == null ? '' : String(pair.value);
      scanQueryPair(out, path, `${loc}.queryString[${i}]`, name, value);
    });
  }
}

/**
 * @param {string} path
 * @param {unknown} data
 * @returns {Finding[]}
 */
function scanNock(path, data) {
  /** @type {Finding[]} */
  const out = [];
  if (!Array.isArray(data)) return out;
  data.forEach((item, index) => {
    if (!isPlainObject(item)) return;
    const loc = `[${index}]`;
    const scope = typeof item.scope === 'string' ? item.scope : '';
    const route = typeof item.path === 'string' ? item.path : '';
    if (scope) scanUrl(out, path, `${loc}.scope`, scope);
    if (route) {
      const combined = combineScopePath(scope, route);
      scanUrl(out, path, `${loc}.path`, combined || route);
    }
    scanHeaderMap(out, path, `${loc}.reqheaders`, item.reqheaders);
    scanHeaderMap(out, path, `${loc}.headers`, item.headers);
    if (isPlainObject(item.rawHeaders)) {
      scanHeaderMap(out, path, `${loc}.rawHeaders`, item.rawHeaders);
    }
  });
  return out;
}

/**
 * @param {string} scope
 * @param {string} route
 * @returns {string}
 */
function combineScopePath(scope, route) {
  if (!route) return scope;
  if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(route)) return route;
  if (!scope) return route;
  try {
    return new URL(route, scope.endsWith('/') ? scope : `${scope}/`).href;
  } catch {
    return `${scope}${route}`;
  }
}

/**
 * @param {string} path
 * @param {import('./detect.js').CassetteFormat} format
 * @param {unknown} data
 * @returns {Finding[]}
 */
function scanVcr(path, format, data) {
  /** @type {Finding[]} */
  const out = [];
  if (!isPlainObject(data)) return out;
  const key = format === 'vcrpy' ? 'interactions' : 'http_interactions';
  const list = data[key];
  if (!Array.isArray(list)) return out;
  list.forEach((item, index) => {
    if (!isPlainObject(item)) return;
    const loc = `${key}[${index}]`;
    if (isPlainObject(item.request)) scanVcrMessage(out, path, `${loc}.request`, item.request);
    if (isPlainObject(item.response)) scanVcrMessage(out, path, `${loc}.response`, item.response);
  });
  return out;
}

/**
 * @param {Finding[]} out
 * @param {string} path
 * @param {string} loc
 * @param {Record<string, unknown>} msg
 */
function scanVcrMessage(out, path, loc, msg) {
  if (typeof msg.uri === 'string') scanUrl(out, path, `${loc}.uri`, msg.uri);
  if (typeof msg.url === 'string') scanUrl(out, path, `${loc}.url`, msg.url);
  if (msg.headers != null) scanHeaderMap(out, path, `${loc}.headers`, msg.headers);
}

/**
 * @param {Finding[]} out
 * @param {string} path
 * @param {string} loc
 * @param {unknown} headers
 */
function scanHeaderMap(out, path, loc, headers) {
  if (headers == null) return;
  if (Array.isArray(headers)) {
    // Possible shapes: ['Name', 'value', ...] or [{name, value}] or [['Name','value']]
    for (let i = 0; i < headers.length; i += 1) {
      const item = headers[i];
      if (isPlainObject(item)) {
        const name = typeof item.name === 'string' ? item.name : typeof item.key === 'string' ? item.key : '';
        const value = item.value == null ? '' : String(item.value);
        if (name) scanHeader(out, path, `${loc}[${i}]`, name, value);
        continue;
      }
      if (Array.isArray(item) && item.length >= 2) {
        scanHeader(out, path, `${loc}[${i}]`, String(item[0]), String(item[1]));
        continue;
      }
      if (typeof item === 'string' && typeof headers[i + 1] === 'string' && i % 2 === 0) {
        scanHeader(out, path, `${loc}[${i}]`, item, String(headers[i + 1]));
        i += 1;
      }
    }
    return;
  }
  if (!isPlainObject(headers)) return;
  for (const [name, raw] of Object.entries(headers)) {
    const values = Array.isArray(raw) ? raw : [raw];
    values.forEach((value, i) => {
      if (value == null) return;
      const suffix = values.length > 1 ? `[${i}]` : '';
      scanHeader(out, path, `${loc}.${name}${suffix}`, name, String(value));
    });
  }
}

/**
 * @param {Finding[]} out
 * @param {string} path
 * @param {string} loc
 * @param {string} name
 * @param {string} value
 */
function scanHeader(out, path, loc, name, value) {
  const lower = String(name).toLowerCase();
  const id = SENSITIVE_HEADERS[/** @type {keyof typeof SENSITIVE_HEADERS} */ (lower)];
  if (id) {
    if (!isAlreadyMasked(value)) {
      out.push(
        makeFinding(
          id,
          path,
          loc,
          `Unmasked ${name} header: ${maskSecret(value)}`,
          maskSecret(value),
        ),
      );
    }
  }
  if (urlHasLocalPath(value) || looksLikeLocalPath(value)) {
    if (!isAlreadyMasked(value)) {
      out.push(
        makeFinding(
          'local-path',
          path,
          loc,
          `Local file URL or absolute path in ${name} header: ${maskUrl(value, Object.keys(SENSITIVE_QUERY_KEYS))}`,
          maskUrl(value, Object.keys(SENSITIVE_QUERY_KEYS)),
        ),
      );
    }
  }
}

/**
 * @param {Finding[]} out
 * @param {string} path
 * @param {string} loc
 * @param {string} url
 */
function scanUrl(out, path, loc, url) {
  const raw = String(url);
  const keys = Object.keys(SENSITIVE_QUERY_KEYS);
  const masked = maskUrl(raw, keys);

  const userinfo = extractUserinfo(raw);
  if (userinfo && !isUserinfoMasked(userinfo)) {
    out.push(
      makeFinding(
        'url-userinfo',
        path,
        loc,
        `Unmasked URL userinfo: ${masked}`,
        masked,
      ),
    );
  }

  for (const [key, value] of collectQueryPairs(raw)) {
    scanQueryPair(out, path, loc, key, value);
  }

  if (urlHasLocalPath(raw)) {
    const already = isAlreadyMasked(raw) || (/^file:/i.test(raw) && /file:\/\/\*+/.test(maskUrl(raw, keys)));
    // Flag unless the entire URL is a placeholder.
    if (!isAlreadyMasked(raw)) {
      // Avoid duplicate noise when the only local-path signal is a already-masked
      // file://*** placeholder.
      const looksRedacted = /^file:\/\/\*+$/i.test(raw.trim()) || looksLikeLocalPath(raw) && isAlreadyMasked(raw);
      if (!looksRedacted) {
        out.push(
          makeFinding(
            'local-path',
            path,
            loc,
            `Local file URL or absolute path: ${masked}`,
            masked,
          ),
        );
      }
    } else if (already) {
      // already masked, do nothing
    }
  }
}

/**
 * @param {Finding[]} out
 * @param {string} path
 * @param {string} loc
 * @param {string} name
 * @param {string} value
 */
function scanQueryPair(out, path, loc, name, value) {
  const key = String(name);
  const lower = key.toLowerCase();
  const id = SENSITIVE_QUERY_KEYS[/** @type {keyof typeof SENSITIVE_QUERY_KEYS} */ (lower)];
  if (!id) {
    if ((urlHasLocalPath(value) || looksLikeLocalPath(value)) && !isAlreadyMasked(value)) {
      out.push(
        makeFinding(
          'local-path',
          path,
          loc,
          `Local file URL or absolute path in query ${key}: ${maskUrl(value, Object.keys(SENSITIVE_QUERY_KEYS))}`,
          maskUrl(value, Object.keys(SENSITIVE_QUERY_KEYS)),
        ),
      );
    }
    return;
  }
  if (isAlreadyMasked(value)) return;
  out.push(
    makeFinding(
      id,
      path,
      loc,
      `Unmasked query parameter ${key}=${maskSecret(value)}`,
      `${key}=${maskSecret(value)}`,
    ),
  );
}

/**
 * @param {string} url
 * @returns {string | null}
 */
function extractUserinfo(url) {
  const m = String(url).match(/^[A-Za-z][A-Za-z0-9+.-]*:\/\/([^@/?#]*)@/);
  return m ? m[1] : null;
}

/**
 * @param {string} url
 * @returns {Array<[string, string]>}
 */
function collectQueryPairs(url) {
  /** @type {Array<[string, string]>} */
  const pairs = [];
  let parsed = null;
  try {
    if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(url)) {
      parsed = new URL(url);
    } else if (url.startsWith('/') || url.startsWith('?') || url.includes('?')) {
      parsed = new URL(url, 'https://cassette-guard.invalid');
    }
  } catch {
    parsed = null;
  }
  if (parsed) {
    for (const [key, value] of parsed.searchParams) {
      pairs.push([key, value]);
    }
    return pairs;
  }
  const q = String(url).split('?')[1];
  if (!q) return pairs;
  const query = q.split('#')[0];
  for (const part of query.split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    const key = eq >= 0 ? part.slice(0, eq) : part;
    const value = eq >= 0 ? part.slice(eq + 1) : '';
    pairs.push([decodeSafe(key), decodeSafe(value)]);
  }
  return pairs;
}

/**
 * @param {string} value
 * @returns {string}
 */
function decodeSafe(value) {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

/**
 * @param {string} id
 * @param {string} path
 * @param {string} location
 * @param {string} message
 * @param {string} evidence
 * @returns {Finding}
 */
function makeFinding(id, path, location, message, evidence) {
  return {
    id,
    severity: 'error',
    path,
    location,
    message,
    evidence,
  };
}

// Keep the prefix list referenced so a future drift is obvious to typecheck.
void POSIX_LOCAL_PREFIXES;
