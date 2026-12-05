import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { basename, dirname, extname, join, normalize, resolve, sep } from 'node:path';

export function newId(): string {
  return randomUUID();
}

export function isoNow(date: Date = new Date()): string {
  return date.toISOString();
}

export async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
}

export async function fileExists(path: string): Promise<boolean> {
  try {
    await fs.access(path);
    return true;
  } catch {
    return false;
  }
}

export async function readJsonFile<T = unknown>(path: string): Promise<T> {
  const raw = await fs.readFile(path, 'utf8');
  return JSON.parse(raw) as T;
}

export async function readTextIfExists(path: string): Promise<string | null> {
  try {
    return await fs.readFile(path, 'utf8');
  } catch {
    return null;
  }
}

/** Write via a temp file + rename so readers never observe a partial file. */
export async function atomicWriteFile(path: string, content: string): Promise<void> {
  await ensureDir(dirname(path));
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, content, 'utf8');
  try {
    await fs.rename(tmp, path);
  } catch (error) {
    await fs.rm(tmp, { force: true });
    throw error;
  }
}

export function toPosixPath(value: string): string {
  return value.split(sep).join('/');
}

export function relativePosix(root: string, target: string): string {
  return toPosixPath(target)
    .replace(toPosixPath(normalize(root)) + '/', '')
    .replace(/^\.\//, '');
}

export function stripExtension(file: string): string {
  const ext = extname(file);
  return ext ? file.slice(0, -ext.length) : file;
}

/**
 * Loose path/module matching used by impact analysis. Either side may be a
 * full path, an app-relative path, a directory or a bare module name.
 */
export function pathMatches(value: string, target: string): boolean {
  const a = toPosixPath(value).trim().toLowerCase().replace(/^\.\//, '');
  const b = toPosixPath(target).trim().toLowerCase().replace(/^\.\//, '');
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.includes(b) || b.includes(a)) return true;
  const aBase = stripExtension(basename(a));
  const bBase = stripExtension(basename(b));
  return aBase.length > 2 && aBase === bBase;
}

export function matchesAny(values: readonly string[], targets: readonly string[]): boolean {
  return values.some((value) => targets.some((target) => pathMatches(value, target)));
}

export function uniq<T>(values: readonly T[]): T[] {
  return Array.from(new Set(values));
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 14))}… [truncated]`;
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function timestampSuffix(date: Date = new Date()): string {
  return date.toISOString().replace(/[:.]/g, '-').replace('Z', '');
}

/** True for loopback hostnames/addresses (used to keep the server local-only). */
export function isLoopbackHost(host: string | undefined): boolean {
  if (!host) return false;
  const value = host.toLowerCase();
  return (
    value === 'localhost' ||
    value === '127.0.0.1' ||
    value === '::1' ||
    value === '[::1]' ||
    value.startsWith('127.')
  );
}

export function resolveProjectRoot(input: string): string {
  return resolve(input);
}

export function joinWithin(root: string, ...parts: string[]): string {
  return join(root, ...parts);
}
