/**
 * Tests for MCP Graph Tools
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { callTool, getToolDefinitions } from '../src/tools.js';
import type { ToolContext } from '../src/tools.js';

describe('MCP Graph Tools', () => {
  const testContext: ToolContext = {
    projectRoot: '/tmp/test-project',
    appVersion: '1.0.0-test',
  };

  beforeEach(async () => {
    // Reset any mocks
    vi.resetAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Tool Definitions', () => {
    it('should include all graph tools in definitions', () => {
      const definitions = getToolDefinitions();
      const toolNames = definitions.map(d => d.name);
      
      expect(toolNames).toContain('graph_analyze');
      expect(toolNames).toContain('graph_scan');
      expect(toolNames).toContain('graph_reverse_engineer');
      expect(toolNames).toContain('graph_web_analyze');
      expect(toolNames).toContain('graph_filter');
    });

    it('should have correct schemas for graph_analyze', () => {
      const definitions = getToolDefinitions();
      const tool = definitions.find(d => d.name === 'graph_analyze');
      
      expect(tool).toBeDefined();
      expect(tool!.inputSchema.properties).toHaveProperty('includeFileNodes');
      expect(tool!.inputSchema.properties).toHaveProperty('includeSymbolNodes');
      expect(tool!.inputSchema.properties).toHaveProperty('includeWebNodes');
      expect(tool!.inputSchema.properties).toHaveProperty('maxNodes');
      expect(tool!.inputSchema.properties).toHaveProperty('layout');
    });

    it('should have correct schemas for graph_scan', () => {
      const definitions = getToolDefinitions();
      const tool = definitions.find(d => d.name === 'graph_scan');
      
      expect(tool).toBeDefined();
      expect(tool!.inputSchema.required).toContain('projectPath');
      expect(tool!.inputSchema.properties).toHaveProperty('maxFiles');
      expect(tool!.inputSchema.properties).toHaveProperty('maxDepth');
      expect(tool!.inputSchema.properties).toHaveProperty('includeTests');
      expect(tool!.inputSchema.properties).toHaveProperty('includeConfig');
      expect(tool!.inputSchema.properties).toHaveProperty('includeDocs');
    });

    it('should have correct schemas for graph_reverse_engineer', () => {
      const definitions = getToolDefinitions();
      const tool = definitions.find(d => d.name === 'graph_reverse_engineer');
      
      expect(tool).toBeDefined();
      expect(tool!.inputSchema.required).toContain('projectRoot');
      expect(tool!.inputSchema.properties).toHaveProperty('maxFiles');
      expect(tool!.inputSchema.properties).toHaveProperty('includeSymbolNodes');
    });

    it('should have correct schemas for graph_web_analyze', () => {
      const definitions = getToolDefinitions();
      const tool = definitions.find(d => d.name === 'graph_web_analyze');
      
      expect(tool).toBeDefined();
      expect(tool!.inputSchema.required).toContain('url');
      expect(tool!.inputSchema.properties).toHaveProperty('maxDepth');
      expect(tool!.inputSchema.properties).toHaveProperty('maxPages');
      expect(tool!.inputSchema.properties).toHaveProperty('followExternalLinks');
      expect(tool!.inputSchema.properties).toHaveProperty('respectRobotsTxt');
      expect(tool!.inputSchema.properties).toHaveProperty('rateLimitMs');
    });

    it('should have correct schemas for graph_filter', () => {
      const definitions = getToolDefinitions();
      const tool = definitions.find(d => d.name === 'graph_filter');
      
      expect(tool).toBeDefined();
      expect(tool!.inputSchema.properties).toHaveProperty('nodeTypes');
      expect(tool!.inputSchema.properties).toHaveProperty('statuses');
      expect(tool!.inputSchema.properties).toHaveProperty('categories');
      expect(tool!.inputSchema.properties).toHaveProperty('searchQuery');
      expect(tool!.inputSchema.properties).toHaveProperty('maxNodes');
    });
  });

  describe('graph_analyze tool', () => {
    it('should accept valid input', async () => {
      // Mock the GraphEngine
      vi.doMock('@pulsegraph/core', () => ({
        GraphEngine: vi.fn().mockImplementation(() => ({
          buildKnowledgeGraph: vi.fn().mockResolvedValue({
            nodes: new Map(),
            edges: new Map(),
            metadata: { projectName: 'Test', projectRoot: '/tmp', nodeCount: 0, edgeCount: 0, generatedAt: new Date().toISOString(), version: 1 },
          }),
        })),
        PulseGraphStorage: vi.fn().mockImplementation(() => ({
          initialize: vi.fn().mockResolvedValue(undefined),
          commit: vi.fn().mockResolvedValue(undefined),
        })),
      }));

      const result = await callTool('graph_analyze', { 
        includeFileNodes: true,
        includeSymbolNodes: false,
        maxNodes: 1000,
      }, testContext);
      
      // Should not be an invalid input error
      if (result.isError) {
        expect(result.content[0].text).not.toContain('INVALID_INPUT');
      }
    });
  });

  describe('graph_scan tool', () => {
    it('should require projectPath', async () => {
      const result = await callTool('graph_scan', { maxFiles: 100 }, testContext);
      
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('INVALID_INPUT');
    });

    it('should accept valid input', async () => {
      // Mock scanProject
      vi.doMock('@pulsegraph/core', () => ({
        scanProject: vi.fn().mockResolvedValue({
          events: [],
          relationships: [],
          symbols: [],
          todos: [],
          stats: { filesScanned: 10, relationshipsFound: 5, symbolsExtracted: 20, todosFound: 2, nodesCreated: 30, edgesCreated: 15 },
          warnings: [],
        }),
        PulseGraphStorage: vi.fn().mockImplementation(() => ({
          initialize: vi.fn().mockResolvedValue(undefined),
          commit: vi.fn().mockResolvedValue(undefined),
        })),
      }));

      const result = await callTool('graph_scan', { 
        projectPath: '/tmp/test-project',
        maxFiles: 100,
      }, testContext);
      
      if (result.isError) {
        expect(result.content[0].text).not.toContain('INVALID_INPUT');
      }
    });
  });

  describe('graph_reverse_engineer tool', () => {
    it('should require projectRoot', async () => {
      const result = await callTool('graph_reverse_engineer', { maxFiles: 100 }, testContext);
      
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('INVALID_INPUT');
    });
  });

  describe('graph_web_analyze tool', () => {
    it('should require valid URL', async () => {
      const result = await callTool('graph_web_analyze', { url: 'not-a-url' }, testContext);
      
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('INVALID_INPUT');
    });

    it('should accept valid URL', async () => {
      vi.doMock('@pulsegraph/core', () => ({
        GraphEngine: vi.fn().mockImplementation(() => ({
          analyzeWeb: vi.fn().mockResolvedValue({
            graph: { nodes: new Map(), edges: new Map(), metadata: { projectName: 'Web', projectRoot: '', nodeCount: 0, edgeCount: 0, generatedAt: new Date().toISOString(), version: 1 } },
            events: [],
            stats: { urlsAnalyzed: 1, dependenciesFound: 5, nodesCreated: 10, edgesCreated: 8, technologiesDetected: 3 },
            warnings: [],
          }),
        })),
        PulseGraphStorage: vi.fn().mockImplementation(() => ({
          initialize: vi.fn().mockResolvedValue(undefined),
          commit: vi.fn().mockResolvedValue(undefined),
        })),
      }));

      const result = await callTool('graph_web_analyze', { 
        url: 'https://example.com',
        maxDepth: 1,
        maxPages: 10,
      }, testContext);
      
      if (result.isError) {
        expect(result.content[0].text).not.toContain('INVALID_INPUT');
      }
    });
  });

  describe('graph_filter tool', () => {
    it('should accept valid filter input', async () => {
      vi.doMock('@pulsegraph/core', () => ({
        GraphEngine: vi.fn().mockImplementation(() => ({
          buildKnowledgeGraph: vi.fn().mockResolvedValue({
            nodes: new Map(),
            edges: new Map(),
            metadata: { projectName: 'Test', projectRoot: '/tmp', nodeCount: 0, edgeCount: 0, generatedAt: new Date().toISOString(), version: 1 },
          }),
        })),
        filterGraph: vi.fn().mockImplementation((graph, filter) => graph),
      }));

      const result = await callTool('graph_filter', { 
        nodeTypes: ['task', 'file'],
        statuses: ['in_progress'],
        searchQuery: 'test',
      }, testContext);
      
      if (result.isError) {
        expect(result.content[0].text).not.toContain('INVALID_INPUT');
      }
    });
  });
});