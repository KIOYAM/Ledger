import { GraphStateSchema, type GraphState, type ProjectMetadata, type PulseGraphEvent } from './schemas.js';
import { isoNow } from './util.js';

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
      const nodes = upsertNode(graph.nodes, node);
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

    case 'BASELINE_BOOTSTRAPPED': {
      return {
        ...graph,
        project: event.payload.project,
        nodes: [...event.payload.historicalNodes, ...event.payload.initialPendingNodes],
        edges: [...event.payload.edges],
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
  let graph = emptyGraph(projectRoot);
  for (const event of events) {
    graph = applyEvent(graph, event);
  }
  return {
    ...graph,
    version: Math.max(1, events.length),
    updatedAt: graph.updatedAt,
  };
}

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

export function parseGraph(value: unknown): GraphState {
  return GraphStateSchema.parse(value);
}
