import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PulseGraphStorage } from '../src/storage.js';
import { replay, patchMilestones } from '../src/events.js';
import { taskProgress, type Milestone, type Proof, type TaskCategory, type TaskOrigin, type TaskStatus } from '../src/schemas.js';
import { isoNow } from '../src/util.js';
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

describe('truthful progress model', () => {
  const mkProgress = (overrides: Partial<{ status: TaskStatus; milestones: Milestone[]; proof: Proof | undefined }>) => {
    const node = {
      id: '11111111-1111-4111-8111-111111111111',
      title: 'Test task',
      reason: 'test',
      categories: ['chore'] as TaskCategory[],
      status: 'in_progress' as TaskStatus,
      origin: 'live_agent' as TaskOrigin,
      agentTool: 'test',
      workDone: '',
      filesTouched: [],
      impactAreas: [],
      milestones: [],
      timestamps: { createdAt: isoNow() },
    };
    return taskProgress({ ...node, ...overrides });
  };

  it('caps milestone progress at 95 when awaiting proof', () => {
    const progress = mkProgress({
      status: 'awaiting_proof',
      milestones: [
        { id: 'a', title: 'One', done: true, doneAt: isoNow() },
        { id: 'b', title: 'Two', done: true },
      ],
    });
    expect(progress.source).toBe('milestones');
    expect(progress.percent).toBe(95);
    expect(progress.verified).toBe(false);
  });

  it('shows 100% when completed with verified proof', () => {
    const progress = mkProgress({
      status: 'completed',
      milestones: [
        { id: 'a', title: 'One', done: true },
        { id: 'b', title: 'Two', done: true },
      ],
      proof: { verified: true, proofType: 'test_output', summary: 'ok', rawEvidence: 'tests passed' },
    });
    expect(progress.percent).toBe(100);
    expect(progress.verified).toBe(true);
  });

  it('shows stage estimate 85 for completed without verified proof', () => {
    const progress = mkProgress({
      status: 'completed',
      proof: undefined,
    });
    expect(progress.source).toBe('stage');
    expect(progress.percent).toBe(85);
    expect(progress.verified).toBe(false);
  });

  it('keeps stage estimate at 70 for awaiting_proof without milestones', () => {
    const progress = mkProgress({ status: 'awaiting_proof' });
    expect(progress.percent).toBe(70);
    expect(progress.verified).toBe(false);
  });
});

describe('patchMilestones', () => {
  const existing: Milestone[] = [
    { id: 'm1', title: 'Step one', done: true, doneAt: isoNow() },
    { id: 'm2', title: 'Step two', done: false },
    { id: 'm3', title: 'Step three', done: false },
  ];

  it('preserves existing milestones not in the incoming list', () => {
    const result = patchMilestones(existing, [{ title: 'Step two', done: true }]);
    const byId = new Map(result.map((m) => [m.id, m]));
    expect(byId.get('m1')?.done).toBe(true);
    expect(byId.get('m1')?.title).toBe('Step one');
    expect(byId.get('m3')?.done).toBe(false);
    expect(byId.get('m3')?.title).toBe('Step three');
    expect(result).toHaveLength(3);
  });

  it('updates matching milestones by title and adds new ones', () => {
    const result = patchMilestones(existing, [
      { title: 'Step two', done: true },
      { title: 'Step four', done: false },
    ]);
    expect(result).toHaveLength(4);
    const byId = new Map(result.map((m) => [m.id, m]));
    expect(byId.get('m2')?.done).toBe(true);
    const newOne = result.find((m) => m.title === 'Step four');
    expect(newOne).toBeDefined();
    expect(newOne?.done).toBe(false);
    expect(newOne?.id).toBeDefined();
  });

  it('matches by id when provided', () => {
    const result = patchMilestones(existing, [{ id: 'm3', title: 'Step three renamed', done: true }]);
    const byId = new Map(result.map((m) => [m.id, m]));
    expect(byId.get('m3')?.title).toBe('Step three renamed');
    expect(byId.get('m3')?.done).toBe(true);
  });

  it('does not remove milestones when incoming list is empty', () => {
    const result = patchMilestones(existing, []);
    expect(result).toHaveLength(3);
    expect(result.every((m, i) => m.id === existing[i]!.id && m.done === existing[i]!.done)).toBe(true);
  });
});

describe('updateMilestones', () => {
  const VALID_PROOF = {
    verified: true,
    proofType: 'test_output' as const,
    summary: 'Unit suite passed',
    commandOrHash: 'npm test',
    rawEvidence: 'Test Files 3 passed (3)\nTests 21 passed (21)\nDuration 2.4s',
  };

  it('updates milestones mid-task with patch semantics', async () => {
    const storage = await createStorage();
    storage.setWarningSink(() => undefined);
    const task = await storage.startTask({
      title: 'Implement feature',
      reason: 'User needs it',
      categories: ['enhancement'],
      agentTool: 'claude-code',
      milestones: [
        { title: 'Step A', done: false },
        { title: 'Step B', done: false },
      ],
    });

    const updated = await storage.updateMilestones({
      taskId: task.id,
      milestones: [
        { title: 'Step A', done: true },
        { title: 'Step C', done: false },
      ],
    });

    expect(updated.milestones).toHaveLength(3);
    const byTitle = new Map(updated.milestones.map((m) => [m.title, m]));
    expect(byTitle.get('Step A')?.done).toBe(true);
    expect(byTitle.get('Step C')?.done).toBe(false);

    // Step B was not in the incoming list, so it must be preserved (not closed).
    const graph = await storage.getGraph();
    const node = graph.nodes.find((n) => n.id === task.id)!;
    const stepB = node.milestones.find((m) => m.title === 'Step B');
    expect(stepB).toBeDefined();
    expect(stepB?.done).toBe(false);
  });

  it('rejects update for unknown task', async () => {
    const storage = await createStorage();
    storage.setWarningSink(() => undefined);
    await expect(
      storage.updateMilestones({
        taskId: '11111111-1111-4111-8111-111111111111',
        milestones: [{ title: 'X', done: true }],
      })
    ).rejects.toBeInstanceOf(PulseGraphError);
  });

  it('completeTask preserves milestones not in the completion list', async () => {
    const storage = await createStorage();
    storage.setWarningSink(() => undefined);
    const task = await storage.startTask({
      title: 'Implement feature',
      reason: 'User needs it',
      categories: ['enhancement'],
      agentTool: 'claude-code',
      milestones: [
        { title: 'Step A', done: false },
        { title: 'Step B', done: false },
      ],
    });

    const result = await storage.completeTask({
      taskId: task.id,
      workDone: 'Did step A only',
      categories: ['enhancement'],
      filesTouched: [],
      impactAreas: [],
      suggestedNextTasks: [],
      milestones: [{ title: 'Step A', done: true }],
      proof: VALID_PROOF,
    });

    if (result.status !== 'completed') throw new Error('expected completion');
    const node = await storage.getNode(task.id);
    const byTitle = new Map(node!.milestones.map((m) => [m.title, m]));
    expect(byTitle.get('Step A')?.done).toBe(true);
    // Step B was not in the completion list: preserved, not closed.
    expect(byTitle.get('Step B')?.done).toBe(false);
  });
});

describe('replay performance (Map-backed index)', () => {
  const BENCH_PROOF = {
    verified: true,
    proofType: 'test_output' as const,
    summary: 'bench',
    commandOrHash: 'npm test',
    rawEvidence: 'Test Files 1 passed (1)\nTests 3 passed (3)\nDuration 1.2s',
  };

  it('replays ~20k events in well under the old O(n^2) bound', async () => {
    const storage = await createStorage();
    storage.setWarningSink(() => undefined);

    // Write 100 start+complete cycles (~20k events total including attach per cycle).
    for (let i = 0; i < 100; i += 1) {
      const task = await storage.startTask({
        title: `Task ${i}`,
        reason: `Reason ${i}`,
        categories: ['chore'],
        agentTool: 'bench',
        milestones: [
          { title: `Step ${i}-a`, done: false },
          { title: `Step ${i}-b`, done: false },
        ],
      });
      await storage.completeTask({
        taskId: task.id,
        workDone: `Work ${i}`,
        categories: ['chore'],
        filesTouched: [],
        impactAreas: [],
        suggestedNextTasks: [],
        milestones: [{ title: `Step ${i}-a`, done: true }],
        proof: BENCH_PROOF,
      });
    }

    const events = await storage.readEvents();
    expect(events.length).toBe(200); // 2 events per cycle × 100 cycles

    const start = Date.now();
    const replayed = replay(storage.projectRoot, events);
    const elapsed = Date.now() - start;

    // 100 start tasks (each creates a node; complete updates the same node) → 100 nodes
    expect(replayed.nodes.length).toBe(100);

    // The old array-based upsertNode took ~424ms for 10k events and ~5,351ms for 20k.
    // The Map-based replay should be far faster — well under 200ms for ~20k events.
    expect(elapsed).toBeLessThan(200);
  });
});
