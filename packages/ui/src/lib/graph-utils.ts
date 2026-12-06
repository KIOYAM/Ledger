/**
 * Graph Utilities for PulseGraph Knowledge Node Engine
 * 
 * Helpers for layout, filtering, color mapping, hit-testing, and graph algorithms
 * Uses @pulsegraph/tokens design tokens for consistent theming
 */

import type { 
  KnowledgeNode, 
  KnowledgeEdge, 
  KnowledgeGraph, 
  GraphNodeType, 
  GraphEdgeType,
  GraphFilterState,
  Viewport 
} from '../types';

/** Default filter state */
export const DEFAULT_FILTER_STATE: GraphFilterState = {
  nodeTypes: [],
  statuses: [],
  categories: [],
  searchQuery: '',
  maxNodes: 10000,
  showEdges: true,
  edgeTypes: [],
};

/** Node style mapping */
export interface NodeStyle {
  fill: string;
  stroke: string;
  strokeWidth: number;
  radius: number;
  fontSize: string;
  fontWeight: string;
  icon?: string;
}

/** Edge style mapping */
export interface EdgeStyle {
  stroke: string;
  strokeWidth: number;
  strokeDasharray?: string;
  markerEnd?: string;
  opacity: number;
}

/** Color palette for node types - uses CSS custom properties from design tokens */
export const NODE_TYPE_COLORS: Record<GraphNodeType, { bg: string; border: string; text: string; icon: string }> = {
  task: { bg: 'var(--pg-node-task)', border: 'var(--pg-node-task)', text: 'var(--pg-node-task)', icon: '□' },
  file: { bg: 'var(--pg-node-file)', border: 'var(--pg-node-file)', text: 'var(--pg-node-file)', icon: '📄' },
  commit: { bg: 'var(--pg-node-commit)', border: 'var(--pg-node-commit)', text: 'var(--pg-node-commit)', icon: '⌁' },
  milestone: { bg: 'var(--pg-node-milestone)', border: 'var(--pg-node-milestone)', text: 'var(--pg-node-milestone)', icon: '◇' },
  proof: { bg: 'var(--pg-node-proof)', border: 'var(--pg-node-proof)', text: 'var(--pg-node-proof)', icon: '✓' },
  symbol: { bg: 'var(--pg-node-default)', border: 'var(--pg-node-default)', text: 'var(--pg-node-default)', icon: 'ƒ' },
  module: { bg: 'var(--pg-node-default)', border: 'var(--pg-node-default)', text: 'var(--pg-node-default)', icon: '◈' },
  web_page: { bg: 'var(--pg-node-default)', border: 'var(--pg-node-default)', text: 'var(--pg-node-default)', icon: '🌐' },
  web_dependency: { bg: 'var(--pg-node-default)', border: 'var(--pg-node-default)', text: 'var(--pg-node-default)', icon: '🔗' },
};

/** Color palette for edge types - uses CSS custom properties from design tokens */
export const EDGE_TYPE_COLORS: Record<GraphEdgeType, { color: string; dash?: string; label?: string }> = {
  leads_to: { color: 'var(--pg-edge-leads_to)', dash: '0', label: 'leads to' },
  fixes: { color: 'var(--pg-edge-fixes)', dash: '0', label: 'fixes' },
  depends_on: { color: 'var(--pg-edge-depends_on)', dash: '0', label: 'depends on' },
  impacts: { color: 'var(--pg-edge-impacts)', dash: '0', label: 'impacts' },
  suggested_next: { color: 'var(--pg-edge-suggested_next)', dash: '5,5', label: 'suggested' },
  imports: { color: 'var(--pg-edge-imports)', dash: '3,3', label: 'imports' },
  exports: { color: 'var(--pg-edge-exports)', dash: '3,3', label: 'exports' },
  calls: { color: 'var(--pg-edge-calls)', dash: '2,2', label: 'calls' },
  extends: { color: 'var(--pg-edge-extends)', dash: '0', label: 'extends' },
  references: { color: 'var(--pg-edge-references)', dash: '4,4', label: 'references' },
  contains: { color: 'var(--pg-edge-contains)', dash: '0', label: 'contains' },
};

/** Status colors - uses semantic design tokens */
export const STATUS_COLORS: Record<string, string> = {
  pending: 'var(--pg-graph-warn)',
  in_progress: 'var(--pg-graph-info)',
  awaiting_proof: 'var(--pg-graph-attention)',
  completed: 'var(--pg-graph-ok)',
};

/** Category colors - uses semantic design tokens */
export const CATEGORY_COLORS: Record<string, string> = {
  bugfix: 'var(--pg-graph-danger)',
  enhancement: 'var(--pg-graph-info)',
  refactor: 'var(--pg-graph-warn)',
  docs: 'var(--pg-graph-attention)',
  chore: 'var(--pg-graph-ink-3)',
};

/**
 * Get node style based on type and state
 * Uses design tokens for consistent theming
 */
export function getNodeStyle(
  node: KnowledgeNode,
  state: 'default' | 'hover' | 'selected' | 'dimmed' = 'default'
): NodeStyle {
  const typeColors = NODE_TYPE_COLORS[node.type] || NODE_TYPE_COLORS.task;
  const baseRadius = node.type === 'task' ? 8 : node.type === 'file' ? 6 : 5;
  
  let fill = typeColors.bg;
  let stroke = typeColors.border;
  let strokeWidth = 1.5;
  let radius = baseRadius;

  switch (state) {
    case 'hover':
      strokeWidth = 2.5;
      radius = baseRadius + 1;
      break;
    case 'selected':
      strokeWidth = 3;
      stroke = typeColors.border;
      fill = lightenColor(typeColors.bg, 0.15);
      radius = baseRadius + 1;
      break;
    case 'dimmed':
      fill = darkenColor(fill, 0.5);
      stroke = darkenColor(stroke, 0.5);
      strokeWidth = 1;
      break;
  }

  return {
    fill,
    stroke,
    strokeWidth,
    radius,
    fontSize: node.type === 'task' ? '12px' : '10px',
    fontWeight: state === 'selected' ? '600' : '500',
    icon: typeColors.icon,
  };
}

function lightenColor(hex: string, factor: number): string {
  // Handle CSS custom properties
  if (hex.startsWith('var(')) return hex;
  
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const r = Math.min(255, Math.round(rgb.r + (255 - rgb.r) * factor));
  const g = Math.min(255, Math.round(rgb.g + (255 - rgb.g) * factor));
  const b = Math.min(255, Math.round(rgb.b + (255 - rgb.b) * factor));
  return rgbToHex(r, g, b);
}

function darkenColor(hex: string, factor: number): string {
  // Handle CSS custom properties
  if (hex.startsWith('var(')) return hex;
  
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const r = Math.round(rgb.r * (1 - factor));
  const g = Math.round(rgb.g * (1 - factor));
  const b = Math.round(rgb.b * (1 - factor));
  return rgbToHex(r, g, b);
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map(x => x.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Get edge style based on type
 * Uses design tokens for consistent theming
 */
export function getEdgeStyle(
  edge: KnowledgeEdge,
  state: 'default' | 'highlighted' | 'dimmed' = 'default'
): EdgeStyle {
  const typeColors = EDGE_TYPE_COLORS[edge.type] || EDGE_TYPE_COLORS.depends_on;
  
  let opacity = 0.6;
  let strokeWidth = 1.5;
  let stroke = typeColors.color;

  switch (state) {
    case 'highlighted':
      opacity = 1;
      strokeWidth = 3;
      break;
    case 'dimmed':
      opacity = 0.2;
      strokeWidth = 1;
      break;
  }

  return {
    stroke,
    strokeWidth,
    strokeDasharray: typeColors.dash,
    opacity,
    markerEnd: 'url(#arrowhead)',
  };
}

/**
 * Filter graph based on filter state
 */
export function filterGraphNodes(
  graph: KnowledgeGraph,
  filter: GraphFilterState
): { nodes: KnowledgeNode[]; edges: KnowledgeEdge[] } {
  const filteredNodes: KnowledgeNode[] = [];
  const nodeIds = new Set<string>();

  for (const node of graph.nodes.values()) {
    if (filter.nodeTypes.length > 0 && !filter.nodeTypes.includes(node.type)) continue;
    if (filter.statuses.length > 0 && node.status && !filter.statuses.includes(node.status)) continue;
    if (filter.categories.length > 0 && node.category && !filter.categories.includes(node.category)) continue;
    if (filter.searchQuery) {
      const query = filter.searchQuery.toLowerCase();
      const label = node.label.toLowerCase();
      const detail = node.detail.toLowerCase();
      if (!label.includes(query) && !detail.includes(query)) continue;
    }
    filteredNodes.push(node);
    nodeIds.add(node.id);
  }

  const limitedNodes = filteredNodes.slice(0, filter.maxNodes);
  const limitedNodeIds = new Set(limitedNodes.map(n => n.id));

  const filteredEdges: KnowledgeEdge[] = [];
  if (filter.showEdges) {
    for (const edge of graph.edges.values()) {
      if (limitedNodeIds.has(edge.source) && limitedNodeIds.has(edge.target)) {
        if (filter.edgeTypes.length === 0 || filter.edgeTypes.includes(edge.type)) {
          filteredEdges.push(edge);
        }
      }
    }
  }

  return { nodes: limitedNodes, edges: filteredEdges };
}

/**
 * Calculate bounding box of nodes
 */
export function calculateBounds(nodes: KnowledgeNode[]): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (nodes.length === 0) return null;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  
  for (const node of nodes) {
    if (node.position) {
      minX = Math.min(minX, node.position.x);
      minY = Math.min(minY, node.position.y);
      maxX = Math.max(maxX, node.position.x);
      maxY = Math.max(maxY, node.position.y);
    }
  }

  if (minX === Infinity) return null;
  return { minX, minY, maxX, maxY };
}

/**
 * Fit graph to viewport
 */
export function fitToViewport(
  nodes: KnowledgeNode[],
  viewport: Viewport,
  padding: number = 50
): Viewport {
  const bounds = calculateBounds(nodes);
  if (!bounds) return viewport;

  const graphWidth = bounds.maxX - bounds.minX;
  const graphHeight = bounds.maxY - bounds.minY;
  
  if (graphWidth === 0 || graphHeight === 0) return viewport;

  const scaleX = (viewport.width - padding * 2) / graphWidth;
  const scaleY = (viewport.height - padding * 2) / graphHeight;
  const zoom = Math.min(scaleX, scaleY, 2);

  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;

  return {
    ...viewport,
    x: viewport.width / 2 - centerX * zoom,
    y: viewport.height / 2 - centerY * zoom,
    zoom,
  };
}

/**
 * Transform screen coordinates to graph coordinates
 */
export function screenToGraph(screenX: number, screenY: number, viewport: Viewport): { x: number; y: number } {
  return {
    x: (screenX - viewport.x) / viewport.zoom,
    y: (screenY - viewport.y) / viewport.zoom,
  };
}

/**
 * Transform graph coordinates to screen coordinates
 */
export function graphToScreen(graphX: number, graphY: number, viewport: Viewport): { x: number; y: number } {
  return {
    x: graphX * viewport.zoom + viewport.x,
    y: graphY * viewport.zoom + viewport.y,
  };
}

/**
 * Hit test a node at screen position
 */
export function hitTestNode(
  nodes: KnowledgeNode[],
  screenX: number,
  screenY: number,
  viewport: Viewport
): KnowledgeNode | null {
  const graphPos = screenToGraph(screenX, screenY, viewport);
  
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i];
    if (!node.position) continue;
    
    const style = getNodeStyle(node);
    const dx = node.position.x - graphPos.x;
    const dy = node.position.y - graphPos.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    
    if (distance <= style.radius * viewport.zoom + 4 / viewport.zoom) {
      return node;
    }
  }
  
  return null;
}

/**
 * Get connected nodes (neighbors)
 */
export function getConnectedNodes(
  graph: KnowledgeGraph,
  nodeId: string,
  direction: 'in' | 'out' | 'both' = 'both'
): KnowledgeNode[] {
  const connected: KnowledgeNode[] = [];
  const seen = new Set<string>();
  
  for (const edge of graph.edges.values()) {
    let targetId: string | null = null;
    
    if (direction === 'out' || direction === 'both') {
      if (edge.source === nodeId) targetId = edge.target;
    }
    if (direction === 'in' || direction === 'both') {
      if (edge.target === nodeId) targetId = edge.source;
    }
    
    if (targetId && !seen.has(targetId)) {
      const node = graph.nodes.get(targetId);
      if (node) {
        connected.push(node);
        seen.add(targetId);
      }
    }
  }
  
  return connected;
}

/**
 * Get edges for a node
 */
export function getNodeEdges(
  graph: KnowledgeGraph,
  nodeId: string
): { incoming: KnowledgeEdge[]; outgoing: KnowledgeEdge[] } {
  const incoming: KnowledgeEdge[] = [];
  const outgoing: KnowledgeEdge[] = [];
  
  for (const edge of graph.edges.values()) {
    if (edge.target === nodeId) incoming.push(edge);
    if (edge.source === nodeId) outgoing.push(edge);
  }
  
  return { incoming, outgoing };
}

/**
 * Layout algorithms
 */
export interface LayoutOptions {
  width: number;
  height: number;
  centerX?: number;
  centerY?: number;
  iterations?: number;
}

export function layoutForce(
  nodes: KnowledgeNode[],
  edges: KnowledgeEdge[],
  options: LayoutOptions
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  const centerX = options.centerX ?? options.width / 2;
  const centerY = options.centerY ?? options.height / 2;
  const iterations = options.iterations ?? 100;
  
  nodes.forEach(node => {
    positions.set(node.id, {
      x: centerX + (Math.random() - 0.5) * options.width * 0.5,
      y: centerY + (Math.random() - 0.5) * options.height * 0.5,
    });
  });

  const adj = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (!adj.has(edge.source)) adj.set(edge.source, new Set());
    if (!adj.has(edge.target)) adj.set(edge.target, new Set());
    adj.get(edge.source)!.add(edge.target);
    adj.get(edge.target)!.add(edge.source);
  }

  const k = Math.sqrt((options.width * options.height) / nodes.length);
  const repulsion = 0.1;
  const attraction = 0.05;
  
  for (let iter = 0; iter < iterations; iter++) {
    const forces = new Map<string, { x: number; y: number }>();
    
    for (let i = 0; i < nodes.length; i++) {
      const nodeA = nodes[i];
      const posA = positions.get(nodeA.id)!;
      if (!forces.has(nodeA.id)) forces.set(nodeA.id, { x: 0, y: 0 });
      
      for (let j = i + 1; j < nodes.length; j++) {
        const nodeB = nodes[j];
        const posB = positions.get(nodeB.id)!;
        if (!forces.has(nodeB.id)) forces.set(nodeB.id, { x: 0, y: 0 });
        
        const dx = posA.x - posB.x;
        const dy = posA.y - posB.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 0.1;
        const force = (k * k) / dist * repulsion;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        
        forces.get(nodeA.id)!.x += fx;
        forces.get(nodeA.id)!.y += fy;
        forces.get(nodeB.id)!.x -= fx;
        forces.get(nodeB.id)!.y -= fy;
      }
    }
    
    for (const edge of edges) {
      const posA = positions.get(edge.source);
      const posB = positions.get(edge.target);
      if (!posA || !posB) continue;
      
      const dx = posB.x - posA.x;
      const dy = posB.y - posA.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 0.1;
      const force = (dist * dist) / k * attraction;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      
      forces.get(edge.source)!.x += fx;
      forces.get(edge.source)!.y += fy;
      forces.get(edge.target)!.x -= fx;
      forces.get(edge.target)!.y -= fy;
    }
    
    for (const [nodeId, force] of forces) {
      const pos = positions.get(nodeId)!;
      pos.x += force.x;
      pos.y += force.y;
      
      pos.x = Math.max(50, Math.min(options.width - 50, pos.x));
      pos.y = Math.max(50, Math.min(options.height - 50, pos.y));
    }
  }
  
  return positions;
}

export function layoutHierarchical(
  nodes: KnowledgeNode[],
  edges: KnowledgeEdge[],
  options: LayoutOptions
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  
  const groups = new Map<GraphNodeType, KnowledgeNode[]>();
  for (const node of nodes) {
    if (!groups.has(node.type)) groups.set(node.type, []);
    groups.get(node.type)!.push(node);
  }
  
  const types = Array.from(groups.keys());
  const groupHeight = options.height / (types.length + 1);
  
  types.forEach((type, typeIndex) => {
    const groupNodes = groups.get(type)!;
    const groupWidth = options.width / (groupNodes.length + 1);
    const y = groupHeight * (typeIndex + 1);
    
    groupNodes.forEach((node, nodeIndex) => {
      positions.set(node.id, {
        x: groupWidth * (nodeIndex + 1),
        y,
      });
    });
  });
  
  return positions;
}

export function layoutCluster(
  nodes: KnowledgeNode[],
  edges: KnowledgeEdge[],
  options: LayoutOptions
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  
  const clusters = new Map<string, KnowledgeNode[]>();
  
  for (const node of nodes) {
    let clusterKey = 'other';
    if (node.type === 'file') {
      const path = node.metadata.path as string;
      clusterKey = path ? path.split('/').slice(0, -1).join('/') || 'root' : 'root';
    } else if (node.type === 'task') {
      clusterKey = node.category || 'uncategorized';
    } else if (node.type === 'symbol') {
      clusterKey = node.metadata.file ? (node.metadata.file as string).split('/').slice(0, -1).join('/') || 'symbols' : 'symbols';
    }
    
    if (!clusters.has(clusterKey)) clusters.set(clusterKey, []);
    clusters.get(clusterKey)!.push(node);
  }

  // Fixed-width labels need horizontal room: a ring of nodes packed at a
  // 60px radius put every task title on top of its neighbour. Clusters get a
  // grid cell, and each cluster lays its own nodes on a sub-grid.
  const clusterEntries = Array.from(clusters.entries()).sort((a, b) => b[1].length - a[1].length);
  const columns = Math.max(1, Math.ceil(Math.sqrt(clusterEntries.length)));
  const rows = Math.max(1, Math.ceil(clusterEntries.length / columns));
  const cellW = options.width / columns;
  const cellH = options.height / rows;

  clusterEntries.forEach(([_, clusterNodes], clusterIndex) => {
    const col = clusterIndex % columns;
    const row = Math.floor(clusterIndex / columns);
    const cellX = col * cellW;
    const cellY = row * cellH;

    const innerColumns = Math.max(1, Math.ceil(Math.sqrt(clusterNodes.length)));
    const innerRows = Math.max(1, Math.ceil(clusterNodes.length / innerColumns));
    const gapX = Math.min(190, (cellW - 80) / innerColumns);
    const gapY = Math.min(120, (cellH - 60) / innerRows);
    const originX = cellX + cellW / 2 - ((innerColumns - 1) * gapX) / 2;
    const originY = cellY + cellH / 2 - ((innerRows - 1) * gapY) / 2;

    clusterNodes.forEach((node, nodeIndex) => {
      positions.set(node.id, {
        x: originX + (nodeIndex % innerColumns) * gapX,
        y: originY + Math.floor(nodeIndex / innerColumns) * gapY,
      });
    });
  });

  return positions;
}

/**
 * Debounce function
 */
export function debounce<T extends (...args: any[]) => any>(
  fn: T,
  delay: number
): (...args: Parameters<T>) => void {
  let timeoutId: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), delay);
  };
}

/**
 * Throttle function
 */
export function throttle<T extends (...args: any[]) => any>(
  fn: T,
  limit: number
): (...args: Parameters<T>) => void {
  let inThrottle = false;
  return (...args: Parameters<T>) => {
    if (!inThrottle) {
      fn(...args);
      inThrottle = true;
      setTimeout(() => (inThrottle = false), limit);
    }
  };
}

/**
 * Generate unique ID
 */
export function generateId(prefix: string = 'node'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
}

/**
 * Deep clone
 */
export function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

/**
 * Memoize function
 */
export function memoize<T extends (...args: any[]) => any>(fn: T): T {
  const cache = new Map<string, ReturnType<T>>();
  return ((...args: Parameters<T>) => {
    const key = JSON.stringify(args);
    if (cache.has(key)) return cache.get(key)!;
    const result = fn(...args);
    cache.set(key, result);
    return result;
  }) as T;
}