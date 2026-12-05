import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MIN_PASSPHRASE_LENGTH,
  authConfigPath,
  hashPassphrase,
  hasPassphrase,
  readAuthConfig,
  removePassphrase,
  setPassphrase,
  validatePassphraseStrength,
  verifyPassphrase,
} from '../src/index.js';

let home: string;

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'pulsegraph-auth-'));
  process.env.PULSEGRAPH_AUTH_FILE = join(home, 'auth.json');
});

afterEach(async () => {
  delete process.env.PULSEGRAPH_AUTH_FILE;
  await rm(home, { recursive: true, force: true });
});

describe('passphrase hashing', () => {
  it('verifies the same passphrase and rejects a different one', () => {
    const record = hashPassphrase('correct horse battery');
    expect(record.algorithm).toBe('scrypt');
    expect(record.hash).not.toContain('correct horse');
    expect(verifyPassphrase(record, 'correct horse battery')).toBe(true);
    expect(verifyPassphrase(record, 'correct horse batterY')).toBe(false);
  });

  it('salts every record so equal passphrases hash differently', () => {
    const a = hashPassphrase('same-passphrase-here');
    const b = hashPassphrase('same-passphrase-here');
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
    expect(verifyPassphrase(a, 'same-passphrase-here')).toBe(true);
    expect(verifyPassphrase(b, 'same-passphrase-here')).toBe(true);
  });

  it('rejects tampered records and empty candidates', () => {
    const record = hashPassphrase('a-long-enough-pass');
    expect(verifyPassphrase({ ...record, hash: record.hash.slice(0, -4) + 'AAAA' }, 'a-long-enough-pass')).toBe(false);
    expect(verifyPassphrase({ ...record, salt: '' }, 'a-long-enough-pass')).toBe(false);
    expect(verifyPassphrase(record, '')).toBe(false);
    expect(verifyPassphrase(null, 'a-long-enough-pass')).toBe(false);
  });
});

describe('passphrase strength', () => {
  it('accepts a reasonable passphrase', () => {
    expect(validatePassphraseStrength('ledger-quiet-orbit').ok).toBe(true);
  });

  it('rejects short, single-character and numeric-only passphrases', () => {
    expect(validatePassphraseStrength('short').ok).toBe(false);
    expect(validatePassphraseStrength('a'.repeat(MIN_PASSPHRASE_LENGTH + 4)).ok).toBe(false);
    expect(validatePassphraseStrength('1234567890123').ok).toBe(false);
  });

  it('reports every problem at once', () => {
    const result = validatePassphraseStrength('111');
    expect(result.ok).toBe(false);
    expect(result.problems.length).toBeGreaterThanOrEqual(2);
  });
});

describe('passphrase storage', () => {
  it('writes an scrypt record, reads it back and removes it', async () => {
    const path = await setPassphrase('ledger-quiet-orbit');
    expect(path).toBe(authConfigPath());
    expect(await hasPassphrase()).toBe(true);

    const record = await readAuthConfig();
    expect(record?.algorithm).toBe('scrypt');
    expect(verifyPassphrase(record, 'ledger-quiet-orbit')).toBe(true);

    const raw = await readFile(path, 'utf8');
    expect(raw).not.toContain('ledger-quiet-orbit');

    expect(await removePassphrase()).toBe(true);
    expect(await hasPassphrase()).toBe(false);
    expect(await removePassphrase()).toBe(false);
  });

  it('refuses to store a weak passphrase', async () => {
    await expect(setPassphrase('123')).rejects.toThrow(/Passphrase rejected/);
    expect(await hasPassphrase()).toBe(false);
  });

  it('returns null for a corrupt config file', async () => {
    const path = authConfigPath();
    await setPassphrase('ledger-quiet-orbit');
    await rm(path);
    const { writeFile } = await import('node:fs/promises');
    await writeFile(path, '{not json', 'utf8');
    expect(await readAuthConfig()).toBeNull();
  });
});
