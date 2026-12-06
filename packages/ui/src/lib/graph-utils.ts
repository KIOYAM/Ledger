/**
 * Graph Utilities for PulseGraph Knowledge Node Engine
 * 
 * Helpers for layout, filtering, color mapping, hit-testing, and graph algorithms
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

/** Color palette for node types */
export const NODE_TYPE_COLORS: Record<GraphNodeType, { bg: string; border: string; text: string; icon: string }> = {
  task: { bg: '#1e3a5f', border: '#3b82f6', text: '#93c5fd', icon: '□' },
  file: { bg: '#1e4228', border: '#22c55e', text: '#86efac', icon: '📄' },
  commit: { bg: '#3f2e1e', border: '#f59e0b', text: '#fde047', icon: '⌁' },
  milestone: { bg: '#2d1b4e', border: '#a855f7', text: '#d8b4fe', icon: '◇' },
  proof: { bg: '#1e3a2f', border: '#10b981', text: '#6ee7b7', icon: '✓' },
  symbol: { bg: '#1e2a4a', border: '#6366f1', text: '#a5b4fc', icon: 'ƒ' },
  module: { bg: '#1a3a2e', border: '#14b8a6', text: '#5eead4', icon: '◈' },
  web_page: { bg: '#3a1e3a', border: '#ec4899', text: '#f9a8d4', icon: '🌐' },
  web_dependency: { bg: '#2a1e3a', border: '#f43f5e', text: '#fda4af', icon: '🔗' },
};

/** Color palette for edge types */
export const EDGE_TYPE_COLORS: Record<GraphEdgeType, { color: string; dash?: string; label?: string }> = {
  leads_to: { color: '#3b82f6', dash: '0', label: 'leads to' },
  fixes: { color: '#ef4444', dash: '0', label: 'fixes' },
  depends_on: { color: '#f59e0b', dash: '0', label: 'depends on' },
  impacts: { color: '#a855f7', dash: '0', label: 'impacts' },
  suggested_next: { color: '#22c55e', dash: '5,5', label: 'suggested' },
  imports: { color: '#6366f1', dash: '3,3', label: 'imports' },
  exports: { color: '#14b8a6', dash: '3,3', label: 'exports' },
  calls: { color: '#ec4899', dash: '2,2', label: 'calls' },
  extends: { color: '#f97316', dash: '0', label: 'extends' },
  references: { color: '#84cc16', dash: '4,4', label: 'references' },
  contains: { color: '#64748b', dash: '0', label: 'contains' },
};

/** Status colors */
export const STATUS_COLORS: Record<string, string> = {
  pending: '#fbbf24',
  in_progress: '#3b82f6',
  awaiting_proof: '#f97316',
  completed: '#22c55e',
};

/** Category colors */
export const CATEGORY_COLORS: Record<string, string> = {
  bugfix: '#ef4444',
  enhancement: '#3b82f6',
  refactor: '#f59e0b',
  docs: '#06b6d4',
  chore: '#64748b',
};

/**
 * Get node style based on type and state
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
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const r = Math.min(255, Math.round(rgb.r + (255 - rgb.r) * factor));
  const g = Math.min(255, Math.round(rgb.g + (255 - rgb.g) * factor));
  const b = Math.min(255, Math.round(rgb.b + (255 - rgb.b) * factor));
  return rgbToHex(r, g, b);
}

function darkenColor(hex: string, factor: number): string {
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

  const clusterEntries = Array.from(clusters.entries());
  const clusterRadius = Math.min(options.width, options.height) * 0.35;
  const centerX = options.centerX ?? options.width / 2;
  const centerY = options.centerY ?? options.height / 2;

  clusterEntries.forEach(([_, clusterNodes], clusterIndex) => {
    const angle = (clusterIndex / clusterEntries.length) * 2 * Math.PI;
    const clusterCenterX = centerX + clusterRadius * Math.cos(angle);
    const clusterCenterY = centerY + clusterRadius * Math.sin(angle);
    const nodeRadius = Math.max(50, 200 / Math.sqrt(clusterNodes.length));

    clusterNodes.forEach((node, nodeIndex) => {
      const nodeAngle = (nodeIndex / clusterNodes.length) * 2 * Math.PI;
      positions.set(node.id, {
        x: clusterCenterX + nodeRadius * Math.cos(nodeAngle),
        y: clusterCenterY + nodeRadius * Math.sin(nodeAngle),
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