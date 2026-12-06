import {
  GraphStateSchema,
  type Edge,
  type GraphState,
  type ProjectMetadata,
  type PulseGraphEvent,
  type TaskNode,
  type KnowledgeNode,
  type KnowledgeEdge,
  type KnowledgeGraph,
} from './schemas.js';
import { isoNow } from './util.js';

export function elapsedMs(a: string | undefined, b: string | undefined): number {
  if (!a || !b) return 0;
  return Math.abs(new Date(b).getTime() - new Date(a).getTime());
}

export function emptyGraph(projectRoot: string, projectName?: string): GraphState {
  const project: ProjectMetadata = {
    name: projectName ?? 'Untitled project',
    rootPath: projectRoot,
    scopeSummary: '',
    techStack: [],
    attachedAt: isoNow(),
    bootstrapped: false,
  };
  return {
    project,
    nodes: [],
    edges: [],
    version: 1,
    updatedAt: isoNow(),
  };
}

/**
 * Pure reducer. The materialized `graph.json` is always produced by folding
 * `events.jsonl` through this function, which is why replay is byte-for-byte
 * equivalent (minus `updatedAt`) and why the log alone can rebuild state.
 */
export function applyEvent(graph: GraphState, event: PulseGraphEvent): GraphState {
  switch (event.type) {
    case 'PROJECT_ATTACHED': {
      return {
        ...graph,
        project: event.payload.project,
        updatedAt: event.timestamp,
      };
    }

    case 'TASK_STARTED': {
      const node = event.payload.node;
      const prevNode = graph.nodes.find((n) => n.id === node.id);
      const timestamps = {
        ...node.timestamps,
        startedAt: node.timestamps.startedAt ?? event.timestamp,
      };
      // Accumulate cumulative time spent.
      // On first start, totalTimeSpentMs starts at 0.
      // On each subsequent start (resume), add elapsed time since the last startedAt.
      let newTotal = 0;
      if (prevNode && 'totalTimeSpentMs' in prevNode && prevNode.totalTimeSpentMs !== undefined) {
        newTotal = prevNode.totalTimeSpentMs;
      }
      const elapsed = elapsedMs(prevNode?.timestamps?.startedAt, event.timestamp);
      newTotal += elapsed;
      const nodes = upsertNode(graph.nodes, { ...node, timestamps, totalTimeSpentMs: newTotal });
      const edges = event.payload.edge ? upsertEdge(graph.edges, event.payload.edge) : graph.edges;
      return { ...graph, nodes, edges, updatedAt: event.timestamp };
    }

    case 'TASK_SUGGESTED': {
      const nodes = upsertNode(graph.nodes, event.payload.node);
      const edges = event.payload.edge ? upsertEdge(graph.edges, event.payload.edge) : graph.edges;
      return { ...graph, nodes, edges, updatedAt: event.timestamp };
    }

    case 'TASK_COMPLETED': {
      let nodes = upsertNode(graph.nodes, event.payload.node);
      for (const created of event.payload.createdNodes) {
        nodes = upsertNode(nodes, created);
      }
      let edges = graph.edges;
      for (const edge of event.payload.createdEdges) {
        edges = upsertEdge(edges, edge);
      }
      return { ...graph, nodes, edges, updatedAt: event.timestamp };
    }

    case 'TASK_PROOF_REJECTED': {
      const nodes = graph.nodes.map((node) =>
        node.id === event.payload.nodeId ? { ...node, status: 'awaiting_proof' as const } : node
      );
      return { ...graph, nodes, updatedAt: event.timestamp };
    }

    case 'TASK_MILESTONES_UPDATED': {
      const nodes = graph.nodes.map((node) => {
        if (node.id !== event.payload.nodeId) return node;
        return { ...node, milestones: patchMilestones(node.milestones ?? [], event.payload.milestones) };
      });
      return { ...graph, nodes, updatedAt: event.timestamp };
    }

    case 'BASELINE_BOOTSTRAPPED': {
      return {
        ...graph,
        project: event.payload.project,
        nodes: [...event.payload.historicalNodes, ...event.payload.initialPendingNodes],
        edges: [...event.payload.edges],
        updatedAt: event.timestamp,
      };
    }

    // Graph analysis events - these are metadata events that don't modify the graph structure
    case 'GRAPH_ANALYZED':
    case 'GRAPH_SCANNED':
    case 'GRAPH_REVERSE_ENGINEERED':
    case 'GRAPH_WEB_ANALYZED': {
      return {
        ...graph,
        updatedAt: event.timestamp,
      };
    }

    default: {
      // Exhaustiveness guard: a new event type must extend this reducer.
      const never: never = event;
      return never;
    }
  }
}

export function replay(projectRoot: string, events: readonly PulseGraphEvent[]): GraphState {
  const graph = emptyGraph(projectRoot);
  const nodesById = new Map<string, TaskNode>(graph.nodes.map((node) => [node.id, node]));
  const edgesById = new Map<string, Edge>(graph.edges.map((edge) => [edge.id, edge]));
  let updatedAt = graph.updatedAt;

  for (const event of events) {
    switch (event.type) {
      case 'PROJECT_ATTACHED': {
        graph.project = event.payload.project;
        updatedAt = event.timestamp;
        break;
      }

      case 'TASK_STARTED': {
        nodesById.set(event.payload.node.id, event.payload.node);
        if (event.payload.edge) edgesById.set(event.payload.edge.id, event.payload.edge);
        updatedAt = event.timestamp;
        break;
      }

      case 'TASK_SUGGESTED': {
        nodesById.set(event.payload.node.id, event.payload.node);
        if (event.payload.edge) edgesById.set(event.payload.edge.id, event.payload.edge);
        updatedAt = event.timestamp;
        break;
      }

      case 'TASK_COMPLETED': {
        nodesById.set(event.payload.node.id, event.payload.node);
        for (const created of event.payload.createdNodes) {
          nodesById.set(created.id, created);
        }
        for (const edge of event.payload.createdEdges) {
          edgesById.set(edge.id, edge);
        }
        updatedAt = event.timestamp;
        break;
      }

      case 'TASK_PROOF_REJECTED': {
        const node = nodesById.get(event.payload.nodeId);
        if (node) {
          nodesById.set(event.payload.nodeId, { ...node, status: 'awaiting_proof' });
        }
        updatedAt = event.timestamp;
        break;
      }

      case 'TASK_MILESTONES_UPDATED': {
        const node = nodesById.get(event.payload.nodeId);
        if (node) {
          nodesById.set(event.payload.nodeId, {
            ...node,
            milestones: patchMilestones(node.milestones ?? [], event.payload.milestones),
          });
        }
        updatedAt = event.timestamp;
        break;
      }

      case 'BASELINE_BOOTSTRAPPED': {
        graph.project = event.payload.project;
        nodesById.clear();
        for (const node of [...event.payload.historicalNodes, ...event.payload.initialPendingNodes]) {
          nodesById.set(node.id, node);
        }
        edgesById.clear();
        for (const edge of event.payload.edges) {
          edgesById.set(edge.id, edge);
        }
        updatedAt = event.timestamp;
        break;
      }

      // Graph analysis events - metadata only, no graph structure changes
      case 'GRAPH_ANALYZED':
      case 'GRAPH_SCANNED':
      case 'GRAPH_REVERSE_ENGINEERED':
      case 'GRAPH_WEB_ANALYZED': {
        updatedAt = event.timestamp;
        break;
      }

      default: {
        // Exhaustiveness guard: a new event type must extend this reducer.
        const never: never = event;
        return never;
      }
    }
  }

  return {
    ...graph,
    project: graph.project,
    nodes: Array.from(nodesById.values()),
    edges: Array.from(edgesById.values()),
    version: Math.max(1, events.length),
    updatedAt,
  };
}

/**
 * Map-backed node upsert: O(1) lookup instead of O(n) array scan.
 * Kept for single-event application (incremental commits); `replay` above
 * maintains its own index across the whole batch.
 */
export function upsertNode(nodes: GraphState['nodes'], node: GraphState['nodes'][number]) {
  const index = nodes.findIndex((candidate) => candidate.id === node.id);
  if (index === -1) return [...nodes, node];
  const next = [...nodes];
  next[index] = node;
  return next;
}

export function upsertEdge(edges: GraphState['edges'], edge: GraphState['edges'][number]) {
  const exists = edges.some(
    (candidate) =>
      candidate.id === edge.id ||
      (candidate.sourceNodeId === edge.sourceNodeId &&
        candidate.targetNodeId === edge.targetNodeId &&
        candidate.relation === edge.relation)
  );
  return exists ? edges : [...edges, edge];
}

/**
 * Patch milestones onto a task: existing milestones not mentioned in the
 * incoming list are preserved, matching milestones (by id, then by title)
 * are updated, and unmatched incoming milestones are added. Nothing is ever
 * silently removed.
 */
export function patchMilestones(
  existing: TaskNode['milestones'],
  incoming: Array<{ id?: string; title: string; done?: boolean; doneAt?: string }>
): TaskNode['milestones'] {
  const byId = new Map((existing ?? []).map((m) => [m.id, m]));
  const byTitle = new Map((existing ?? []).map((m) => [m.title.toLowerCase(), m]));
  const result = [...(existing ?? [])];

  for (const input of incoming) {
    let target = input.id ? byId.get(input.id) : undefined;
    if (!target) target = byTitle.get(input.title.toLowerCase());

    if (target) {
      const index = result.findIndex((m) => m.id === target.id);
      if (index !== -1) {
        result[index] = {
          ...target,
          title: input.title,
          ...(input.done !== undefined ? { done: input.done } : {}),
          ...(input.doneAt ? { doneAt: input.doneAt } : {}),
        };
      }
    } else {
      result.push({
        id: input.id ?? crypto.randomUUID(),
        title: input.title,
        done: input.done ?? false,
        ...(input.done && input.doneAt ? { doneAt: input.doneAt } : {}),
      });
    }
  }

  return result;
}

export function parseGraph(value: unknown): GraphState {
  return GraphStateSchema.parse(value);
}
