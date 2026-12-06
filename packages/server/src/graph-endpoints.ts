/**
 * Graph API Endpoints for PulseGraph Server
 * 
 * HTTP routes for knowledge graph operations:
 * - GET /api/graph - Get current knowledge graph
 * - POST /api/graph/analyze - Trigger graph analysis
 * - POST /api/graph/scan - Trigger project scan
 * - POST /api/graph/reverse-engineer - Trigger reverse engineering
 * - POST /api/graph/web-analyze - Trigger web analysis
 * - GET /api/graph/events - Stream events (SSE)
 * - WS /api/graph/live - WebSocket for live updates
 */

import { createRequire } from 'node:module';
import { type Request, type Response, type NextFunction, Router } from 'express';
import { GraphEngine } from '@pulsegraph/core';
import { PulseGraphStorage } from '@pulsegraph/core';
import { z } from 'zod';

const router = Router();

// `ws` is an optional extra, loaded at runtime only when it is installed. The
// ESM bundle has no `require`, so borrow Node's. SSE is the supported live
// transport; a missing `ws` must stay silent instead of warning on every start.
const requireOptional = createRequire(import.meta.url);

// Validation schemas
const AnalyzeInputSchema = z.object({
  projectRoot: z.string().optional(),
  includeFileNodes: z.boolean().default(true),
  includeSymbolNodes: z.boolean().default(false),
  includeWebNodes: z.boolean().default(false),
  maxNodes: z.number().int().positive().default(5000),
  layout: z.enum(['force', 'hierarchical', 'circular', 'cluster']).default('cluster'),
});

const ScanInputSchema = z.object({
  projectPath: z.string(),
  maxFiles: z.number().int().positive().default(5000),
  maxDepth: z.number().int().positive().default(20),
  includeTests: z.boolean().default(true),
  includeConfig: z.boolean().default(true),
  includeDocs: z.boolean().default(true),
});

const ReverseEngineerInputSchema = z.object({
  projectRoot: z.string(),
  maxFiles: z.number().int().positive().default(5000),
  includeSymbolNodes: z.boolean().default(true),
});

const WebAnalyzeInputSchema = z.object({
  url: z.string().url(),
  maxDepth: z.number().int().min(0).max(5).default(2),
  maxPages: z.number().int().positive().default(50),
  followExternalLinks: z.boolean().default(false),
  respectRobotsTxt: z.boolean().default(true),
  rateLimitMs: z.number().int().positive().default(1000),
});

const FilterInputSchema = z.object({
  nodeTypes: z.array(z.string()).optional(),
  statuses: z.array(z.string()).optional(),
  categories: z.array(z.string()).optional(),
  searchQuery: z.string().optional(),
  maxNodes: z.number().int().positive().default(10000),
});

// SSE connection manager
const sseConnections = new Map<string, Response[]>();

function addSSEConnection(projectRoot: string, res: Response): void {
  if (!sseConnections.has(projectRoot)) {
    sseConnections.set(projectRoot, []);
  }
  sseConnections.get(projectRoot)!.push(res);
}

function removeSSEConnection(projectRoot: string, res: Response): void {
  const connections = sseConnections.get(projectRoot);
  if (connections) {
    const index = connections.indexOf(res);
    if (index !== -1) connections.splice(index, 1);
  }
}

function broadcastSSE(projectRoot: string, event: string, data: unknown): void {
  const connections = sseConnections.get(projectRoot);
  if (!connections) return;

  const message = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  
  for (const res of connections) {
    try {
      res.write(message);
    } catch {
      removeSSEConnection(projectRoot, res);
    }
  }
}

// WebSocket connection manager
let wss: any = null;
const wsConnections = new Map<string, Set<any>>();

function setupWebSocket(server: any): void {
  try {
    const WebSocket = requireOptional('ws');
    wss = new WebSocket.Server({ noServer: true });

    server.on('upgrade', (request: any, socket: any, head: any) => {
      const url = new URL(request.url, `http://${request.headers.host}`);
      if (url.pathname === '/api/graph/live') {
        wss.handleUpgrade(request, socket, head, (ws: any) => {
          wss.emit('connection', ws, request);
        });
      }
    });

    wss.on('connection', (ws: any, request: any) => {
      const url = new URL(request.url, `http://${request.headers.host}`);
      const projectRoot = url.searchParams.get('projectRoot') || process.cwd();
      
      if (!wsConnections.has(projectRoot)) {
        wsConnections.set(projectRoot, new Set());
      }
      wsConnections.get(projectRoot)!.add(ws);

      ws.on('close', () => {
        wsConnections.get(projectRoot)?.delete(ws);
      });

      ws.on('error', () => {
        wsConnections.get(projectRoot)?.delete(ws);
      });

      ws.send(JSON.stringify({ type: 'connected', projectRoot }));
    });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    if (code !== 'MODULE_NOT_FOUND') {
      console.warn('WebSocket server not available:', error instanceof Error ? error.message : String(error));
    }
  }
}

function broadcastWS(projectRoot: string, event: string, data: unknown): void {
  const connections = wsConnections.get(projectRoot);
  if (!connections) return;

  const message = JSON.stringify({ type: event, data });
  
  for (const ws of connections) {
    if (ws.readyState === 1) {
      try {
        ws.send(message);
      } catch {
        connections.delete(ws);
      }
    }
  }
}

/**
 * GET /api/graph
 * Returns the current knowledge graph for the project
 */
router.get('/graph', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const projectRoot = (req.query.projectRoot as string) || process.cwd();
    const includeFileNodes = req.query.includeFileNodes !== 'false';
    const includeSymbolNodes = req.query.includeSymbolNodes === 'true';
    const includeWebNodes = req.query.includeWebNodes === 'true';
    const maxNodes = parseInt(req.query.maxNodes as string) || 5000;
    const layout = (req.query.layout as 'force' | 'hierarchical' | 'circular' | 'cluster') || 'cluster';

    const engine = new GraphEngine(projectRoot);
    const graph = await engine.buildKnowledgeGraph({
      projectRoot,
      includeFileNodes,
      includeSymbolNodes,
      includeWebNodes,
      maxNodes,
      layout,
    });

    res.json({
      nodes: Array.from(graph.nodes.values()),
      edges: Array.from(graph.edges.values()),
      metadata: graph.metadata,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/graph/analyze
 * Triggers a full knowledge graph analysis
 */
router.post('/graph/analyze', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = AnalyzeInputSchema.parse(req.body);
    const projectRoot = parsed.projectRoot || process.cwd();

    const engine = new GraphEngine(projectRoot);
    const startTime = Date.now();
    const graph = await engine.buildKnowledgeGraph({
      includeFileNodes: parsed.includeFileNodes,
      includeSymbolNodes: parsed.includeSymbolNodes,
      includeWebNodes: parsed.includeWebNodes,
      maxNodes: parsed.maxNodes,
      layout: parsed.layout,
    });
    const durationMs = Date.now() - startTime;

    // Record analysis event in storage
    const storage = new PulseGraphStorage({ projectRoot });
    await storage.initialize();
    const now = new Date().toISOString();
    // Note: commit is private, we can't record events from here directly
    // The graph data is returned to the client

    // Broadcast to live connections
    broadcastSSE(projectRoot, 'graph_updated', { graph: graph.metadata });
    broadcastWS(projectRoot, 'graph_updated', { graph: graph.metadata });

    res.json({
      nodes: Array.from(graph.nodes.values()),
      edges: Array.from(graph.edges.values()),
      metadata: { ...graph.metadata, durationMs },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/graph/scan
 * Triggers a project scan for graph relationships
 */
router.post('/graph/scan', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = ScanInputSchema.parse(req.body);
    
    const { scanProject } = await import('@pulsegraph/core');
    const result = await scanProject({
      projectPath: parsed.projectPath,
      maxFiles: parsed.maxFiles,
      maxDepth: parsed.maxDepth,
      includeTests: parsed.includeTests,
      includeConfig: parsed.includeConfig,
      includeDocs: parsed.includeDocs,
    });

    // Record scan event
    const storage = new PulseGraphStorage({ projectRoot: parsed.projectPath });
    await storage.initialize();

    res.json({
      events: result.events,
      stats: result.stats,
      warnings: result.warnings,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/graph/reverse-engineer
 * Triggers reverse engineering of codebase
 */
router.post('/graph/reverse-engineer', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = ReverseEngineerInputSchema.parse(req.body);

    const engine = new GraphEngine(parsed.projectRoot);
    const result = await engine.reverseEngineer({
      projectRoot: parsed.projectRoot,
      maxNodes: parsed.maxFiles,
      includeSymbolNodes: parsed.includeSymbolNodes,
    });

    // Broadcast update
    broadcastSSE(parsed.projectRoot, 'graph_updated', { graph: result.graph.metadata });
    broadcastWS(parsed.projectRoot, 'graph_updated', { graph: result.graph.metadata });

    res.json({
      graph: {
        nodes: Array.from(result.graph.nodes.values()),
        edges: Array.from(result.graph.edges.values()),
        metadata: result.graph.metadata,
      },
      events: result.events,
      stats: result.stats,
      warnings: result.warnings,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/graph/web-analyze
 * Triggers web URL analysis
 */
router.post('/graph/web-analyze', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = WebAnalyzeInputSchema.parse(req.body);
    const projectRoot = process.cwd();

    const engine = new GraphEngine(projectRoot);
    const result = await engine.analyzeWeb(parsed.url, {
      projectRoot,
      maxNodes: parsed.maxPages,
      layout: 'cluster',
    });

    // Broadcast update
    broadcastSSE(projectRoot, 'graph_updated', { graph: result.graph.metadata });
    broadcastWS(projectRoot, 'graph_updated', { graph: result.graph.metadata });

    res.json({
      graph: {
        nodes: Array.from(result.graph.nodes.values()),
        edges: Array.from(result.graph.edges.values()),
        metadata: result.graph.metadata,
      },
      events: result.events,
      stats: result.stats,
      warnings: result.warnings,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/graph/filter
 * Filters the knowledge graph
 */
router.post('/graph/filter', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = FilterInputSchema.parse(req.body);
    const projectRoot = (req.query.projectRoot as string) || process.cwd();

    const { GraphEngine, filterGraph } = await import('@pulsegraph/core');
    const engine = new GraphEngine(projectRoot);
    const graph = await engine.buildKnowledgeGraph();
    const filtered = filterGraph(graph, {
      nodeTypes: parsed.nodeTypes as any,
      statuses: parsed.statuses as any,
      categories: parsed.categories as any,
      searchQuery: parsed.searchQuery,
      maxNodes: parsed.maxNodes,
    });

    res.json({
      nodes: Array.from(filtered.nodes.values()),
      edges: Array.from(filtered.edges.values()),
      metadata: filtered.metadata,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/graph/events
 * Server-Sent Events stream for graph updates
 */
router.get('/graph/events', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const projectRoot = (req.query.projectRoot as string) || process.cwd();

    // Set SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    // Send initial connection event
    res.write(`event: connected\ndata: ${JSON.stringify({ projectRoot })}\n\n`);

    // Add to connection pool
    addSSEConnection(projectRoot, res);

    // Heartbeat
    const heartbeat = setInterval(() => {
      res.write(`event: heartbeat\ndata: ${JSON.stringify({ timestamp: new Date().toISOString() })}\n\n`);
    }, 30000);

    // Cleanup on close
    req.on('close', () => {
      clearInterval(heartbeat);
      removeSSEConnection(projectRoot, res);
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/graph/export
 * Exports graph as JSON file
 */
router.get('/graph/export', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const projectRoot = (req.query.projectRoot as string) || process.cwd();
    const format = (req.query.format as string) || 'json';

    const engine = new GraphEngine(projectRoot);
    const graph = await engine.buildKnowledgeGraph();

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="graph-${Date.now()}.json"`);
      res.send(GraphEngine.graphToJSON(graph));
    } else if (format === 'graphml') {
      // GraphML export
      const graphml = generateGraphML(graph);
      res.setHeader('Content-Type', 'application/xml');
      res.setHeader('Content-Disposition', `attachment; filename="graph-${Date.now()}.graphml"`);
      res.send(graphml);
    } else {
      res.status(400).json({ error: 'Unsupported format. Use json or graphml.' });
    }
  } catch (error) {
    next(error);
  }
});

function generateGraphML(graph: any): string {
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<graphml xmlns="http://graphml.graphdrawing.org/xmlns">\n';
  xml += '  <key id="label" for="node" attr.name="label" attr.type="string"/>\n';
  xml += '  <key id="type" for="node" attr.name="type" attr.type="string"/>\n';
  xml += '  <key id="detail" for="node" attr.name="detail" attr.type="string"/>\n';
  xml += '  <key id="relation" for="edge" attr.name="relation" attr.type="string"/>\n';
  xml += '  <graph id="G" edgedefault="directed">\n';

  for (const node of graph.nodes.values()) {
    xml += `    <node id="${escapeXml(node.id)}">\n`;
    xml += `      <data key="label">${escapeXml(node.label)}</data>\n`;
    xml += `      <data key="type">${escapeXml(node.type)}</data>\n`;
    xml += `      <data key="detail">${escapeXml(node.detail)}</data>\n`;
    xml += '    </node>\n';
  }

  for (const edge of graph.edges.values()) {
    xml += `    <edge id="${escapeXml(edge.id)}" source="${escapeXml(edge.source)}" target="${escapeXml(edge.target)}">\n`;
    xml += `      <data key="relation">${escapeXml(edge.type)}</data>\n`;
    xml += '    </edge>\n';
  }

  xml += '  </graph>\n';
  xml += '</graphml>';
  return xml;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * GET /api/graph/stats
 * Returns graph statistics
 */
router.get('/graph/stats', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const projectRoot = (req.query.projectRoot as string) || process.cwd();

    const storage = new PulseGraphStorage({ projectRoot });
    await storage.initialize();
    const graphState = await storage.getGraph();

    // Count by type
    const nodeTypeCounts: Record<string, number> = {};
    const statusCounts: Record<string, number> = {};
    const categoryCounts: Record<string, number> = {};

    for (const node of graphState.nodes) {
      if ('categories' in node && node.categories) {
        for (const cat of node.categories) {
          categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
        }
      }
      if ('status' in node && node.status) {
        statusCounts[node.status] = (statusCounts[node.status] || 0) + 1;
      }
    }

    res.json({
      totalNodes: graphState.nodes.length,
      totalEdges: graphState.edges.length,
      version: graphState.version,
      updatedAt: graphState.updatedAt,
      project: graphState.project,
      nodeTypeCounts,
      statusCounts,
      categoryCounts,
    });
  } catch (error) {
    next(error);
  }
});

export { router as graphRouter, setupWebSocket, broadcastSSE, broadcastWS, AnalyzeInputSchema };