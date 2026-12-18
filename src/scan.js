import { lstatSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { MAX_FILE_BYTES, SKIP_DIR_SEGMENTS, SKIP_FILE_NAMES, SKIP_FILE_SUFFIXES } from './constants.js';

/**
 * @param {string} rel
 * @returns {string}
 */
export function toPosixRel(rel) {
  let value = String(rel || '').replace(/\\/g, '/').trim();
  while (value.startsWith('./')) value = value.slice(2);
  if (value === '.') return '';
  return value.replace(/\/+$/, '');
}

/**
 * @param {string} rel
 * @returns {boolean}
 */
export function shouldSkipRel(rel) {
  const posix = toPosixRel(rel);
  if (!posix) return false;
  const segments = posix.split('/').filter(Boolean);
  const skipDirs = new Set(SKIP_DIR_SEGMENTS.map((s) => s.toLowerCase()));
  for (const seg of segments) {
    if (skipDirs.has(seg.toLowerCase())) return true;
  }
  const base = (segments[segments.length - 1] || '').toLowerCase();
  if (SKIP_FILE_NAMES.includes(base)) return true;
  for (const suffix of SKIP_FILE_SUFFIXES) {
    if (base.endsWith(suffix)) return true;
  }
  return false;
}

/**
 * @typedef {object} ScannedFile
 * @property {string} abs
 * @property {string} rel
 * @property {string} [skipReason]
 * @property {string} [text]
 */

/**
 * Walk a directory tree, skipping ignored path segments and pack artifacts.
 * Does not follow symlinks out of the root (symlink directories are skipped).
 *
 * @param {string} root
 * @returns {ScannedFile[]}
 */
export function listScanTargets(root) {
  /** @type {ScannedFile[]} */
  const out = [];
  /**
   * @param {string} dir
   * @param {string} prefix
   */
  function walk(dir, prefix) {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      out.push({
        abs: dir,
        rel: prefix || '.',
        skipReason: `cannot read directory: ${err && err.message ? err.message : 'error'}`,
      });
      return;
    }
    const sorted = entries.slice().sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of sorted) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const posix = toPosixRel(rel);
      const abs = join(dir, entry.name);
      if (shouldSkipRel(posix)) {
        continue;
      }
      let st;
      try {
        st = lstatSync(abs);
      } catch {
        continue;
      }
      if (st.isSymbolicLink()) {
        // Do not follow symlinks (avoids escaping the scan root).
        continue;
      }
      if (st.isDirectory()) {
        walk(abs, posix);
        continue;
      }
      if (!st.isFile()) continue;
      if (st.size > MAX_FILE_BYTES) {
        out.push({ abs, rel: posix, skipReason: `file larger than ${MAX_FILE_BYTES} bytes` });
        continue;
      }
      let buf;
      try {
        buf = readFileSync(abs);
      } catch (err) {
        out.push({
          abs,
          rel: posix,
          skipReason: `cannot read file: ${err && err.message ? err.message : 'error'}`,
        });
        continue;
      }
      if (buf.includes(0)) {
        out.push({ abs, rel: posix, skipReason: 'binary file' });
        continue;
      }
      out.push({ abs, rel: posix, text: buf.toString('utf8') });
    }
  }
  walk(root, '');
  return out;
}

/**
 * @param {string} root
 * @param {string} abs
 * @returns {string}
 */
export function relToRoot(root, abs) {
  const rel = relative(root, abs);
  if (!rel || rel === '.') return toPosixRel(abs.split(sep).pop() || '');
  return toPosixRel(rel);
}

/**
 * @param {string} dir
 * @returns {boolean}
 */
export function isDirectory(dir) {
  try {
    return statSync(dir).isDirectory();
  } catch {
    return false;
  }
}
