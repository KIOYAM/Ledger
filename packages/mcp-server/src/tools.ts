import { z } from 'zod';
import {
  CompleteTaskInputSchema,
  GetProjectContextInputSchema,
  QueryImpactInputSchema,
  ScanExistingProjectInputSchema,
  SeedBaselineGraphInputSchema,
  StartTaskInputSchema,
  GraphAnalyzeInputSchema,
  GraphScanInputSchema,
  GraphReverseEngineerInputSchema,
  GraphWebAnalyzeInputSchema,
  GraphFilterInputSchema,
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
    {
      name: 'graph_analyze',
      title: 'Analyze knowledge graph',
      description:
        'Builds a complete knowledge graph from PulseGraph events, optionally enriching with file nodes, symbol nodes, and web nodes. Returns nodes, edges, and metadata for visualization. Use for dashboard rendering, exploration, and impact analysis.',
      inputSchema: {
        type: 'object',
        properties: {
          projectRoot: { type: 'string', description: 'Project root path (defaults to current project).' },
          includeFileNodes: { type: 'boolean', description: 'Include file nodes from workspace scan.', default: true },
          includeSymbolNodes: { type: 'boolean', description: 'Include symbol nodes (functions, classes, exports) from source code.', default: false },
          includeWebNodes: { type: 'boolean', description: 'Include web analysis nodes.', default: false },
          maxNodes: { type: 'number', description: 'Maximum nodes to return (default 5000).', default: 5000 },
          layout: { type: 'string', enum: ['force', 'hierarchical', 'circular', 'cluster'], description: 'Layout algorithm for node positions.', default: 'cluster' },
        },
        additionalProperties: false,
      },
    },
    {
      name: 'graph_scan',
      title: 'Scan project for graph',
      description:
        'Deterministic codebase scan: extracts imports, exports, symbols, and TODO/FIXME markers from source files. Returns discovered relationships and symbols as PulseGraph events ready for the knowledge graph. Does not modify the graph — use graph_analyze to materialize.',
      inputSchema: {
        type: 'object',
        properties: {
          projectPath: { type: 'string', description: 'Project path to scan.' },
          maxFiles: { type: 'number', description: 'Maximum files to scan (default 5000).', default: 5000 },
          maxDepth: { type: 'number', description: 'Maximum directory depth (default 20).', default: 20 },
          includeTests: { type: 'boolean', description: 'Include test files.', default: true },
          includeConfig: { type: 'boolean', description: 'Include config files.', default: true },
          includeDocs: { type: 'boolean', description: 'Include documentation files.', default: true },
        },
        required: ['projectPath'],
        additionalProperties: false,
      },
    },
    {
      name: 'graph_reverse_engineer',
      title: 'Reverse engineer codebase',
      description:
        'Full reverse engineering pass: scans workspace, extracts file/symbol relationships, and emits PulseGraph events for the knowledge graph. Combines scan_existing_project with symbol extraction. Returns events ready for graph_analyze or seed_baseline_graph.',
      inputSchema: {
        type: 'object',
        properties: {
          projectRoot: { type: 'string', description: 'Project root path.' },
          maxFiles: { type: 'number', description: 'Maximum files to process (default 5000).', default: 5000 },
          includeSymbolNodes: { type: 'boolean', description: 'Extract symbols (functions, classes, interfaces).', default: true },
        },
        required: ['projectRoot'],
        additionalProperties: false,
      },
    },
    {
      name: 'graph_web_analyze',
      title: 'Analyze web URL',
      description:
        'Crawls a URL and extracts pages, links, scripts, stylesheets, and technology stack as knowledge graph nodes and edges. Respects robots.txt and rate limits. Returns PulseGraph events for integration into the project graph.',
      inputSchema: {
        type: 'object',
        properties: {
          url: { type: 'string', format: 'uri', description: 'Starting URL to analyze.' },
          maxDepth: { type: 'number', minimum: 0, maximum: 5, description: 'Crawl depth (default 2).', default: 2 },
          maxPages: { type: 'number', description: 'Maximum pages to analyze (default 50).', default: 50 },
          followExternalLinks: { type: 'boolean', description: 'Follow links to external domains.', default: false },
          respectRobotsTxt: { type: 'boolean', description: 'Respect robots.txt rules.', default: true },
          rateLimitMs: { type: 'number', description: 'Minimum delay between requests in ms (default 1000).', default: 1000 },
        },
        required: ['url'],
        additionalProperties: false,
      },
    },
    {
      name: 'graph_filter',
      title: 'Filter knowledge graph',
      description:
        'Filters an existing knowledge graph by node type, status, category, or search query. Returns filtered subgraph for focused visualization.',
      inputSchema: {
        type: 'object',
        properties: {
          nodeTypes: { type: 'array', items: { type: 'string' }, description: 'Filter by node types.' },
          statuses: { type: 'array', items: { type: 'string', enum: STATUS_ENUM }, description: 'Filter by task statuses.' },
          categories: { type: 'array', items: { type: 'string', enum: CATEGORY_ENUM }, description: 'Filter by task categories.' },
          searchQuery: { type: 'string', description: 'Search in node labels and details.' },
          maxNodes: { type: 'number', description: 'Maximum nodes to return (default 10000).', default: 10000 },
        },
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

    case 'graph_analyze': {
      const parsed = GraphAnalyzeInputSchema.safeParse(rawArgs ?? {});
      if (!parsed.success) return invalidInput(name, parsed.error);
      try {
        const { GraphEngine } = await import('@pulsegraph/core');
        const engine = new GraphEngine(parsed.data.projectRoot ?? context.projectRoot);
        const graph = await engine.buildKnowledgeGraph({
          projectRoot: parsed.data.projectRoot ?? context.projectRoot,
          includeFileNodes: parsed.data.includeFileNodes,
          includeSymbolNodes: parsed.data.includeSymbolNodes,
          includeWebNodes: parsed.data.includeWebNodes,
          maxNodes: parsed.data.maxNodes,
          layout: parsed.data.layout,
        });

        // Record the analysis event
        const now = new Date().toISOString();
        const analysisEvent = {
          id: crypto.randomUUID(),
          type: 'GRAPH_ANALYZED' as const,
          timestamp: now,
          payload: {
            graphVersion: graph.metadata.version,
            nodeCount: graph.metadata.nodeCount,
            edgeCount: graph.metadata.edgeCount,
            analysisType: 'full' as const,
            durationMs: 0,
          },
        };
        await withStorage(context, (storage) => storage.commit(analysisEvent));

        return ok({
          graph: {
            nodes: Array.from(graph.nodes.values()),
            edges: Array.from(graph.edges.values()),
            metadata: graph.metadata,
          },
          message: `Knowledge graph built: ${graph.metadata.nodeCount} nodes, ${graph.metadata.edgeCount} edges.`,
        });
      } catch (error) {
        return errorResult(name, error);
      }
    }

    case 'graph_scan': {
      const parsed = GraphScanInputSchema.safeParse(rawArgs ?? {});
      if (!parsed.success) return invalidInput(name, parsed.error);
      try {
        const { scanProject } = await import('@pulsegraph/core');
        const result = await scanProject({
          projectPath: parsed.data.projectPath,
          maxFiles: parsed.data.maxFiles,
          maxDepth: parsed.data.maxDepth,
          includeTests: parsed.data.includeTests,
          includeConfig: parsed.data.includeConfig,
          includeDocs: parsed.data.includeDocs,
        });

        // Record the scan event
        const now = new Date().toISOString();
        const scanEvent = {
          id: crypto.randomUUID(),
          type: 'GRAPH_SCANNED' as const,
          timestamp: now,
          payload: {
            filesScanned: result.stats.filesScanned,
            symbolsExtracted: result.stats.symbolsExtracted,
            relationsFound: result.stats.relationsFound,
            nodesCreated: result.stats.nodesCreated,
            edgesCreated: result.stats.edgesCreated,
            warnings: result.warnings,
          },
        };
        await withStorage(context, (storage) => storage.commit(scanEvent));

        return ok({
          events: result.events,
          stats: result.stats,
          warnings: result.warnings,
          message: `Scanned ${result.stats.filesScanned} files, found ${result.stats.relationsFound} relationships, ${result.stats.symbolsExtracted} symbols, ${result.stats.todosFound} TODOs.`,
        });
      } catch (error) {
        return errorResult(name, error);
      }
    }

    case 'graph_reverse_engineer': {
      const parsed = GraphReverseEngineerInputSchema.safeParse(rawArgs ?? {});
      if (!parsed.success) return invalidInput(name, parsed.error);
      try {
        const { GraphEngine } = await import('@pulsegraph/core');
        const engine = new GraphEngine(parsed.data.projectRoot);
        const result = await engine.reverseEngineer({
          projectRoot: parsed.data.projectRoot,
          maxNodes: parsed.data.maxFiles,
          includeSymbolNodes: parsed.data.includeSymbolNodes,
        });

        // Record the reverse engineering event
        const now = new Date().toISOString();
        const revEvent = {
          id: crypto.randomUUID(),
          type: 'GRAPH_REVERSE_ENGINEERED' as const,
          timestamp: now,
          payload: {
            filesScanned: result.stats.filesScanned,
            symbolsExtracted: result.stats.symbolsExtracted,
            relationsFound: result.stats.relationsFound,
            nodesCreated: result.stats.nodesCreated,
            edgesCreated: result.stats.edgesCreated,
            warnings: result.warnings,
          },
        };
        await withStorage(context, (storage) => storage.commit(revEvent));

        return ok({
          graph: {
            nodes: Array.from(result.graph.nodes.values()),
            edges: Array.from(result.graph.edges.values()),
            metadata: result.graph.metadata,
          },
          events: result.events,
          stats: result.stats,
          warnings: result.warnings,
          message: `Reverse engineered: ${result.stats.filesScanned} files, ${result.stats.symbolsExtracted} symbols, ${result.stats.relationsFound} relations.`,
        });
      } catch (error) {
        return errorResult(name, error);
      }
    }

    case 'graph_web_analyze': {
      const parsed = GraphWebAnalyzeInputSchema.safeParse(rawArgs ?? {});
      if (!parsed.success) return invalidInput(name, parsed.error);
      try {
        const { GraphEngine } = await import('@pulsegraph/core');
        const engine = new GraphEngine(context.projectRoot);
        const result = await engine.analyzeWeb(parsed.data.url, {
          projectRoot: context.projectRoot,
          maxNodes: parsed.data.maxPages,
          layout: 'cluster',
        });

        // Record the web analysis event
        const now = new Date().toISOString();
        const webEvent = {
          id: crypto.randomUUID(),
          type: 'GRAPH_WEB_ANALYZED' as const,
          timestamp: now,
          payload: {
            urlsAnalyzed: result.stats.urlsAnalyzed,
            dependenciesFound: result.stats.dependenciesFound,
            nodesCreated: result.stats.nodesCreated,
            edgesCreated: result.stats.edgesCreated,
            technologiesDetected: 0, // Not available in current result
            warnings: result.warnings,
          },
        };
        await withStorage(context, (storage) => storage.commit(webEvent));

        return ok({
          graph: {
            nodes: Array.from(result.graph.nodes.values()),
            edges: Array.from(result.graph.edges.values()),
            metadata: result.graph.metadata,
          },
          events: result.events,
          stats: result.stats,
          warnings: result.warnings,
          message: `Web analysis: ${result.stats.urlsAnalyzed} URLs, ${result.stats.dependenciesFound} dependencies, ${result.stats.nodesCreated} nodes.`,
        });
      } catch (error) {
        return errorResult(name, error);
      }
    }

    case 'graph_filter': {
      const parsed = GraphFilterInputSchema.safeParse(rawArgs ?? {});
      if (!parsed.success) return invalidInput(name, parsed.error);
      try {
        const { GraphEngine, filterGraph } = await import('@pulsegraph/core');
        const engine = new GraphEngine(context.projectRoot);
        const graph = await engine.buildKnowledgeGraph();
        const filtered = filterGraph(graph, {
          nodeTypes: parsed.data.nodeTypes as any,
          statuses: parsed.data.statuses as any,
          categories: parsed.data.categories as any,
          searchQuery: parsed.data.searchQuery,
          maxNodes: parsed.data.maxNodes,
        });

        return ok({
          graph: {
            nodes: Array.from(filtered.nodes.values()),
            edges: Array.from(filtered.edges.values()),
            metadata: filtered.metadata,
          },
          message: `Filtered graph: ${filtered.metadata.nodeCount} nodes, ${filtered.metadata.edgeCount} edges.`,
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