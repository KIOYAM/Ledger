import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { callTool, getToolDefinitions } from '../src/index.js';

let projectRoot: string;

beforeEach(async () => {
  projectRoot = await mkdtemp(join(tmpdir(), 'pulsegraph-mcp-'));
});

afterEach(async () => {
  await rm(projectRoot, { recursive: true, force: true });
});

function payload<T>(result: { content: Array<{ text: string }> }): T {
  return JSON.parse(result.content[0]!.text) as T;
}

describe('MCP tool surface', () => {
  it('exposes every required tool with an object schema', () => {
    const tools = getToolDefinitions();
    expect(tools.map((tool) => tool.name).sort()).toEqual(
      [
        'complete_task',
        'get_project_context',
        'graph_analyze',
        'graph_filter',
        'graph_reverse_engineer',
        'graph_scan',
        'graph_web_analyze',
        'query_impact',
        'scan_existing_project',
        'seed_baseline_graph',
        'start_task',
        'update_milestones',
      ].sort()
    );
    for (const tool of tools) {
      expect(tool.description.length).toBeGreaterThan(40);
      expect(tool.inputSchema.type).toBe('object');
    }
  });

  it('returns an empty-but-valid context for a fresh project', async () => {
    const result = await callTool('get_project_context', {}, { projectRoot });
    const context = payload<{
      stats: { total: number };
      nextActions: string[];
      project: { rootPath: string };
    }>(result);

    expect(result.isError).toBeUndefined();
    expect(context.stats.total).toBe(0);
    expect(context.project.rootPath).toBe(projectRoot);
    expect(context.nextActions.join(' ')).toContain('start_task');
  });

  it('rejects invalid arguments before touching storage', async () => {
    const result = await callTool('start_task', { title: 'x' }, { projectRoot });
    expect(result.isError).toBe(true);
    expect(payload<{ error: string }>(result).error).toBe('INVALID_INPUT');
  });

  it('enforces the proof gate and accepts real evidence', async () => {
    const started = await callTool(
      'start_task',
      {
        title: 'Add request tracing',
        reason: 'Debugging cross-service latency is manual',
        categories: ['enhancement'],
        agentTool: 'claude-code',
        affectedModules: ['src/tracing'],
      },
      { projectRoot }
    );
    expect(started.isError).toBeUndefined();
    const taskId = payload<{ taskId: string }>(started).taskId;

    const rejected = await callTool(
      'complete_task',
      {
        taskId,
        workDone: 'Added a trace middleware',
        categories: ['enhancement'],
        filesTouched: ['src/tracing/index.ts'],
        impactAreas: ['tracing'],
        suggestedNextTasks: [],
      },
      { projectRoot }
    );

    expect(rejected.isError).toBe(true);
    const rejection = payload<{ status: string; guidance: string }>(rejected);
    expect(rejection.status).toBe('awaiting_proof');
    expect(rejection.guidance).toContain('rawEvidence');

    const accepted = await callTool(
      'complete_task',
      {
        taskId,
        workDone: 'Added a trace middleware and covered it.',
        categories: ['enhancement'],
        filesTouched: ['src/tracing/index.ts'],
        impactAreas: ['tracing'],
        suggestedNextTasks: [
          {
            title: 'Export traces to the collector',
            reason: 'Traces are local only',
            categories: ['enhancement'],
            expectedImpact: ['src/tracing'],
          },
        ],
        proof: {
          verified: true,
          proofType: 'build_log',
          summary: 'Build succeeded',
          commandOrHash: 'npm run build',
          rawEvidence: 'tsc -p tsconfig.json\n> built in 4.2s\nexit code 0',
        },
      },
      { projectRoot }
    );

    expect(accepted.isError).toBeUndefined();
    const completion = payload<{ status: string; createdNodes: Array<{ title: string }> }>(accepted);
    expect(completion.status).toBe('completed');
    expect(completion.createdNodes).toHaveLength(1);

    const impact = await callTool(
      'query_impact',
      { filesOrModules: ['src/tracing'] },
      { projectRoot }
    );
    const impactPayload = payload<{ matches: Array<{ node: { status: string } }>; summary: string }>(impact);
    expect(impactPayload.matches.length).toBeGreaterThanOrEqual(2);
    expect(impactPayload.summary).toContain('src/tracing');
  });

  it('scans a project deterministically', async () => {
    await writeFile(join(projectRoot, 'index.js'), '// TODO: add tests\n', 'utf8');
    const result = await callTool('scan_existing_project', {}, { projectRoot });
    const digest = payload<{ digest: { todoComments: unknown[]; isGitRepo: boolean } }>(result);

    expect(result.isError).toBeUndefined();
    expect(digest.digest.isGitRepo).toBe(false);
    expect(digest.digest.todoComments).toHaveLength(1);
  });

  it('seeds a baseline once and refuses the second attempt', async () => {
    const historicalId = '22222222-2222-4222-8222-222222222222';
    const pendingId = '33333333-3333-4333-8333-333333333333';

    const seeded = await callTool(
      'seed_baseline_graph',
      {
        scopeSummary: 'A legacy billing service.',
        techStack: ['TypeScript'],
        historicalNodes: [
          {
            id: historicalId,
            title: 'Initial invoice pipeline',
            reason: 'Commit abc1234 added the pipeline',
            categories: ['enhancement'],
            workDone: 'Created the pipeline',
            proof: {
              verified: true,
              proofType: 'git_commit',
              summary: 'abc1234',
              commandOrHash: 'abc1234',
              rawEvidence: 'abc1234 feat: add invoice pipeline',
            },
          },
        ],
        initialPendingNodes: [
          {
            id: pendingId,
            title: 'Resolve rounding marker',
            reason: 'FIXME in invoice.ts',
            categories: ['bugfix'],
          },
        ],
        edges: [
          {
            sourceNodeId: historicalId,
            targetNodeId: pendingId,
            relation: 'suggested_next',
          },
        ],
      },
      { projectRoot }
    );

    expect(seeded.isError).toBeUndefined();
    expect(payload<{ nodesCreated: number }>(seeded).nodesCreated).toBe(2);

    const again = await callTool(
      'seed_baseline_graph',
      {
        scopeSummary: 'again',
        historicalNodes: [],
        initialPendingNodes: [],
      },
      { projectRoot }
    );
    expect(again.isError).toBe(true);
    expect(payload<{ error: string }>(again).error).toBe('ALREADY_BOOTSTRAPPED');
  });

  it('reports unknown tools', async () => {
    const result = await callTool('nope', {}, { projectRoot });
    expect(result.isError).toBe(true);
    expect(payload<{ error: string }>(result).error).toBe('UNKNOWN_TOOL');
  });
});
