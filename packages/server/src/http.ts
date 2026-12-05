import { createReadStream, promises as fs } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { spawn } from 'node:child_process';
import { extname, resolve } from 'node:path';
import { isLoopbackHost } from '@pulsegraph/core';

const MAX_BODY_BYTES = 2 * 1024 * 1024;

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

export function contentTypeFor(path: string): string {
  return CONTENT_TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream';
}

export function sendJson(res: ServerResponse, status: number, value: unknown): void {
  const body = `${JSON.stringify(value, null, 2)}\n`;
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, 'BODY_TOO_LARGE', 'Request body exceeds 2 MB.');
    }
    chunks.push(buffer);
  }
  if (size === 0) return {};
  const text = Buffer.concat(chunks).toString('utf8');
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('body must be a JSON object');
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    throw new HttpError(
      400,
      'INVALID_JSON',
      `Request body is not valid JSON: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

/**
 * The dashboard is a local tool operating on the user's filesystem, so every
 * mutating call must come from a loopback page. This blocks a random website
 * from driving the API through the user's browser.
 */
export function assertLocalRequest(req: IncomingMessage): void {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.length > 0 && origin !== 'null') {
    let hostname: string;
    try {
      hostname = new URL(origin).hostname;
    } catch {
      throw new HttpError(403, 'FOREIGN_ORIGIN', `Rejected request from origin ${origin}`);
    }
    if (!isLoopbackHost(hostname)) {
      throw new HttpError(403, 'FOREIGN_ORIGIN', `Rejected request from origin ${origin}`);
    }
  }

  const site = req.headers['sec-fetch-site'];
  if (typeof site === 'string' && site !== 'same-origin' && site !== 'none') {
    throw new HttpError(403, 'FOREIGN_ORIGIN', `Rejected cross-site request (${site})`);
  }

  const host = req.headers.host;
  if (typeof host === 'string' && host.length > 0) {
    const hostname = host.split(':')[0]!;
    if (!isLoopbackHost(hostname)) {
      throw new HttpError(403, 'FOREIGN_HOST', `Rejected request for host ${host}`);
    }
  }
}

export async function serveFile(
  req: IncomingMessage,
  res: ServerResponse,
  rootDir: string,
  requestPath: string,
  options: { download?: string } = {}
): Promise<boolean> {
  const normalized = resolve(rootDir, `.${requestPath.split('?')[0] ?? '/'}`);
  if (!normalized.startsWith(resolve(rootDir))) return false;

  const stat = await fs.stat(normalized).catch(() => null);
  if (!stat || !stat.isFile()) return false;

  const headers: Record<string, string | number> = {
    'Content-Type': contentTypeFor(normalized),
    'Content-Length': stat.size,
    'Cache-Control': options.download ? 'no-store' : 'no-cache',
  };
  if (options.download) {
    headers['Content-Disposition'] = `attachment; filename="${options.download.replace(/"/g, '')}"`;
  }
  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  await new Promise<void>((resolveStream, rejectStream) => {
    const stream = createReadStream(normalized);
    stream.on('error', rejectStream);
    stream.on('end', () => resolveStream());
    stream.pipe(res);
  });
  return true;
}

export class EventHub {
  private readonly clients = new Set<ServerResponse>();
  private heartbeat: NodeJS.Timeout | null = null;

  add(req: IncomingMessage, res: ServerResponse): void {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 2000\n\n');
    this.clients.add(res);

    req.on('close', () => {
      this.clients.delete(res);
    });

    if (!this.heartbeat) {
      this.heartbeat = setInterval(() => {
        for (const client of this.clients) {
          client.write(': ping\n\n');
        }
      }, 25_000);
      this.heartbeat.unref();
    }
  }

  broadcast(event: string, data: unknown): void {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of this.clients) {
      try {
        client.write(payload);
      } catch {
        this.clients.delete(client);
      }
    }
  }

  get size(): number {
    return this.clients.size;
  }

  close(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    for (const client of this.clients) {
      try {
        client.end();
      } catch {
        // already gone
      }
    }
    this.clients.clear();
  }
}

/** Opens the dashboard in the user's default browser (best effort). */
export function openBrowser(url: string): void {
  const platform = process.platform;
  try {
    if (platform === 'win32') {
      const child = spawn('cmd', ['/c', 'start', '', url], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
      child.on('error', () => undefined);
      return;
    }
    const command = platform === 'darwin' ? 'open' : 'xdg-open';
    const child = spawn(command, [url], { detached: true, stdio: 'ignore' });
    child.unref();
    child.on('error', () => undefined);
  } catch {
    // Opening a browser is a convenience; the URL is also printed.
  }
}
