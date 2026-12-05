import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hashPassphrase } from '@pulsegraph/core';
import { startServer, type RunningServer } from '../src/index.js';

const PASSPHRASE = 'ledger-quiet-orbit';
const TEMPLATE =
  '<!doctype html><html><head><title>t</title></head><body><div id="root"></div></body></html>';

let projectRoot: string;
let homeDir: string;
let templatePath: string;
let server: RunningServer | null = null;

beforeEach(async () => {
  projectRoot = await mkdtemp(join(tmpdir(), 'pulsegraph-lock-'));
  homeDir = await mkdtemp(join(tmpdir(), 'pulsegraph-lock-home-'));
  templatePath = join(homeDir, 'index.html');
  await writeFile(templatePath, TEMPLATE, 'utf8');
  process.env.PULSEGRAPH_REGISTRY_DIR = join(homeDir, 'registry');
});

afterEach(async () => {
  if (server) {
    await server.close();
    server = null;
  }
  delete process.env.PULSEGRAPH_REGISTRY_DIR;
  await rm(projectRoot, { recursive: true, force: true });
  await rm(homeDir, { recursive: true, force: true });
});

async function bootLocked(): Promise<RunningServer> {
  server = await startServer({
    projectRoot,
    port: 0,
    host: '127.0.0.1',
    open: false,
    templatePath,
    homeDir,
    platform: 'linux',
    credential: hashPassphrase(PASSPHRASE),
  });
  return server;
}

function cookieFrom(response: Response): string {
  const raw = response.headers.get('set-cookie') ?? '';
  const first = raw.split(';')[0] ?? '';
  expect(first).toMatch(/^pulsegraph_session=/);
  return first;
}

describe('locked dashboard', () => {
  it('serves the unlock screen instead of the dashboard', async () => {
    const running = await bootLocked();

    const page = await fetch(`${running.url}/`);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('Dashboard locked');
    expect(html).toContain('id="passphrase"');
    expect(html).not.toContain('<div id="root">');

    const health = await fetch(`${running.url}/api/health`).then((res) => res.json());
    expect(health.locked).toBe(true);
  });

  it('refuses API access without a session', async () => {
    const running = await bootLocked();

    for (const path of ['/api/state', '/api/projects', '/api/connectors', '/api/digest']) {
      const response = await fetch(`${running.url}${path}`);
      expect(response.status, path).toBe(401);
      const body = (await response.json()) as { error: string };
      expect(body.error).toBe('LOCKED');
    }

    const attach = await fetch(`${running.url}/api/attach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: projectRoot }),
    });
    expect(attach.status).toBe(401);
  });

  it('rejects a wrong passphrase and accepts the right one', async () => {
    const running = await bootLocked();

    const wrong = await fetch(`${running.url}/api/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passphrase: 'not-the-passphrase' }),
    });
    expect(wrong.status).toBe(401);
    expect(((await wrong.json()) as { error: string }).error).toBe('INVALID_PASSPHRASE');

    const ok = await fetch(`${running.url}/api/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passphrase: PASSPHRASE }),
    });
    expect(ok.status).toBe(200);
    const cookie = cookieFrom(ok);

    const state = await fetch(`${running.url}/api/state`, { headers: { cookie } });
    expect(state.status).toBe(200);
    expect(((await state.json()) as { mode: string }).mode).toBe('live');

    const dashboard = await fetch(`${running.url}/`, { headers: { cookie } });
    expect(await dashboard.text()).toContain('<div id="root">');
  });

  it('locks again on demand and honours the session cookie only', async () => {
    const running = await bootLocked();
    const unlock = await fetch(`${running.url}/api/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passphrase: PASSPHRASE }),
    });
    const cookie = cookieFrom(unlock);

    const forged = await fetch(`${running.url}/api/state`, {
      headers: { cookie: 'pulsegraph_session=forged-token' },
    });
    expect(forged.status).toBe(401);

    const lock = await fetch(`${running.url}/api/lock`, {
      method: 'POST',
      headers: { cookie, 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(lock.status).toBe(200);

    const after = await fetch(`${running.url}/api/state`, { headers: { cookie } });
    expect(after.status).toBe(401);
  });

  it('rate-limits repeated failures', async () => {
    const running = await bootLocked();

    let last = 0;
    for (let attempt = 0; attempt < 9; attempt += 1) {
      const response = await fetch(`${running.url}/api/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passphrase: `wrong-${attempt}` }),
      });
      last = response.status;
      if (attempt < 8) expect(response.status).toBe(401);
    }
    expect(last).toBe(429);
  });

  it('stays open when no credential is configured', async () => {
    server = await startServer({
      projectRoot,
      port: 0,
      host: '127.0.0.1',
      open: false,
      templatePath,
      homeDir,
      platform: 'linux',
    });
    const page = await fetch(`${server.url}/`).then((res) => res.text());
    expect(page).toContain('<div id="root">');
    const health = await fetch(`${server.url}/api/health`).then((res) => res.json());
    expect(health.locked).toBe(false);
  });
});
