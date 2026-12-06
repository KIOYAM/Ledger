export * from './schemas.js';
export * from './errors.js';
export * from './util.js';
export * from './events.js';
export * from './storage.js';
export * from './scanner.js';
export * from './bootstrap.js';
export * from './report.js';
export * from './registry.js';
export * from './auth.js';

// Explicitly re-export graph types from schemas to avoid ambiguity
export type {
  KnowledgeNode,
  KnowledgeEdge,
  KnowledgeGraph,
  KnowledgeNodeType,
  KnowledgeEdgeType,
  GraphBuildOptions,
  ReverseEngineerResult,
  WebAnalyzeResult,
} from './schemas.js';

// Export graph-engine functions/classes (not types, to avoid conflicts)
export {
  buildGraphFromEvents,
  mergeGraphs,
  filterGraph,
  layoutForce,
  layoutHierarchical,
  layoutCluster,
  GraphEngine,
  contentHash,
  generateNodeId,
  generateEdgeId,
} from './graph-engine.js';