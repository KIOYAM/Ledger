import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import { promises as fs, watchFile, unwatchFile } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  PulseGraphError,
  PulseGraphStorage,
  buildBaselineFromDigest,
  createReportHook,
  errorMessage,
  isPulseGraphError,
  readRegistry,
  registerProject,
  resolveUiTemplatePath,
  scanExistingProject,
  writeReport,
  GraphEngine,
  type GraphState,
  type StoredPassphrase,
} from '@pulsegraph/core';
import {
  applyConnectorPlan,
  detectTools,
  discoverSkills,
  injectPulseGraphSkill,
  planConnector,
  recordConnectorAudit,
  type DetectedTool,
} from '@pulsegraph/connectors';
import { EventHub, HttpError, assertLocalRequest, openBrowser, readJsonBody, sendJson, serveFile } from './http.js';
import { AuthGate, renderLoginPage } from './auth-gate.js';
import { buildWorkspace, searchWorkspace } from './workspace.js';
import { setupWebSocket, AnalyzeInputSchema } from './graph-endpoints.js';

export interface ServerOptions {
  projectRoot: string;
  port?: number;
  host?: string;
  templatePath?: string;
  /** Open the dashboard in the default browser once listening. */
  open?: boolean;
  homeDir?: string;
  platform?: NodeJS.Platform;
  /** scrypt record from `pulsegraph passphrase set`; when present the dashboard requires unlocking. */
  credential?: StoredPassphrase | null;
}

export interface RunningServer {
  url: string;
  port: number;
  host: string;
  projectRoot: string;
  close: () => Promise<void>;
  setProject: (root: string) => Promise<void>;
  state: () => Promise<GraphState>;
}

interface ServerState {
  projectRoot: string;
  storage: PulseGraphStorage;
  templatePath: string;
  hub: EventHub;
}

const LOOPBACK = '127.0.0.1';

export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const templatePath = await resolveUiTemplatePath(options.templatePath);
  const hub = new EventHub();
  const gate = new AuthGate(options.credential ?? null);

  let state: ServerState = {
    projectRoot: resolve(options.projectRoot),
    storage: await createStorageFor(resolve(options.projectRoot), templatePath),
    templatePath,
    hub,
  };

  await state.storage.attachProject({});
  await registerProject({
    name: state.storage.getProjectRoot().split(/[\\/]/).filter(Boolean).pop() ?? 'project',
    rootPath: state.storage.getProjectRoot(),
    bootstrapped: (await state.storage.getGraph()).project.bootstrapped,
  });

  watchProject(state, () => broadcastState(state));

  const httpServer: Server = createServer((req, res) => {
    // Handle graph API routes first
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? `${host}:${port}`}`);
    const path = url.pathname;
    const method = req.method ?? 'GET';

    if (path.startsWith('/api/graph')) {
      void handleGraphRequest(req, res, path, method).catch((error: unknown) => {
        if (res.headersSent) {
          res.end();
          return;
        }
        if (error instanceof HttpError) {
          sendJson(res, error.status, { error: error.code, message: error.message });
          return;
        }
        if (isPulseGraphError(error)) {
          sendJson(res, statusForCode(error.code), { error: error.code, message: error.message });
          return;
        }
        sendJson(res, 500, { error: 'INTERNAL_ERROR', message: errorMessage(error) });
      });
      return;
    }

    void handleRequest(req, res).catch((error: unknown) => {
      if (res.headersSent) {
        res.end();
        return;
      }
      if (error instanceof HttpError) {
        sendJson(res, error.status, { error: error.code, message: error.message });
        return;
      }
      if (isPulseGraphError(error)) {
        sendJson(res, statusForCode(error.code), { error: error.code, message: error.message });
        return;
      }
      sendJson(res, 500, { error: 'INTERNAL_ERROR', message: errorMessage(error) });
    });
  });

  const requestedPort = options.port ?? 4321;
  const host = options.host ?? LOOPBACK;

  const port = await listen(httpServer, requestedPort, host);
  setupWebSocket(httpServer);
  const url = `http://${host}:${port}`;
  if (options.open !== false) openBrowser(url);

  async function handleGraphRequest(req: IncomingMessage, res: ServerResponse, path: string, method: string): Promise<void> {
  // Simple routing for graph endpoints
  if (path === '/api/graph' && method === 'GET') {
    // Handled by the main handleRequest - we'll need to extract logic
    // For now, delegate to the storage
    const projectRoot = new URL(req.url ?? '/', `http://${req.headers.host}`).searchParams.get('projectRoot') || process.cwd();
    const storage = new PulseGraphStorage({ projectRoot });
    await storage.initialize();
    const graph = await storage.getGraph();
    sendJson(res, 200, {
      nodes: graph.nodes,
      edges: graph.edges,
      metadata: { project: graph.project, version: graph.version, updatedAt: graph.updatedAt },
    });
    return;
  }

  if (path === '/api/graph/analyze' && method === 'POST') {
    const body = await readJsonBody(req);
    const parsed = AnalyzeInputSchema.parse(body);
    const projectRoot = parsed.projectRoot || process.cwd();
    const engine = new GraphEngine(projectRoot);
    const graph = await engine.buildKnowledgeGraph({
      includeFileNodes: parsed.includeFileNodes,
      includeSymbolNodes: parsed.includeSymbolNodes,
      includeWebNodes: parsed.includeWebNodes,
      maxNodes: parsed.maxNodes,
      layout: parsed.layout,
    });
    sendJson(res, 200, {
      nodes: Array.from(graph.nodes.values()),
      edges: Array.from(graph.edges.values()),
      metadata: graph.metadata,
    });
    return;
  }

  if (path === '/api/graph/events' && method === 'GET') {
    const projectRoot = new URL(req.url ?? '/', `http://${req.headers.host}`).searchParams.get('projectRoot') || process.cwd();
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    res.write(`event: connected\ndata: ${JSON.stringify({ projectRoot })}\n\n`);
    const interval = setInterval(() => {
      res.write(`event: heartbeat\ndata: ${JSON.stringify({ timestamp: new Date().toISOString() })}\n\n`);
    }, 30000);
    req.on('close', () => clearInterval(interval));
    return;
  }

  // Fall through to main handler for other routes
  await handleRequest(req, res);
}

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? `${host}:${port}`}`);
    const path = url.pathname;
    const method = req.method ?? 'GET';

    if (path === '/api/health') {
      if (!gate.isAuthenticated(req)) {
        sendJson(res, 200, { ok: true, locked: true });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        project: state.storage.getProjectRoot(),
        clients: state.hub.size,
        locked: gate.enabled,
      });
      return;
    }

    if (gate.enabled) {
      if (path === '/api/unlock' && method === 'POST') {
        assertLocalRequest(req);
        const body = await readJsonBody(req);
        const passphrase = typeof body.passphrase === 'string' ? body.passphrase : '';
        const { token } = gate.unlock(passphrase);
        gate.attachCookie(res, token);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (!gate.isAuthenticated(req)) {
        if ((path === '/' || path === '/index.html') && (method === 'GET' || method === 'HEAD')) {
          const projectName =
            state.storage.getProjectRoot().split(/[\\/]/).filter(Boolean).pop() ?? 'project';
          const html = renderLoginPage({ projectName });
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'Content-Security-Policy':
              "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; base-uri 'none'",
            'X-Frame-Options': 'DENY',
            'Referrer-Policy': 'no-referrer',
            'Content-Length': Buffer.byteLength(html),
          });
          res.end(method === 'HEAD' ? undefined : html);
          return;
        }
        throw new HttpError(
          401,
          'LOCKED',
          'This dashboard is locked. Open the dashboard page and enter the passphrase.'
        );
      }

      if (path === '/api/lock' && method === 'POST') {
        assertLocalRequest(req);
        gate.revoke(req);
        gate.clearCookie(res);
        sendJson(res, 200, { ok: true });
        return;
      }
    }

    if (path === '/api/state' && method === 'GET') {
      sendJson(res, 200, await buildStatePayload(state));
      return;
    }

    if (path === '/api/events' && method === 'GET') {
      state.hub.add(req, res);
      await broadcastState(state);
      return;
    }

    if (path === '/api/projects' && method === 'GET') {
      const registry = await readRegistry();
      sendJson(res, 200, {
        active: state.storage.getProjectRoot(),
        projects: registry.projects,
      });
      return;
    }

    if (path === '/api/workspace' && method === 'GET') {
      sendJson(res, 200, await buildWorkspace(state.storage.getProjectRoot()));
      return;
    }

    if (path === '/api/workspace/search' && method === 'GET') {
      const query = url.searchParams.get('q') ?? '';
      sendJson(res, 200, {
        query,
        results: await searchWorkspace(state.storage.getProjectRoot(), query),
      });
      return;
    }

    if (path === '/api/attach' && method === 'POST') {
      assertLocalRequest(req);
      const body = await readJsonBody(req);
      const target = typeof body.path === 'string' ? body.path.trim() : '';
      if (!target) throw new HttpError(400, 'INVALID_INPUT', 'Body must include a project `path`.');
      await switchProject(resolve(target));
      sendJson(res, 200, await buildStatePayload(state));
      return;
    }

    if (path === '/api/digest' && method === 'GET') {
      const maxCommits = Number(url.searchParams.get('maxCommits') ?? 80);
      const digest = await scanExistingProject({
        projectPath: state.storage.getProjectRoot(),
        maxCommits: Number.isFinite(maxCommits) ? Math.min(Math.max(maxCommits, 1), 500) : 80,
      });
      sendJson(res, 200, digest);
      return;
    }

    if (path === '/api/bootstrap' && method === 'POST') {
      assertLocalRequest(req);
      const body = await readJsonBody(req);
      const graph = await state.storage.getGraph();
      const force = body.force === true;
      if (graph.project.bootstrapped && !force) {
        throw new HttpError(
          409,
          'ALREADY_BOOTSTRAPPED',
          `This project already has a baseline (${graph.nodes.length} nodes). Send force: true to rebuild it from git history.`
        );
      }

      const maxCommits = typeof body.maxCommits === 'number' ? body.maxCommits : 80;
      const digest = await scanExistingProject({
        projectPath: state.storage.getProjectRoot(),
        maxCommits: Math.min(Math.max(maxCommits, 1), 500),
        onWarning: (message) => process.stderr.write(`[pulsegraph] scan: ${message}\n`),
      });
      const baseline = buildBaselineFromDigest(digest, {
        projectRoot: state.storage.getProjectRoot(),
      });
      const result = await state.storage.seedBaselineGraph({
        scopeSummary: baseline.project.scopeSummary,
        techStack: baseline.project.techStack,
        historicalNodes: baseline.historicalNodes,
        initialPendingNodes: baseline.initialPendingNodes,
        edges: baseline.edges,
        force,
      });
      await registerProject({
        name: digest.projectName,
        rootPath: state.storage.getProjectRoot(),
        bootstrapped: true,
      });
      await broadcastState(state);
      sendJson(res, 200, {
        ...result,
        digest: {
          projectName: digest.projectName,
          commitsScanned: digest.commitsScanned,
          fileCount: digest.fileCount,
          techStack: digest.techStack,
          todoComments: digest.todoComments.length,
          warnings: digest.warnings,
        },
      });
      return;
    }

    if (path === '/api/connectors' && method === 'GET') {
      const tools: DetectedTool[] = await detectTools({
        projectPath: state.storage.getProjectRoot(),
        ...(options.homeDir ? { homeDir: options.homeDir } : {}),
        ...(options.platform ? { platform: options.platform } : {}),
      });
      sendJson(res, 200, { tools });
      return;
    }

    if (path === '/api/skills' && method === 'GET') {
      sendJson(
        res,
        200,
        await discoverSkills({
          projectPath: state.storage.getProjectRoot(),
          homeDir: options.homeDir,
          platform: options.platform,
        })
      );
      return;
    }

    if (path === '/api/skills/inject' && method === 'POST') {
      assertLocalRequest(req);
      const body = await readJsonBody(req);
      const scope = body.scope === 'global' ? 'global' : 'project';
      if (body.approved !== true) {
        throw new HttpError(
          400,
          'APPROVAL_REQUIRED',
          'Skill injection writes files, so it needs approved: true from an explicit user action.'
        );
      }
      const toolIds = Array.isArray(body.toolIds)
        ? (body.toolIds.filter((id): id is DetectedTool['id'] => typeof id === 'string') as DetectedTool['id'][])
        : undefined;
      sendJson(
        res,
        200,
        await injectPulseGraphSkill({
          projectPath: state.storage.getProjectRoot(),
          scope,
          approved: true,
          homeDir: options.homeDir,
          platform: options.platform,
          ...(toolIds ? { toolIds } : {}),
        })
      );
      return;
    }

    if (path === '/api/connectors/preview' && method === 'POST') {
      assertLocalRequest(req);
      const body = await readJsonBody(req);
      const toolId = String(body.toolId ?? '');
      const plan = await buildPlan(toolId, body);
      sendJson(res, 200, plan);
      return;
    }

    if (path === '/api/connectors/apply' && method === 'POST') {
      assertLocalRequest(req);
      const body = await readJsonBody(req);
      const toolId = String(body.toolId ?? '');
      const plan = await buildPlan(toolId, body);
      const result = await applyConnectorPlan(plan, { approved: body.approved === true });
      const auditPath = await recordConnectorAudit(state.storage.getProjectRoot(), result);
      sendJson(res, 200, { ...result, auditPath });
      return;
    }

    if (path === '/api/report' && method === 'GET') {
      const graph = await state.storage.getGraph();
      const reportPath = await writeReport({
        projectRoot: state.storage.getProjectRoot(),
        graph,
        templatePath: state.templatePath,
      });
      const served = await serveFile(req, res, dirname(reportPath), '/report.html', {
        download: 'pulsegraph-report.html',
      });
      if (!served) throw new HttpError(404, 'NOT_FOUND', 'report.html could not be served.');
      return;
    }

    if (path === '/api/report/regenerate' && method === 'POST') {
      assertLocalRequest(req);
      const graph = await state.storage.getGraph();
      const reportPath = await writeReport({
        projectRoot: state.storage.getProjectRoot(),
        graph,
        templatePath: state.templatePath,
      });
      sendJson(res, 200, { ok: true, path: reportPath });
      return;
    }

    if (path === '/' && method === 'GET') {
      const served = await serveFile(req, res, dirname(state.templatePath), '/index.html');
      if (served) return;
      throw new HttpError(404, 'NOT_FOUND', 'Dashboard bundle not found.');
    }

    if (method === 'GET' || method === 'HEAD') {
      const served = await serveFile(req, res, dirname(state.templatePath), path);
      if (served) return;
    }

    throw new HttpError(404, 'NOT_FOUND', `No route for ${method} ${path}`);
  }

  async function buildPlan(toolId: string, body: Record<string, unknown>) {
    const allowed = ['claude-code', 'opencode', 'antigravity', 'freebuff'];
    if (!allowed.includes(toolId)) {
      throw new HttpError(400, 'INVALID_TOOL', `toolId must be one of ${allowed.join(', ')}`);
    }
    return planConnector({
      toolId: toolId as 'claude-code' | 'opencode' | 'antigravity' | 'freebuff',
      projectPath: state.storage.getProjectRoot(),
      ...(typeof body.configPath === 'string' && body.configPath.trim()
        ? { configPathOverride: body.configPath.trim() }
        : {}),
      ...(typeof body.rulesPath === 'string' && body.rulesPath.trim()
        ? { rulesPathOverride: body.rulesPath.trim() }
        : {}),
      ...(typeof body.skillPath === 'string' && body.skillPath.trim()
        ? { skillPathOverride: body.skillPath.trim() }
        : {}),
      ...(options.homeDir ? { homeDir: options.homeDir } : {}),
      ...(options.platform ? { platform: options.platform } : {}),
    });
  }

  async function switchProject(root: string): Promise<void> {
    const stat = await fs.stat(root).catch(() => null);
    if (!stat || !stat.isDirectory()) {
      throw new HttpError(404, 'NOT_FOUND', `Project folder does not exist: ${root}`);
    }
    unwatchFile(state.storage.eventsPath);
    const storage = await createStorageFor(resolve(root), state.templatePath);
    storage.setWarningSink((message) => process.stderr.write(`[pulsegraph] ${message}\n`));
    state = { projectRoot: resolve(root), storage, templatePath: state.templatePath, hub };
    await storage.attachProject({});
    const graph = await storage.getGraph();
    await registerProject({
      name: root.split(/[\\/]/).filter(Boolean).pop() ?? 'project',
      rootPath: root,
      bootstrapped: graph.project.bootstrapped,
    });
    watchProject(state, () => broadcastState(state));
    await broadcastState(state);
  }

  return {
    url,
    port,
    host,
    projectRoot: state.projectRoot,
    close: async () => {
      unwatchFile(state.storage.eventsPath);
      hub.close();
      await new Promise<void>((done) => httpServer.close(() => done()));
    },
    setProject: switchProject,
    state: async () => state.storage.getGraph(),
  };
}

function statusForCode(code: PulseGraphError['code']): number {
  switch (code) {
    case 'INVALID_INPUT':
      return 400;
    case 'NOT_FOUND':
      return 404;
    case 'ALREADY_BOOTSTRAPPED':
      return 409;
    case 'CONNECTOR_UNSAFE':
      return 422;
    case 'PROOF_REQUIRED':
      return 422;
    default:
      return 500;
  }
}

async function createStorageFor(projectRoot: string, templatePath: string): Promise<PulseGraphStorage> {
  const storage = new PulseGraphStorage({
    projectRoot,
    onGraphChanged: createReportHook({ projectRoot, templatePath }),
  });
  await storage.initialize();
  return storage;
}

async function buildStatePayload(state: ServerState) {
  const storage = state.storage;
  storage.clearCache();
  const graph = await storage.getGraph();
  const counts = {
    total: graph.nodes.length,
    pending: graph.nodes.filter((node) => node.status === 'pending').length,
    inProgress: graph.nodes.filter((node) => node.status === 'in_progress').length,
    awaitingProof: graph.nodes.filter((node) => node.status === 'awaiting_proof').length,
    completed: graph.nodes.filter((node) => node.status === 'completed').length,
  };
  return {
    mode: 'live' as const,
    project: graph.project,
    nodes: graph.nodes,
    edges: graph.edges,
    counts,
    version: graph.version,
    updatedAt: graph.updatedAt,
  };
}

async function broadcastState(state: ServerState): Promise<void> {
  if (state.hub.size === 0) return;
  try {
    state.hub.broadcast('graph', await buildStatePayload(state));
  } catch (error) {
    process.stderr.write(`[pulsegraph] SSE broadcast failed: ${errorMessage(error)}\n`);
  }
}

/**
 * Watches `events.jsonl` with polling so external writers (the MCP server in
 * another process) push live updates into the browser without a refresh.
 */
function watchProject(state: ServerState, onChange: () => void): void {
  let timer: NodeJS.Timeout | null = null;
  watchFile(state.storage.eventsPath, { interval: 400 }, () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      onChange();
    }, 120);
  });
}

async function listen(server: Server, port: number, host: string): Promise<number> {
  return new Promise((resolvePort, rejectPort) => {
    const onError = (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') {
        rejectPort(
          new PulseGraphError(
            'STATE_ERROR',
            `Port ${port} is already in use. Run \`pulsegraph ui --port ${port + 1}\` or stop the other process.`
          )
        );
        return;
      }
      rejectPort(error);
    };
    server.once('error', onError);
    server.listen(port, host, () => {
      server.removeListener('error', onError);
      const address = server.address();
      resolvePort(typeof address === 'object' && address ? address.port : port);
    });
  });
}
