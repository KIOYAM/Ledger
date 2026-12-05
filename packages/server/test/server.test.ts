import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RunningServer } from '../src/index.js';
import { startServer } from '../src/index.js';

let projectRoot: string;
let homeDir: string;
let templatePath: string;
let server: RunningServer | null = null;

const TEMPLATE = '<!doctype html><html><head><title>t</title></head><body><div id="root"></div></body></html>';

beforeEach(async () => {
  projectRoot = await mkdtemp(join(tmpdir(), 'pulsegraph-server-'));
  homeDir = await mkdtemp(join(tmpdir(), 'pulsegraph-server-home-'));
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

async function boot(): Promise<RunningServer> {
  server = await startServer({
    projectRoot,
    port: 0,
    host: '127.0.0.1',
    open: false,
    templatePath,
    homeDir,
    platform: 'linux',
  });
  return server;
}

describe('dashboard server', () => {
  it('serves state and the bundled dashboard', async () => {
    const running = await boot();

    const state = await fetch(`${running.url}/api/state`).then((res) => res.json());
    expect(state.mode).toBe('live');
    expect(state.project.rootPath).toBe(projectRoot);
    expect(state.nodes).toEqual([]);

    const page = await fetch(`${running.url}/`).then((res) => res.text());
    expect(page).toContain('<div id="root">');

    const health = await fetch(`${running.url}/api/health`).then((res) => res.json());
    expect(health.ok).toBe(true);
  });

  it('rejects cross-origin mutations', async () => {
    const running = await boot();
    const response = await fetch(`${running.url}/api/attach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: JSON.stringify({ path: projectRoot }),
    });
    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe('FOREIGN_ORIGIN');
  });

  it('bootstraps a project and exposes connector plans', async () => {
    await writeFile(join(projectRoot, 'package.json'), JSON.stringify({ name: 'server-demo' }), 'utf8');
    await writeFile(join(projectRoot, 'app.ts'), '// TODO: wire the router\nexport {};\n', 'utf8');
    const running = await boot();

    const bootstrap = await fetch(`${running.url}/api/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }).then((res) => res.json());
    expect(bootstrap.success).toBe(true);
    expect(bootstrap.pendingNodes).toBeGreaterThan(0);

    const state = await fetch(`${running.url}/api/state`).then((res) => res.json());
    expect(state.project.bootstrapped).toBe(true);
    expect(state.nodes.length).toBeGreaterThan(0);

    const connectors = await fetch(`${running.url}/api/connectors`).then((res) => res.json());
    expect(connectors.tools).toHaveLength(4);

    const preview = await fetch(`${running.url}/api/connectors/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toolId: 'claude-code' }),
    }).then((res) => res.json());
    expect(preview.safe).toBe(true);
    expect(preview.changes).toHaveLength(3);
  });

  it('streams graph updates over SSE when the log changes', async () => {
    const running = await boot();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);

    try {
      const response = await fetch(`${running.url}/api/events`, { signal: controller.signal });
      expect(response.headers.get('content-type')).toContain('text/event-stream');
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      // Write an event through a separate storage instance, as the MCP process does.
      const { PulseGraphStorage } = await import('@pulsegraph/core');
      const writer = new PulseGraphStorage({ projectRoot });
      await writer.initialize();
      await writer.suggestTask({
        title: 'Streamed task',
        reason: 'Proves SSE propagation',
        categories: ['chore'],
      });

      const deadline = Date.now() + 10_000;
      let found = false;
      while (!found && Date.now() < deadline) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';
        for (const frame of frames) {
          if (!frame.includes('event: graph')) continue;
          const dataLine = frame.split('\n').find((line) => line.startsWith('data: '));
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine.slice(6)) as { counts: { total: number } };
          if (payload.counts.total >= 1) found = true;
        }
      }
      reader.releaseLock();
      expect(found).toBe(true);
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  });

  it('attaches a second project folder', async () => {
    const other = await mkdtemp(join(tmpdir(), 'pulsegraph-other-'));
    try {
      await mkdir(join(other, 'src'), { recursive: true });
      const running = await boot();
      const attached = await fetch(`${running.url}/api/attach`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: other }),
      }).then((res) => res.json());

      expect(attached.project.rootPath).toBe(other);

      const projects = await fetch(`${running.url}/api/projects`).then((res) => res.json());
      expect(projects.projects.length).toBeGreaterThanOrEqual(2);
    } finally {
      await rm(other, { recursive: true, force: true });
    }
  });
});
