import { promises as fs } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  GraphStateSchema,
  PULSEGRAPH_DIR,
  GRAPH_FILE,
  readRegistry,
  taskProgress,
  type GraphState,
  type TaskNode,
} from '@pulsegraph/core';

/**
 * Read-only view across every attached project.
 *
 * Each project keeps its own `.pulsegraph/graph.json`; this module only reads
 * those files. Nothing is aggregated into a new store, so a project can be
 * added or removed without migrating anything.
 */

export interface WorkspaceNodeRef {
  id: string;
  title: string;
  status: TaskNode['status'];
  categories: TaskNode['categories'];
  percent: number;
  pendingMilestones: number;
  projectName: string;
  projectRoot: string;
}

export interface WorkspaceProject {
  name: string;
  rootPath: string;
  active: boolean;
  exists: boolean;
  bootstrapped: boolean;
  techStack: string[];
  scopeSummary: string;
  counts: {
    total: number;
    pending: number;
    inProgress: number;
    awaitingProof: number;
    completed: number;
    unprovenCompleted: number;
  };
  progress: {
    percent: number;
    /** Declared milestones across all tasks, when any task declares them. */
    milestonesDone: number;
    milestonesTotal: number;
    pendingTasks: number;
  };
  lastActivityAt: string | null;
  open: WorkspaceNodeRef[];
}

export interface WorkspacePayload {
  active: string;
  projects: WorkspaceProject[];
  totals: {
    projects: number;
    total: number;
    open: number;
    awaitingProof: number;
    completed: number;
    milestonesDone: number;
    milestonesTotal: number;
  };
}

async function readGraphFile(rootPath: string): Promise<GraphState | null> {
  try {
    const raw = await fs.readFile(join(rootPath, PULSEGRAPH_DIR, GRAPH_FILE), 'utf8');
    const parsed = GraphStateSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function summarise(rootPath: string, active: string, graph: GraphState | null): WorkspaceProject {
  const name =
    graph?.project.name ?? rootPath.split(/[\\/]/).filter(Boolean).pop() ?? 'project';

  if (!graph) {
    return {
      name,
      rootPath,
      active: resolve(rootPath) === resolve(active),
      exists: false,
      bootstrapped: false,
      techStack: [],
      scopeSummary: '',
      counts: { total: 0, pending: 0, inProgress: 0, awaitingProof: 0, completed: 0, unprovenCompleted: 0 },
      progress: { percent: 0, milestonesDone: 0, milestonesTotal: 0, pendingTasks: 0 },
      lastActivityAt: null,
      open: [],
    };
  }

  const nodes = graph.nodes;
  const pending = nodes.filter((node) => node.status === 'pending');
  const inProgress = nodes.filter((node) => node.status === 'in_progress');
  const awaitingProof = nodes.filter((node) => node.status === 'awaiting_proof');
  const completed = nodes.filter((node) => node.status === 'completed');
  const unprovenCompleted = completed.filter((node) => !node.proof?.verified);

  let milestonesDone = 0;
  let milestonesTotal = 0;
  for (const node of nodes) {
    milestonesDone += node.milestones.filter((milestone) => milestone.done).length;
    milestonesTotal += node.milestones.length;
  }

  const completion = nodes.map((node) => taskProgress(node).percent);
  const percent =
    completion.length > 0 ? Math.round(completion.reduce((sum, value) => sum + value, 0) / completion.length) : 0;

  const stamps = nodes
    .flatMap((node) => [
      node.timestamps.createdAt,
      node.timestamps.startedAt,
      node.timestamps.completedAt,
      node.timestamps.pushedAt,
    ])
    .filter((value): value is string => typeof value === 'string')
    .sort();

  // `graph.updatedAt` captures the last write (including proof rejections and
  // milestone updates) that node timestamps alone would miss.
  if (graph.updatedAt) stamps.push(graph.updatedAt);

  const open: WorkspaceNodeRef[] = [...pending, ...inProgress, ...awaitingProof]
    .map((node) => {
      const progress = taskProgress(node);
      return {
        id: node.id,
        title: node.title,
        status: node.status,
        categories: node.categories,
        percent: progress.percent,
        pendingMilestones: progress.pending,
        projectName: name,
        projectRoot: rootPath,
      };
    })
    .sort((a, b) => b.percent - a.percent);

  return {
    name,
    rootPath,
    active: resolve(rootPath) === resolve(active),
    exists: true,
    bootstrapped: graph.project.bootstrapped,
    techStack: graph.project.techStack,
    scopeSummary: graph.project.scopeSummary,
    counts: {
      total: nodes.length,
      pending: pending.length,
      inProgress: inProgress.length,
      awaitingProof: awaitingProof.length,
      completed: completed.length,
      unprovenCompleted: unprovenCompleted.length,
    },
    progress: { percent, milestonesDone, milestonesTotal, pendingTasks: pending.length + inProgress.length + awaitingProof.length },
    lastActivityAt: stamps.length > 0 ? stamps[stamps.length - 1]! : null,
    open: open.slice(0, 4),
  };
}

export async function buildWorkspace(activeRoot: string): Promise<WorkspacePayload> {
  const registry = await readRegistry();
  const roots = registry.projects.map((project) => resolve(project.rootPath));
  if (!roots.some((root) => root === resolve(activeRoot))) roots.unshift(resolve(activeRoot));

  const projects = await Promise.all(
    roots.map(async (root) => summarise(root, activeRoot, await readGraphFile(root)))
  );

  return {
    active: resolve(activeRoot),
    projects,
    totals: projects.reduce(
      (totals, project) => ({
        projects: totals.projects + (project.exists ? 1 : 0),
        total: totals.total + project.counts.total,
        // Remaining work includes awaiting-proof tasks: they are not complete.
        open: totals.open + project.counts.pending + project.counts.inProgress + project.counts.awaitingProof,
        awaitingProof: totals.awaitingProof + project.counts.awaitingProof,
        completed: totals.completed + project.counts.completed,
        milestonesDone: totals.milestonesDone + project.progress.milestonesDone,
        milestonesTotal: totals.milestonesTotal + project.progress.milestonesTotal,
      }),
      { projects: 0, total: 0, open: 0, awaitingProof: 0, completed: 0, milestonesDone: 0, milestonesTotal: 0 }
    ),
  };
}

export interface WorkspaceSearchResult {
  projectName: string;
  projectRoot: string;
  nodeId: string;
  title: string;
  status: TaskNode['status'];
  percent: number;
  matchedOn: string[];
}

export async function searchWorkspace(
  activeRoot: string,
  query: string,
  limit = 40
): Promise<WorkspaceSearchResult[]> {
  const term = query.trim().toLowerCase();
  if (term.length < 2) return [];

  const workspace = await buildWorkspace(activeRoot);
  const results: WorkspaceSearchResult[] = [];

  for (const project of workspace.projects) {
    if (!project.exists) continue;
    const graph = await readGraphFile(project.rootPath);
    if (!graph) continue;

    for (const node of graph.nodes) {
      const matchedOn: string[] = [];
      if (node.title.toLowerCase().includes(term)) matchedOn.push('title');
      if (node.reason.toLowerCase().includes(term)) matchedOn.push('reason');
      if (node.workDone.toLowerCase().includes(term)) matchedOn.push('work');
      for (const file of node.filesTouched) {
        if (file.toLowerCase().includes(term)) matchedOn.push(file);
      }
      for (const area of node.impactAreas) {
        if (area.toLowerCase().includes(term)) matchedOn.push(area);
      }
      if (matchedOn.length === 0) continue;

      results.push({
        projectName: project.name,
        projectRoot: project.rootPath,
        nodeId: node.id,
        title: node.title,
        status: node.status,
        percent: taskProgress(node).percent,
        matchedOn: Array.from(new Set(matchedOn)).slice(0, 4),
      });
      if (results.length >= limit) return results;
    }
  }

  return results;
}
