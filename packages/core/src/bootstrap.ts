import { EdgeSchema, TaskNodeSchema, type Edge, type ProjectMetadata, type SeedNodeInput, type TaskCategory, type TaskNode } from './schemas.js';
import { PulseGraphError } from './errors.js';
import { categorizeCommit, type CodebaseDigest } from './scanner.js';
import { basename, extname } from 'node:path';
import { newId, truncate, uniq } from './util.js';

/**
 * Turns a deterministic digest into a starting graph. This is the offline
 * (no-model) path used by `pulsegraph bootstrap`, and it produces the same
 * shape the AI path produces through `seed_baseline_graph`.
 */

export interface BaselineOptions {
  projectRoot: string;
  maxHistoricalNodes?: number;
  maxPendingNodes?: number;
  now?: () => Date;
}

export interface BaselineResult {
  project: ProjectMetadata;
  historicalNodes: TaskNode[];
  initialPendingNodes: TaskNode[];
  edges: Edge[];
}

function dirOf(file: string): string {
  const normalized = file.replace(/\\/g, '/');
  const index = normalized.indexOf('/');
  if (index === -1) {
    const ext = extname(normalized);
    return ext ? `${ext.slice(1)} files` : 'root files';
  }
  return normalized.slice(0, index);
}

export function buildBaselineFromDigest(
  digest: CodebaseDigest,
  options: BaselineOptions
): BaselineResult {
  const maxHistorical = options.maxHistoricalNodes ?? 30;
  const maxPending = options.maxPendingNodes ?? 40;
  const now = () => (options.now ? options.now() : new Date()).toISOString();

  const historicalNodes: TaskNode[] = [];
  const initialPendingNodes: TaskNode[] = [];
  const edges: Edge[] = [];

  // Oldest → newest so the flow reads left-to-right as project history.
  const chronological = [...digest.recentCommits].reverse().slice(-maxHistorical);

  for (const commit of chronological) {
    const files = commit.files.filter((file) => !file.startsWith('.pulsegraph/'));
    const impactAreas = uniq(files.map(dirOf)).slice(0, 6);
    const category: TaskCategory = categorizeCommit(commit.subject) as TaskCategory;
    const evidenceFiles = files.slice(0, 8).join(', ');
    const rawEvidence = [
      `commit ${commit.hash}`,
      `${commit.author} on ${commit.date}`,
      `${commit.filesChanged} file(s) changed, +${commit.insertions}/-${commit.deletions}`,
      evidenceFiles ? `files: ${evidenceFiles}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    historicalNodes.push(
      TaskNodeSchema.parse({
        id: newId(),
        title: truncate(commit.subject, 180),
        reason: `Historical commit ${commit.shortHash} by ${commit.author} (${commit.date}).`,
        categories: [category],
        status: 'completed',
        origin: 'bootstrapped_history',
        agentTool: 'git-history',
        workDone: `${commit.filesChanged} file(s) changed, +${commit.insertions}/-${commit.deletions}.`,
        filesTouched: files,
        impactAreas,
        timestamps: {
          createdAt: commit.date,
          startedAt: commit.date,
          completedAt: commit.date,
          pushedAt: commit.date,
        },
        proof: {
          verified: true,
          proofType: 'git_commit',
          summary: `Commit ${commit.shortHash} — ${commit.subject}`,
          commandOrHash: commit.hash,
          rawEvidence,
        },
      })
    );
  }

  for (let index = 1; index < historicalNodes.length; index += 1) {
    edges.push(
      EdgeSchema.parse({
        id: newId(),
        sourceNodeId: historicalNodes[index - 1]!.id,
        targetNodeId: historicalNodes[index]!.id,
        relation: 'leads_to',
      })
    );
  }

  // Group markers per file so one file yields one actionable task.
  const byFile = new Map<string, typeof digest.todoComments>();
  for (const hit of digest.todoComments) {
    const list = byFile.get(hit.file) ?? [];
    list.push(hit);
    byFile.set(hit.file, list);
  }

  for (const [file, hits] of Array.from(byFile.entries()).slice(0, maxPending)) {
    const types = uniq(hits.map((hit) => hit.type));
    let categories: TaskCategory[] = ['chore'];
    if (types.some((type) => type === 'FIXME' || type === 'BUG')) categories = ['bugfix'];
    else if (types.some((type) => type === 'HACK' || type === 'XXX')) categories = ['refactor'];
    else if (types.some((type) => type === 'TODO')) categories = ['enhancement'];

    initialPendingNodes.push(
      TaskNodeSchema.parse({
        id: newId(),
        title: `Resolve ${types.join('/')} in ${basename(file)}`,
        reason: `${hits.length} marker(s) in ${file}: ${hits
          .slice(0, 3)
          .map((hit) => `${hit.type}@${hit.line} ${hit.text}`)
          .join(' | ')}`,
        categories,
        status: 'pending',
        origin: 'bootstrapped_history',
        agentTool: 'git-history',
        workDone: '',
        filesTouched: [file],
        impactAreas: [dirOf(file)],
        timestamps: { createdAt: now() },
      })
    );
  }

  if (initialPendingNodes.length === 0) {
    initialPendingNodes.push(
      TaskNodeSchema.parse({
        id: newId(),
        title: `Define the next milestone for ${digest.projectName}`,
        reason: `No TODO/FIXME markers were found. Establish the next milestone from the scan: ${digest.scopeSummary}`,
        categories: ['enhancement'],
        status: 'pending',
        origin: 'bootstrapped_history',
        agentTool: 'git-history',
        workDone: '',
        filesTouched: [],
        impactAreas: digest.directoryStructure.slice(0, 3).map((dir) => dir.path),
        timestamps: { createdAt: now() },
      })
    );
  }

  const anchor = historicalNodes[historicalNodes.length - 1];
  if (anchor) {
    for (const pending of initialPendingNodes) {
      edges.push(
        EdgeSchema.parse({
          id: newId(),
          sourceNodeId: anchor.id,
          targetNodeId: pending.id,
          relation: 'suggested_next',
        })
      );
    }
  }

  const project: ProjectMetadata = {
    name: digest.projectName || basename(options.projectRoot) || 'project',
    rootPath: options.projectRoot,
    scopeSummary: digest.scopeSummary,
    techStack: digest.techStack,
    attachedAt: now(),
    bootstrapped: true,
  };

  return { project, historicalNodes, initialPendingNodes, edges };
}

export interface NormalizedSeed {
  nodes: TaskNode[];
  edges: Edge[];
}

/**
 * Normalizes agent-supplied seed nodes into strict TaskNodes.
 * Completed nodes must carry real proof — the same rule the live gate applies,
 * so a bootstrap cannot smuggle in unproven "completed" work.
 */
export function normalizeSeedNodes(
  historical: SeedNodeInput[],
  pending: SeedNodeInput[],
  edges: Array<{ id?: string; sourceNodeId: string; targetNodeId: string; relation: Edge['relation'] }>,
  options: { now?: () => Date } = {}
): NormalizedSeed {
  const now = () => (options.now ? options.now() : new Date()).toISOString();
  const missingProof: string[] = [];

  const toNode = (input: SeedNodeInput, targetStatus: 'completed' | 'pending'): TaskNode => {
    const status = input.status ?? targetStatus;
    const createdAt = input.timestamps?.createdAt ?? now();

    if (status === 'completed') {
      const evidence = input.proof?.rawEvidence ?? '';
      if (evidence.trim().length < 15) missingProof.push(input.title);
    }

    return TaskNodeSchema.parse({
      id: input.id ?? newId(),
      title: input.title,
      reason: input.reason,
      categories: input.categories,
      status,
      origin: input.origin ?? 'bootstrapped_history',
      agentTool: input.agentTool ?? 'ai-genesis',
      workDone: input.workDone ?? '',
      filesTouched: input.filesTouched ?? [],
      impactAreas: input.impactAreas ?? [],
      timestamps: {
        createdAt,
        ...(input.timestamps?.startedAt ? { startedAt: input.timestamps.startedAt } : {}),
        ...(input.timestamps?.completedAt ? { completedAt: input.timestamps.completedAt } : {}),
        ...(input.timestamps?.pushedAt ? { pushedAt: input.timestamps.pushedAt } : {}),
      },
      ...(input.proof
        ? {
            proof: {
              verified: input.proof.verified ?? true,
              proofType: input.proof.proofType ?? 'git_commit',
              summary: input.proof.summary ?? truncate(input.title, 200),
              ...(input.proof.commandOrHash ? { commandOrHash: input.proof.commandOrHash } : {}),
              rawEvidence: input.proof.rawEvidence ?? '',
            },
          }
        : {}),
    });
  };

  const nodes = [...historical.map((node) => toNode(node, 'completed')), ...pending.map((node) => toNode(node, 'pending'))];

  if (missingProof.length > 0) {
    throw new PulseGraphError(
      'PROOF_REQUIRED',
      `seed_baseline_graph refused: completed historical nodes need proof.rawEvidence (>= 15 chars, ideally the commit hash/log). Missing on: ${missingProof
        .slice(0, 5)
        .join('; ')}`
    );
  }

  const ids = new Set(nodes.map((node) => node.id));
  const normalizedEdges = edges.map((edge) =>
    EdgeSchema.parse({
      id: edge.id ?? newId(),
      sourceNodeId: edge.sourceNodeId,
      targetNodeId: edge.targetNodeId,
      relation: edge.relation,
    })
  );

  for (const edge of normalizedEdges) {
    if (!ids.has(edge.sourceNodeId) || !ids.has(edge.targetNodeId)) {
      throw new PulseGraphError(
        'INVALID_INPUT',
        `seed_baseline_graph edge ${edge.sourceNodeId} → ${edge.targetNodeId} references an unknown node. Every edge endpoint must be included in historicalNodes or initialPendingNodes.`
      );
    }
  }

  return { nodes, edges: normalizedEdges };
}
