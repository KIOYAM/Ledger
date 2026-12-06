import { promises as fs } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import {
  EdgeSchema,
  EventSchema,
  GraphStateSchema,
  MIN_RAW_EVIDENCE_LENGTH,
  ProofSchema,
  TaskNodeSchema,
  formatZodError,
  isTrivialEvidence,
  type CompleteTaskInput,
  type Edge,
  type GraphState,
  type ProjectMetadata,
  type Proof,
  type PulseGraphEvent,
  type TaskCategory,
  type TaskNode,
  type TaskStatus,
} from './schemas.js';
import { applyEvent, elapsedMs, emptyGraph, patchMilestones, replay } from './events.js';
import { PulseGraphError } from './errors.js';
import {
  atomicWriteFile,
  ensureDir,
  fileExists,
  isoNow,
  matchesAny,
  newId,
  pathMatches,
  readTextIfExists,
  uniq,
} from './util.js';

export const PULSEGRAPH_DIR = '.pulsegraph';
export const EVENTS_FILE = 'events.jsonl';
export const GRAPH_FILE = 'graph.json';
export const REPORT_FILE = 'report.html';

export interface StorageOptions {
  projectRoot: string;
  /** Called after every successful state change (report regeneration, SSE). */
  onGraphChanged?: (graph: GraphState, event: PulseGraphEvent | null) => void | Promise<void>;
  /** Injectable clock, defaults to the system clock. */
  now?: () => Date;
  /** Injectable id factory, defaults to `crypto.randomUUID`. */
  idFactory?: () => string;
  /** Skip reading `graph.json` on init and rebuild purely from the log. */
  rebuildFromLog?: boolean;
}

export interface ProofRejection {
  status: 'rejected';
  node: TaskNode;
  reason: string;
  guidance: string;
}

export interface ProofAcceptance {
  status: 'completed';
  node: TaskNode;
  createdNodes: TaskNode[];
  createdEdges: Edge[];
}

export type CompleteTaskResult = ProofRejection | ProofAcceptance;

export interface ProjectContextResult {
  project: ProjectMetadata;
  stats: {
    total: number;
    completed: number;
    pending: number;
    inProgress: number;
    awaitingProof: number;
    bootstrapped: number;
  };
  pendingTasks: TaskNode[];
  inProgressTasks: TaskNode[];
  awaitingProofTasks: TaskNode[];
  recentCompleted: TaskNode[];
  suggestedNextTasks: TaskNode[];
  impactWarnings: Array<{
    file: string;
    nodeId: string;
    nodeTitle: string;
    status: TaskStatus;
    relation: string;
    hint: string;
  }>;
  nextActions: string[];
}

export interface ImpactResult {
  matches: Array<{
    node: TaskNode;
    matchedOn: string[];
    relationToQuery: 'direct' | 'connected';
  }>;
  edges: Edge[];
  summary: string;
  warnings: string[];
}

export interface SeedBaselineInput {
  scopeSummary: string;
  techStack: string[];
  historicalNodes: TaskNode[];
  initialPendingNodes: TaskNode[];
  edges: Edge[];
  force?: boolean;
}

export interface SeedBaselineResult {
  success: boolean;
  nodesCreated: number;
  edgesCreated: number;
  historicalNodes: number;
  pendingNodes: number;
}

/**
 * Append-only event log + materialized graph.
 *
 * Every mutation appends one line to `.pulsegraph/events.jsonl`, then rebuilds
 * `graph.json` by folding the *whole* log through the pure reducer. Because the
 * snapshot is derived and never authoritative, a hand-edited or stale
 * `graph.json` can always be repaired from the log.
 */
export class PulseGraphStorage {
  readonly projectRoot: string;
  readonly pulseDir: string;
  readonly eventsPath: string;
  readonly graphPath: string;
  readonly reportPath: string;

  private readonly options: StorageOptions;
  private graph: GraphState | null = null;
  private initialized = false;
  private queue: Promise<unknown> = Promise.resolve();
  private warningSink: (message: string) => void = (message) => {
    process.stderr.write(`[pulsegraph] ${message}\n`);
  };

  constructor(options: StorageOptions) {
    this.options = options;
    this.projectRoot = resolve(options.projectRoot);
    this.pulseDir = join(this.projectRoot, PULSEGRAPH_DIR);
    this.eventsPath = join(this.pulseDir, EVENTS_FILE);
    this.graphPath = join(this.pulseDir, GRAPH_FILE);
    this.reportPath = join(this.pulseDir, REPORT_FILE);
  }

  // --------------------------------------------------------------------------
  // Lifecycle
  // --------------------------------------------------------------------------

  async initialize(): Promise<void> {
    if (this.initialized) return;
    await ensureDir(this.pulseDir);
    if (!(await fileExists(this.eventsPath))) {
      await atomicWriteFile(this.eventsPath, '');
    }

    const events = await this.readEvents();
    if (this.options.rebuildFromLog || !(await fileExists(this.graphPath))) {
      this.graph = this.snapshot(events);
      await this.writeSnapshot(this.graph);
    } else {
      const raw = await readTextIfExists(this.graphPath);
      try {
        this.graph = GraphStateSchema.parse(JSON.parse(raw ?? ''));
      } catch (error) {
        this.warningSink(
          `graph.json is unreadable (${(error as Error).message}); rebuilding from events.jsonl`
        );
        this.graph = this.snapshot(events);
        await this.writeSnapshot(this.graph);
      }
    }
    this.initialized = true;
  }

  setWarningSink(sink: (message: string) => void): void {
    this.warningSink = sink;
  }

  private now(): string {
    return isoNow(this.options.now ? this.options.now() : new Date());
  }

  private nextId(): string {
    return this.options.idFactory ? this.options.idFactory() : newId();
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  // --------------------------------------------------------------------------
  // Event log
  // --------------------------------------------------------------------------

  async readEvents(): Promise<PulseGraphEvent[]> {
    const raw = await readTextIfExists(this.eventsPath);
    if (!raw) return [];
    const lines = raw.split('\n');
    const events: PulseGraphEvent[] = [];

    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index]!.trim();
      if (line.length === 0) continue;
      try {
        events.push(EventSchema.parse(JSON.parse(line)));
      } catch (error) {
        const isLastLine = lines.slice(index + 1).every((rest) => rest.trim().length === 0);
        if (isLastLine) {
          // A crash mid-append can leave a torn final line; drop it and keep the log.
          this.warningSink(`Ignoring torn final event line ${index + 1} in events.jsonl`);
          break;
        }
        throw new PulseGraphError(
          'STATE_ERROR',
          `events.jsonl line ${index + 1} is invalid: ${
            error instanceof Error ? error.message : String(error)
          }`,
          { line: index + 1 }
        );
      }
    }
    return events;
  }

  private snapshot(events: readonly PulseGraphEvent[]): GraphState {
    const graph = replay(this.projectRoot, events);
    if (graph.project.name === 'Untitled project') {
      graph.project.name = basename(this.projectRoot) || 'Untitled project';
    }
    graph.project.rootPath = this.projectRoot;
    return { ...graph, version: Math.max(1, events.length) };
  }

  private async writeSnapshot(graph: GraphState): Promise<void> {
    const payload: GraphState = { ...graph, updatedAt: this.now() };
    await atomicWriteFile(this.graphPath, `${JSON.stringify(payload, null, 2)}\n`);
    this.graph = payload;
  }

  /**
   * Appends an event, then applies it to the in-memory graph and writes the
   * snapshot. The full log is only replayed on cold start; every subsequent
   * commit is an O(1) incremental apply instead of an O(n) replay.
   */
  async commit(event: PulseGraphEvent): Promise<GraphState> {
    EventSchema.parse(event);
    await fs.appendFile(this.eventsPath, `${JSON.stringify(event)}\n`, 'utf8');

    const current = this.graph ?? (await this.snapshot(await this.readEvents()));
    const graph = applyEvent(current, event);
    await this.writeSnapshot(graph);
    if (this.options.onGraphChanged) {
      await this.options.onGraphChanged(this.graph!, event);
    }
    return this.graph!;
  }

  // --------------------------------------------------------------------------
  // Reads
  // --------------------------------------------------------------------------

  async getGraph(): Promise<GraphState> {
    await this.initialize();
    if (!this.graph) this.graph = emptyGraph(this.projectRoot);
    return this.graph;
  }

  async getNode(taskId: string): Promise<TaskNode | undefined> {
    const graph = await this.getGraph();
    return graph.nodes.find((node) => node.id === taskId);
  }

  getProjectRoot(): string {
    return this.projectRoot;
  }

  // --------------------------------------------------------------------------
  // Project attachment
  // --------------------------------------------------------------------------

  async attachProject(input: {
    name?: string;
    scopeSummary?: string;
    techStack?: string[];
  }): Promise<ProjectMetadata> {
    return this.enqueue(async () => {
      await this.initialize();
      const current = await this.getGraph();
      const project: ProjectMetadata = {
        ...current.project,
        name: input.name?.trim() || current.project.name || basename(this.projectRoot),
        rootPath: this.projectRoot,
        scopeSummary: input.scopeSummary ?? current.project.scopeSummary,
        techStack: input.techStack ?? current.project.techStack,
        attachedAt: this.now(),
        bootstrapped: current.project.bootstrapped,
      };
      await this.commit({
        id: this.nextId(),
        type: 'PROJECT_ATTACHED',
        timestamp: this.now(),
        payload: { project },
      });
      return project;
    });
  }

  async updateProjectMetadata(patch: Partial<Pick<ProjectMetadata, 'name' | 'scopeSummary' | 'techStack'>>): Promise<ProjectMetadata> {
    return this.attachProject(patch);
  }

  // --------------------------------------------------------------------------
  // Task lifecycle
  // --------------------------------------------------------------------------

  async startTask(input: {
    title: string;
    reason: string;
    categories: TaskCategory[];
    parentNodeId?: string;
    agentTool: string;
    affectedModules?: string[];
    milestones?: Array<{ title: string; done?: boolean }>;
    complexity?: number;
    totalTimeSpentMs?: number;
    tokenUsage?: { inputTokens: number; outputTokens: number; cacheTokens: number };
    priority?: 'Low' | 'Medium' | 'High' | 'Urgent';
  }): Promise<TaskNode> {
    return this.enqueue(async () => {
      await this.initialize();
      const graph = await this.getGraph();

      if (input.parentNodeId && !graph.nodes.some((node) => node.id === input.parentNodeId)) {
        throw new PulseGraphError(
          'NOT_FOUND',
          `parentNodeId ${input.parentNodeId} does not exist in this project graph`
        );
      }

      const timestamp = this.now();
      const node: TaskNode = TaskNodeSchema.parse({
        id: this.nextId(),
        title: input.title,
        reason: input.reason,
        categories: input.categories,
        status: 'in_progress',
        origin: 'live_agent',
        agentTool: input.agentTool,
        workDone: '',
        filesTouched: [],
        impactAreas: input.affectedModules ?? [],
        milestones: (input.milestones ?? []).map((milestone) => ({
          id: this.nextId(),
          title: milestone.title,
          done: milestone.done ?? false,
          ...(milestone.done ? { doneAt: timestamp } : {}),
        })),
        timestamps: { createdAt: timestamp, startedAt: timestamp },
        ...(input.parentNodeId ? { parentNodeId: input.parentNodeId } : {}),
        // --- NEW FIELDS (optional, backward-compatible) ---
        complexity: input.complexity,
        totalTimeSpentMs: input.totalTimeSpentMs,
        tokenUsage: input.tokenUsage,
        priority: input.priority,
      });

      const edge = input.parentNodeId
        ? EdgeSchema.parse({
            id: this.nextId(),
            sourceNodeId: input.parentNodeId,
            targetNodeId: node.id,
            relation: 'leads_to',
          })
        : undefined;

      await this.commit({
        id: this.nextId(),
        type: 'TASK_STARTED',
        timestamp,
        payload: { node, ...(edge ? { edge } : {}) },
      });

      return node;
    });
  }

  /**
   * Hard proof gate.
   *
   * A task may only reach `completed` when `proof` passes strict validation,
   * `proof.verified === true`, and `rawEvidence` is real (>= 15 chars, not
   * filler). Any failure records `awaiting_proof` and returns guidance.
   */
  async completeTask(input: CompleteTaskInput): Promise<CompleteTaskResult> {
    return this.enqueue(async () => {
      await this.initialize();
      const graph = await this.getGraph();
      const node = graph.nodes.find((candidate) => candidate.id === input.taskId);
      if (!node) {
        throw new PulseGraphError(
          'NOT_FOUND',
          `Task ${input.taskId} was not found. Call get_project_context to list valid task ids.`
        );
      }

      // A task that was never started has no start time, so completing it would
      // fabricate a timeline entry. Refuse instead of silently inventing one.
      if (node.status === 'pending') {
        throw new PulseGraphError(
          'STATE_ERROR',
          `Task ${node.id} is still pending and was never started. Call start_task (or start exactly this node) before completing it, so the timeline records a real start time.`
        );
      }

      if (node.status === 'completed') {
        throw new PulseGraphError(
          'STATE_ERROR',
          `Task ${node.id} is already completed. Its proof is frozen; start a new task for further work.`
        );
      }

      const proofCheck = evaluateProof(input.proof);
      if (!proofCheck.ok) {
        const rejectedAt = this.now();
        const rejected: TaskNode = { ...node, status: 'awaiting_proof' };
        await this.commit({
          id: this.nextId(),
          type: 'TASK_PROOF_REJECTED',
          timestamp: rejectedAt,
          payload: { nodeId: node.id, reason: proofCheck.reason, rejectedAt },
        });
        return {
          status: 'rejected',
          node: rejected,
          reason: proofCheck.reason,
          guidance: proofCheck.guidance,
        };
      }

      const timestamp = this.now();
      const completedNode: TaskNode = TaskNodeSchema.parse({
        ...node,
        status: 'completed',
        workDone: input.workDone,
        categories: input.categories,
        filesTouched: uniq(input.filesTouched),
        impactAreas: uniq(input.impactAreas),
        milestones: mergeMilestones(
          node.milestones ?? [],
          input.milestones,
          timestamp,
          () => this.nextId()
        ),
        timestamps: {
          ...node.timestamps,
          completedAt: timestamp,
          pushedAt: timestamp,
        },
        proof: proofCheck.proof,
        // --- NEW FIELDS (optional, backward-compatible) ---
        complexity: node.complexity,
        priority: node.priority,
        // Accumulate totalTimeSpentMs: add elapsed time since startedAt.
        totalTimeSpentMs:
          (node.totalTimeSpentMs ?? 0) +
          elapsedMs(node.timestamps.startedAt, timestamp),
        // Accumulate token usage: add input's tokenUsage to the existing total.
        tokenUsage: {
          inputTokens:
            (node.tokenUsage?.inputTokens ?? 0) + (input.tokenUsage?.inputTokens ?? 0),
          outputTokens:
            (node.tokenUsage?.outputTokens ?? 0) + (input.tokenUsage?.outputTokens ?? 0),
          cacheTokens:
            (node.tokenUsage?.cacheTokens ?? 0) + (input.tokenUsage?.cacheTokens ?? 0),
          totalTokens:
            (node.tokenUsage?.totalTokens ?? 0) +
            ((input.tokenUsage?.inputTokens ?? 0) +
              (input.tokenUsage?.outputTokens ?? 0) +
              (input.tokenUsage?.cacheTokens ?? 0)),
        },
      });

      const createdNodes: TaskNode[] = [];
      const createdEdges: Edge[] = [];
      for (const suggestion of input.suggestedNextTasks) {
        const childId = this.nextId();
        const child: TaskNode = TaskNodeSchema.parse({
          id: childId,
          title: suggestion.title,
          reason: suggestion.reason,
          categories: suggestion.categories,
          status: 'pending',
          origin: 'ai_suggestion',
          agentTool: node.agentTool,
          workDone: '',
          filesTouched: [],
          impactAreas: suggestion.expectedImpact,
          timestamps: { createdAt: timestamp },
          parentNodeId: node.id,
        });
        createdNodes.push(child);
        createdEdges.push(
          EdgeSchema.parse({
            id: this.nextId(),
            sourceNodeId: node.id,
            targetNodeId: childId,
            relation: 'suggested_next',
          })
        );
      }

      await this.commit({
        id: this.nextId(),
        type: 'TASK_COMPLETED',
        timestamp,
        payload: {
          node: completedNode,
          createdNodes,
          createdEdges,
        },
      });

      return {
        status: 'completed',
        node: completedNode,
        createdNodes,
        createdEdges,
      };
    });
  }

  /**
   * Update milestones mid-task with patch semantics: existing milestones not
   * mentioned in the incoming list are preserved, matching milestones are
   * updated, and unmatched entries are added. Nothing is silently removed.
   */
  async updateMilestones(input: {
    taskId: string;
    milestones: Array<{ id?: string; title: string; done?: boolean; doneAt?: string }>;
  }): Promise<TaskNode> {
    return this.enqueue(async () => {
      await this.initialize();
      const graph = await this.getGraph();
      const node = graph.nodes.find((candidate) => candidate.id === input.taskId);
      if (!node) {
        throw new PulseGraphError(
          'NOT_FOUND',
          `Task ${input.taskId} was not found. Call get_project_context to list valid task ids.`
        );
      }

      const timestamp = this.now();
      const updatedNode: TaskNode = TaskNodeSchema.parse({
        ...node,
        milestones: patchMilestones(node.milestones ?? [], input.milestones),
      });

      await this.commit({
        id: this.nextId(),
        type: 'TASK_MILESTONES_UPDATED',
        timestamp,
        payload: { nodeId: input.taskId, milestones: input.milestones },
      });

      return updatedNode;
    });
  }

  async suggestTask(input: {
    title: string;
    reason: string;
    categories: TaskCategory[];
    expectedImpact?: string[];
    parentNodeId?: string;
    origin?: 'ai_suggestion' | 'live_agent' | 'bootstrapped_history';
  }): Promise<TaskNode> {
    return this.enqueue(async () => {
      await this.initialize();
      const timestamp = this.now();
      const node: TaskNode = TaskNodeSchema.parse({
        id: this.nextId(),
        title: input.title,
        reason: input.reason,
        categories: input.categories,
        status: 'pending',
        origin: input.origin ?? 'ai_suggestion',
        agentTool: 'pulsegraph',
        workDone: '',
        filesTouched: [],
        impactAreas: input.expectedImpact ?? [],
        timestamps: { createdAt: timestamp },
        ...(input.parentNodeId ? { parentNodeId: input.parentNodeId } : {}),
      });

      const edge = input.parentNodeId
        ? EdgeSchema.parse({
            id: this.nextId(),
            sourceNodeId: input.parentNodeId,
            targetNodeId: node.id,
            relation: 'suggested_next',
          })
        : undefined;

      await this.commit({
        id: this.nextId(),
        type: 'TASK_SUGGESTED',
        timestamp,
        payload: { node, ...(edge ? { edge } : {}) },
      });

      return node;
    });
  }

  // --------------------------------------------------------------------------
  // Queries
  // --------------------------------------------------------------------------

  async getProjectContext(input: {
    filterStatus?: TaskStatus[];
    focusFiles?: string[];
    recentCompletedLimit?: number;
  } = {}): Promise<ProjectContextResult> {
    const graph = await this.getGraph();
    const statusFilter = input.filterStatus;
    const matchesStatus = (node: TaskNode) => !statusFilter || statusFilter.includes(node.status);

    const byStatus = (status: TaskStatus) =>
      graph.nodes.filter((node) => node.status === status && matchesStatus(node));

    const pendingTasks = byStatus('pending');
    const inProgressTasks = byStatus('in_progress');
    const awaitingProofTasks = byStatus('awaiting_proof');
    const suggestedNextTasks = pendingTasks.filter(
      (node) => node.origin === 'ai_suggestion' && !node.timestamps.startedAt
    );

    const completed = graph.nodes
      .filter((node) => node.status === 'completed' && matchesStatus(node))
      .sort(
        (a, b) =>
          new Date(b.timestamps.completedAt ?? b.timestamps.createdAt).getTime() -
          new Date(a.timestamps.completedAt ?? a.timestamps.createdAt).getTime()
      );
    const recentCompleted = completed.slice(0, input.recentCompletedLimit ?? 8);

    const impactWarnings: ProjectContextResult['impactWarnings'] = [];
    for (const file of input.focusFiles ?? []) {
      for (const node of graph.nodes) {
        const hits = [...node.filesTouched, ...node.impactAreas].filter((value) =>
          pathMatches(value, file)
        );
        if (hits.length === 0) continue;
        impactWarnings.push({
          file,
          nodeId: node.id,
          nodeTitle: node.title,
          status: node.status,
          relation: node.status === 'completed' ? 'previously touched' : 'open work',
          hint:
            node.status === 'completed'
              ? `Completed work touched ${hits[0]}; check it before changing this file.`
              : `An open task (${node.status}) already covers ${hits[0]}.`,
        });
      }
    }

    const nextActions: string[] = [];
    if (inProgressTasks.length > 0) {
      nextActions.push(
        `Finish or report on the ${inProgressTasks.length} in-progress task(s) before starting new work.`
      );
    }
    if (awaitingProofTasks.length > 0) {
      nextActions.push(
        `${awaitingProofTasks.length} task(s) await proof: run tests/build, then resubmit complete_task with rawEvidence.`
      );
    }
    for (const node of suggestedNextTasks.slice(0, 3)) {
      nextActions.push(`Candidate next task: "${node.title}" (id ${node.id}).`);
    }
    if (nextActions.length === 0) {
      nextActions.push('No open work recorded. Call start_task with the work you are about to do.');
    }

    return {
      project: graph.project,
      stats: {
        total: graph.nodes.length,
        completed: graph.nodes.filter((node) => node.status === 'completed').length,
        pending: graph.nodes.filter((node) => node.status === 'pending').length,
        inProgress: graph.nodes.filter((node) => node.status === 'in_progress').length,
        awaitingProof: graph.nodes.filter((node) => node.status === 'awaiting_proof').length,
        bootstrapped: graph.nodes.filter((node) => node.origin === 'bootstrapped_history').length,
      },
      pendingTasks,
      inProgressTasks,
      awaitingProofTasks,
      recentCompleted,
      suggestedNextTasks,
      impactWarnings,
      nextActions,
    };
  }

  async queryImpact(filesOrModules: string[]): Promise<ImpactResult> {
    const graph = await this.getGraph();
    const targets = filesOrModules.map((value) => value.trim()).filter(Boolean);

    const direct = new Map<string, string[]>();
    for (const node of graph.nodes) {
      const matchedOn = [...node.filesTouched, ...node.impactAreas].filter((value) =>
        matchesAny([value], targets)
      );
      if (matchedOn.length > 0) direct.set(node.id, uniq(matchedOn));
    }

    const edges: Edge[] = [];
    const connected = new Map<string, string[]>();
    for (const edge of graph.edges) {
      const sourceDirect = direct.has(edge.sourceNodeId);
      const targetDirect = direct.has(edge.targetNodeId);
      if (!sourceDirect && !targetDirect) continue;
      edges.push(edge);
      if (sourceDirect && !targetDirect) connected.set(edge.targetNodeId, []);
      if (targetDirect && !sourceDirect) connected.set(edge.sourceNodeId, []);
    }

    const matches: ImpactResult['matches'] = [];
    for (const node of graph.nodes) {
      if (direct.has(node.id)) {
        matches.push({ node, matchedOn: direct.get(node.id)!, relationToQuery: 'direct' });
      } else if (connected.has(node.id)) {
        matches.push({ node, matchedOn: connected.get(node.id)!, relationToQuery: 'connected' });
      }
    }

    matches.sort((a, b) => {
      const rank = (status: TaskStatus) =>
        status === 'in_progress' ? 0 : status === 'awaiting_proof' ? 1 : status === 'pending' ? 2 : 3;
      const diff = rank(a.node.status) - rank(b.node.status);
      return diff !== 0 ? diff : a.node.title.localeCompare(b.node.title);
    });

    const warnings = matches
      .filter((match) => match.node.status !== 'completed')
      .slice(0, 10)
      .map(
        (match) =>
          `${match.node.status.replace('_', ' ')} task "${match.node.title}" already covers ${
            match.matchedOn[0] ?? 'this area'
          }.`
      );

    const completedCount = matches.filter((m) => m.node.status === 'completed').length;
    const openCount = matches.length - completedCount;
    return {
      matches,
      edges,
      summary:
        matches.length === 0
          ? `No recorded tasks touch ${targets.join(', ')}. This area is greenfield in PulseGraph.`
          : `${completedCount} completed and ${openCount} open task(s) relate to ${targets.join(', ')}.`,
      warnings,
    };
  }

  // --------------------------------------------------------------------------
  // Mid-project bootstrap
  // --------------------------------------------------------------------------

  async seedBaselineGraph(input: SeedBaselineInput): Promise<SeedBaselineResult> {
    return this.enqueue(async () => {
      await this.initialize();
      const graph = await this.getGraph();
      if (graph.project.bootstrapped && !input.force) {
        throw new PulseGraphError(
          'ALREADY_BOOTSTRAPPED',
          `Project "${graph.project.name}" already has a baseline (${graph.nodes.length} nodes). Pass force to replace it.`
        );
      }

      const nodeIds = new Set<string>();
      for (const node of [...input.historicalNodes, ...input.initialPendingNodes]) {
        nodeIds.add(node.id);
      }
      for (const edge of input.edges) {
        if (!nodeIds.has(edge.sourceNodeId) || !nodeIds.has(edge.targetNodeId)) {
          throw new PulseGraphError(
            'INVALID_INPUT',
            `Edge ${edge.id} references a node that is not part of the seeded baseline`
          );
        }
      }

      const project: ProjectMetadata = {
        ...graph.project,
        name: graph.project.name,
        rootPath: this.projectRoot,
        scopeSummary: input.scopeSummary,
        techStack: uniq(input.techStack),
        attachedAt: graph.project.attachedAt,
        bootstrapped: true,
      };

      const timestamp = this.now();
      await this.commit({
        id: this.nextId(),
        type: 'BASELINE_BOOTSTRAPPED',
        timestamp,
        payload: {
          project,
          historicalNodes: input.historicalNodes,
          initialPendingNodes: input.initialPendingNodes,
          edges: input.edges,
        },
      });

      return {
        success: true,
        nodesCreated: input.historicalNodes.length + input.initialPendingNodes.length,
        edgesCreated: input.edges.length,
        historicalNodes: input.historicalNodes.length,
        pendingNodes: input.initialPendingNodes.length,
      };
    });
  }

  // --------------------------------------------------------------------------
  // Maintenance
  // --------------------------------------------------------------------------

  /** Rebuilds `graph.json` from the log and returns the repaired state. */
  async rebuild(): Promise<GraphState> {
    return this.enqueue(async () => {
      await ensureDir(this.pulseDir);
      const events = await this.readEvents();
      const graph = this.snapshot(events);
      await this.writeSnapshot(graph);
      return graph;
    });
  }

  async exportReport(html: string): Promise<string> {
    await ensureDir(dirname(this.reportPath));
    await atomicWriteFile(this.reportPath, html);
    return this.reportPath;
  }

  async readReport(): Promise<string | null> {
    return readTextIfExists(this.reportPath);
  }

  clearCache(): void {
    this.initialized = false;
    this.graph = null;
  }
}

/**
 * Validates a raw proof payload against the hard gate.
 * Exported so the MCP layer and tests share one definition of "valid proof".
 */
/**
 * Completion treats a partial milestone list as a patch, not a replacement:
 * existing milestones not mentioned in the incoming list are preserved.
 * Omitting milestones no longer silently removes them. Matching is by id
 * when present, otherwise by title.
 */
function mergeMilestones(
  existing: TaskNode['milestones'],
  incoming: Array<{ title: string; done?: boolean }> | undefined,
  timestamp: string,
  nextId: () => string
): TaskNode['milestones'] {
  // Patch semantics: with no incoming list, preserve every existing milestone.
  // Omitting milestones never closes them.
  if (!incoming || incoming.length === 0) {
    return [...(existing ?? [])];
  }

  return patchMilestones(
    existing ?? [],
    incoming.map((m) => ({
      title: m.title,
      done: m.done,
      // When a milestone is marked done and has no doneAt yet, stamp it now.
      ...(m.done ? { doneAt: timestamp } : {}),
    }))
  );
}

export function evaluateProof(
  raw: unknown
): { ok: true; proof: Proof } | { ok: false; reason: string; guidance: string } {
  const guidance = [
    'A task cannot be marked completed without real evidence.',
    'Run one of these and paste the actual output:',
    '  - tests:  `npm test` (include the pass/fail summary and exit code)',
    '  - build:  `npm run build` (include the tail of the build log)',
    '  - git:    `git diff --stat` or `git rev-parse HEAD` (commit hash)',
    'Then call complete_task again with proof.rawEvidence containing that output,',
    'proof.proofType set accordingly, and proof.verified = true.',
  ].join('\n');

  if (raw === undefined || raw === null || raw === '') {
    return {
      ok: false,
      reason: `Missing proof: complete_task requires a proof object.`,
      guidance,
    };
  }

  if (typeof raw === 'object' && (raw as { rawEvidence?: unknown }).rawEvidence !== undefined) {
    const evidence = (raw as { rawEvidence: unknown }).rawEvidence;
    if (typeof evidence !== 'string' || evidence.trim().length === 0) {
      return {
        ok: false,
        reason: 'proof.rawEvidence is empty.',
        guidance,
      };
    }
    if (typeof evidence === 'string' && evidence.trim().length < MIN_RAW_EVIDENCE_LENGTH) {
      return {
        ok: false,
        reason: `proof.rawEvidence is too short (${evidence.trim().length} chars, minimum ${MIN_RAW_EVIDENCE_LENGTH}).`,
        guidance,
      };
    }
    if (isTrivialEvidence(evidence)) {
      return {
        ok: false,
        reason: 'proof.rawEvidence is filler text and does not prove anything ran.',
        guidance,
      };
    }
  }

  const parsed = ProofSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      reason: `Invalid proof object: ${formatZodError(parsed.error)}`,
      guidance,
    };
  }

  if (parsed.data.verified !== true) {
    return {
      ok: false,
      reason: 'proof.verified is false: only submit proof after the verification actually passed.',
      guidance,
    };
  }

  return { ok: true, proof: parsed.data };
}

export async function createStorage(options: StorageOptions): Promise<PulseGraphStorage> {
  const storage = new PulseGraphStorage(options);
  await storage.initialize();
  return storage;
}

/** Applies one event to a graph (re-exported for consumers that only need the reducer). */
export { applyEvent };
