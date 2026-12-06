/**
 * PulseGraph Knowledge Graph Engine - Minimal Implementation
 * 
 * Builds a user-visible node/edge graph from PulseGraph events.
 * Uses existing PulseGraph types (TaskNode, Edge, GraphState) as single source of truth.
 */

import { basename } from 'node:path';
import {
  type Edge,
  type EdgeRelation,
  type GraphState,
  type PulseGraphEvent,
  type TaskCategory,
  type TaskNode,
  type TaskStatus,
} from './schemas.js';
import { PulseGraphStorage } from './storage.js';
import { extractFileNodes, extractSymbolNodes } from './scanner.js';

/** Graph node types for the knowledge graph visualization */
export type GraphNodeType = 
  | 'task' 
  | 'file' 
  | 'commit' 
  | 'milestone' 
  | 'proof' 
  | 'symbol' 
  | 'module' 
  | 'web_page' 
  | 'web_dependency';

/** Graph edge types for the knowledge graph visualization */
export type GraphEdgeType = 
  | 'leads_to' 
  | 'fixes' 
  | 'depends_on' 
  | 'impacts' 
  | 'suggested_next' 
  | 'imports' 
  | 'exports' 
  | 'calls' 
  | 'extends' 
  | 'references' 
  | 'contains';

/** Unified node in the knowledge graph (extends PulseGraph data) */
export interface KnowledgeNode {
  id: string;
  type: GraphNodeType;
  label: string;
  detail: string;
  category?: TaskCategory;
  status?: TaskStatus;
  metadata: Record<string, unknown>;
  position?: { x: number; y: number };
  contentHash?: string;
}

/** Unified edge in the knowledge graph */
export interface KnowledgeEdge {
  id: string;
  source: string;
  target: string;
  type: GraphEdgeType;
  relation?: EdgeRelation;
  label?: string;
  weight: number;
  metadata: Record<string, unknown>;
}

/** Materialized knowledge graph */
export interface KnowledgeGraph {
  nodes: Map<string, KnowledgeNode>;
  edges: Map<string, KnowledgeEdge>;
  metadata: {
    projectName: string;
    projectRoot: string;
    nodeCount: number;
    edgeCount: number;
    generatedAt: string;
    version: number;
  };
}

/** Options for graph building */
export interface GraphBuildOptions {
  projectRoot?: string;
  includeFileNodes?: boolean;
  includeSymbolNodes?: boolean;
  includeWebNodes?: boolean;
  maxNodes?: number;
  layout?: 'force' | 'hierarchical' | 'circular' | 'cluster';
}

/** Result of reverse engineering scan */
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

/** Result of web analysis */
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

/**
 * Content hasher for deduplication
 */
export function contentHash(content: string): string {
  let hash = 0;
  for (let i = 0; i < content.length; i++) {
    const char = content.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(36);
}

/**
 * Generate a deterministic node ID from type and content
 */
export function generateNodeId(type: GraphNodeType, identifier: string): string {
  const hash = contentHash(`${type}:${identifier}`);
  return `${type}_${hash}`.slice(0, 50);
}

/**
 * Generate a deterministic edge ID
 */
export function generateEdgeId(source: string, target: string, type: GraphEdgeType): string {
  const hash = contentHash(`${source}:${target}:${type}`);
  return `edge_${hash}`.slice(0, 50);
}

/**
 * Build knowledge graph from PulseGraph events
 */
export function buildGraphFromEvents(
  events: readonly PulseGraphEvent[],
  projectRoot: string,
  projectName: string
): KnowledgeGraph {
  const nodes = new Map<string, KnowledgeNode>();
  const edges = new Map<string, KnowledgeEdge>();

  for (const event of events) {
    switch (event.type) {
      case 'TASK_STARTED':
      case 'TASK_SUGGESTED':
      case 'TASK_COMPLETED': {
        const node = event.payload.node;
        const knowledgeNode: KnowledgeNode = {
          id: node.id,
          type: 'task',
          label: node.title,
          detail: node.reason,
          category: node.categories[0],
          status: node.status,
          metadata: {
            origin: node.origin,
            agentTool: node.agentTool,
            workDone: node.workDone,
            filesTouched: node.filesTouched,
            impactAreas: node.impactAreas,
            milestones: node.milestones?.length ?? 0,
            timestamps: node.timestamps,
          },
        };
        nodes.set(node.id, knowledgeNode);

        for (const file of node.filesTouched) {
          const fileId = generateNodeId('file', file);
          if (!nodes.has(fileId)) {
            nodes.set(fileId, {
              id: fileId,
              type: 'file',
              label: basename(file),
              detail: file,
              metadata: { path: file },
              contentHash: contentHash(file),
            });
          }
          edges.set(generateEdgeId(node.id, fileId, 'impacts'), {
            id: generateEdgeId(node.id, fileId, 'impacts'),
            source: node.id,
            target: fileId,
            type: 'impacts',
            weight: 1,
            metadata: {},
          });
        }

        if (node.parentNodeId) {
          edges.set(generateEdgeId(node.parentNodeId, node.id, 'leads_to'), {
            id: generateEdgeId(node.parentNodeId, node.id, 'leads_to'),
            source: node.parentNodeId,
            target: node.id,
            type: 'leads_to',
            weight: 1,
            metadata: {},
          });
        }

        // A completed task can branch: the same event carries the suggested
        // next tasks and their edges. This lived in a second `case
        // 'TASK_COMPLETED'` that could never run, so auto-created follow-up
        // tasks were missing from the knowledge graph.
        const completed = event.type === 'TASK_COMPLETED' ? event.payload : null;
        for (const created of completed?.createdNodes ?? []) {
          const knowledgeNode: KnowledgeNode = {
            id: created.id,
            type: 'task',
            label: created.title,
            detail: created.reason,
            category: created.categories[0],
            status: created.status,
            metadata: {
              origin: created.origin,
              agentTool: created.agentTool,
              filesTouched: created.filesTouched,
              impactAreas: created.impactAreas,
              timestamps: created.timestamps,
            },
          };
          nodes.set(created.id, knowledgeNode);
        }
        for (const edge of completed?.createdEdges ?? []) {
          edges.set(edge.id, {
            id: edge.id,
            source: edge.sourceNodeId,
            target: edge.targetNodeId,
            type: edge.relation,
            weight: 1,
            metadata: {},
          });
        }
        break;
      }

      case 'BASELINE_BOOTSTRAPPED': {
        for (const node of [...event.payload.historicalNodes, ...event.payload.initialPendingNodes]) {
          const knowledgeNode: KnowledgeNode = {
            id: node.id,
            type: 'task',
            label: node.title,
            detail: node.reason,
            category: node.categories[0],
            status: node.status,
            metadata: {
              origin: node.origin,
              agentTool: node.agentTool,
              workDone: node.workDone,
              filesTouched: node.filesTouched,
              impactAreas: node.impactAreas,
              timestamps: node.timestamps,
            },
          };
          nodes.set(node.id, knowledgeNode);
        }
        for (const edge of event.payload.edges) {
          edges.set(edge.id, {
            id: edge.id,
            source: edge.sourceNodeId,
            target: edge.targetNodeId,
            type: edge.relation,
            weight: 1,
            metadata: {},
          });
        }
        break;
      }
    }
  }

  return {
    nodes,
    edges,
    metadata: {
      projectName,
      projectRoot,
      nodeCount: nodes.size,
      edgeCount: edges.size,
      generatedAt: new Date().toISOString(),
      version: events.length,
    },
  };
}

/**
 * Merge multiple knowledge graphs with deduplication
 */
export function mergeGraphs(...graphs: KnowledgeGraph[]): KnowledgeGraph {
  const nodes = new Map<string, KnowledgeNode>();
  const edges = new Map<string, KnowledgeEdge>();

  for (const graph of graphs) {
    for (const [id, node] of graph.nodes) {
      if (!nodes.has(id) || (node.contentHash && nodes.get(id)!.contentHash === node.contentHash)) {
        nodes.set(id, node);
      }
    }
    for (const [id, edge] of graph.edges) {
      const key = `${edge.source}:${edge.target}:${edge.type}`;
      if (!edges.has(key)) {
        edges.set(key, edge);
      }
    }
  }

  return {
    nodes,
    edges,
    metadata: {
      projectName: graphs[0]?.metadata.projectName ?? 'Merged',
      projectRoot: graphs[0]?.metadata.projectRoot ?? '',
      nodeCount: nodes.size,
      edgeCount: edges.size,
      generatedAt: new Date().toISOString(),
      version: Math.max(...graphs.map(g => g.metadata.version)),
    },
  };
}

/**
 * Filter graph by node types, status, or search query
 */
export function filterGraph(
  graph: KnowledgeGraph,
  options: {
    nodeTypes?: GraphNodeType[];
    statuses?: TaskStatus[];
    categories?: TaskCategory[];
    searchQuery?: string;
    maxNodes?: number;
  }
): KnowledgeGraph {
  const { nodeTypes, statuses, categories, searchQuery, maxNodes = 10000 } = options;
  const filteredNodes = new Map<string, KnowledgeNode>();
  const filteredEdges = new Map<string, KnowledgeEdge>();

  for (const [id, node] of graph.nodes) {
    if (nodeTypes && !nodeTypes.includes(node.type)) continue;
    if (statuses && (!node.status || !statuses.includes(node.status))) continue;
    if (categories && (!node.category || !categories.includes(node.category))) continue;
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      if (!node.label.toLowerCase().includes(query) &&
          !node.detail.toLowerCase().includes(query)) {
        continue;
      }
    }
    filteredNodes.set(id, node);
  }

  for (const [id, edge] of graph.edges) {
    if (filteredNodes.has(edge.source) && filteredNodes.has(edge.target)) {
      filteredEdges.set(id, edge);
    }
  }

  if (filteredNodes.size > maxNodes) {
    const limited = new Map<string, KnowledgeNode>();
    let count = 0;
    for (const [id, node] of filteredNodes) {
      if (count >= maxNodes) break;
      limited.set(id, node);
      count++;
    }
    const limitedEdges = new Map<string, KnowledgeEdge>();
    for (const [id, edge] of filteredEdges) {
      if (limited.has(edge.source) && limited.has(edge.target)) {
        limitedEdges.set(id, edge);
      }
    }
    return { nodes: limited, edges: limitedEdges, metadata: { ...graph.metadata, nodeCount: limited.size, edgeCount: limitedEdges.size } };
  }

  return {
    nodes: filteredNodes,
    edges: filteredEdges,
    metadata: { ...graph.metadata, nodeCount: filteredNodes.size, edgeCount: filteredEdges.size },
  };
}

/**
 * Layout algorithms for graph visualization
 */
export interface LayoutOptions {
  width: number;
  height: number;
  centerX?: number;
  centerY?: number;
}

export function layoutForce(
  graph: KnowledgeGraph,
  options: LayoutOptions
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  const nodes = Array.from(graph.nodes.values());
  const centerX = options.centerX ?? options.width / 2;
  const centerY = options.centerY ?? options.height / 2;
  
  const radius = Math.min(options.width, options.height) * 0.4;
  
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index];
    const angle = (index / nodes.length) * 2 * Math.PI;
    positions.set(node.id, {
      x: centerX + radius * Math.cos(angle),
      y: centerY + radius * Math.sin(angle),
    });
  }

  return positions;
}

export function layoutHierarchical(
  graph: KnowledgeGraph,
  options: LayoutOptions
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  const nodes = Array.from(graph.nodes.values());
  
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
  graph: KnowledgeGraph,
  options: LayoutOptions
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  const nodes = Array.from(graph.nodes.values());
  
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
    const clusterCenterX = options.centerX ?? options.width / 2 + clusterRadius * Math.cos(angle);
    const clusterCenterY = options.centerY ?? options.height / 2 + clusterRadius * Math.sin(angle);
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
 * Main graph builder class
 */
export class GraphEngine {
  private storage: PulseGraphStorage;
  private projectRoot: string;

  constructor(projectRoot: string) {
    this.projectRoot = projectRoot;
    this.storage = new PulseGraphStorage({
      projectRoot,
      rebuildFromLog: true,
    });
  }

  async initialize(): Promise<void> {
    await this.storage.initialize();
  }

  /**
   * Build the complete knowledge graph from PulseGraph events
   */
  async buildKnowledgeGraph(options: GraphBuildOptions = {}): Promise<KnowledgeGraph> {
    await this.initialize();
    const graphState = await this.storage.getGraph();
    
    const events = await this.storage.readEvents();
    const baseGraph = buildGraphFromEvents(events, this.projectRoot, graphState.project.name);

    return baseGraph;
  }

  /**
   * Reverse engineer a codebase - extract file/symbol relationships
   */
  async reverseEngineer(options: GraphBuildOptions = {}): Promise<ReverseEngineerResult> {
    const warnings: string[] = [];
    const startTime = Date.now();

    try {
      const fileNodes = await extractFileNodes(this.projectRoot, options);
      const { nodes: symbolNodes, edges: symbolEdges } = await extractSymbolNodes(this.projectRoot, options);

      const allNodes = [...fileNodes, ...symbolNodes];
      
      const events: PulseGraphEvent[] = [];
      const now = new Date().toISOString();

      for (const node of allNodes) {
        if (node.type === 'file') {
          events.push({
            id: crypto.randomUUID(),
            type: 'TASK_SUGGESTED',
            timestamp: now,
            payload: {
              node: {
                id: node.id,
                title: `File: ${node.label}`,
                reason: node.detail,
                categories: ['chore'],
                status: 'pending' as TaskStatus,
                origin: 'bootstrapped_history' as const,
                agentTool: 'graphify-scan',
                workDone: '',
                filesTouched: [node.metadata.path as string],
                impactAreas: [],
                milestones: [],
                timestamps: { createdAt: now },
              },
            },
          });
        } else if (node.type === 'symbol') {
          events.push({
            id: crypto.randomUUID(),
            type: 'TASK_SUGGESTED',
            timestamp: now,
            payload: {
              node: {
                id: node.id,
                title: `Symbol: ${node.label}`,
                reason: node.detail,
                categories: ['chore'],
                status: 'pending' as TaskStatus,
                origin: 'bootstrapped_history' as const,
                agentTool: 'graphify-scan',
                workDone: '',
                filesTouched: [node.metadata.file as string],
                impactAreas: [],
                milestones: [],
                timestamps: { createdAt: now },
              },
            },
          });
        }
      }

      // Edges are included in the returned graph but not emitted as separate events
      // since there's no event type for standalone edge creation

      const graph = mergeGraphs(
        { nodes: new Map(allNodes.map(n => [n.id, n])), edges: new Map(symbolEdges.map(e => [`${e.source}:${e.target}:${e.type}`, e])), metadata: { projectName: basename(this.projectRoot), projectRoot: this.projectRoot, nodeCount: 0, edgeCount: 0, generatedAt: now, version: 1 } }
      );

      return {
        graph,
        events,
        stats: {
          filesScanned: fileNodes.length,
          symbolsExtracted: symbolNodes.length,
          relationsFound: symbolEdges.length,
          nodesCreated: graph.nodes.size,
          edgesCreated: graph.edges.size,
        },
        warnings,
      };
    } catch (error) {
      warnings.push(`Reverse engineering failed: ${error instanceof Error ? error.message : String(error)}`);
      return {
        graph: { nodes: new Map(), edges: new Map(), metadata: { projectName: '', projectRoot: this.projectRoot, nodeCount: 0, edgeCount: 0, generatedAt: new Date().toISOString(), version: 1 } },
        events: [],
        stats: { filesScanned: 0, symbolsExtracted: 0, relationsFound: 0, nodesCreated: 0, edgesCreated: 0 },
        warnings,
      };
    }
  }

  /**
   * Analyze a web URL and extract knowledge nodes
   */
  async analyzeWeb(url: string, options: GraphBuildOptions = {}): Promise<WebAnalyzeResult> {
    const warnings: string[] = [];
    const startTime = Date.now();

    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'PulseGraph/1.0 (Knowledge Graph Analyzer)',
        },
        signal: AbortSignal.timeout(30000),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const html = await response.text();
      const contentType = response.headers.get('content-type') || '';

      const nodes: KnowledgeNode[] = [];
      const edges: KnowledgeEdge[] = [];

      const pageId = generateNodeId('web_page', url);
      nodes.push({
        id: pageId,
        type: 'web_page',
        label: new URL(url).hostname,
        detail: url,
        metadata: {
          url,
          title: this.extractTitle(html),
          contentType,
          fetchedAt: new Date().toISOString(),
        },
        contentHash: contentHash(url),
      });

      const linkPattern = /<a\s+(?:[^>]*?\s)?href=(["'])(.*?)\1/g;
      let match;
      while ((match = linkPattern.exec(html)) !== null) {
        const linkUrl = match[2];
        try {
          const absoluteUrl = new URL(linkUrl, url).href;
          const linkId = generateNodeId('web_page', absoluteUrl);
          
          if (!nodes.some(n => n.id === linkId)) {
            nodes.push({
              id: linkId,
              type: 'web_page',
              label: new URL(absoluteUrl).hostname,
              detail: absoluteUrl,
              metadata: { url: absoluteUrl, sourceUrl: url },
              contentHash: contentHash(absoluteUrl),
            });
          }
          
          edges.push({
            id: generateEdgeId(pageId, linkId, 'references'),
            source: pageId,
            target: linkId,
            type: 'references',
            weight: 1,
            metadata: {},
          });
        } catch {
        }
      }

      const scriptPattern = /<script\s+(?:[^>]*?\s)?src=(["'])(.*?)\1/g;
      while ((match = scriptPattern.exec(html)) !== null) {
        const scriptUrl = match[2];
        try {
          const absoluteUrl = new URL(scriptUrl, url).href;
          const depId = generateNodeId('web_dependency', absoluteUrl);
          
          if (!nodes.some(n => n.id === depId)) {
            nodes.push({
              id: depId,
              type: 'web_dependency',
              label: basename(absoluteUrl),
              detail: absoluteUrl,
              metadata: { url: absoluteUrl, type: 'script', sourceUrl: url },
              contentHash: contentHash(absoluteUrl),
            });
          }
          
          edges.push({
            id: generateEdgeId(pageId, depId, 'imports'),
            source: pageId,
            target: depId,
            type: 'imports',
            weight: 1,
            metadata: {},
          });
        } catch {
        }
      }

      const stylePattern = /<link\s+(?:[^>]*?\s)?href=(["'])(.*?)\1/g;
      while ((match = stylePattern.exec(html)) !== null) {
        const styleUrl = match[2];
        if (styleUrl.endsWith('.css') || styleUrl.includes('stylesheet')) {
          try {
            const absoluteUrl = new URL(styleUrl, url).href;
            const depId = generateNodeId('web_dependency', absoluteUrl);
            
            if (!nodes.some(n => n.id === depId)) {
              nodes.push({
                id: depId,
                type: 'web_dependency',
                label: basename(absoluteUrl),
                detail: absoluteUrl,
                metadata: { url: absoluteUrl, type: 'stylesheet', sourceUrl: url },
                contentHash: contentHash(absoluteUrl),
              });
            }
            
            edges.push({
              id: generateEdgeId(pageId, depId, 'imports'),
              source: pageId,
              target: depId,
              type: 'imports',
              weight: 1,
              metadata: {},
            });
          } catch {
          }
        }
      }

      const now = new Date().toISOString();
      const events: PulseGraphEvent[] = [];

      for (const node of nodes) {
        events.push({
          id: crypto.randomUUID(),
          type: 'TASK_SUGGESTED',
          timestamp: now,
          payload: {
            node: {
              id: node.id,
              title: `Web: ${node.label}`,
              reason: node.detail,
              categories: ['chore'],
              status: 'pending' as TaskStatus,
              origin: 'bootstrapped_history' as const,
              agentTool: 'graphify-web',
              workDone: '',
              filesTouched: [node.metadata.url as string],
              impactAreas: [],
              milestones: [],
              timestamps: { createdAt: now },
            },
          },
        });
      }

      // Edges are included in the returned graph but not emitted as separate events
      // since there's no event type for standalone edge creation

      const graph = mergeGraphs(
        { nodes: new Map(nodes.map(n => [n.id, n])), edges: new Map(edges.map(e => [`${e.source}:${e.target}:${e.type}`, e])), metadata: { projectName: `Web: ${new URL(url).hostname}`, projectRoot: '', nodeCount: 0, edgeCount: 0, generatedAt: now, version: 1 } }
      );

      return {
        graph,
        events,
        stats: {
          urlsAnalyzed: 1,
          dependenciesFound: edges.length,
          nodesCreated: graph.nodes.size,
          edgesCreated: graph.edges.size,
        },
        warnings,
      };
    } catch (error) {
      warnings.push(`Web analysis failed: ${error instanceof Error ? error.message : String(error)}`);
      return {
        graph: { nodes: new Map(), edges: new Map(), metadata: { projectName: '', projectRoot: '', nodeCount: 0, edgeCount: 0, generatedAt: new Date().toISOString(), version: 1 } },
        events: [],
        stats: { urlsAnalyzed: 0, dependenciesFound: 0, nodesCreated: 0, edgesCreated: 0 },
        warnings,
      };
    }
  }

  private extractTitle(html: string): string {
    const match = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    return match ? match[1].trim() : '';
  }

  /**
   * Export graph to JSON for persistence
   */
  static graphToJSON(graph: KnowledgeGraph): string {
    const obj = {
      metadata: graph.metadata,
      nodes: Array.from(graph.nodes.values()),
      edges: Array.from(graph.edges.values()),
    };
    return JSON.stringify(obj, null, 2);
  }

  /**
   * Import graph from JSON
   */
  static graphFromJSON(json: string): KnowledgeGraph {
    const obj = JSON.parse(json);
    const nodes = new Map<string, KnowledgeNode>();
    const edges = new Map<string, KnowledgeEdge>();
    
    for (const node of obj.nodes) {
      const { id, ...rest } = node;
      nodes.set(id, rest);
    }
    
    for (const edge of obj.edges) {
      const { id, ...rest } = edge;
      edges.set(id, rest);
    }
    
    return {
      nodes,
      edges,
      metadata: obj.metadata,
    };
  }
}