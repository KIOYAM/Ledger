import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PulseGraphStorage, evaluateProof } from '../src/storage.js';
import { MIN_RAW_EVIDENCE_LENGTH, isTrivialEvidence } from '../src/schemas.js';

let projectRoot: string;

beforeEach(async () => {
  projectRoot = await mkdtemp(join(tmpdir(), 'pulsegraph-proof-'));
});

afterEach(async () => {
  await rm(projectRoot, { recursive: true, force: true });
});

async function storageWithTask(): Promise<{ storage: PulseGraphStorage; taskId: string }> {
  const storage = new PulseGraphStorage({ projectRoot });
  storage.setWarningSink(() => undefined);
  await storage.initialize();
  const task = await storage.startTask({
    title: 'Add rate limiting',
    reason: 'Login endpoint is brute-forceable',
    categories: ['bugfix'],
    agentTool: 'opencode',
    affectedModules: ['src/auth'],
  });
  return { storage, taskId: task.id };
}

const GOOD_EVIDENCE = [
  '> vitest run',
  '',
  ' ✓ test/auth.test.ts (6 tests) 812ms',
  '',
  ' Test Files  1 passed (1)',
  '      Tests  6 passed (6)',
].join('\n');

describe('evaluateProof', () => {
  it('rejects a missing proof', () => {
    const result = evaluateProof(undefined);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.guidance).toContain('complete_task');
  });

  it('rejects evidence shorter than the threshold', () => {
    const result = evaluateProof({
      verified: true,
      proofType: 'test_output',
      summary: 'ran',
      rawEvidence: 'ok',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('too short');
  });

  it('rejects filler evidence even when it is long enough', () => {
    const filler = 'ok done passed success '.repeat(3);
    expect(filler.length).toBeGreaterThan(MIN_RAW_EVIDENCE_LENGTH);
    expect(isTrivialEvidence(filler)).toBe(true);
    const result = evaluateProof({
      verified: true,
      proofType: 'manual_check',
      summary: 'checked',
      rawEvidence: filler,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('filler');
  });

  it('rejects unverified proof', () => {
    const result = evaluateProof({
      verified: false,
      proofType: 'test_output',
      summary: 'not run yet',
      rawEvidence: GOOD_EVIDENCE,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('verified');
  });

  it('accepts real command output', () => {
    const result = evaluateProof({
      verified: true,
      proofType: 'test_output',
      summary: 'auth rate-limit tests green',
      commandOrHash: 'npx vitest run',
      rawEvidence: GOOD_EVIDENCE,
    });
    expect(result.ok).toBe(true);
  });
});

describe('complete_task gate', () => {
  it('moves the task to awaiting_proof when proof is missing', async () => {
    const { storage, taskId } = await storageWithTask();

    const result = await storage.completeTask({
      taskId,
      workDone: 'Added a limiter',
      categories: ['bugfix'],
      filesTouched: ['src/auth/rate-limit.ts'],
      impactAreas: ['auth'],
      suggestedNextTasks: [],
    });

    expect(result.status).toBe('rejected');
    const node = await storage.getNode(taskId);
    expect(node?.status).toBe('awaiting_proof');
    expect(node?.proof).toBeUndefined();

    const context = await storage.getProjectContext({});
    expect(context.stats.awaitingProof).toBe(1);
    expect(context.nextActions.join(' ')).toContain('await proof');
  });

  it('moves the task to awaiting_proof for trivial evidence', async () => {
    const { storage, taskId } = await storageWithTask();
    const result = await storage.completeTask({
      taskId,
      workDone: 'Claimed done',
      categories: ['bugfix'],
      filesTouched: [],
      impactAreas: [],
      suggestedNextTasks: [],
      proof: {
        verified: true,
        proofType: 'manual_check',
        summary: 'looks fine',
        rawEvidence: 'done done done done',
      },
    });
    expect(result.status).toBe('rejected');
    expect((await storage.getNode(taskId))?.status).toBe('awaiting_proof');
  });

  it('accepts a resubmission with real evidence', async () => {
    const { storage, taskId } = await storageWithTask();

    const rejected = await storage.completeTask({
      taskId,
      workDone: 'Added a limiter',
      categories: ['bugfix'],
      filesTouched: [],
      impactAreas: [],
      suggestedNextTasks: [],
    });
    expect(rejected.status).toBe('rejected');

    const accepted = await storage.completeTask({
      taskId,
      workDone: 'Added a limiter and covered it with tests.',
      categories: ['bugfix'],
      filesTouched: ['src/auth/rate-limit.ts', 'test/auth.test.ts'],
      impactAreas: ['auth'],
      suggestedNextTasks: [
        { title: 'Surface limiter metrics', reason: 'Ops needs visibility', categories: ['enhancement'], expectedImpact: ['auth'] },
      ],
      proof: {
        verified: true,
        proofType: 'test_output',
        summary: 'Rate-limit tests pass',
        commandOrHash: 'npx vitest run test/auth.test.ts',
        rawEvidence: GOOD_EVIDENCE,
      },
    });

    expect(accepted.status).toBe('completed');
    if (accepted.status !== 'completed') throw new Error('unreachable');

    const node = await storage.getNode(taskId);
    expect(node?.status).toBe('completed');
    expect(node?.proof?.rawEvidence).toContain('Tests  6 passed');
    expect(node?.timestamps.completedAt).toBeTruthy();
    expect(node?.timestamps.pushedAt).toBeTruthy();
    expect(accepted.createdNodes).toHaveLength(1);

    const graph = await storage.getGraph();
    expect(graph.nodes.find((n) => n.id === accepted.createdNodes[0]!.id)?.parentNodeId).toBe(taskId);
  });

  it('rejects completion for an unknown task id', async () => {
    const { storage } = await storageWithTask();
    await expect(
      storage.completeTask({
        taskId: '11111111-1111-4111-8111-111111111111',
        workDone: 'nothing',
        categories: ['chore'],
        filesTouched: [],
        impactAreas: [],
        suggestedNextTasks: [],
      })
    ).rejects.toThrow(/not found/i);
  });
});
