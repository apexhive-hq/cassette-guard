import { parseYamlSubset, YamlParseError, claimsVcrYaml } from './parse-yaml.js';

/**
 * @typedef {'har' | 'polly-har' | 'nock' | 'vcr' | 'vcrpy'} CassetteFormat
 *
 * @typedef {object} DetectedCassette
 * @property {CassetteFormat} format
 * @property {unknown} data
 *
 * @typedef {object} DetectSkip
 * @property {'skip'} kind
 * @property {string} reason
 *
 * @typedef {object} DetectCorrupt
 * @property {'corrupt'} kind
 * @property {string} claimed
 * @property {string} message
 *
 * @typedef {DetectedCassette | DetectSkip | DetectCorrupt} DetectResult
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
export function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * @param {unknown} data
 * @returns {boolean}
 */
export function isHarDocument(data) {
  if (!isPlainObject(data)) return false;
  if (!isPlainObject(data.log)) return false;
  const log = data.log;
  if (Object.prototype.hasOwnProperty.call(log, 'entries') && !Array.isArray(log.entries)) {
    return false;
  }
  if (Array.isArray(log.entries)) return true;
  if (typeof log.version === 'string' || typeof log.version === 'number') return true;
  return false;
}

/**
 * @param {unknown} data
 * @returns {boolean}
 */
export function isPollyHar(data) {
  if (!isHarDocument(data) || !isPlainObject(data) || !isPlainObject(data.log)) return false;
  const log = data.log;
  if (typeof log._recordingName === 'string') return true;
  if (Array.isArray(log.entries) && log.entries.some((e) => isPlainObject(e) && ('_id' in e || '_order' in e))) {
    return true;
  }
  return false;
}

/**
 * @param {unknown} data
 * @returns {boolean}
 */
export function isNockBack(data) {
  if (!Array.isArray(data)) return false;
  if (data.length === 0) return false;
  return data.every((item) => {
    if (!isPlainObject(item)) return false;
    const hasScope = typeof item.scope === 'string';
    const hasPath = typeof item.path === 'string' || typeof item.method === 'string';
    return hasScope && hasPath;
  });
}

/**
 * @param {unknown} data
 * @returns {'vcr' | 'vcrpy' | null}
 */
export function vcrKind(data) {
  if (!isPlainObject(data)) return null;
  if (Array.isArray(data.http_interactions)) return 'vcr';
  if (Array.isArray(data.interactions)) return 'vcrpy';
  return null;
}

/**
 * @param {string} text
 * @returns {boolean}
 */
export function claimsHarJson(text) {
  const s = String(text).replace(/^\uFEFF/, '').trimStart();
  if (!s.startsWith('{')) return false;
  if (/"log"\s*:/.test(s.slice(0, 8000)) && /"(entries|version)"\s*:/.test(s.slice(0, 16000))) {
    return true;
  }
  return false;
}

/**
 * @param {string} text
 * @returns {boolean}
 */
export function claimsNockJson(text) {
  const s = String(text).replace(/^\uFEFF/, '').trimStart();
  if (!s.startsWith('[')) return false;
  // A nock.back cassette is an array of objects that include "scope".
  return /"scope"\s*:/.test(s.slice(0, 16000));
}

/**
 * @param {string} name
 * @returns {string}
 */
export function extensionOf(name) {
  const base = name.replace(/\\/g, '/').split('/').pop() || name;
  const lower = base.toLowerCase();
  const dot = lower.lastIndexOf('.');
  return dot >= 0 ? lower.slice(dot) : '';
}

/**
 * Detect a cassette from file contents. Extension is only used as a hint
 * when JSON/YAML is corrupt (to distinguish "claims this format" from
 * "not a supported format").
 *
 * @param {string} text
 * @param {string} [filename]
 * @returns {DetectResult}
 */
export function detectCassette(text, filename = '') {
  const raw = String(text).replace(/^\uFEFF/, '');
  const ext = extensionOf(filename);
  const trimmed = raw.trim();
  if (!trimmed) {
    return { kind: 'skip', reason: 'empty file' };
  }

  const jsonCandidate = trimmed.startsWith('{') || trimmed.startsWith('[');
  if (jsonCandidate) {
    try {
      const data = JSON.parse(trimmed);
      return classifyParsedJson(data, ext);
    } catch (err) {
      const message = err && err.message ? err.message : 'invalid JSON';
      if (ext === '.har' || claimsHarJson(raw)) {
        return { kind: 'corrupt', claimed: 'har', message: `invalid JSON for a HAR cassette: ${message}` };
      }
      if (claimsNockJson(raw)) {
        return { kind: 'corrupt', claimed: 'nock', message: `invalid JSON for a nock.back cassette: ${message}` };
      }
      if (ext === '.json') {
        return { kind: 'skip', reason: 'JSON is not a supported cassette format (and is invalid)' };
      }
      return { kind: 'skip', reason: 'not a supported cassette format' };
    }
  }

  const vcrClaim = claimsVcrYaml(raw) || ext === '.yml' || ext === '.yaml'
    ? claimsVcrYaml(raw)
    : false;
  // Extension alone is not a VCR claim: many YAML files are not cassettes.
  if (vcrClaim || looksLikeYaml(raw, ext)) {
    if (vcrClaim) {
      try {
        const data = parseYamlSubset(raw);
        const kind = vcrKind(data);
        if (kind) {
          return { format: kind, data };
        }
        if (isPlainObject(data) && Object.prototype.hasOwnProperty.call(data, 'http_interactions')) {
          return {
            kind: 'corrupt',
            claimed: 'vcr',
            message: 'VCR cassette http_interactions must be a sequence',
          };
        }
        if (isPlainObject(data) && Object.prototype.hasOwnProperty.call(data, 'interactions')) {
          return {
            kind: 'corrupt',
            claimed: 'vcrpy',
            message: 'VCR.py cassette interactions must be a sequence',
          };
        }
        return { kind: 'skip', reason: 'YAML is not a VCR / VCR.py cassette' };
      } catch (err) {
        const message = err instanceof YamlParseError || (err && err.message) ? err.message : 'invalid YAML';
        return { kind: 'corrupt', claimed: 'vcr', message: `invalid YAML for a VCR cassette: ${message}` };
      }
    }
    if (looksLikeYaml(raw, ext)) {
      // Try parse only to see if a non-claim YAML happens to be a cassette
      // after all (e.g. unusual key order already handled by claimsVcrYaml).
      try {
        const data = parseYamlSubset(raw);
        const kind = vcrKind(data);
        if (kind) return { format: kind, data };
      } catch {
        // Not a claimed VCR document; skip rather than fail.
      }
      return { kind: 'skip', reason: 'YAML is not a VCR / VCR.py cassette' };
    }
  }

  return { kind: 'skip', reason: 'not a supported cassette format' };
}

/**
 * @param {unknown} data
 * @param {string} ext
 * @returns {DetectResult}
 */
function classifyParsedJson(data, ext) {
  if (isHarDocument(data)) {
    if (isHarCorruptShape(data)) {
      return { kind: 'corrupt', claimed: isPollyHar(data) ? 'polly-har' : 'har', message: 'HAR log.entries must be an array of objects' };
    }
    if (isPollyHar(data)) return { format: 'polly-har', data };
    return { format: 'har', data };
  }
  if (isNockBack(data)) {
    return { format: 'nock', data };
  }
  // A JSON object that has log but is not a valid HAR (e.g. log is a string)
  // is treated as a failed HAR claim when the file extension is .har or log
  // looks like a HAR attempt.
  if (isPlainObject(data) && Object.prototype.hasOwnProperty.call(data, 'log')) {
    return { kind: 'corrupt', claimed: 'har', message: 'HAR document must contain a log object with entries or version' };
  }
  if (Array.isArray(data) && data.length > 0 && data.some((item) => isPlainObject(item) && typeof item.scope === 'string')) {
    return { kind: 'corrupt', claimed: 'nock', message: 'nock.back cassette items must each have scope and path or method' };
  }
  if (ext === '.har') {
    return { kind: 'corrupt', claimed: 'har', message: 'file extension is .har but the JSON is not a HAR 1.2 document' };
  }
  return { kind: 'skip', reason: 'JSON is not a supported cassette format' };
}

/**
 * @param {unknown} data
 * @returns {boolean}
 */
function isHarCorruptShape(data) {
  if (!isPlainObject(data) || !isPlainObject(data.log)) return true;
  const { entries } = data.log;
  if (entries == null) return false;
  if (!Array.isArray(entries)) return true;
  return entries.some((item) => item != null && typeof item !== 'object');
}

/**
 * @param {string} raw
 * @param {string} ext
 * @returns {boolean}
 */
function looksLikeYaml(raw, ext) {
  if (ext === '.yml' || ext === '.yaml') return true;
  const t = raw.trimStart();
  if (t.startsWith('---')) return true;
  return false;
}

/**
 * @param {DetectResult} result
 * @returns {result is DetectedCassette}
 */
export function isDetectedCassette(result) {
  return Boolean(result) && 'format' in result && !('kind' in result);
}
