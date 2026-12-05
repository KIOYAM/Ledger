import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PulseGraphStorage } from '../src/storage.js';
import { replay } from '../src/events.js';
import { PulseGraphError } from '../src/errors.js';

let projectRoot: string;

beforeEach(async () => {
  projectRoot = await mkdtemp(join(tmpdir(), 'pulsegraph-storage-'));
});

afterEach(async () => {
  await rm(projectRoot, { recursive: true, force: true });
});

async function createStorage(): Promise<PulseGraphStorage> {
  const storage = new PulseGraphStorage({ projectRoot });
  storage.setWarningSink(() => undefined);
  await storage.initialize();
  return storage;
}

const VALID_PROOF = {
  verified: true,
  proofType: 'test_output' as const,
  summary: 'Unit suite passed',
  commandOrHash: 'npm test',
  rawEvidence: 'Test Files 3 passed (3)\nTests 21 passed (21)\nDuration 2.4s',
};

describe('event log + materialized graph', () => {
  it('creates .pulsegraph artifacts on first use', async () => {
    const storage = await createStorage();
    await storage.attachProject({ name: 'demo' });

    const events = await readFile(storage.eventsPath, 'utf8');
    const graph = JSON.parse(await readFile(storage.graphPath, 'utf8')) as { project: { name: string } };

    expect(events.trim().split('\n')).toHaveLength(1);
    expect(graph.project.name).toBe('demo');
  });

  it('replays to exactly the materialized state', async () => {
    const storage = await createStorage();
    await storage.attachProject({ name: 'replay-demo', techStack: ['TypeScript'] });

    const task = await storage.startTask({
      title: 'Fix invoice rounding',
      reason: 'Totals drift by a cent on split invoices',
      categories: ['bugfix'],
      agentTool: 'claude-code',
      affectedModules: ['src/billing'],
    });

    const completed = await storage.completeTask({
      taskId: task.id,
      workDone: 'Rounded to minor units before summing.',
      categories: ['bugfix', 'enhancement'],
      filesTouched: ['src/billing/invoice.ts'],
      impactAreas: ['billing', 'reporting'],
      suggestedNextTasks: [
        {
          title: 'Add regression test for split invoices',
          reason: 'The fix is untested at the edges',
          categories: ['bugfix'],
          expectedImpact: ['src/billing'],
        },
      ],
      proof: VALID_PROOF,
    });

    expect(completed.status).toBe('completed');
    if (completed.status !== 'completed') throw new Error('unreachable');

    const stored = await storage.getGraph();
    const events = await storage.readEvents();
    const replayed = replay(projectRoot, events);

    expect(events).toHaveLength(3);
    expect(replayed.nodes).toEqual(stored.nodes);
    expect(replayed.edges).toEqual(stored.edges);
    expect(replayed.project).toEqual(stored.project);
    expect(replayed.nodes.find((node) => node.id === task.id)?.status).toBe('completed');
    expect(replayed.edges.some((edge) => edge.relation === 'suggested_next')).toBe(true);
  });

  it('rebuilds graph.json from the log after corruption', async () => {
    const storage = await createStorage();
    await storage.attachProject({ name: 'repair' });
    await storage.startTask({
      title: 'Add health endpoint',
      reason: 'Operators cannot see liveness',
      categories: ['enhancement'],
      agentTool: 'opencode',
    });

    const { writeFile } = await import('node:fs/promises');
    await writeFile(storage.graphPath, '{ not json', 'utf8');

    const fresh = new PulseGraphStorage({ projectRoot });
    fresh.setWarningSink(() => undefined);
    await fresh.initialize();
    const graph = await fresh.getGraph();

    expect(graph.project.name).toBe('repair');
    expect(graph.nodes).toHaveLength(1);
  });

  it('ignores a torn final line instead of failing the whole log', async () => {
    const storage = await createStorage();
    await storage.attachProject({ name: 'torn' });
    const { appendFile } = await import('node:fs/promises');
    await appendFile(storage.eventsPath, '{"id":"broken', 'utf8');

    const events = await storage.readEvents();
    expect(events).toHaveLength(1);
  });
});

describe('task lifecycle', () => {
  it('rejects unknown parent nodes', async () => {
    const storage = await createStorage();
    await expect(
      storage.startTask({
        title: 'Orphan task',
        reason: 'parent does not exist',
        categories: ['chore'],
        agentTool: 'freebuff',
        parentNodeId: '00000000-0000-4000-8000-000000000000',
      })
    ).rejects.toBeInstanceOf(PulseGraphError);
  });

  it('records work segments and keeps suggestions pending', async () => {
    const storage = await createStorage();
    const task = await storage.startTask({
      title: 'Implement export',
      reason: 'Users need a portable report',
      categories: ['enhancement'],
      agentTool: 'antigravity',
      affectedModules: ['packages/report'],
    });

    const result = await storage.completeTask({
      taskId: task.id,
      workDone: 'Compiled a single-file HTML report.',
      categories: ['enhancement'],
      filesTouched: ['packages/report/index.ts'],
      impactAreas: ['packages/report'],
      suggestedNextTasks: [
        { title: 'Add snapshot tests', reason: 'Guard the HTML output', categories: ['chore'], expectedImpact: [] },
        { title: 'Document offline usage', reason: 'Users will ask', categories: ['docs'], expectedImpact: [] },
      ],
      proof: VALID_PROOF,
    });

    if (result.status !== 'completed') throw new Error('expected completion');
    expect(result.createdNodes).toHaveLength(2);
    expect(result.createdNodes.every((node) => node.status === 'pending')).toBe(true);
    expect(result.createdEdges.every((edge) => edge.relation === 'suggested_next')).toBe(true);

    const context = await storage.getProjectContext({});
    expect(context.stats.completed).toBe(1);
    expect(context.stats.pending).toBe(2);
    expect(context.suggestedNextTasks).toHaveLength(2);
  });
});

describe('impact analysis', () => {
  it('matches files and modules across completed and open work', async () => {
    const storage = await createStorage();
    const task = await storage.startTask({
      title: 'Rework checkout totals',
      reason: 'Tax applied twice',
      categories: ['bugfix'],
      agentTool: 'claude-code',
      affectedModules: ['src/checkout'],
    });
    await storage.completeTask({
      taskId: task.id,
      workDone: 'Fixed tax ordering.',
      categories: ['bugfix'],
      filesTouched: ['src/checkout/totals.ts'],
      impactAreas: ['checkout'],
      suggestedNextTasks: [],
      proof: VALID_PROOF,
    });
    await storage.suggestTask({
      title: 'Add checkout smoke test',
      reason: 'Cover the regression',
      categories: ['chore'],
      expectedImpact: ['src/checkout'],
      parentNodeId: task.id,
    });

    const impact = await storage.queryImpact(['src/checkout/totals.ts']);
    expect(impact.matches.length).toBeGreaterThanOrEqual(2);
    expect(impact.summary).toContain('checkout');

    const context = await storage.getProjectContext({ focusFiles: ['src/checkout/totals.ts'] });
    expect(context.impactWarnings.length).toBeGreaterThan(0);
  });
});
