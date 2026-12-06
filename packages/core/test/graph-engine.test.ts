/**
 * Tests for Graph Engine
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  buildGraphFromEvents,
  filterGraph,
  mergeGraphs,
  layoutForce,
  layoutHierarchical,
  layoutCluster,
  extractFileNodes,
  extractSymbolNodes,
  generateNodeId,
  generateEdgeId,
  contentHash,
} from '../src/graph-engine.js';
import type { PulseGraphEvent, TaskNode, Edge, KnowledgeGraph, KnowledgeNode, KnowledgeEdge } from '../src/schemas.js';

describe('Graph Engine', () => {
  describe('Utility Functions', () => {
    it('should generate consistent content hashes', () => {
      const hash1 = contentHash('test content');
      const hash2 = contentHash('test content');
      const hash3 = contentHash('different content');
      
      expect(hash1).toBe(hash2);
      expect(hash1).not.toBe(hash3);
    });

    it('should generate deterministic node IDs', () => {
      const id1 = generateNodeId('task', 'test-id');
      const id2 = generateNodeId('task', 'test-id');
      const id3 = generateNodeId('file', 'test-id');
      
      expect(id1).toBe(id2);
      expect(id1).not.toBe(id3);
      expect(id1).toContain('task_');
    });

    it('should generate deterministic edge IDs', () => {
      const id1 = generateEdgeId('source', 'target', 'depends_on');
      const id2 = generateEdgeId('source', 'target', 'depends_on');
      const id3 = generateEdgeId('target', 'source', 'depends_on');
      
      expect(id1).toBe(id2);
      expect(id1).not.toBe(id3); // Direction matters
      expect(id1).toContain('edge_');
    });
  });

  describe('buildGraphFromEvents', () => {
    it('should build graph from TASK_STARTED events', () => {
      const events: PulseGraphEvent[] = [
        {
          id: 'evt-1',
          type: 'TASK_STARTED',
          timestamp: '2024-01-01T00:00:00Z',
          payload: {
            node: {
              id: 'node-1',
              title: 'Test Task',
              reason: 'Testing',
              categories: ['bugfix'],
              status: 'in_progress',
              origin: 'live_agent',
              agentTool: 'test',
              workDone: '',
              filesTouched: ['src/test.ts'],
              impactAreas: ['testing'],
              timestamps: { createdAt: '2024-01-01T00:00:00Z', startedAt: '2024-01-01T00:00:00Z' },
            },
          },
        },
      ];

      const graph = buildGraphFromEvents(events, '/project', 'Test Project');
      
      expect(graph.nodes.size).toBe(2); // task + file
      expect(graph.edges.size).toBe(1); // file edge
      expect(graph.metadata.projectName).toBe('Test Project');
      expect(graph.metadata.nodeCount).toBe(2);
    });

    it('should build graph from BASELINE_BOOTSTRAPPED events', () => {
      const node1: TaskNode = {
        id: 'node-1',
        title: 'Historical Task',
        reason: 'From git history',
        categories: ['enhancement'],
        status: 'completed',
        origin: 'bootstrapped_history',
        agentTool: 'git',
        workDone: 'Implemented feature',
        filesTouched: ['src/feature.ts'],
        impactAreas: ['feature'],
        timestamps: { createdAt: '2024-01-01T00:00:00Z', completedAt: '2024-01-02T00:00:00Z' },
        proof: {
          verified: true,
          proofType: 'git_commit',
          summary: 'Feature commit',
          commandOrHash: 'abc123',
          rawEvidence: 'git commit abc123 -m "Add feature"',
        },
      };

      const edge1: Edge = {
        id: 'edge-1',
        sourceNodeId: 'node-1',
        targetNodeId: 'node-2',
        relation: 'leads_to',
      };

      const events: PulseGraphEvent[] = [
        {
          id: 'evt-1',
          type: 'BASELINE_BOOTSTRAPPED',
          timestamp: '2024-01-01T00:00:00Z',
          payload: {
            project: {
              name: 'Test Project',
              rootPath: '/project',
              scopeSummary: 'Test',
              techStack: ['TypeScript'],
              attachedAt: '2024-01-01T00:00:00Z',
              bootstrapped: true,
            },
            historicalNodes: [node1],
            initialPendingNodes: [],
            edges: [edge1],
          },
        },
      ];

      const graph = buildGraphFromEvents(events, '/project', 'Test Project');
      
      expect(graph.nodes.size).toBe(1);
      expect(graph.edges.size).toBe(1);
      expect(graph.metadata.version).toBe(1);
    });
  });

  describe('filterGraph', () => {
    const createTestGraph = (): KnowledgeGraph => {
      const nodes = new Map<string, KnowledgeNode>([
        ['task-1', { id: 'task-1', type: 'task', label: 'Task 1', detail: 'Detail 1', category: 'bugfix', status: 'in_progress', metadata: {} }],
        ['task-2', { id: 'task-2', type: 'task', label: 'Task 2', detail: 'Detail 2', category: 'enhancement', status: 'completed', metadata: {} }],
        ['file-1', { id: 'file-1', type: 'file', label: 'test.ts', detail: 'src/test.ts', metadata: { path: 'src/test.ts' } }],
      ]);
      const edges = new Map<string, KnowledgeEdge>([
        ['edge-1', { id: 'edge-1', source: 'task-1', target: 'file-1', type: 'impacts', weight: 1, metadata: {} }],
        ['edge-2', { id: 'edge-2', source: 'task-2', target: 'file-1', type: 'depends_on', weight: 1, metadata: {} }],
      ]);
      return { nodes, edges, metadata: { projectName: 'Test', projectRoot: '/', nodeCount: 3, edgeCount: 2, generatedAt: '', version: 1 } };
    };

    it('should filter by node type', () => {
      const graph = createTestGraph();
      const filtered = filterGraph(graph, { nodeTypes: ['task'] });
      
      expect(filtered.nodes.size).toBe(2);
      expect([...filtered.nodes.keys()]).toEqual(['task-1', 'task-2']);
    });

    it('should filter by status', () => {
      const graph = createTestGraph();
      const filtered = filterGraph(graph, { statuses: ['in_progress'] });
      
      expect(filtered.nodes.size).toBe(1);
      expect(filtered.nodes.get('task-1')?.status).toBe('in_progress');
    });

    it('should filter by category', () => {
      const graph = createTestGraph();
      const filtered = filterGraph(graph, { categories: ['bugfix'] });
      
      expect(filtered.nodes.size).toBe(1);
      expect(filtered.nodes.get('task-1')?.category).toBe('bugfix');
    });

    it('should filter by search query', () => {
      const graph = createTestGraph();
      const filtered = filterGraph(graph, { searchQuery: 'Task 1' });
      
      expect(filtered.nodes.size).toBe(1);
      expect(filtered.nodes.get('task-1')?.label).toBe('Task 1');
    });

    it('should filter edges to only connect filtered nodes', () => {
      const graph = createTestGraph();
      const filtered = filterGraph(graph, { nodeTypes: ['task'] });
      
      // Edge to file should be removed since file is filtered out
      expect(filtered.edges.size).toBe(0);
    });

    it('should respect maxNodes limit', () => {
      const graph = createTestGraph();
      const filtered = filterGraph(graph, { maxNodes: 1 });
      
      expect(filtered.nodes.size).toBe(1);
    });
  });

  describe('mergeGraphs', () => {
    it('should merge graphs and deduplicate nodes by ID', () => {
      const node1: KnowledgeNode = { id: 'node-1', type: 'task', label: 'Task 1', detail: 'Detail', metadata: {} };
      const node2: KnowledgeNode = { id: 'node-2', type: 'file', label: 'test.ts', detail: 'File', metadata: {} };
      const node3: KnowledgeNode = { id: 'node-1', type: 'task', label: 'Task 1 Updated', detail: 'Updated', metadata: {} };

      const graph1: KnowledgeGraph = {
        nodes: new Map([['node-1', node1]]),
        edges: new Map(),
        metadata: { projectName: 'G1', projectRoot: '/', nodeCount: 1, edgeCount: 0, generatedAt: '', version: 1 },
      };
      const graph2: KnowledgeGraph = {
        nodes: new Map([['node-2', node2], ['node-1', node3]]),
        edges: new Map(),
        metadata: { projectName: 'G2', projectRoot: '/', nodeCount: 2, edgeCount: 0, generatedAt: '', version: 2 },
      };

      const merged = mergeGraphs(graph1, graph2);
      
      expect(merged.nodes.size).toBe(2);
      expect(merged.nodes.get('node-1')?.label).toBe('Task 1'); // First graph wins
    });

    it('should merge edges and deduplicate by source:target:type', () => {
      const edge1: KnowledgeEdge = { id: 'e1', source: 'a', target: 'b', type: 'depends_on', weight: 1, metadata: {} };
      const edge2: KnowledgeEdge = { id: 'e2', source: 'a', target: 'b', type: 'depends_on', weight: 1, metadata: {} };
      const edge3: KnowledgeEdge = { id: 'e3', source: 'b', target: 'c', type: 'imports', weight: 1, metadata: {} };

      const graph1: KnowledgeGraph = {
        nodes: new Map(),
        edges: new Map([['a:b:depends_on', edge1]]),
        metadata: { projectName: 'G1', projectRoot: '/', nodeCount: 0, edgeCount: 1, generatedAt: '', version: 1 },
      };
      const graph2: KnowledgeGraph = {
        nodes: new Map(),
        edges: new Map([['a:b:depends_on', edge2], ['b:c:imports', edge3]]),
        metadata: { projectName: 'G2', projectRoot: '/', nodeCount: 0, edgeCount: 2, generatedAt: '', version: 2 },
      };

      const merged = mergeGraphs(graph1, graph2);
      
      expect(merged.edges.size).toBe(2); // deduplicated
      expect(merged.edges.has('a:b:depends_on')).toBe(true);
      expect(merged.edges.has('b:c:imports')).toBe(true);
    });
  });

  describe('Layout algorithms', () => {
    const createNodes = (count: number): KnowledgeNode[] => 
      Array.from({ length: count }, (_, i) => ({
        id: `node-${i}`,
        type: 'task' as const,
        label: `Node ${i}`,
        detail: `Detail ${i}`,
        metadata: {},
      }));

    const createEdges = (nodes: KnowledgeNode[]): KnowledgeEdge[] => {
      const edges: KnowledgeEdge[] = [];
      for (let i = 0; i < nodes.length - 1; i++) {
        edges.push({
          id: `edge-${i}`,
          source: nodes[i].id,
          target: nodes[i + 1].id,
          type: 'leads_to',
          weight: 1,
          metadata: {},
        });
      }
      return edges;
    };

    it('should produce positions for force layout', () => {
      const nodes = createNodes(10);
      const edges = createEdges(nodes);
      const graph: KnowledgeGraph = {
        nodes: new Map(nodes.map(n => [n.id, n])),
        edges: new Map(edges.map(e => [e.id, e])),
        metadata: { projectName: 'Test', projectRoot: '/', nodeCount: nodes.length, edgeCount: edges.length, generatedAt: new Date().toISOString(), version: 1 },
      };
      const positions = layoutForce(graph, { width: 800, height: 600 });
      
      expect(positions.size).toBe(10);
      for (const pos of positions.values()) {
        expect(pos.x).toBeGreaterThanOrEqual(0);
        expect(pos.x).toBeLessThanOrEqual(800);
        expect(pos.y).toBeGreaterThanOrEqual(0);
        expect(pos.y).toBeLessThanOrEqual(600);
      }
    });

    it('should produce positions for hierarchical layout', () => {
      const nodes = createNodes(6);
      const edges = createEdges(nodes);
      const graph: KnowledgeGraph = {
        nodes: new Map(nodes.map(n => [n.id, n])),
        edges: new Map(edges.map(e => [e.id, e])),
        metadata: { projectName: 'Test', projectRoot: '/', nodeCount: nodes.length, edgeCount: edges.length, generatedAt: new Date().toISOString(), version: 1 },
      };
      const positions = layoutHierarchical(graph, { width: 800, height: 600 });
      
      expect(positions.size).toBe(6);
      // Check that nodes are grouped by type (all task in this case)
      for (const pos of positions.values()) {
        expect(pos.x).toBeGreaterThan(0);
        expect(pos.y).toBeGreaterThan(0);
      }
    });

    it('should produce positions for cluster layout', () => {
      const nodes = [
        { id: 'file-1', type: 'file' as const, label: 'a.ts', detail: 'src/a.ts', metadata: { path: 'src/a.ts' } },
        { id: 'file-2', type: 'file' as const, label: 'b.ts', detail: 'src/b.ts', metadata: { path: 'src/b.ts' } },
        { id: 'task-1', type: 'task' as const, label: 'Task 1', detail: 'Task', category: 'bugfix', metadata: {} },
      ];
      const edges: KnowledgeEdge[] = [];
      const graph: KnowledgeGraph = {
        nodes: new Map(nodes.map(n => [n.id, n])),
        edges: new Map(edges.map(e => [e.id, e])),
        metadata: { projectName: 'Test', projectRoot: '/', nodeCount: nodes.length, edgeCount: edges.length, generatedAt: new Date().toISOString(), version: 1 },
      };
      const positions = layoutCluster(graph, { width: 800, height: 600 });
      
      expect(positions.size).toBe(3);
    });
  });
});