import { z } from 'zod';
import {
  CompleteTaskInputSchema,
  GetProjectContextInputSchema,
  QueryImpactInputSchema,
  ScanExistingProjectInputSchema,
  SeedBaselineGraphInputSchema,
  StartTaskInputSchema,
  createReportHook,
  formatZodError,
  isPulseGraphError,
  normalizeSeedNodes,
  scanExistingProject,
  PulseGraphStorage,
  type GraphState,
} from '@pulsegraph/core';

/**
 * MCP tool surface.
 *
 * All business logic lives in `@pulsegraph/core`; this module only validates
 * arguments, invokes the storage engine, and formats agent-facing responses.
 */

export interface ToolContext {
  projectRoot: string;
  templatePath?: string;
  appVersion?: string;
}

export interface ToolResult {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}

export interface ToolDefinition {
  name: string;
  title: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties: boolean;
  };
}

const CATEGORY_ENUM = ['bugfix', 'enhancement', 'refactor', 'docs', 'chore'];
const STATUS_ENUM = ['pending', 'in_progress', 'awaiting_proof', 'completed'];
const PROOF_TYPE_ENUM = ['test_output', 'build_log', 'git_commit', 'diff_summary', 'manual_check'];
const RELATION_ENUM = ['leads_to', 'fixes', 'depends_on', 'impacts', 'suggested_next'];

function categoryArray(): Record<string, unknown> {
  return { type: 'array', items: { type: 'string', enum: CATEGORY_ENUM }, minItems: 1 };
}

const MILESTONE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Concrete, checkable step of this task.' },
    done: { type: 'boolean', description: 'Defaults to false at start and true at completion.' },
  },
  required: ['title'],
  additionalProperties: false,
};

const SUGGESTED_TASK_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    reason: { type: 'string' },
    categories: categoryArray(),
    expectedImpact: { type: 'array', items: { type: 'string' } },
  },
  required: ['title', 'reason', 'categories'],
  additionalProperties: false,
};

const NODE_SEED_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Optional uuid; generated when omitted.' },
    title: { type: 'string' },
    reason: { type: 'string' },
    categories: categoryArray(),
    status: { type: 'string', enum: STATUS_ENUM },
    origin: { type: 'string', enum: ['live_agent', 'bootstrapped_history', 'ai_suggestion'] },
    agentTool: { type: 'string' },
    workDone: { type: 'string' },
    filesTouched: { type: 'array', items: { type: 'string' } },
    impactAreas: { type: 'array', items: { type: 'string' } },
    timestamps: {
      type: 'object',
      properties: {
        createdAt: { type: 'string' },
        startedAt: { type: 'string' },
        completedAt: { type: 'string' },
        pushedAt: { type: 'string' },
      },
      additionalProperties: false,
    },
    proof: {
      type: 'object',
      properties: {
        verified: { type: 'boolean' },
        proofType: { type: 'string', enum: PROOF_TYPE_ENUM },
        summary: { type: 'string' },
        commandOrHash: { type: 'string' },
        rawEvidence: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  required: ['title', 'reason', 'categories'],
  additionalProperties: false,
};

export function getToolDefinitions(): ToolDefinition[] {
  return [
    {
      name: 'get_project_context',
      title: 'Get project context',
      description:
        'CALL THIS FIRST, before editing anything. Returns the project scope, open tasks (pending / in progress / awaiting proof), recent completed milestones, graph stats, and impact warnings for the files you plan to touch. Pass focusFiles with the paths you expect to edit to learn what earlier work already affected them.',
      inputSchema: {
        type: 'object',
        properties: {
          filterStatus: {
            type: 'array',
            items: { type: 'string', enum: STATUS_ENUM },
            description: 'Only return tasks with these statuses.',
          },
          focusFiles: {
            type: 'array',
            items: { type: 'string' },
            description: 'Files or modules you are about to change.',
          },
        },
        additionalProperties: false,
      },
    },
    {
      name: 'start_task',
      title: 'Start a task',
      description:
        'Records the start of a unit of work and creates an in_progress node (or branches from parentNodeId). Call it immediately before you begin the change, so the timeline and graph show real start times. Returns the node with the taskId you must pass to complete_task.',
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short imperative summary of the work.' },
          reason: { type: 'string', description: 'Why this task exists (user goal, defect, ticket).' },
          categories: categoryArray(),
          parentNodeId: {
            type: 'string',
            description: 'Existing node uuid this task grows from (usually a suggested_next node).',
          },
          agentTool: {
            type: 'string',
            description: 'Which agent is doing the work, e.g. "claude-code", "opencode", "antigravity", "freebuff".',
          },
          affectedModules: {
            type: 'array',
            items: { type: 'string' },
            description: 'Modules/features this task can affect.',
          },
          milestones: {
            type: 'array',
            items: MILESTONE_SCHEMA,
            description:
              'Optional plan for this task. Naming the steps up front lets the dashboard report how much is actually left instead of guessing.',
          },
        },
        required: ['title', 'reason', 'categories', 'agentTool'],
        additionalProperties: false,
      },
    },
    {
      name: 'complete_task',
      title: 'Complete a task with proof',
      description:
        'Marks a task completed ONLY when real proof is supplied: proof.rawEvidence must contain actual command output or a commit hash (>= 15 chars, no filler) and proof.verified must be true. Missing/trivial proof is rejected and the task becomes awaiting_proof. On success, every suggestedNextTasks entry becomes a connected pending node. Always pass workDone, filesTouched, impactAreas and suggestedNextTasks.',
      inputSchema: {
        type: 'object',
        properties: {
          taskId: { type: 'string', description: 'uuid returned by start_task.' },
          workDone: { type: 'string', description: 'What actually changed, concretely.' },
          categories: categoryArray(),
          filesTouched: { type: 'array', items: { type: 'string' } },
          impactAreas: {
            type: 'array',
            items: { type: 'string' },
            description: 'Modules/features affected by this change.',
          },
          suggestedNextTasks: {
            type: 'array',
            items: SUGGESTED_TASK_SCHEMA,
            description: 'Follow-up work discovered while doing this task. Each becomes a pending node.',
          },
          milestones: {
            type: 'array',
            items: MILESTONE_SCHEMA,
            description:
              'Final milestone state for this task. Omit to keep every declared milestone as-is; pass `done: false` to keep unfinished steps open. Passed milestones are merged as a patch — unlisted milestones are preserved, not removed.',
          },
          proof: {
            type: 'object',
            properties: {
              verified: { type: 'boolean', description: 'True only after verification actually passed.' },
              proofType: { type: 'string', enum: PROOF_TYPE_ENUM },
              summary: { type: 'string', description: 'One-line description of the verification.' },
              commandOrHash: { type: 'string', description: 'Command run or commit hash.' },
              rawEvidence: {
                type: 'string',
                description: 'Verbatim test/build output or git diff/hash output. Minimum 15 characters.',
              },
            },
            required: ['verified', 'proofType', 'summary', 'rawEvidence'],
            additionalProperties: false,
          },
        },
        required: ['taskId', 'workDone', 'categories', 'proof'],
        additionalProperties: false,
      },
    },
    {
      name: 'update_milestones',
      title: 'Update task milestones',
      description:
        'Updates the declared milestones of an in-progress or awaiting-proof task without completing it. Patch semantics: milestones not in the list are preserved, milestones matched by id or title are updated, and new entries are added. Use this to mark individual steps done as work progresses, before calling complete_task.',
      inputSchema: {
        type: 'object',
        properties: {
          taskId: { type: 'string', description: 'uuid returned by start_task.' },
          milestones: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string', description: 'Optional milestone id; matches an existing milestone when present.' },
                title: { type: 'string', description: 'Concrete, checkable step of this task.' },
                done: { type: 'boolean', description: 'Whether this step is done.' },
                doneAt: { type: 'string', description: 'ISO timestamp when the step was done; stamped automatically when omitted.' },
              },
              required: ['title'],
              additionalProperties: false,
            },
            description: 'Milestone updates applied as a patch to the task.',
          },
        },
        required: ['taskId', 'milestones'],
        additionalProperties: false,
      },
    },
    {
      name: 'query_impact',
      title: 'Query impact',
      description:
        'Traverses the graph and returns every completed and open task touching the given files or modules, plus their connected neighbours and warnings. Use before changing shared code so you do not re-break something an earlier task fixed.',
      inputSchema: {
        type: 'object',
        properties: {
          filesOrModules: {
            type: 'array',
            items: { type: 'string' },
            minItems: 1,
            description: 'Paths ("src/billing") or module/feature names ("checkout").',
          },
        },
        required: ['filesOrModules'],
        additionalProperties: false,
      },
    },
    {
      name: 'scan_existing_project',
      title: 'Scan existing project',
      description:
        'Deterministic Codebase Archaeology for mid-project adoption: reads git log (last N commits with stats), directory structure, manifests, README and TODO/FIXME markers. Returns a digest only — it never guesses. Feed the digest into seed_baseline_graph exactly once.',
      inputSchema: {
        type: 'object',
        properties: {
          maxCommits: {
            type: 'number',
            description: 'How many commits to inspect (default 80, max 500).',
          },
        },
        additionalProperties: false,
      },
    },
    {
      name: 'seed_baseline_graph',
      title: 'Seed baseline graph',
      description:
        'Creates the historical baseline for a mid-project adoption. Call ONCE with historical completed nodes (each requires proof.rawEvidence, normally the commit hash/log), initial pending nodes discovered from TODOs/tech debt, and edges connecting them. Can only run once per project unless force is requested.',
      inputSchema: {
        type: 'object',
        properties: {
          scopeSummary: { type: 'string', description: 'What this project is and does, from the digest.' },
          techStack: { type: 'array', items: { type: 'string' } },
          historicalNodes: {
            type: 'array',
            items: NODE_SEED_SCHEMA,
            description: 'Completed milestones reconstructed from git history (proof required).',
          },
          initialPendingNodes: {
            type: 'array',
            items: NODE_SEED_SCHEMA,
            description: 'Open work: TODOs, FIXMEs, tech debt, half-finished features.',
          },
          edges: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                sourceNodeId: { type: 'string' },
                targetNodeId: { type: 'string' },
                relation: { type: 'string', enum: RELATION_ENUM },
              },
              required: ['sourceNodeId', 'targetNodeId', 'relation'],
              additionalProperties: false,
            },
          },
        },
        required: ['scopeSummary', 'historicalNodes', 'initialPendingNodes'],
        additionalProperties: false,
      },
    },
  ];
}

const reportHookCache = new Map<string, (graph: GraphState) => Promise<void>>();

function reportHookFor(context: ToolContext): (graph: GraphState) => Promise<void> {
  const key = `${context.projectRoot}::${context.templatePath ?? ''}`;
  let hook = reportHookCache.get(key);
  if (!hook) {
    hook = createReportHook({
      projectRoot: context.projectRoot,
      ...(context.templatePath ? { templatePath: context.templatePath } : {}),
    });
    reportHookCache.set(key, hook);
  }
  return hook;
}

async function withStorage<T>(
  context: ToolContext,
  action: (storage: PulseGraphStorage) => Promise<T>
): Promise<T> {
  const storage = new PulseGraphStorage({
    projectRoot: context.projectRoot,
    onGraphChanged: reportHookFor(context),
  });
  storage.setWarningSink((message) => {
    // stdout is the MCP transport; diagnostics must go to stderr only.
    process.stderr.write(`[pulsegraph-mcp] ${message}\n`);
  });
  await storage.initialize();
  return action(storage);
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function ok(value: unknown): ToolResult {
  return { content: [{ type: 'text', text: json(value) }] };
}

function fail(value: unknown): ToolResult {
  return { content: [{ type: 'text', text: json(value) }], isError: true };
}

function invalidInput(tool: string, error: z.ZodError): ToolResult {
  return fail({
    error: 'INVALID_INPUT',
    tool,
    message: formatZodError(error),
  });
}

function errorResult(tool: string, error: unknown): ToolResult {
  if (isPulseGraphError(error)) {
    return fail({ error: error.code, tool, message: error.message, details: error.details });
  }
  return fail({
    error: 'INTERNAL_ERROR',
    tool,
    message: error instanceof Error ? error.message : String(error),
  });
}

export async function callTool(
  name: string,
  rawArgs: unknown,
  context: ToolContext
): Promise<ToolResult> {
  switch (name) {
    case 'get_project_context': {
      const parsed = GetProjectContextInputSchema.safeParse(rawArgs ?? {});
      if (!parsed.success) return invalidInput(name, parsed.error);
      try {
        const result = await withStorage(context, (storage) =>
          storage.getProjectContext({
            ...(parsed.data.filterStatus ? { filterStatus: parsed.data.filterStatus } : {}),
            ...(parsed.data.focusFiles ? { focusFiles: parsed.data.focusFiles } : {}),
          })
        );
        return ok({
          ...result,
          instructions:
            'Review open tasks before starting. Call start_task with a new title for the work you are about to do.',
        });
      } catch (error) {
        return errorResult(name, error);
      }
    }

    case 'start_task': {
      const parsed = StartTaskInputSchema.safeParse(rawArgs ?? {});
      if (!parsed.success) return invalidInput(name, parsed.error);
      try {
        const node = await withStorage(context, (storage) => storage.startTask(parsed.data));
        return ok({
          taskId: node.id,
          node,
          message: `Task "${node.title}" is now in_progress. Do the work, verify it, then call complete_task with this taskId and real proof.`,
        });
      } catch (error) {
        return errorResult(name, error);
      }
    }

    case 'complete_task': {
      const parsed = CompleteTaskInputSchema.safeParse(rawArgs ?? {});
      if (!parsed.success) return invalidInput(name, parsed.error);
      try {
        const result = await withStorage(context, (storage) => storage.completeTask(parsed.data));
        if (result.status === 'rejected') {
          return fail({
            status: 'awaiting_proof',
            taskId: result.node.id,
            reason: result.reason,
            guidance: result.guidance,
            acceptedProofTypes: PROOF_TYPE_ENUM,
          });
        }
        return ok({
          status: 'completed',
          node: result.node,
          createdNodes: result.createdNodes,
          message:
            result.createdNodes.length > 0
              ? `Task completed and proved. ${result.createdNodes.length} follow-up node(s) added and connected.`
              : 'Task completed and proved.',
        });
      } catch (error) {
        return errorResult(name, error);
      }
    }

    case 'update_milestones': {
      const parsed = z.object({
        taskId: z.string().uuid(),
        milestones: z.array(
          z.object({
            id: z.string().min(1).max(80).optional(),
            title: z.string().min(1).max(300),
            done: z.boolean().optional(),
            doneAt: z.string().optional(),
          })
        ),
      }).safeParse(rawArgs ?? {});
      if (!parsed.success) return invalidInput(name, parsed.error);
      try {
        const node = await withStorage(context, (storage) =>
          storage.updateMilestones({
            taskId: parsed.data.taskId,
            milestones: parsed.data.milestones.map((m) => ({
              id: m.id,
              title: m.title,
              done: m.done,
              doneAt: m.doneAt,
            })),
          })
        );
        return ok({
          taskId: node.id,
          node,
          message: `Milestones updated for task "${node.title}".`,
        });
      } catch (error) {
        return errorResult(name, error);
      }
    }

    case 'query_impact': {
      const parsed = QueryImpactInputSchema.safeParse(rawArgs ?? {});
      if (!parsed.success) return invalidInput(name, parsed.error);
      try {
        const result = await withStorage(context, (storage) =>
          storage.queryImpact(parsed.data.filesOrModules)
        );
        return ok(result);
      } catch (error) {
        return errorResult(name, error);
      }
    }

    case 'scan_existing_project': {
      const parsed = ScanExistingProjectInputSchema.safeParse(rawArgs ?? {});
      if (!parsed.success) return invalidInput(name, parsed.error);
      try {
        const digest = await scanExistingProject({
          projectPath: context.projectRoot,
          ...(parsed.data.maxCommits ? { maxCommits: parsed.data.maxCommits } : {}),
        });
        return ok({
          digest,
          nextStep:
            'Interpret this digest (do not invent history) and call seed_baseline_graph once with historicalNodes, initialPendingNodes and edges.',
        });
      } catch (error) {
        return errorResult(name, error);
      }
    }

    case 'seed_baseline_graph': {
      const parsed = SeedBaselineGraphInputSchema.safeParse(rawArgs ?? {});
      if (!parsed.success) return invalidInput(name, parsed.error);
      try {
        const normalized = normalizeSeedNodes(
          parsed.data.historicalNodes,
          parsed.data.initialPendingNodes,
          parsed.data.edges
        );
        const historical = normalized.nodes.slice(0, parsed.data.historicalNodes.length);
        const pending = normalized.nodes.slice(parsed.data.historicalNodes.length);

        const result = await withStorage(context, (storage) =>
          storage.seedBaselineGraph({
            scopeSummary: parsed.data.scopeSummary,
            techStack: parsed.data.techStack,
            historicalNodes: historical,
            initialPendingNodes: pending,
            edges: normalized.edges,
          })
        );
        return ok({
          ...result,
          message: `Baseline seeded: ${historical.length} historical node(s), ${pending.length} pending node(s), ${normalized.edges.length} edge(s). Future start_task calls can branch from these nodes via parentNodeId.`,
        });
      } catch (error) {
        return errorResult(name, error);
      }
    }

    default:
      return fail({
        error: 'UNKNOWN_TOOL',
        message: `Unknown tool "${name}". Available: ${getToolDefinitions()
          .map((tool) => tool.name)
          .join(', ')}`,
      });
  }
}
