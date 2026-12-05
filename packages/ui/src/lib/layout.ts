import dagre from 'dagre';
import type { GraphEdge, TaskNode } from '../types';

export const NODE_WIDTH = 272;
export const NODE_HEIGHT = 132;

export type LayoutDirection = 'LR' | 'TB';

export interface PositionedNode {
  node: TaskNode;
  position: { x: number; y: number };
}

/**
 * Deterministic left-to-right (or top-to-bottom) layout so the graph reads like
 * a neural network: origin → work → what it unlocked.
 */
export function layoutGraph(
  nodes: TaskNode[],
  edges: GraphEdge[],
  direction: LayoutDirection = 'LR'
): PositionedNode[] {
  if (nodes.length === 0) return [];

  const graph = new dagre.graphlib.Graph({ multigraph: true });
  graph.setGraph({
    rankdir: direction,
    nodesep: direction === 'LR' ? 28 : 48,
    ranksep: direction === 'LR' ? 110 : 88,
    marginx: 40,
    marginy: 40,
    ranker: 'network-simplex',
  });
  graph.setDefaultEdgeLabel(() => ({}));

  const known = new Set(nodes.map((node) => node.id));
  for (const node of nodes) {
    graph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }
  for (const edge of edges) {
    if (!known.has(edge.sourceNodeId) || !known.has(edge.targetNodeId)) continue;
    graph.setEdge(edge.sourceNodeId, edge.targetNodeId, {}, edge.id);
  }

  dagre.layout(graph);

  return nodes.map((node) => {
    const positioned = graph.node(node.id) as { x?: number; y?: number } | undefined;
    const x = positioned?.x ?? 0;
    const y = positioned?.y ?? 0;
    return {
      node,
      position: { x: x - NODE_WIDTH / 2, y: y - NODE_HEIGHT / 2 },
    };
  });
}

export interface GraphNeighbours {
  parents: Array<{ node: TaskNode; relation: GraphEdge['relation'] }>;
  children: Array<{ node: TaskNode; relation: GraphEdge['relation'] }>;
}

export function neighboursOf(
  nodeId: string,
  nodes: TaskNode[],
  edges: GraphEdge[]
): GraphNeighbours {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const parents: GraphNeighbours['parents'] = [];
  const children: GraphNeighbours['children'] = [];

  for (const edge of edges) {
    if (edge.targetNodeId === nodeId) {
      const parent = byId.get(edge.sourceNodeId);
      if (parent) parents.push({ node: parent, relation: edge.relation });
    }
    if (edge.sourceNodeId === nodeId) {
      const child = byId.get(edge.targetNodeId);
      if (child) children.push({ node: child, relation: edge.relation });
    }
  }
  return { parents, children };
}
