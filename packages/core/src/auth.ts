import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { atomicWriteFile, fileExists, isoNow, readTextIfExists } from './util.js';

/**
 * Optional dashboard passphrase.
 *
 * What this protects: the local HTTP API and dashboard when more than one person
 * uses the machine (or a browser tab is left open). What it cannot protect: the
 * source code — it has to be present to run, so anyone with filesystem access can
 * read it. See the README for the honest trade-offs.
 */

export const MIN_PASSPHRASE_LENGTH = 10;

export interface StoredPassphrase {
  version: 1;
  algorithm: 'scrypt';
  salt: string;
  hash: string;
  createdAt: string;
}

const SCRYPT_N = 16_384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 32;

export function authConfigPath(): string {
  if (process.env.PULSEGRAPH_AUTH_FILE) return resolve(process.env.PULSEGRAPH_AUTH_FILE);
  if (process.env.PULSEGRAPH_HOME) return join(process.env.PULSEGRAPH_HOME, '.pulsegraph', 'auth.json');
  return join(homedir(), '.pulsegraph', 'auth.json');
}

export function hashPassphrase(passphrase: string, salt?: Buffer): StoredPassphrase {
  const saltBuffer = salt ?? randomBytes(16);
  const hash = scryptSync(passphrase.normalize('NFKC'), saltBuffer, KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: 64 * 1024 * 1024,
  });
  return {
    version: 1,
    algorithm: 'scrypt',
    salt: saltBuffer.toString('base64'),
    hash: hash.toString('base64'),
    createdAt: isoNow(),
  };
}

/** Constant-time verification; malformed or tampered records never match. */
export function verifyPassphrase(stored: StoredPassphrase | null, candidate: string): boolean {
  if (!stored || stored.algorithm !== 'scrypt' || !candidate) return false;
  try {
    const salt = Buffer.from(stored.salt, 'base64');
    const expected = Buffer.from(stored.hash, 'base64');
    if (salt.length === 0 || expected.length !== KEY_LENGTH) return false;
    const actual = scryptSync(candidate.normalize('NFKC'), salt, KEY_LENGTH, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
      maxmem: 64 * 1024 * 1024,
    });
    return timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export interface PassphraseStrength {
  ok: boolean;
  problems: string[];
}

export function validatePassphraseStrength(passphrase: string): PassphraseStrength {
  const problems: string[] = [];
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    problems.push(`must be at least ${MIN_PASSPHRASE_LENGTH} characters`);
  }
  const distinct = new Set(passphrase).size;
  if (distinct < 4) problems.push('must contain at least 4 distinct characters');
  if (/^\d+$/.test(passphrase)) problems.push('must not be only digits');
  if (/^(.)\1+$/.test(passphrase)) problems.push('must not be one repeated character');
  return { ok: problems.length === 0, problems };
}

export async function readAuthConfig(): Promise<StoredPassphrase | null> {
  const raw = await readTextIfExists(authConfigPath());
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredPassphrase>;
    if (
      parsed.version !== 1 ||
      parsed.algorithm !== 'scrypt' ||
      typeof parsed.salt !== 'string' ||
      typeof parsed.hash !== 'string'
    ) {
      return null;
    }
    return {
      version: 1,
      algorithm: 'scrypt',
      salt: parsed.salt,
      hash: parsed.hash,
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : isoNow(),
    };
  } catch {
    return null;
  }
}

export async function writeAuthConfig(record: StoredPassphrase): Promise<string> {
  const path = authConfigPath();
  await atomicWriteFile(path, `${JSON.stringify(record, null, 2)}\n`);
  return path;
}

export async function setPassphrase(passphrase: string): Promise<string> {
  const strength = validatePassphraseStrength(passphrase);
  if (!strength.ok) {
    throw new Error(`Passphrase rejected: ${strength.problems.join('; ')}`);
  }
  return writeAuthConfig(hashPassphrase(passphrase));
}

export async function removePassphrase(): Promise<boolean> {
  const path = authConfigPath();
  if (!(await fileExists(path))) return false;
  await fs.rm(path, { force: true });
  return true;
}

export async function hasPassphrase(): Promise<boolean> {
  return (await readAuthConfig()) !== null;
}
