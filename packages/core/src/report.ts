import { promises as fs } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PulseGraphError } from './errors.js';
import { ReportDataSchema, type GraphState, type ReportData } from './schemas.js';
import { PULSEGRAPH_DIR, REPORT_FILE } from './storage.js';
import { atomicWriteFile, fileExists, isoNow } from './util.js';

export const APP_VERSION = '1.0.0';
export const DATA_MARKER = '<!--PULSEGRAPH_DATA-->';

/**
 * Standalone HTML compiler.
 *
 * The Vite build (`packages/ui`) is already a single self-contained file, so
 * producing a Playwright-style portable report is a data injection: the same
 * React app boots either from `window.__PULSEGRAPH_DATA__` (offline report) or
 * from the live SSE endpoint.
 */

const moduleDir = dirname(fileURLToPath(import.meta.url));

export function uiTemplateCandidates(): string[] {
  const candidates = [
    join(moduleDir, '..', '..', 'ui', 'dist', 'index.html'),
    join(moduleDir, '..', '..', '..', 'ui', 'dist', 'index.html'),
    join(process.cwd(), 'packages', 'ui', 'dist', 'index.html'),
    join(process.cwd(), 'ui', 'dist', 'index.html'),
  ];
  return Array.from(new Set(candidates.map((candidate) => resolve(candidate))));
}

export async function resolveUiTemplatePath(explicit?: string): Promise<string> {
  if (explicit) {
    if (await fileExists(explicit)) return resolve(explicit);
    throw new PulseGraphError('UI_TEMPLATE_MISSING', `UI template not found at ${resolve(explicit)}`);
  }

  const fromEnv = process.env.PULSEGRAPH_UI_TEMPLATE;
  if (fromEnv) {
    if (await fileExists(fromEnv)) return resolve(fromEnv);
    throw new PulseGraphError(
      'UI_TEMPLATE_MISSING',
      `PULSEGRAPH_UI_TEMPLATE points at ${fromEnv}, which does not exist.`
    );
  }

  for (const candidate of uiTemplateCandidates()) {
    if (await fileExists(candidate)) return candidate;
  }

  throw new PulseGraphError(
    'UI_TEMPLATE_MISSING',
    [
      'Could not find the built dashboard bundle (packages/ui/dist/index.html).',
      'Run `npm run build` (or `npm run build:ui`) once, then retry.',
      'Checked:',
      ...uiTemplateCandidates().map((candidate) => `  - ${candidate}`),
    ].join('\n')
  );
}

/** Escapes a JSON payload so it is safe to inline inside a <script> tag. */
export function serializeForInlineScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function buildReportData(
  graph: GraphState,
  options: { mode?: 'static' | 'live'; appVersion?: string; generatedAt?: string } = {}
): ReportData {
  return ReportDataSchema.parse({
    project: graph.project,
    nodes: graph.nodes,
    edges: graph.edges,
    generatedAt: options.generatedAt ?? isoNow(),
    dataVersion: graph.version,
    appVersion: options.appVersion ?? APP_VERSION,
    mode: options.mode ?? 'static',
  });
}

export function buildStandaloneReport(template: string, data: ReportData): string {
  const payload = serializeForInlineScript(data);
  const script = `<script>window.__PULSEGRAPH_DATA__ = ${payload};</script>`;

  if (template.includes(DATA_MARKER)) {
    return template.split(DATA_MARKER).join(script);
  }

  const headClose = template.lastIndexOf('</head>');
  if (headClose !== -1) {
    return `${template.slice(0, headClose)}${script}\n${template.slice(headClose)}`;
  }

  const bodyOpen = template.indexOf('<body');
  if (bodyOpen !== -1) {
    return `${template.slice(0, bodyOpen)}${script}\n${template.slice(bodyOpen)}`;
  }

  return `${script}\n${template}`;
}

export interface WriteReportOptions {
  projectRoot: string;
  graph: GraphState;
  templatePath?: string;
  appVersion?: string;
  outputPath?: string;
  mode?: 'static' | 'live';
}

/** Writes `<project>/.pulsegraph/report.html` and returns its path. */
export async function writeReport(options: WriteReportOptions): Promise<string> {
  const templatePath = await resolveUiTemplatePath(options.templatePath);
  const template = await fs.readFile(templatePath, 'utf8');
  const data = buildReportData(options.graph, {
    mode: options.mode ?? 'static',
    ...(options.appVersion ? { appVersion: options.appVersion } : {}),
  });
  const html = buildStandaloneReport(template, data);
  const outputPath = options.outputPath ?? join(options.projectRoot, PULSEGRAPH_DIR, REPORT_FILE);
  await atomicWriteFile(outputPath, html);
  return outputPath;
}

/**
 * Report hook for the storage engine: regenerates `report.html` on a debounce
 * timer instead of after every single task write. A missing UI bundle
 * downgrades to a one-time warning instead of breaking every task write.
 */
export function createReportHook(options: {
  projectRoot: string;
  templatePath?: string;
  onError?: (error: unknown) => void;
}): (graph: GraphState) => Promise<void> {
  let templatePath: string | null = null;
  let warned = false;
  let timer: NodeJS.Timeout | null = null;
  let pendingGraph: GraphState | null = null;

  const flush = async () => {
    timer = null;
    const graph = pendingGraph;
    pendingGraph = null;
    if (!graph) return;
    try {
      if (!templatePath) {
        templatePath = await resolveUiTemplatePath(options.templatePath);
      }
      await writeReport({
        projectRoot: options.projectRoot,
        graph,
        templatePath,
        mode: 'static',
      });
    } catch (error) {
      if (!warned) {
        warned = true;
        const message =
          error instanceof Error ? error.message : `Unknown report error: ${String(error)}`;
        options.onError?.(error);
        process.stderr.write(
          `[pulsegraph] report.html was not regenerated: ${message}\n`
        );
      }
    }
  };

  return async (graph: GraphState): Promise<void> => {
    pendingGraph = graph;
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 500);
    // Resolve immediately; report generation happens on the debounce timer.
  };
}
