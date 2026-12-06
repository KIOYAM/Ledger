#!/usr/bin/env node
/**
 * End-to-end proof for the commands the dashboard does not cover.
 *
 * Creates a throwaway git project, then exercises:
 *   1. `pulsegraph bootstrap` — writes .pulsegraph/graph.json with nodes/edges
 *   2. `pulsegraph export`    — writes a self-contained report.html
 *   3. `pulsegraph mcp`       — real JSON-RPC initialize + tools/list handshake
 *
 * Run with `node scripts/command-smoke.mjs` (needs the build, plus git).
 */
import { execFile, spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'bin', 'pulsegraph.mjs');
const node = process.execPath;

function pass(message) {
  process.stdout.write(`  PASS  ${message}\n`);
}

function fail(message) {
  process.stderr.write(`  FAIL  ${message}\n`);
  process.exitCode = 1;
  throw new Error(message);
}

async function run(args, options = {}) {
  return execFileAsync(node, [cli, ...args], {
    cwd: root,
    maxBuffer: 32 * 1024 * 1024,
    ...options,
  });
}

async function git(args, cwd) {
  return execFileAsync(
    'git',
    ['-c', 'user.email=ci@pulsegraph.dev', '-c', 'user.name=CI', ...args],
    { cwd }
  );
}

async function makeScratchProject() {
  const dir = await mkdtemp(join(tmpdir(), 'pulsegraph-smoke-'));
  await mkdir(join(dir, 'src'), { recursive: true });
  await writeFile(
    join(dir, 'src', 'index.ts'),
    [
      'export function add(a: number, b: number): number {',
      '  return a + b;',
      '}',
      '',
      '// TODO: cover the proof gate with a test',
      '',
    ].join('\n')
  );
  await writeFile(
    join(dir, 'README.md'),
    '# Smoke project\n\nA throwaway project used by scripts/command-smoke.mjs.\n'
  );
  await writeFile(
    join(dir, 'package.json'),
    `${JSON.stringify({ name: 'pulsegraph-smoke', version: '1.0.0', private: true }, null, 2)}\n`
  );

  await git(['init', '-q'], dir);
  await git(['add', '.'], dir);
  await git(['commit', '-q', '-m', 'feat: initial smoke project'], dir);
  await git(['commit', '-q', '--allow-empty', '-m', 'fix: add proof gate helper'], dir);
  return dir;
}

async function checkBootstrap(dir) {
  const { stdout } = await run(['bootstrap', '--project', dir]);
  if (!stdout.includes('Bootstrapped')) fail('bootstrap did not report a baseline');

  const graphPath = join(dir, '.pulsegraph', 'graph.json');
  const graph = JSON.parse(await readFile(graphPath, 'utf8'));
  const nodes = graph.nodes?.length ?? 0;
  const edges = graph.edges?.length ?? 0;
  if (nodes < 1) fail(`bootstrap produced ${nodes} nodes`);
  if (!graph.project?.bootstrapped) fail('graph is not marked as bootstrapped');
  pass(`bootstrap → ${nodes} nodes, ${edges} edges`);
}

async function checkExport(dir) {
  const reportPath = join(dir, '.pulsegraph', 'report.html');
  const { stdout } = await run(['export', '--project', dir, '--out', reportPath]);
  if (!stdout.includes('Standalone report written')) fail('export did not report a report');

  const info = await stat(reportPath);
  if (info.size < 50_000) fail(`report is only ${info.size} bytes`);
  const html = await readFile(reportPath, 'utf8');
  if (!html.includes('PulseGraph')) fail('report does not contain the app');
  if (!html.includes('__PULSEGRAPH_DATA__')) fail('report is missing its inlined data');
  pass(`export → ${Math.round(info.size / 1024)} KB self-contained report`);
}

/** Read-only: never sets a passphrase, so it cannot touch the runner's home. */
async function checkPassphraseStatus() {
  const { stdout } = await run(['passphrase', 'status']);
  if (!/passphrase/i.test(stdout)) fail('passphrase status printed no state');
  pass('passphrase status → reports the dashboard gate');
}

/** Newline-delimited JSON-RPC over stdio, as used by MCP 2024-11-05. */
async function checkMcpHandshake(dir) {
  const child = spawn(node, [cli, 'mcp', '--project', dir], {
    cwd: root,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let buffer = '';
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);

  const result = await new Promise((resolveHandshake, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`MCP handshake timed out.\nstderr:\n${stderr}`));
    }, 15_000);

    const finish = (payload) => {
      clearTimeout(timer);
      resolveHandshake(payload);
    };

    child.on('error', reject);
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`MCP server exited early (code ${code}).\nstderr:\n${stderr}`));
    });

    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString();
      let newline = buffer.indexOf('\n');
      while (newline !== -1) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf('\n');
        if (!line) continue;

        let message;
        try {
          message = JSON.parse(line);
        } catch {
          continue; // not protocol output; ignore
        }

        if (message.id === 1) {
          if (message.result?.serverInfo?.name !== 'pulsegraph') {
            clearTimeout(timer);
            reject(new Error(`unexpected serverInfo: ${JSON.stringify(message.result)}`));
            return;
          }
          send({ jsonrpc: '2.0', method: 'notifications/initialized' });
          send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
        }

        if (message.id === 2) {
          finish(message.result?.tools ?? []);
        }
      }
    });

    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'pulsegraph-smoke', version: '1.0.0' },
      },
    });
  });

  child.kill();

  const names = result.map((tool) => tool.name).sort();
  const required = [
    'complete_task',
    'get_project_context',
    'query_impact',
    'scan_existing_project',
    'seed_baseline_graph',
    'start_task',
  ];
  const missing = required.filter((name) => !names.includes(name));
  if (missing.length > 0) fail(`MCP tools missing: ${missing.join(', ')}`);
  pass(`mcp handshake → initialize ok, ${names.length} tools (${names.join(', ')})`);
}

const scratch = await makeScratchProject();
process.stdout.write(`\nPulseGraph command smoke (${scratch})\n`);

try {
  await checkBootstrap(scratch);
  await checkExport(scratch);
  await checkMcpHandshake(scratch);
  await checkPassphraseStatus();
  process.stdout.write('\nAll commands verified.\n');
} finally {
  await rm(scratch, { recursive: true, force: true });
}
