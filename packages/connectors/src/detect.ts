import { promises as fs } from 'node:fs';
import { PulseGraphError } from '@pulsegraph/core';
import { fileExists, readTextIfExists } from '@pulsegraph/core';
import { mergeRulesFile, RULES_BEGIN, RULES_END, renderRulesBlock } from './skill.js';
import {
  TOOL_DEFINITIONS,
  getToolDefinition,
  makePathContext,
  type ToolDefinition,
  type ToolId,
} from './tools.js';

export type DetectionStatus = 'connected' | 'detected' | 'not_found';

export interface DetectedConfig {
  path: string;
  label: string;
  scope: 'project' | 'global';
  exists: boolean;
  hasPulseGraphEntry: boolean;
}

export interface DetectedTool {
  id: ToolId;
  name: string;
  tagline: string;
  status: DetectionStatus;
  configs: DetectedConfig[];
  recommendedConfigPath: string;
  skillPath: string;
  skillExists: boolean;
  rulesPath: string;
  rulesInjected: boolean;
  docsUrl: string;
}

function readEntry(configText: string | null, tool: ToolDefinition): unknown {
  if (!configText) return undefined;
  try {
    const parsed = JSON.parse(configText) as Record<string, unknown>;
    const key = tool.configFormat === 'opencode' ? 'mcp' : 'mcpServers';
    const container = parsed[key];
    if (!container || typeof container !== 'object') return undefined;
    return (container as Record<string, unknown>).pulsegraph;
  } catch {
    return undefined;
  }
}

export interface DetectOptions {
  projectPath: string;
  homeDir?: string;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
}

export async function detectTools(options: DetectOptions): Promise<DetectedTool[]> {
  const ctx = makePathContext(options);
  const results: DetectedTool[] = [];

  for (const tool of TOOL_DEFINITIONS) {
    const candidates = tool.configCandidates(ctx);
    const configs: DetectedConfig[] = [];
    let anyInstalled = false;

    for (const candidate of candidates) {
      const exists = await fileExists(candidate.path);
      const text = exists ? await readTextIfExists(candidate.path) : null;
      const entry = readEntry(text, tool);
      configs.push({
        path: candidate.path,
        label: candidate.label,
        scope: candidate.scope,
        exists,
        hasPulseGraphEntry: entry !== undefined,
      });
      if (exists) anyInstalled = true;
    }

    for (const dir of tool.detectionDirs(ctx)) {
      if (await fileExists(dir)) {
        anyInstalled = true;
        break;
      }
    }

    const skillPath = tool.skillPath(ctx);
    const skillExists = await fileExists(skillPath);
    const rulesPath = tool.rulesPath(ctx);
    const rulesText = await readTextIfExists(rulesPath);
    const rulesInjected = Boolean(
      rulesText && rulesText.includes(RULES_BEGIN) && rulesText.includes(RULES_END)
    );

    const connected = configs.some((config) => config.hasPulseGraphEntry);

    results.push({
      id: tool.id,
      name: tool.name,
      tagline: tool.tagline,
      status: connected ? 'connected' : anyInstalled ? 'detected' : 'not_found',
      configs,
      recommendedConfigPath:
        configs.find((config) => config.exists)?.path ??
        candidates.find((candidate) => candidate.createIfMissing)?.path ??
        candidates[0]!.path,
      skillPath,
      skillExists,
      rulesPath,
      rulesInjected,
      docsUrl: tool.docsUrl,
    });
  }

  return results;
}

export interface RulesPreview {
  rulesPath: string;
  before: string | null;
  after: string;
  action: 'create' | 'update' | 'unchanged';
}

export async function previewRulesInjection(projectPath: string, toolId: ToolId): Promise<RulesPreview> {
  const ctx = makePathContext({ projectPath });
  const tool = getToolDefinition(toolId);
  const rulesPath = tool.rulesPath(ctx);
  const before = await readTextIfExists(rulesPath);
  const merged = mergeRulesFile(before, renderRulesBlock());
  return { rulesPath, before, after: merged.after, action: merged.action };
}

export async function ensureProjectDir(projectPath: string): Promise<void> {
  const stat = await fs.stat(projectPath).catch(() => null);
  if (!stat || !stat.isDirectory()) {
    throw new PulseGraphError('NOT_FOUND', `Project directory not found: ${projectPath}`);
  }
}
