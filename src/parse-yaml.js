/**
 * Minimal YAML subset parser sufficient for typical Ruby VCR and VCR.py
 * `http_interactions` / `interactions` cassettes. Not a general YAML 1.1/1.2
 * implementation: anchors, aliases, tags, and merge keys are rejected.
 */

export class YamlParseError extends Error {
  /**
   * @param {string} message
   * @param {number} [line]
   */
  constructor(message, line) {
    super(line != null ? `YAML parse error on line ${line}: ${message}` : `YAML parse error: ${message}`);
    this.name = 'YamlParseError';
    this.line = line;
  }
}

/**
 * @param {string} input
 * @returns {unknown}
 */
export function parseYamlSubset(input) {
  const text = String(input).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const parser = new Parser(text);
  return parser.parseDocument();
}

class Parser {
  /**
   * @param {string} text
   */
  constructor(text) {
    this.lines = text.split('\n');
    this.i = 0;
  }

  parseDocument() {
    this.skipEmptyAndDirectives();
    if (this.i >= this.lines.length) return null;
    const indent = this.currentIndent();
    const value = this.parseBlock(indent);
    this.skipEmptyAndDirectives();
    if (this.i < this.lines.length) {
      const line = this.peekMeaningful();
      if (line != null && line.trim() && line.trim() !== '...') {
        throw new YamlParseError('unexpected trailing content', this.i + 1);
      }
    }
    return value;
  }

  skipEmptyAndDirectives() {
    while (this.i < this.lines.length) {
      const raw = this.lines[this.i];
      const trimmed = stripComment(raw).trim();
      if (trimmed === '' || trimmed === '---' || trimmed === '...') {
        this.i += 1;
        continue;
      }
      break;
    }
  }

  /**
   * @returns {string | null}
   */
  peekMeaningful() {
    let j = this.i;
    while (j < this.lines.length) {
      const trimmed = stripComment(this.lines[j]).trim();
      if (trimmed === '' || trimmed === '---' || trimmed === '...') {
        j += 1;
        continue;
      }
      return this.lines[j];
    }
    return null;
  }

  /**
   * @returns {number}
   */
  currentIndent() {
    const line = this.peekMeaningful();
    if (line == null) return 0;
    return indentWidth(line);
  }

  /**
   * @param {number} indent
   * @returns {unknown}
   */
  parseBlock(indent) {
    const line = this.peekMeaningful();
    if (line == null) return null;
    const width = indentWidth(this.lines[this.i]);
    if (width < indent) return null;
    const trimmed = this.lines[this.i].slice(width);
    if (trimmedStartsWithSeq(trimmed)) {
      return this.parseSequence(indent);
    }
    return this.parseMapping(indent);
  }

  /**
   * @param {number} indent
   * @returns {unknown[]}
   */
  parseSequence(indent) {
    /** @type {unknown[]} */
    const items = [];
    while (this.i < this.lines.length) {
      this.skipBlankInBlock(indent);
      if (this.i >= this.lines.length) break;
      const raw = this.lines[this.i];
      if (isCommentOrBlank(raw)) {
        this.i += 1;
        continue;
      }
      const width = indentWidth(raw);
      if (width < indent) break;
      if (width > indent) {
        throw new YamlParseError('invalid indentation in sequence', this.i + 1);
      }
      const trimmed = raw.slice(width);
      if (!trimmedStartsWithSeq(trimmed)) break;
      const afterDash = trimmed.replace(/^-(\s+|$)/, (m) => (m.endsWith(' ') || m.endsWith('\t') ? '' : ''));
      // Compute remainder after `-` plus following spaces (or end).
      const rest = remainderAfterDash(trimmed);
      this.i += 1;
      if (rest === '' || rest == null) {
        const childIndent = this.nextChildIndent(indent);
        if (childIndent != null && childIndent > indent) {
          items.push(this.parseBlock(childIndent));
        } else {
          items.push(null);
        }
        continue;
      }
      if (looksLikeKey(rest)) {
        // Compact mapping on the same line as `- key: value`
        const compact = this.parseMappingFromLine(rest, width + dashPrefixWidth(trimmed), indent);
        items.push(compact);
        continue;
      }
      items.push(this.parseScalarOrFlow(rest, this.i));
    }
    return items;
  }

  /**
   * @param {number} indent
   * @returns {Record<string, unknown>}
   */
  parseMapping(indent) {
    /** @type {Record<string, unknown>} */
    const obj = {};
    while (this.i < this.lines.length) {
      this.skipBlankInBlock(indent);
      if (this.i >= this.lines.length) break;
      const raw = this.lines[this.i];
      if (isCommentOrBlank(raw)) {
        this.i += 1;
        continue;
      }
      const width = indentWidth(raw);
      if (width < indent) break;
      if (width > indent) {
        throw new YamlParseError('invalid indentation in mapping', this.i + 1);
      }
      const trimmed = raw.slice(width);
      if (trimmedStartsWithSeq(trimmed)) break;
      const parsedKey = splitMappingLine(trimmed, this.i + 1);
      this.i += 1;
      obj[parsedKey.key] = this.finishMappingValue(parsedKey.value, width, indent);
    }
    return obj;
  }

  /**
   * Parse a mapping that starts on the remainder of a sequence item line.
   * @param {string} firstLine
   * @param {number} firstColumn
   * @param {number} seqIndent
   * @returns {Record<string, unknown>}
   */
  parseMappingFromLine(firstLine, firstColumn, seqIndent) {
    const parsedKey = splitMappingLine(firstLine, this.i);
    /** @type {Record<string, unknown>} */
    const obj = {};
    const keyIndent = indentWidthOfItem(seqIndent);
    obj[parsedKey.key] = this.finishMappingValue(parsedKey.value, firstColumn, keyIndent);
    // Continue additional keys at the child indent (greater than seq dash indent).
    while (this.i < this.lines.length) {
      this.skipBlankInBlock(keyIndent + 1);
      if (this.i >= this.lines.length) break;
      const raw = this.lines[this.i];
      if (isCommentOrBlank(raw)) {
        this.i += 1;
        continue;
      }
      const width = indentWidth(raw);
      if (width <= seqIndent) break;
      const trimmed = raw.slice(width);
      if (trimmedStartsWithSeq(trimmed)) {
        // A nested sequence at this indent belongs to the last key only if
        // finishMappingValue already consumed it. Seeing it here means the
        // compact first key had an implicit empty value and a block follows
        // — which finishMappingValue should have taken. Stop the mapping.
        break;
      }
      const next = splitMappingLine(trimmed, this.i + 1);
      this.i += 1;
      obj[next.key] = this.finishMappingValue(next.value, width, width);
    }
    return obj;
  }

  /**
   * @param {string} rawValue
   * @param {number} keyColumn
   * @param {number} keyIndent
   * @returns {unknown}
   */
  finishMappingValue(rawValue, keyColumn, keyIndent) {
    const value = rawValue.trim();
    if (value === '|' || value.startsWith('|') || value === '>' || value.startsWith('>')) {
      return this.parseBlockScalar(value, keyIndent);
    }
    if (value === '') {
      const childIndent = this.nextChildIndent(keyIndent);
      if (childIndent != null && childIndent > keyIndent) {
        return this.parseBlock(childIndent);
      }
      // YAML allows a sequence value at the same column as the parent key:
      //   http_interactions:
      //   - request:
      const next = this.peekMeaningful();
      if (next != null && indentWidth(next) === keyIndent) {
        const trimmed = next.slice(keyIndent);
        if (trimmedStartsWithSeq(trimmed)) {
          return this.parseSequence(keyIndent);
        }
      }
      return null;
    }
    return this.parseScalarOrFlow(value, this.i);
  }

  /**
   * @param {string} indicator
   * @param {number} keyIndent
   * @returns {string}
   */
  parseBlockScalar(indicator, keyIndent) {
    const chomp = indicator.includes('+') ? 'keep' : indicator.includes('-') ? 'strip' : 'clip';
    const folded = indicator.trim().startsWith('>');
    /** @type {string[]} */
    const collected = [];
    let minIndent = null;
    while (this.i < this.lines.length) {
      const raw = this.lines[this.i];
      if (raw.trim() === '' && indentWidth(raw) <= keyIndent) {
        // A completely empty line may be part of the scalar; peek further.
        // If the next non-empty line is still indented more than keyIndent, keep it.
        const look = this.lookAheadNonEmpty();
        if (look == null || indentWidth(look) <= keyIndent) break;
        collected.push('');
        this.i += 1;
        continue;
      }
      const width = indentWidth(raw);
      if (width <= keyIndent && raw.trim() !== '') break;
      if (minIndent == null) {
        minIndent = width;
      }
      collected.push(raw.slice(Math.min(minIndent, raw.length)));
      this.i += 1;
    }
    let text = folded ? foldLines(collected) : collected.join('\n');
    if (chomp === 'strip') {
      text = text.replace(/\n+$/, '');
    } else if (chomp === 'clip') {
      text = text.replace(/\n+$/, '') + (collected.length > 0 ? '\n' : '');
      if (collected.length === 0) text = '';
    }
    return text;
  }

  /**
   * @returns {string | null}
   */
  lookAheadNonEmpty() {
    for (let j = this.i; j < this.lines.length; j += 1) {
      if (this.lines[j].trim() !== '') return this.lines[j];
    }
    return null;
  }

  /**
   * @param {number} parentIndent
   * @returns {number | null}
   */
  nextChildIndent(parentIndent) {
    for (let j = this.i; j < this.lines.length; j += 1) {
      const raw = this.lines[j];
      if (isCommentOrBlank(raw)) continue;
      const width = indentWidth(raw);
      if (width <= parentIndent) return null;
      return width;
    }
    return null;
  }

  /**
   * @param {number} indent
   */
  skipBlankInBlock(indent) {
    while (this.i < this.lines.length) {
      const raw = this.lines[this.i];
      if (isCommentOrBlank(raw)) {
        this.i += 1;
        continue;
      }
      break;
    }
  }

  /**
   * @param {string} raw
   * @param {number} lineNo
   * @returns {unknown}
   */
  parseScalarOrFlow(raw, lineNo) {
    const trimmed = stripInlineComment(raw).trim();
    if (trimmed.startsWith('{')) {
      const { value, rest } = parseFlow(trimmed, '{', '}', lineNo);
      if (rest.trim() !== '') {
        throw new YamlParseError('unexpected trailing content after flow mapping', lineNo);
      }
      return value;
    }
    if (trimmed.startsWith('[')) {
      const { value, rest } = parseFlow(trimmed, '[', ']', lineNo);
      if (rest.trim() !== '') {
        throw new YamlParseError('unexpected trailing content after flow sequence', lineNo);
      }
      return value;
    }
    return parsePlainOrQuoted(trimmed, lineNo);
  }
}

/**
 * @param {string} line
 * @returns {number}
 */
function indentWidth(line) {
  let i = 0;
  while (i < line.length) {
    if (line[i] === ' ') {
      i += 1;
      continue;
    }
    if (line[i] === '\t') {
      throw new YamlParseError('tabs are not allowed as indentation', undefined);
    }
    break;
  }
  return i;
}

/**
 * @param {string} line
 * @returns {boolean}
 */
function isCommentOrBlank(line) {
  const t = line.trim();
  return t === '' || t.startsWith('#');
}

/**
 * @param {string} line
 * @returns {string}
 */
function stripComment(line) {
  // Only strip a `#` comment when it is unquoted and preceded by start or space.
  return stripInlineComment(line);
}

/**
 * @param {string} line
 * @returns {string}
 */
function stripInlineComment(line) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inSingle) {
      if (ch === "'" && line[i + 1] === "'") {
        i += 1;
        continue;
      }
      if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === '"') inDouble = false;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '#' && (i === 0 || line[i - 1] === ' ' || line[i - 1] === '\t')) {
      return line.slice(0, i);
    }
  }
  return line;
}

/**
 * @param {string} trimmed
 * @returns {boolean}
 */
function trimmedStartsWithSeq(trimmed) {
  return trimmed === '-' || trimmed.startsWith('- ');
}

/**
 * @param {string} trimmed
 * @returns {string}
 */
function remainderAfterDash(trimmed) {
  if (trimmed === '-') return '';
  if (trimmed.startsWith('- ')) return trimmed.slice(2);
  return trimmed.slice(1).trimStart();
}

/**
 * @param {string} trimmed
 * @returns {number}
 */
function dashPrefixWidth(trimmed) {
  if (trimmed.startsWith('- ')) return 2;
  return 1;
}

/**
 * @param {number} seqIndent
 * @returns {number}
 */
function indentWidthOfItem(seqIndent) {
  return seqIndent + 2;
}

/**
 * @param {string} trimmed
 * @returns {boolean}
 */
function looksLikeKey(trimmed) {
  try {
    splitMappingLine(trimmed, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {string} trimmed
 * @param {number} lineNo
 * @returns {{ key: string, value: string }}
 */
function splitMappingLine(trimmed, lineNo) {
  const t = stripInlineComment(trimmed);
  if (/^[&*]/.test(t.trim()) || t.includes(' !') || t.startsWith('!')) {
    throw new YamlParseError('anchors, aliases, and tags are not supported in this YAML subset', lineNo);
  }
  if (t.startsWith('<<')) {
    throw new YamlParseError('merge keys are not supported in this YAML subset', lineNo);
  }
  let i = 0;
  if (t[0] === '"' || t[0] === "'") {
    const quoted = readQuoted(t, 0, lineNo);
    i = quoted.end;
    skipSpaces();
    if (t[i] !== ':') {
      throw new YamlParseError('expected ":" after quoted key', lineNo);
    }
    i += 1;
    const value = t.slice(i).trimStart();
    return { key: String(quoted.value), value };
  }
  while (i < t.length) {
    if (t[i] === ':' && (i + 1 === t.length || t[i + 1] === ' ' || t[i + 1] === '\t' || t[i + 1] === '#')) {
      const key = t.slice(0, i).trim();
      if (!key) throw new YamlParseError('empty mapping key', lineNo);
      if (key === '?' || key.includes('\t')) {
        throw new YamlParseError('invalid mapping key', lineNo);
      }
      return { key, value: t.slice(i + 1).trimStart() };
    }
    i += 1;
  }
  // Allow a bare `key:` at end of line (already covered) or `key:` without space
  // when the rest is empty. Also `http_version:'1.1'` is unusual; require colon
  // at end for unquoted keys without a following space only if nothing follows.
  if (t.endsWith(':')) {
    const key = t.slice(0, -1).trim();
    if (!key) throw new YamlParseError('empty mapping key', lineNo);
    return { key, value: '' };
  }
  throw new YamlParseError('expected a mapping entry', lineNo);

  function skipSpaces() {
    while (i < t.length && (t[i] === ' ' || t[i] === '\t')) i += 1;
  }
}

/**
 * @param {string} text
 * @param {number} start
 * @param {number} lineNo
 * @returns {{ value: string, end: number }}
 */
function readQuoted(text, start, lineNo) {
  const q = text[start];
  if (q === "'") {
    let i = start + 1;
    let out = '';
    while (i < text.length) {
      if (text[i] === "'" && text[i + 1] === "'") {
        out += "'";
        i += 2;
        continue;
      }
      if (text[i] === "'") {
        return { value: out, end: i + 1 };
      }
      out += text[i];
      i += 1;
    }
    throw new YamlParseError('unterminated single-quoted string', lineNo);
  }
  if (q === '"') {
    let i = start + 1;
    let out = '';
    while (i < text.length) {
      if (text[i] === '\\') {
        const next = text[i + 1];
        const map = {
          n: '\n',
          t: '\t',
          r: '\r',
          b: '\b',
          f: '\f',
          '"': '"',
          '\\': '\\',
          '/': '/',
          ' ': ' ',
        };
        if (next != null && Object.prototype.hasOwnProperty.call(map, next)) {
          out += map[/** @type {keyof typeof map} */ (next)];
          i += 2;
          continue;
        }
        if (next === 'u' && /^[0-9a-fA-F]{4}/.test(text.slice(i + 2))) {
          out += String.fromCharCode(parseInt(text.slice(i + 2, i + 6), 16));
          i += 6;
          continue;
        }
        throw new YamlParseError(`unsupported escape in double-quoted string: \\${next ?? ''}`, lineNo);
      }
      if (text[i] === '"') {
        return { value: out, end: i + 1 };
      }
      out += text[i];
      i += 1;
    }
    throw new YamlParseError('unterminated double-quoted string', lineNo);
  }
  throw new YamlParseError('expected a quoted string', lineNo);
}

/**
 * @param {string} trimmed
 * @param {number} lineNo
 * @returns {unknown}
 */
function parsePlainOrQuoted(trimmed, lineNo) {
  if (trimmed.startsWith("'") || trimmed.startsWith('"')) {
    const q = readQuoted(trimmed, 0, lineNo);
    if (trimmed.slice(q.end).trim() !== '') {
      throw new YamlParseError('unexpected trailing content after quoted scalar', lineNo);
    }
    return q.value;
  }
  if (/^[&*]/.test(trimmed) || trimmed.startsWith('!')) {
    throw new YamlParseError('anchors, aliases, and tags are not supported in this YAML subset', lineNo);
  }
  return parsePlainScalar(trimmed);
}

/**
 * @param {string} raw
 * @returns {unknown}
 */
function parsePlainScalar(raw) {
  const s = raw.trim();
  if (s === '' || s === '~' || s.toLowerCase() === 'null') return null;
  if (s.toLowerCase() === 'true') return true;
  if (s.toLowerCase() === 'false') return false;
  if (/^-?(0|[1-9][0-9]*)$/.test(s)) {
    const n = Number(s);
    if (Number.isSafeInteger(n)) return n;
  }
  // Leave other numbers (floats, versions like 1.2, 1.1) as strings when they
  // are not clearly integers. VCR often stores http_version as '1.1'.
  return s;
}

/**
 * @param {string} text
 * @param {'{' | '['} open
 * @param {'}' | ']'} close
 * @param {number} lineNo
 * @returns {{ value: unknown, rest: string }}
 */
function parseFlow(text, open, close, lineNo) {
  if (text[0] !== open) {
    throw new YamlParseError(`expected "${open}"`, lineNo);
  }
  let i = 1;
  skipWs();
  if (open === '[') {
    /** @type {unknown[]} */
    const arr = [];
    skipWs();
    if (text[i] === ']') {
      return { value: arr, rest: text.slice(i + 1) };
    }
    while (i < text.length) {
      skipWs();
      const item = readFlowValue();
      arr.push(item);
      skipWs();
      if (text[i] === ',') {
        i += 1;
        skipWs();
        if (text[i] === ']') {
          return { value: arr, rest: text.slice(i + 1) };
        }
        continue;
      }
      if (text[i] === ']') {
        return { value: arr, rest: text.slice(i + 1) };
      }
      throw new YamlParseError('expected "," or "]" in flow sequence', lineNo);
    }
    throw new YamlParseError('unterminated flow sequence', lineNo);
  }
  /** @type {Record<string, unknown>} */
  const obj = {};
  skipWs();
  if (text[i] === '}') {
    return { value: obj, rest: text.slice(i + 1) };
  }
  while (i < text.length) {
    skipWs();
    const key = readFlowKey();
    skipWs();
    if (text[i] !== ':') {
      throw new YamlParseError('expected ":" in flow mapping', lineNo);
    }
    i += 1;
    skipWs();
    obj[key] = readFlowValue();
    skipWs();
    if (text[i] === ',') {
      i += 1;
      skipWs();
      if (text[i] === '}') {
        return { value: obj, rest: text.slice(i + 1) };
      }
      continue;
    }
    if (text[i] === '}') {
      return { value: obj, rest: text.slice(i + 1) };
    }
    throw new YamlParseError('expected "," or "}" in flow mapping', lineNo);
  }
  throw new YamlParseError('unterminated flow mapping', lineNo);

  function skipWs() {
    while (i < text.length && (text[i] === ' ' || text[i] === '\t' || text[i] === '\n')) i += 1;
  }

  /**
   * @returns {string}
   */
  function readFlowKey() {
    if (text[i] === '"' || text[i] === "'") {
      const q = readQuoted(text, i, lineNo);
      i = q.end;
      return String(q.value);
    }
    const start = i;
    while (i < text.length && text[i] !== ':' && text[i] !== ',' && text[i] !== '}' && text[i] !== ']') {
      i += 1;
    }
    const key = text.slice(start, i).trim();
    if (!key) throw new YamlParseError('empty flow mapping key', lineNo);
    return key;
  }

  /**
   * @returns {unknown}
   */
  function readFlowValue() {
    skipWs();
    if (text[i] === '{') {
      const sub = parseFlow(text.slice(i), '{', '}', lineNo);
      i += text.slice(i).length - sub.rest.length;
      return sub.value;
    }
    if (text[i] === '[') {
      const sub = parseFlow(text.slice(i), '[', ']', lineNo);
      i += text.slice(i).length - sub.rest.length;
      return sub.value;
    }
    if (text[i] === '"' || text[i] === "'") {
      const q = readQuoted(text, i, lineNo);
      i = q.end;
      return q.value;
    }
    const start = i;
    let depth = 0;
    while (i < text.length) {
      const ch = text[i];
      if (ch === '{' || ch === '[') depth += 1;
      if (ch === '}' || ch === ']') {
        if (depth === 0) break;
        depth -= 1;
      }
      if (depth === 0 && (ch === ',' || ch === '}' || ch === ']')) break;
      i += 1;
    }
    return parsePlainScalar(text.slice(start, i).trim());
  }
}

/**
 * @param {string[]} lines
 * @returns {string}
 */
function foldLines(lines) {
  /** @type {string[]} */
  const paras = [];
  /** @type {string[]} */
  let buf = [];
  const flush = () => {
    if (buf.length) {
      paras.push(buf.join(' '));
      buf = [];
    }
  };
  for (const line of lines) {
    if (line === '') {
      flush();
      paras.push('');
    } else {
      buf.push(line);
    }
  }
  flush();
  return paras.join('\n');
}

/**
 * True when text looks like a VCR / VCR.py cassette at the document level
 * (has http_interactions or interactions as a top-level key), even if the
 * rest of the document is not yet parsed.
 * @param {string} text
 * @returns {boolean}
 */
export function claimsVcrYaml(text) {
  const body = String(text).replace(/^\uFEFF/, '');
  const lines = body.split(/\r\n|\n|\r/);
  for (const line of lines) {
    const t = line.trim();
    if (t === '' || t.startsWith('#') || t === '---' || t === '...') continue;
    if (/^(http_interactions|interactions)\s*:/.test(t)) return true;
    // Nested? Only top-level (no indent) counts as a claim.
    if (/^\s+(http_interactions|interactions)\s*:/.test(line) && indentWidthSafe(line) > 0) {
      continue;
    }
    // A non-matching first real key does not claim VCR by itself.
  }
  // Also accept the keys later in the document at column 0.
  return /^(http_interactions|interactions)\s*:/m.test(
    body
      .split(/\r\n|\n|\r/)
      .filter((l) => !/^\s/.test(l) || l.trim() === '')
      .join('\n')
      .split('\n')
      .filter((l) => !l.startsWith(' ') && !l.startsWith('\t'))
      .join('\n'),
  );
}

/**
 * @param {string} line
 * @returns {number}
 */
function indentWidthSafe(line) {
  let i = 0;
  while (i < line.length && line[i] === ' ') i += 1;
  return i;
}
