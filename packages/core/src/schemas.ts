import { z } from 'zod';

/**
 * PulseGraph Core Schemas
 * -----------------------
 * One strict source of truth for every persisted structure. Anything that
 * lands in `.pulsegraph/` is parsed through these schemas on the way in and
 * on the way out, so a corrupted or hand-edited file fails loudly instead of
 * silently poisoning the graph.
 */

export const PULSEGRAPH_DATA_VERSION = 1;

/** Minimum length of `proof.rawEvidence` before a task may be completed. */
export const MIN_RAW_EVIDENCE_LENGTH = 15;

/** Evidence strings that describe nothing. Completion is refused for these. */
export const TRIVIAL_EVIDENCE_WORDS: readonly string[] = [
  'na',
  'none',
  'null',
  'nil',
  'nilch',
  'todo',
  'tbd',
  'ok',
  'okay',
  'done',
  'test',
  'tested',
  'tests',
  'pass',
  'passed',
  'success',
  'succeeded',
  'yes',
  'no',
  'fixed',
  'works',
  'looksgood',
  'allgood',
  'checked',
  'verified',
];

// ============================================================================
// Enums
// ============================================================================

export const TaskCategorySchema = z.enum(['bugfix', 'enhancement', 'refactor', 'docs', 'chore']);
export type TaskCategory = z.infer<typeof TaskCategorySchema>;

export const TaskStatusSchema = z.enum(['pending', 'in_progress', 'awaiting_proof', 'completed']);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TaskOriginSchema = z.enum(['live_agent', 'bootstrapped_history', 'ai_suggestion']);
export type TaskOrigin = z.infer<typeof TaskOriginSchema>;

export const ProofTypeSchema = z.enum([
  'test_output',
  'build_log',
  'git_commit',
  'diff_summary',
  'manual_check',
]);
export type ProofType = z.infer<typeof ProofTypeSchema>;

export const EdgeRelationSchema = z.enum([
  'leads_to',
  'fixes',
  'depends_on',
  'impacts',
  'suggested_next',
]);
export type EdgeRelation = z.infer<typeof EdgeRelationSchema>;

/**
 * `TASK_STARTED | TASK_COMPLETED | TASK_SUGGESTED | BASELINE_BOOTSTRAPPED` are
 * the required stream events. `PROJECT_ATTACHED` and `TASK_PROOF_REJECTED`
 * are additions that keep replay faithful (project metadata and the
 * awaiting-proof transition would otherwise be lost when replaying).
 */
export const EventTypeSchema = z.enum([
  'PROJECT_ATTACHED',
  'TASK_STARTED',
  'TASK_COMPLETED',
  'TASK_SUGGESTED',
  'TASK_PROOF_REJECTED',
  'TASK_MILESTONES_UPDATED',
  'BASELINE_BOOTSTRAPPED',
  'GRAPH_ANALYZED',
  'GRAPH_SCANNED',
  'GRAPH_REVERSE_ENGINEERED',
  'GRAPH_WEB_ANALYZED',
]);
export type EventType = z.infer<typeof EventTypeSchema>;

// ============================================================================
// Primitives
// ============================================================================

const isoDateTime = z.string().datetime({ offset: true });

export const TimestampsSchema = z.object({
  createdAt: isoDateTime,
  startedAt: isoDateTime.optional(),
  completedAt: isoDateTime.optional(),
  pushedAt: isoDateTime.optional(),
});
export type Timestamps = z.infer<typeof TimestampsSchema>;

/**
 * True when an evidence string cannot possibly prove work happened: too
 * short, only punctuation, a single repeated character, or nothing but
 * filler words ("ok ok done").
 */
export function isTrivialEvidence(raw: unknown): boolean {
  if (typeof raw !== 'string') return true;
  const text = raw.trim();
  if (text.length < MIN_RAW_EVIDENCE_LENGTH) return true;

  const normalized = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (normalized.length === 0) return true;

  const compact = normalized.replace(/\s+/g, '');
  if (/^(.)\1+$/.test(compact)) return true;

  const words = normalized.split(' ').filter(Boolean);
  if (words.length === 0) return true;
  const trivial = new Set(TRIVIAL_EVIDENCE_WORDS);
  return words.every((word) => trivial.has(word));
}

export const ProofSchema = z.object({
  verified: z.boolean(),
  proofType: ProofTypeSchema,
  summary: z.string().min(3).max(2000),
  commandOrHash: z.string().max(1000).optional(),
  rawEvidence: z.string().min(MIN_RAW_EVIDENCE_LENGTH).max(50000),
});
export type Proof = z.infer<typeof ProofSchema>;

/**
 * A milestone is the declared sub-work of one task. It is optional: tasks that
 * carry none fall back to stage-derived progress, so existing logs stay valid.
 */
export const MilestoneSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().min(1).max(300),
  done: z.boolean().default(false),
  doneAt: isoDateTime.optional(),
});
export type Milestone = z.infer<typeof MilestoneSchema>;

/** Input shape: the agent supplies titles, the store owns ids and timestamps. */
export const MilestoneInputSchema = z.object({
  title: z.string().min(1).max(300),
  done: z.boolean().optional(),
});
export type MilestoneInput = z.infer<typeof MilestoneInputSchema>;

// ============================================================================
// Graph entities
// ============================================================================

export const TaskNodeSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1).max(300),
  reason: z.string().min(1).max(4000),
  categories: z.array(TaskCategorySchema).min(1),
  status: TaskStatusSchema,
  origin: TaskOriginSchema,
  agentTool: z.string().min(1).max(80),
  workDone: z.string().max(20000).default(''),
  filesTouched: z.array(z.string().max(1000)).default([]),
  impactAreas: z.array(z.string().max(500)).default([]),
  /** Declared sub-work. Evidence of "how much is left", not a separate entity. */
  milestones: z.array(MilestoneSchema).max(50).default([]),
  timestamps: TimestampsSchema,
  proof: ProofSchema.optional(),
  parentNodeId: z.string().uuid().optional(),
  /** Complexity rating 1-5, where 1 = trivial, 5 = highly complex. */
  complexity: z.number().int().min(1).max(5).optional(),
  /** Cumulative time spent on this task in milliseconds (across pauses/resumes). */
  totalTimeSpentMs: z.number().int().optional(),
  /** Token usage for this task: input, output, cache, and total. */
  tokenUsage: z
    .object({
      inputTokens: z.number().int().default(0),
      outputTokens: z.number().int().default(0),
      cacheTokens: z.number().int().default(0),
      totalTokens: z.number().int().default(0),
    })
    .optional(),
  /** Explicit priority for this task. Overrides category-based defaults if set. */
  priority: z.enum(['Low', 'Medium', 'High', 'Urgent']).optional(),
});
export type TaskNode = z.infer<typeof TaskNodeSchema>;

export const EdgeSchema = z.object({
  id: z.string().uuid(),
  sourceNodeId: z.string().uuid(),
  targetNodeId: z.string().uuid(),
  relation: EdgeRelationSchema,
});
export type Edge = z.infer<typeof EdgeSchema>;

export const ProjectMetadataSchema = z.object({
  name: z.string().min(1).max(200),
  rootPath: z.string().min(1),
  scopeSummary: z.string().max(8000),
  techStack: z.array(z.string().max(100)).default([]),
  attachedAt: isoDateTime,
  bootstrapped: z.boolean().default(false),
});
export type ProjectMetadata = z.infer<typeof ProjectMetadataSchema>;

export const GraphStateSchema = z.object({
  project: ProjectMetadataSchema,
  nodes: z.array(TaskNodeSchema),
  edges: z.array(EdgeSchema),
  version: z.number().int().positive().default(1),
  updatedAt: isoDateTime,
});
export type GraphState = z.infer<typeof GraphStateSchema>;

// ============================================================================
// Suggested next task (input shape shared by complete_task / suggest flows)
// ============================================================================

export const SuggestedTaskSchema = z.object({
  title: z.string().min(1).max(300),
  reason: z.string().min(1).max(4000),
  categories: z.array(TaskCategorySchema).min(1),
  expectedImpact: z.array(z.string().max(500)).default([]),
});
export type SuggestedTask = z.infer<typeof SuggestedTaskSchema>;

// ============================================================================
// Event payloads
// ============================================================================

export const ProjectAttachedPayloadSchema = z.object({
  project: ProjectMetadataSchema,
});

export const TaskStartedPayloadSchema = z.object({
  node: TaskNodeSchema,
  edge: EdgeSchema.optional(),
});

export const TaskCompletedPayloadSchema = z.object({
  node: TaskNodeSchema,
  createdNodes: z.array(TaskNodeSchema).default([]),
  createdEdges: z.array(EdgeSchema).default([]),
});

export const TaskSuggestedPayloadSchema = z.object({
  node: TaskNodeSchema,
  edge: EdgeSchema.optional(),
});

export const TaskProofRejectedPayloadSchema = z.object({
  nodeId: z.string().uuid(),
  reason: z.string().min(1),
  rejectedAt: isoDateTime,
});

export const BaselineBootstrappedPayloadSchema = z.object({
  project: ProjectMetadataSchema,
  historicalNodes: z.array(TaskNodeSchema),
  initialPendingNodes: z.array(TaskNodeSchema),
  edges: z.array(EdgeSchema),
});

const eventBase = {
  id: z.string().uuid(),
  timestamp: isoDateTime,
};

export const ProjectAttachedEventSchema = z.object({
  ...eventBase,
  type: z.literal('PROJECT_ATTACHED'),
  payload: ProjectAttachedPayloadSchema,
});

export const TaskStartedEventSchema = z.object({
  ...eventBase,
  type: z.literal('TASK_STARTED'),
  payload: TaskStartedPayloadSchema,
});

export const TaskCompletedEventSchema = z.object({
  ...eventBase,
  type: z.literal('TASK_COMPLETED'),
  payload: TaskCompletedPayloadSchema,
});

export const TaskSuggestedEventSchema = z.object({
  ...eventBase,
  type: z.literal('TASK_SUGGESTED'),
  payload: TaskSuggestedPayloadSchema,
});

export const TaskProofRejectedEventSchema = z.object({
  ...eventBase,
  type: z.literal('TASK_PROOF_REJECTED'),
  payload: TaskProofRejectedPayloadSchema,
});

export const BaselineBootstrappedEventSchema = z.object({
  ...eventBase,
  type: z.literal('BASELINE_BOOTSTRAPPED'),
  payload: BaselineBootstrappedPayloadSchema,
});

// Graph analysis events
export const GraphAnalyzedPayloadSchema = z.object({
  graphVersion: z.number().int(),
  nodeCount: z.number().int(),
  edgeCount: z.number().int(),
  analysisType: z.enum(['full', 'incremental', 'reverse_engineer', 'web']),
  durationMs: z.number().int(),
});

export const GraphScannedPayloadSchema = z.object({
  filesScanned: z.number().int(),
  symbolsExtracted: z.number().int(),
  relationsFound: z.number().int(),
  nodesCreated: z.number().int(),
  edgesCreated: z.number().int(),
  warnings: z.array(z.string()).default([]),
});

export const GraphReverseEngineeredPayloadSchema = z.object({
  filesScanned: z.number().int(),
  symbolsExtracted: z.number().int(),
  relationsFound: z.number().int(),
  nodesCreated: z.number().int(),
  edgesCreated: z.number().int(),
  warnings: z.array(z.string()).default([]),
});

export const GraphWebAnalyzedPayloadSchema = z.object({
  urlsAnalyzed: z.number().int(),
  dependenciesFound: z.number().int(),
  nodesCreated: z.number().int(),
  edgesCreated: z.number().int(),
  technologiesDetected: z.number().int(),
  warnings: z.array(z.string()).default([]),
});

export const GraphAnalyzedEventSchema = z.object({
  ...eventBase,
  type: z.literal('GRAPH_ANALYZED'),
  payload: GraphAnalyzedPayloadSchema,
});

export const GraphScannedEventSchema = z.object({
  ...eventBase,
  type: z.literal('GRAPH_SCANNED'),
  payload: GraphScannedPayloadSchema,
});

export const GraphReverseEngineeredEventSchema = z.object({
  ...eventBase,
  type: z.literal('GRAPH_REVERSE_ENGINEERED'),
  payload: GraphReverseEngineeredPayloadSchema,
});

export const GraphWebAnalyzedEventSchema = z.object({
  ...eventBase,
  type: z.literal('GRAPH_WEB_ANALYZED'),
  payload: GraphWebAnalyzedPayloadSchema,
});

export const TaskMilestonesUpdatedPayloadSchema = z.object({
  nodeId: z.string().uuid(),
  milestones: z.array(
    z.object({
      id: z.string().min(1).max(80).optional(),
      title: z.string().min(1).max(300),
      done: z.boolean().optional(),
      doneAt: isoDateTime.optional(),
    })
  ),
});
export type TaskMilestonesUpdatedPayload = z.infer<typeof TaskMilestonesUpdatedPayloadSchema>;

export const TaskMilestonesUpdatedEventSchema = z.object({
  ...eventBase,
  type: z.literal('TASK_MILESTONES_UPDATED'),
  payload: TaskMilestonesUpdatedPayloadSchema,
});

export const EventSchema = z.discriminatedUnion('type', [
  ProjectAttachedEventSchema,
  TaskStartedEventSchema,
  TaskCompletedEventSchema,
  TaskSuggestedEventSchema,
  TaskProofRejectedEventSchema,
  TaskMilestonesUpdatedEventSchema,
  BaselineBootstrappedEventSchema,
  GraphAnalyzedEventSchema,
  GraphScannedEventSchema,
  GraphReverseEngineeredEventSchema,
  GraphWebAnalyzedEventSchema,
]);
export type PulseGraphEvent = z.infer<typeof EventSchema>;
export type PulseGraphEventType = PulseGraphEvent['type'];

// ============================================================================
// Knowledge Graph types (for Graphify-style engine)
// ============================================================================

export const KnowledgeNodeTypeSchema = z.enum([
  'task',
  'file',
  'commit',
  'milestone',
  'proof',
  'symbol',
  'module',
  'web_page',
  'web_dependency',
]);
export type KnowledgeNodeType = z.infer<typeof KnowledgeNodeTypeSchema>;

export const KnowledgeEdgeTypeSchema = z.enum([
  'leads_to',
  'fixes',
  'depends_on',
  'impacts',
  'suggested_next',
  'imports',
  'exports',
  'calls',
  'extends',
  'references',
  'contains',
]);
export type KnowledgeEdgeType = z.infer<typeof KnowledgeEdgeTypeSchema>;

export const KnowledgeNodeSchema = z.object({
  id: z.string(),
  type: KnowledgeNodeTypeSchema,
  label: z.string(),
  detail: z.string(),
  category: TaskCategorySchema.optional(),
  status: TaskStatusSchema.optional(),
  metadata: z.record(z.unknown()).default({}),
  position: z.object({ x: z.number(), y: z.number() }).optional(),
  contentHash: z.string().optional(),
});
export type KnowledgeNode = z.infer<typeof KnowledgeNodeSchema>;

export const KnowledgeEdgeSchema = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  type: KnowledgeEdgeTypeSchema,
  relation: EdgeRelationSchema.optional(),
  label: z.string().optional(),
  weight: z.number().default(1),
  metadata: z.record(z.unknown()).default({}),
});
export type KnowledgeEdge = z.infer<typeof KnowledgeEdgeSchema>;

export const KnowledgeGraphSchema = z.object({
  nodes: z.array(KnowledgeNodeSchema),
  edges: z.array(KnowledgeEdgeSchema),
  metadata: z.object({
    projectName: z.string(),
    projectRoot: z.string(),
    nodeCount: z.number().int(),
    edgeCount: z.number().int(),
    generatedAt: z.string(),
    version: z.number().int(),
  }),
});
export type KnowledgeGraph = z.infer<typeof KnowledgeGraphSchema>;

// Graph analysis input schemas
export const GraphAnalyzeInputSchema = z.object({
  projectRoot: z.string().optional(),
  includeFileNodes: z.boolean().default(true),
  includeSymbolNodes: z.boolean().default(false),
  includeWebNodes: z.boolean().default(false),
  maxNodes: z.number().int().positive().default(5000),
  layout: z.enum(['force', 'hierarchical', 'circular', 'cluster']).default('cluster'),
});
export type GraphAnalyzeInput = z.infer<typeof GraphAnalyzeInputSchema>;

export const GraphScanInputSchema = z.object({
  projectPath: z.string(),
  maxFiles: z.number().int().positive().default(5000),
  maxDepth: z.number().int().positive().default(20),
  includeTests: z.boolean().default(true),
  includeConfig: z.boolean().default(true),
  includeDocs: z.boolean().default(true),
});
export type GraphScanInput = z.infer<typeof GraphScanInputSchema>;

export const GraphReverseEngineerInputSchema = z.object({
  projectRoot: z.string(),
  maxFiles: z.number().int().positive().default(5000),
  includeSymbolNodes: z.boolean().default(true),
});
export type GraphReverseEngineerInput = z.infer<typeof GraphReverseEngineerInputSchema>;

export const GraphWebAnalyzeInputSchema = z.object({
  url: z.string().url(),
  maxDepth: z.number().int().min(0).max(5).default(2),
  maxPages: z.number().int().positive().default(50),
  followExternalLinks: z.boolean().default(false),
  respectRobotsTxt: z.boolean().default(true),
  rateLimitMs: z.number().int().positive().default(1000),
});
export type GraphWebAnalyzeInput = z.infer<typeof GraphWebAnalyzeInputSchema>;

export const GraphFilterInputSchema = z.object({
  nodeTypes: z.array(KnowledgeNodeTypeSchema).optional(),
  statuses: z.array(TaskStatusSchema).optional(),
  categories: z.array(TaskCategorySchema).optional(),
  searchQuery: z.string().optional(),
  maxNodes: z.number().int().positive().default(10000),
});
export type GraphFilterInput = z.infer<typeof GraphFilterInputSchema>;

export const GraphBuildOptionsSchema = z.object({
  projectRoot: z.string().optional(),
  includeFileNodes: z.boolean().default(true),
  includeSymbolNodes: z.boolean().default(false),
  includeWebNodes: z.boolean().default(false),
  maxNodes: z.number().int().positive().default(5000),
  layout: z.enum(['force', 'hierarchical', 'circular', 'cluster']).default('cluster'),
});
export type GraphBuildOptions = {
  projectRoot?: string;
  includeFileNodes: boolean;
  includeSymbolNodes: boolean;
  includeWebNodes: boolean;
  maxNodes: number;
  layout: 'force' | 'hierarchical' | 'circular' | 'cluster';
};

export interface ReverseEngineerResult {
  graph: KnowledgeGraph;
  events: PulseGraphEvent[];
  stats: {
    filesScanned: number;
    symbolsExtracted: number;
    relationsFound: number;
    nodesCreated: number;
    edgesCreated: number;
  };
  warnings: string[];
}

export interface WebAnalyzeResult {
  graph: KnowledgeGraph;
  events: PulseGraphEvent[];
  stats: {
    urlsAnalyzed: number;
    dependenciesFound: number;
    nodesCreated: number;
    edgesCreated: number;
  };
  warnings: string[];
}

// ============================================================================
// MCP tool input schemas
// ============================================================================

export const GetProjectContextInputSchema = z.object({
  filterStatus: z.array(TaskStatusSchema).optional(),
  focusFiles: z.array(z.string()).optional(),
});
export type GetProjectContextInput = z.infer<typeof GetProjectContextInputSchema>;

export const StartTaskInputSchema = z.object({
  title: z.string().min(3).max(300),
  reason: z.string().min(5).max(4000),
  categories: z.array(TaskCategorySchema).min(1),
  parentNodeId: z.string().uuid().optional(),
  agentTool: z.string().min(1).max(80),
  affectedModules: z.array(z.string().max(500)).default([]),
  /** Optional plan: naming the steps up front is what makes progress countable. */
  milestones: z.array(MilestoneInputSchema).max(50).default([]),
  /** Optional 1-5 complexity rating for this task. */
  complexity: z.number().int().min(1).max(5).optional(),
  /** Optional cumulative time spent in ms across pauses/resumes. */
  totalTimeSpentMs: z.number().int().optional(),
  /** Optional token usage for this task session. */
  tokenUsage: z
    .object({
      inputTokens: z.number().int().default(0),
      outputTokens: z.number().int().default(0),
      cacheTokens: z.number().int().default(0),
    })
    .optional(),
  /** Optional explicit priority. */
  priority: z.enum(['Low', 'Medium', 'High', 'Urgent']).optional(),
});
export type StartTaskInput = z.infer<typeof StartTaskInputSchema>;

/**
 * `proof` is intentionally loose (`unknown`) so that a missing *or* malformed
 * proof still reaches the storage gate, which then moves the task to
 * `awaiting_proof` and explains exactly what to resubmit. Validating `proof`
 * here with Zod would reject the call before the gate could record the state
 * transition.
 */
export const CompleteTaskInputSchema = z.object({
  taskId: z.string().uuid(),
  workDone: z.string().min(3).max(20000),
  categories: z.array(TaskCategorySchema).min(1),
  filesTouched: z.array(z.string().max(1000)).default([]),
  impactAreas: z.array(z.string().max(500)).default([]),
  suggestedNextTasks: z.array(SuggestedTaskSchema).default([]),
  /** Final milestone state. Omitted milestones are marked done on completion. */
  milestones: z.array(MilestoneInputSchema).max(50).optional(),
  /** Token usage from the just-completed work session (accumulated into the task node). */
  tokenUsage: z
    .object({
      inputTokens: z.number().int().default(0),
      outputTokens: z.number().int().default(0),
      cacheTokens: z.number().int().default(0),
    })
    .optional(),
  proof: z.unknown().optional(),
});
export type CompleteTaskInput = z.infer<typeof CompleteTaskInputSchema>;

export const StrictCompleteTaskInputSchema = CompleteTaskInputSchema.extend({
  proof: ProofSchema,
});
export type StrictCompleteTaskInput = z.infer<typeof StrictCompleteTaskInputSchema>;

export const QueryImpactInputSchema = z.object({
  filesOrModules: z.array(z.string().min(1)).min(1),
});
export type QueryImpactInput = z.infer<typeof QueryImpactInputSchema>;

export const ScanExistingProjectInputSchema = z.object({
  maxCommits: z.number().int().min(1).max(500).optional(),
});
export type ScanExistingProjectInput = z.infer<typeof ScanExistingProjectInputSchema>;

/** Forgiving node shape for `seed_baseline_graph`: agents omit plumbing fields. */
export const SeedNodeInputSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().min(1).max(300),
  reason: z.string().min(1).max(4000),
  categories: z.array(TaskCategorySchema).min(1),
  status: TaskStatusSchema.optional(),
  origin: TaskOriginSchema.optional(),
  agentTool: z.string().max(80).optional(),
  workDone: z.string().max(20000).optional(),
  filesTouched: z.array(z.string()).optional(),
  impactAreas: z.array(z.string()).optional(),
  timestamps: TimestampsSchema.partial().optional(),
  proof: ProofSchema.partial().optional(),
});
export type SeedNodeInput = z.infer<typeof SeedNodeInputSchema>;

export const SeedEdgeInputSchema = z.object({
  id: z.string().uuid().optional(),
  sourceNodeId: z.string().uuid(),
  targetNodeId: z.string().uuid(),
  relation: EdgeRelationSchema,
});
export type SeedEdgeInput = z.infer<typeof SeedEdgeInputSchema>;

export const SeedBaselineGraphInputSchema = z.object({
  scopeSummary: z.string().min(1).max(8000),
  techStack: z.array(z.string()).default([]),
  historicalNodes: z.array(SeedNodeInputSchema).default([]),
  initialPendingNodes: z.array(SeedNodeInputSchema).default([]),
  edges: z.array(SeedEdgeInputSchema).default([]),
});
export type SeedBaselineGraphInput = z.infer<typeof SeedBaselineGraphInputSchema>;

// ============================================================================
// UI / report payload
// ============================================================================

export const ReportDataSchema = z.object({
  project: ProjectMetadataSchema,
  nodes: z.array(TaskNodeSchema),
  edges: z.array(EdgeSchema),
  generatedAt: isoDateTime,
  dataVersion: z.number().int(),
  appVersion: z.string(),
  mode: z.enum(['static', 'live']).default('static'),
});
export type ReportData = z.infer<typeof ReportDataSchema>;

// ============================================================================
// Helpers
// ============================================================================

export function categoryColor(categories: TaskCategory[]): string {
  const hasBug = categories.includes('bugfix');
  const hasFeature = categories.includes('enhancement');
  if (hasBug && hasFeature) return '#a855f7';
  if (hasBug) return '#ef4444';
  if (hasFeature) return '#3b82f6';
  if (categories.includes('refactor')) return '#f59e0b';
  if (categories.includes('docs')) return '#06b6d4';
  return '#64748b';
}

export interface TaskProgress {
  /** `milestones` when the task declared them, otherwise a stage estimate. */
  source: 'milestones' | 'stage';
  /** Plan progress: milestones done / total (or stage estimate). */
  done: number;
  total: number;
  percent: number;
  pending: number;
  pendingTitles: string[];
  /** Verified completion: true only when the task is completed with verified proof. */
  verified: boolean;
}

const STAGE_PERCENT: Record<TaskStatus, number> = {
  pending: 0,
  in_progress: 45,
  awaiting_proof: 70,
  completed: 85,
};

/**
 * How much of a task is actually finished.
 *
 * Declared milestones win. Without them the percentage is a stage estimate, so
 * the UI can always answer "how much is left" without inventing work: an
 * unproven completion is 85%, never 100%.
 *
 * Plan progress and verification are separate facts: `percent` is the plan
 * progress, `verified` is whether the completion is proven. A task awaiting
 * proof never shows 100% even when every milestone is done — verification is
 * outstanding work.
 */
export function taskProgress(
  node: Pick<TaskNode, 'milestones' | 'status' | 'proof'>
): TaskProgress {
  const milestones = node.milestones ?? [];
  const verified = node.status === 'completed' && Boolean(node.proof?.verified);
  const awaitingProof = node.status === 'awaiting_proof';

  if (milestones.length > 0) {
    const doneMilestones = milestones.filter((milestone) => milestone.done);
    const done = doneMilestones.length;
    const total = milestones.length;
    let percent = Math.round((done / total) * 100);
    // A task awaiting proof is not complete, even when every milestone is done.
    if (awaitingProof && percent === 100) {
      percent = 95;
    }
    return {
      source: 'milestones',
      done,
      total,
      percent,
      pending: total - done,
      pendingTitles: milestones.filter((milestone) => !milestone.done).map((m) => m.title),
      verified,
    };
  }

  const percent =
    node.status === 'completed' && node.proof?.verified ? 100 : STAGE_PERCENT[node.status];
  return { source: 'stage', done: 0, total: 0, percent, pending: 0, pendingTitles: [], verified };
}

export function statusColor(status: TaskStatus): string {
  switch (status) {
    case 'pending':
      return '#fbbf24';
    case 'in_progress':
      return '#3b82f6';
    case 'awaiting_proof':
      return '#f97316';
    case 'completed':
      return '#22c55e';
  }
}

/** Renders a Zod error as a compact, agent-friendly message. */
export function formatZodError(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : '(root)';
      return `${path}: ${issue.message}`;
    })
    .join('; ');
}