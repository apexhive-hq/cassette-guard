import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';

/**
 * Locate npm's JS entry so we can spawn `node npm-cli.js` without a .cmd
 * shim. This is the reliable Windows path when dest directories contain spaces.
 * @param {string} [execPath]
 * @returns {string | null}
 */
export function npmCliPath(execPath = process.execPath) {
  const dir = dirname(execPath);
  const candidates = [
    join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    join(dir, 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    join(dir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    join(dir, '..', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ];
  return candidates.find((p) => existsSync(p)) || null;
}

/**
 * @param {string} name
 * @returns {string}
 */
export function commandName(name) {
  if (process.platform === 'win32' && !name.endsWith('.cmd') && !name.endsWith('.exe')) {
    return `${name}.cmd`;
  }
  return name;
}

/**
 * Quote an argument for `cmd.exe /d /s /c`.
 * @param {string} value
 * @returns {string}
 */
function quoteCmdArg(value) {
  const s = String(value);
  if (s === '') return '""';
  if (!/[\s"&<>|^()%]/.test(s)) return s;
  return `"${s.replace(/"/g, '\\"')}"`;
}

/**
 * Spawn a CLI. On Windows, never spawn an absolute .cmd path with shell:false
 * (Node raises EINVAL). Prefer a bare `pnpm.cmd` name, then `cmd.exe /c` with
 * quoted arguments, then `node npm-cli.js` for npm pack.
 *
 * @param {string} cmd
 * @param {string[]} args
 * @param {{ cwd?: string, timeout?: number }} [opts]
 * @returns {import('node:child_process').SpawnSyncReturns<string>}
 */
export function runCommand(cmd, args, opts = {}) {
  const options = {
    cwd: opts.cwd,
    encoding: /** @type {const} */ ('utf8'),
    timeout: opts.timeout || 120000,
    windowsHide: true,
    env: { ...process.env },
    shell: false,
  };
  const isWin = process.platform === 'win32';
  const bare = isWin ? commandName(cmd) : cmd;

  let result = spawnSync(bare, args, options);
  if (!isWin) return result;
  if (!result.error && result.status === 0) return result;

  const quoted = [quoteCmdArg(bare), ...args.map(quoteCmdArg)].join(' ');
  const viaCmd = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', quoted], options);
  if (!viaCmd.error && viaCmd.status === 0) return viaCmd;

  // Prefer the first result's diagnostic if both failed.
  if (result.error && viaCmd.error) return viaCmd;
  if (result.status !== 0 && viaCmd.status !== 0) {
    return result.stdout || result.stderr ? result : viaCmd;
  }
  return viaCmd.status === 0 ? viaCmd : result;
}

/**
 * List files inside a gzip-compressed ustar/pax tarball (npm pack output).
 * @param {Buffer} buf
 * @returns {string[]}
 */
export function listGzipTarFiles(buf) {
  const data = gunzipSync(buf);
  /** @type {string[]} */
  const files = [];
  let offset = 0;
  /** @type {string | null} */
  let longName = null;
  while (offset + 512 <= data.length) {
    const header = data.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;
    const name = readTarString(header.subarray(0, 100));
    const prefix = readTarString(header.subarray(345, 500));
    const sizeOct = readTarString(header.subarray(124, 136));
    const size = parseInt(sizeOct, 8) || 0;
    const typeFlag = String.fromCharCode(header[156] || 0);
    const full = longName || (prefix ? `${prefix}/${name}` : name);
    longName = null;
    const dataStart = offset + 512;
    if (typeFlag === 'L') {
      // GNU long name
      longName = data.subarray(dataStart, dataStart + size).toString('utf8').replace(/\0+$/, '');
    } else if (typeFlag === '0' || typeFlag === '\0' || typeFlag === '') {
      const rel = full.replace(/^package\//, '').replace(/\\/g, '/');
      if (rel && !rel.endsWith('/')) files.push(rel);
    }
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  return files.sort();
}

/**
 * @param {Buffer} buf
 * @returns {string}
 */
function readTarString(buf) {
  const text = buf.toString('utf8');
  const z = text.indexOf('\0');
  return (z >= 0 ? text.slice(0, z) : text).trim();
}

/**
 * Pack a package into destDir using pnpm pack, falling back to npm pack.
 * Local only; no registry lookup.
 *
 * @param {string} pkgDir
 * @param {string} destDir
 * @returns {{ ok: boolean, tarball?: string, files: string[], detail: string, method?: string }}
 */
export function packToDestination(pkgDir, destDir) {
  const attempts = [
    { method: 'pnpm pack', cmd: 'pnpm', args: ['pack', '--pack-destination', destDir] },
    { method: 'npm pack', cmd: 'npm', args: ['pack', '--pack-destination', destDir] },
  ];
  const npmJs = npmCliPath();
  /** @type {string[]} */
  const details = [];
  if (npmJs) {
    attempts.push({
      method: 'node npm-cli.js pack',
      cmd: process.execPath,
      args: [npmJs, 'pack', '--pack-destination', destDir],
    });
  }
  for (const attempt of attempts) {
    const result = attempt.cmd === process.execPath
      ? spawnSync(process.execPath, attempt.args, {
          cwd: pkgDir,
          encoding: 'utf8',
          timeout: 120000,
          windowsHide: true,
          shell: false,
          env: { ...process.env },
        })
      : runCommand(attempt.cmd, attempt.args, { cwd: pkgDir });
    const stdout = result.stdout || '';
    const stderr = result.stderr || '';
    if (result.status !== 0) {
      details.push(`${attempt.method} failed: ${(stderr || stdout || result.error || '').toString().trim()}`);
      continue;
    }
    const tarball = findNewTarball(destDir, stdout);
    if (!tarball) {
      details.push(`${attempt.method} produced no tarball`);
      continue;
    }
    const files = listGzipTarFiles(readFileSync(tarball)).map((name) => name.replace(/^package\//, ''));
    return {
      ok: true,
      tarball,
      files,
      detail: `${attempt.method} wrote ${tarball}`,
      method: attempt.method,
    };
  }
  return { ok: false, files: [], detail: details.join('; ') || 'pack failed' };
}

/**
 * @param {string} destDir
 * @param {string} stdout
 * @returns {string | null}
 */
function findNewTarball(destDir, stdout) {
  const lines = String(stdout)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i].replace(/^['"]|['"]$/g, '');
    if (line.endsWith('.tgz')) {
      if (existsSync(line)) return line;
      const joined = join(destDir, line.split(/[/\\]/).pop() || line);
      if (existsSync(joined)) return joined;
    }
  }
  const names = existsSync(destDir)
    ? readdirSync(destDir).filter((n) => n.endsWith('.tgz'))
    : [];
  if (names.length === 1) return join(destDir, names[0]);
  if (names.length > 1) {
    const preferred = names.find((n) => n.startsWith('cassette-guard-1.0.0'));
    if (preferred) return join(destDir, preferred);
    return join(destDir, names.sort()[0]);
  }
  return null;
}

/**
 * @param {string} name
 * @returns {string | null}
 */
export function pollutionForPackedPath(name) {
  const posix = name.replace(/\\/g, '/');
  const parts = posix.split('/').filter(Boolean);
  const blocked = new Set(['node_modules', 'dist', 'test', 'tests', '__tests__', 'examples', 'coverage']);
  for (const part of parts) {
    if (blocked.has(part)) return part;
  }
  if (posix.startsWith('.github/')) return '.github';
  if (parts[parts.length - 1] === 'pnpm-lock.yaml') return 'pnpm-lock.yaml';
  if (posix.endsWith('.tgz')) return 'tarball';
  return null;
}

void mkdtempSync;
void tmpdir;
void dirname;
void rmSync;
