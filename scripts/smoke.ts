/**
 * End-to-end smoke test.
 *
 * Simulates an AI agent adopting a mid-project repository:
 *   scan → seed baseline → start task → fail completion without proof →
 *   complete with proof → live SSE update → standalone report.html.
 *
 * Run with: npm run smoke
 */
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { callTool } from '@pulsegraph/mcp-server';
import { startServer, type RunningServer } from '@pulsegraph/server';
import { replay, PulseGraphStorage } from '@pulsegraph/core';

let checks = 0;
let failures = 0;

function ok(name: string, condition: boolean, detail?: unknown): void {
  checks += 1;
  if (condition) {
    process.stdout.write(`  ✓ ${name}\n`);
    return;
  }
  failures += 1;
  process.stdout.write(`  ✗ ${name}\n`);
  if (detail !== undefined) process.stdout.write(`      ${JSON.stringify(detail)}\n`);
}

function parse<T>(result: { content: Array<{ text: string }> }): T {
  return JSON.parse(result.content[0]!.text) as T;
}

function git(cwd: string, args: string[]): void {
  execFileSync('git', args, {
    cwd,
    stdio: 'ignore',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Smoke Agent',
      GIT_AUTHOR_EMAIL: 'smoke@example.com',
      GIT_COMMITTER_NAME: 'Smoke Agent',
      GIT_COMMITTER_EMAIL: 'smoke@example.com',
    },
  });
}

async function waitForGraphEvent(
  response: Response,
  predicate: (payload: { counts: { completed: number; awaitingProof: number; total: number } }) => boolean,
  timeoutMs = 15000
): Promise<boolean> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  const deadline = Date.now() + timeoutMs;
  let buffer = '';
  try {
    while (Date.now() < deadline) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? '';
      for (const frame of frames) {
        if (!frame.includes('event: graph')) continue;
        const dataLine = frame.split('\n').find((line) => line.startsWith('data: '));
        if (!dataLine) continue;
        try {
          const payload = JSON.parse(dataLine.slice(6)) as {
            counts: { completed: number; awaitingProof: number; total: number };
          };
          if (predicate(payload)) return true;
        } catch {
          // ignore partial frame
        }
      }
    }
    return false;
  } catch {
    // stream aborted at the deadline
    return false;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // already released
    }
  }
}

async function main(): Promise<void> {
  const workspace = await mkdtemp(join(tmpdir(), 'pulsegraph-smoke-'));
  const projectRoot = join(workspace, 'smoke-shop');
  const registryDir = join(workspace, 'registry');
  process.env.PULSEGRAPH_REGISTRY_DIR = registryDir;

  let server: RunningServer | null = null;

  process.stdout.write('\nPulseGraph end-to-end smoke test\n');
  process.stdout.write('================================\n\n');

  try {
    // ---------------------------------------------------------------- fixture
    await mkdir(join(projectRoot, 'src'), { recursive: true });
    await writeFile(
      join(projectRoot, 'package.json'),
      JSON.stringify(
        {
          name: 'smoke-shop',
          version: '0.4.0',
          scripts: { test: 'vitest run' },
          devDependencies: { typescript: '^5.0.0', vitest: '^2.0.0' },
        },
        null,
        2
      )
    );
    await writeFile(join(projectRoot, 'README.md'), '# Smoke Shop\n\nA tiny cart service.\n');
    await writeFile(
      join(projectRoot, 'src', 'cart.ts'),
      [
        'export function subtotal(items: number[]): number {',
        '  // TODO: support discount codes',
        '  return items.reduce((sum, item) => sum + item, 0);',
        '}',
        '// FIXME: negative quantities are accepted',
      ].join('\n')
    );
    await writeFile(join(projectRoot, 'src', 'cart.test.ts'), 'export const covered = true;\n');
    git(projectRoot, ['init', '-q']);
    git(projectRoot, ['add', '.']);
    git(projectRoot, ['-c', 'user.name=Smoke', '-c', 'user.email=s@e.com', 'commit', '-q', '-m', 'feat: add cart subtotal']);
    await writeFile(
      join(projectRoot, 'src', 'cart.test.ts'),
      'export const covered = true;\nexport const cases = 3;\n'
    );
    git(projectRoot, ['add', '.']);
    git(projectRoot, ['-c', 'user.name=Smoke', '-c', 'user.email=s@e.com', 'commit', '-q', '-m', 'test: cover cart subtotal']);
    await writeFile(
      join(projectRoot, 'src', 'pricing.ts'),
      'export const TAX = 0.2;\nexport const applyTax = (n: number) => n * (1 + TAX);\n'
    );
    git(projectRoot, ['add', '.']);
    git(projectRoot, ['-c', 'user.name=Smoke', '-c', 'user.email=s@e.com', 'commit', '-q', '-m', 'feat: add tax helper']);

    // ------------------------------------------------- phase 1: archaeology
    process.stdout.write('1. Mid-project bootstrap (deterministic scan)\n');
    const scan = await callTool('scan_existing_project', {}, { projectRoot });
    const digest = parse<{
      digest: {
        projectName: string;
        commitsScanned: number;
        techStack: string[];
        recentCommits: Array<{ hash: string; shortHash: string; subject: string; date: string; author: string }>;
        todoComments: Array<{ file: string; line: number; type: string; text: string }>;
      };
    }>(scan);

    ok('scan succeeded', scan.isError === undefined);
    ok('3 commits found', digest.digest.commitsScanned === 3, digest.digest.commitsScanned);
    ok('TODO/FIXME discovered', digest.digest.todoComments.length >= 2, digest.digest.todoComments.length);
    ok('tech stack detected', digest.digest.techStack.includes('TypeScript'), digest.digest.techStack);

    const historical = digest.digest.recentCommits.slice(0, 2).map((commit) => ({
      title: commit.subject,
      reason: `Historical commit ${commit.shortHash} by ${commit.author}`,
      categories: ['enhancement'],
      origin: 'bootstrapped_history' as const,
      agentTool: 'claude-code',
      workDone: `Commit ${commit.shortHash}`,
      timestamps: { createdAt: commit.date, completedAt: commit.date },
      proof: {
        verified: true,
        proofType: 'git_commit' as const,
        summary: commit.subject,
        commandOrHash: commit.hash,
        rawEvidence: `commit ${commit.hash}\n${commit.subject}\n${commit.author} ${commit.date}`,
      },
    }));

    const pending = digest.digest.todoComments.slice(0, 2).map((hit) => ({
      title: `Resolve ${hit.type} in ${hit.file.split('/').pop()}`,
      reason: `${hit.type}@${hit.line}: ${hit.text}`,
      categories: hit.type === 'FIXME' ? ['bugfix'] : ['enhancement'],
      filesTouched: [hit.file],
    }));

    const seeded = await callTool(
      'seed_baseline_graph',
      {
        scopeSummary: 'A tiny cart service with subtotal and tax helpers.',
        techStack: digest.digest.techStack,
        historicalNodes: historical,
        initialPendingNodes: pending,
        edges: [],
      },
      { projectRoot }
    );
    ok('baseline seeded', seeded.isError === undefined && parse<{ nodesCreated: number }>(seeded).nodesCreated === 4, seeded.content[0]?.text.slice(0, 200));

    const context = parse<{ stats: { total: number; pending: number }; project: { bootstrapped: boolean } }>(
      await callTool('get_project_context', {}, { projectRoot })
    );
    ok('context reflects baseline', context.project.bootstrapped && context.stats.total === 4, context.stats);

    // ------------------------------------------------------- phase 2: gate
    process.stdout.write('\n2. Proof gate (rejection path)\n');
    const started = await callTool(
      'start_task',
      {
        title: 'Reject negative quantities in cart',
        reason: 'FIXME in src/cart.ts: negative quantities are accepted',
        categories: ['bugfix'],
        agentTool: 'claude-code',
        affectedModules: ['src/cart.ts'],
      },
      { projectRoot }
    );
    const taskId = parse<{ taskId: string }>(started).taskId;
    ok('start_task recorded in_progress', started.isError === undefined && typeof taskId === 'string');

    const rejected = await callTool(
      'complete_task',
      {
        taskId,
        workDone: 'Guarded negative quantities',
        categories: ['bugfix'],
        filesTouched: ['src/cart.ts'],
        impactAreas: ['cart'],
        suggestedNextTasks: [],
      },
      { projectRoot }
    );
    const rejection = parse<{ status: string; guidance: string }>(rejected);
    ok('completion without proof refused', rejected.isError === true && rejection.status === 'awaiting_proof');
    ok('guidance tells the agent how to prove it', rejection.guidance.includes('rawEvidence'));

    const afterReject = parse<{ stats: { awaitingProof: number } }>(
      await callTool('get_project_context', {}, { projectRoot })
    );
    ok('task is awaiting proof in the graph', afterReject.stats.awaitingProof === 1, afterReject.stats);

    // --------------------------------------------- phase 3: server + SSE
    process.stdout.write('\n3. Live dashboard + SSE propagation\n');
    const templatePath = resolve('packages/ui/dist/index.html');
    server = await startServer({
      projectRoot,
      port: 0,
      host: '127.0.0.1',
      open: false,
      templatePath,
      homeDir: workspace,
      platform: process.platform,
    });
    ok('dashboard listening on loopback', server.url.startsWith('http://127.0.0.1:'));

    const page = await fetch(`${server.url}/`);
    const pageHtml = await page.text();
    ok('dashboard serves the single-file bundle', page.status === 200 && pageHtml.includes('id="root"'));

    const initialState = (await fetch(`${server.url}/api/state`).then((res) => res.json())) as {
      counts: { total: number; awaitingProof: number };
    };
    ok('state endpoint reflects the awaiting-proof task', initialState.counts.awaitingProof === 1, initialState.counts);

    const sseController = new AbortController();
    const sseGuard = setTimeout(() => sseController.abort(), 20_000);
    const sse = await fetch(`${server.url}/api/events`, { signal: sseController.signal });
    ok('SSE stream opened', sse.headers.get('content-type')?.includes('text/event-stream') === true);

    const completed = await callTool(
      'complete_task',
      {
        taskId,
        workDone: 'Rejected negative quantities and covered the guard with a test.',
        categories: ['bugfix', 'enhancement'],
        filesTouched: ['src/cart.ts', 'src/cart.test.ts'],
        impactAreas: ['cart', 'pricing'],
        suggestedNextTasks: [
          {
            title: 'Add discount code support',
            reason: 'TODO in src/cart.ts',
            categories: ['enhancement'],
            expectedImpact: ['cart'],
          },
        ],
        proof: {
          verified: true,
          proofType: 'test_output',
          summary: 'Cart suite green',
          commandOrHash: 'npx vitest run src/cart.test.ts',
          rawEvidence: [
            '> vitest run src/cart.test.ts',
            '',
            ' ✓ src/cart.test.ts (4 tests) 41ms',
            '',
            ' Test Files  1 passed (1)',
            '      Tests  4 passed (4)',
          ].join('\n'),
        },
      },
      { projectRoot }
    );
    ok('completion with proof accepted', completed.isError === undefined, completed.content[0]?.text.slice(0, 200));
    const completionPayload = parse<{ status: string; createdNodes: Array<{ id: string; title: string }> }>(completed);
    ok('follow-up created as pending node', completionPayload.createdNodes.length === 1);

    const live = await waitForGraphEvent(
      sse,
      (payload) => payload.counts.completed >= 3 && payload.counts.awaitingProof === 0
    );
    clearTimeout(sseGuard);
    sseController.abort();
    ok('browser received the update over SSE (no refresh)', live);

    // ------------------------------------------------------- phase 4: export
    process.stdout.write('\n4. Standalone report + event log integrity\n');
    const cliOutput = execFileSync(
      process.execPath,
      [resolve('bin/pulsegraph.mjs'), 'export', '--project', projectRoot],
      { encoding: 'utf8' }
    );
    ok('CLI export command ran', cliOutput.includes('Standalone report written'), cliOutput.slice(0, 160));

    const reportPath = join(projectRoot, '.pulsegraph', 'report.html');
    const reportStat = await stat(reportPath);
    const reportHtml = await readFile(reportPath, 'utf8');
    ok('report.html generated', reportStat.isFile());
    ok('report is self-contained (>200 KB)', reportStat.size > 200_000, `${Math.round(reportStat.size / 1024)} KB`);
    ok('report embeds the graph payload', reportHtml.includes('__PULSEGRAPH_DATA__'));
    ok('report embeds the completed task', reportHtml.includes('Reject negative quantities in cart'));
    ok('report has no external asset references', !/<script[^>]+src="http/.test(reportHtml) && !/<link[^>]+href="http/.test(reportHtml));

    const storage = new PulseGraphStorage({ projectRoot });
    await storage.initialize();
    const events = await storage.readEvents();
    const graph = await storage.getGraph();
    const replayed = replay(projectRoot, events);
    ok('events.jsonl is append-only and valid', events.length >= 5, events.length);
    ok('replay matches materialized graph', JSON.stringify(replayed.nodes) === JSON.stringify(graph.nodes));
    ok('graph has the suggested_next edge', graph.edges.some((edge) => edge.relation === 'suggested_next'));
    ok('completed node carries proof', Boolean(graph.nodes.find((node) => node.id === taskId)?.proof?.verified));

    process.stdout.write('\n================================\n');
    process.stdout.write(
      failures === 0
        ? `SMOKE TEST PASSED — ${checks} checks\n\n`
        : `SMOKE TEST FAILED — ${failures}/${checks} checks failed\n\n`
    );
    process.stdout.write(`Project: ${projectRoot}\nReport : ${reportPath}\n\n`);
  } finally {
    if (server) await server.close();
    delete process.env.PULSEGRAPH_REGISTRY_DIR;
    await rm(workspace, { recursive: true, force: true });
  }

  if (failures > 0) process.exitCode = 1;
}

void main().catch((error: unknown) => {
  process.stderr.write(`\nSMOKE TEST CRASHED: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
  process.exitCode = 1;
});
