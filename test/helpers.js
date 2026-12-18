import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { DEMO_SECRETS } from '../src/example-fixtures.js';

export const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
export const binPath = join(packageRoot, 'bin', 'cassette-guard.js');
export const examplesDir = join(packageRoot, 'examples');

export function makeTemp(prefix = 'cassette-guard-test-') {
  return mkdtempSync(join(tmpdir(), prefix));
}

/**
 * @param {string} dir
 */
export function cleanupTemp(dir) {
  if (dir && existsSync(dir)) {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * @param {string[]} args
 * @param {{ cwd?: string, timeout?: number, env?: NodeJS.ProcessEnv }} [options]
 * @returns {Promise<{ status: number | null, stdout: string, stderr: string }>}
 */
export function runCli(args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [binPath, ...args], {
      cwd: options.cwd || packageRoot,
      windowsHide: true,
      env: { ...process.env, ...(options.env || {}) },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`timeout running cassette-guard ${args.join(' ')}`));
    }, options.timeout || 30000);
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

export const FORBIDDEN = [
  'Free MIT',
  '100% free',
  '100% Free',
  'Open-Core',
  'Open Core',
  'x402',
  'Zero Personal Code Paywalls',
  'Founding Batch',
  'steady forever',
  'no fake countdown',
  'KV-backed',
  'C:\\Users\\dev\\',
  'C:/Users/dev/',
  '/Users/dev/',
  '/home/dev/',
  'file:///Users/',
];

/**
 * Synthetic secrets that must never appear in reports, logs, or docs.
 */
export const SECRET_VALUES = Object.values(DEMO_SECRETS);

/**
 * @param {string} text
 * @param {string} label
 */
export function assertNoForbidden(text, label) {
  for (const phrase of FORBIDDEN) {
    if (text.includes(phrase)) {
      throw new Error(`${label} contains forbidden phrase: ${phrase}`);
    }
  }
}

/**
 * @param {string} text
 * @param {string} label
 */
export function assertNoSecrets(text, label) {
  for (const secret of SECRET_VALUES) {
    if (secret && text.includes(secret)) {
      throw new Error(`${label} leaked unmasked secret: ${secret}`);
    }
  }
  if (text.includes('SHOULD_NOT_BE_SCANNED_DEMO')) {
    throw new Error(`${label} leaked a secret from a skipped directory`);
  }
}
