import { promises as fs } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { PulseGraphError } from '@pulsegraph/core';
import { atomicWriteFile, ensureDir, fileExists, readTextIfExists, timestampSuffix } from '@pulsegraph/core';
import {
  buildMcpEntry,
  getToolDefinition,
  makePathContext,
  resolveMcpLauncher,
  type ConfigCandidate,
  type ToolDefinition,
  type ToolId,
} from './tools.js';
import { mergeRulesFile, renderRulesBlock, renderSkillMarkdown } from './skill.js';

export type ChangeAction = 'create' | 'update' | 'unchanged';
export type ChangeKind = 'mcp-config' | 'skill' | 'rules';

export interface FileChange {
  path: string;
  kind: ChangeKind;
  action: ChangeAction;
  before: string | null;
  after: string;
  note: string;
}

export interface ConnectorPlan {
  toolId: ToolId;
  toolName: string;
  projectPath: string;
  configPath: string;
  configLabel: string;
  changes: FileChange[];
  warnings: string[];
  /** False when an existing file cannot be parsed and must not be touched. */
  safe: boolean;
  launcherDisplay: string;
}

export interface PlanConnectorInput {
  toolId: ToolId;
  projectPath: string;
  homeDir?: string;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  /** Prefer a specific config file (e.g. the global one). */
  configPathOverride?: string;
  rulesPathOverride?: string;
  skillPathOverride?: string;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'undefined';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  return `{${entries.map(([key, val]) => `${JSON.stringify(key)}:${stableStringify(val)}`).join(',')}}`;
}

function mcpContainerKey(tool: ToolDefinition): 'mcpServers' | 'mcp' {
  return tool.configFormat === 'opencode' ? 'mcp' : 'mcpServers';
}

interface ConfigMerge {
  after: string;
  action: ChangeAction;
  note: string;
}

function mergeMcpConfig(
  tool: ToolDefinition,
  existing: string | null,
  entry: Record<string, unknown>
): ConfigMerge {
  let parsed: Record<string, unknown> = {};

  if (existing !== null && existing.trim().length > 0) {
    try {
      const value = JSON.parse(existing) as unknown;
      if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error('root value is not a JSON object');
      }
      parsed = value as Record<string, unknown>;
    } catch (error) {
      throw new PulseGraphError(
        'INVALID_JSON',
        `Existing config is not valid JSON (${error instanceof Error ? error.message : String(error)}). PulseGraph will not rewrite it — fix or remove the file, then retry.`
      );
    }
  }

  const key = mcpContainerKey(tool);
  const container =
    parsed[key] !== undefined && parsed[key] !== null && typeof parsed[key] === 'object'
      ? (parsed[key] as Record<string, unknown>)
      : {};

  const alreadyPresent = stableStringify(container.pulsegraph) === stableStringify(entry);
  if (alreadyPresent) {
    return { after: existing ?? `${JSON.stringify(parsed, null, 2)}\n`, action: 'unchanged', note: 'pulsegraph entry already present' };
  }

  const next = { ...parsed, [key]: { ...container, pulsegraph: entry } };
  const after = `${JSON.stringify(next, null, 2)}\n`;
  const wasMissing = existing === null || existing.trim().length === 0;
  return {
    after,
    action: wasMissing ? 'create' : 'update',
    note: wasMissing
      ? `create ${key}.pulsegraph`
      : `${container.pulsegraph === undefined ? 'add' : 'refresh'} ${key}.pulsegraph`,
  };
}

function selectConfigCandidate(
  tool: ToolDefinition,
  candidates: ConfigCandidate[],
  override?: string,
  exists?: (path: string) => boolean
): ConfigCandidate {
  if (override) {
    const match = candidates.find((candidate) => resolve(candidate.path) === resolve(override));
    return (
      match ?? {
        path: resolve(override),
        label: 'Custom path',
        scope: 'project',
        createIfMissing: true,
      }
    );
  }
  const firstExisting = candidates.find((candidate) => exists?.(candidate.path));
  if (firstExisting) return firstExisting;
  return candidates.find((candidate) => candidate.createIfMissing) ?? candidates[0]!;
}

/** Builds a dry-run plan. Nothing is written here. */
export async function planConnector(input: PlanConnectorInput): Promise<ConnectorPlan> {
  const tool = getToolDefinition(input.toolId);
  const ctx = makePathContext({
    projectPath: input.projectPath,
    ...(input.homeDir ? { homeDir: input.homeDir } : {}),
    ...(input.platform ? { platform: input.platform } : {}),
    ...(input.env ? { env: input.env } : {}),
  });

  const candidates = tool.configCandidates(ctx);
  const existenceCache = new Map<string, boolean>();
  for (const candidate of candidates) {
    existenceCache.set(candidate.path, await fileExists(candidate.path));
  }
  const candidate = selectConfigCandidate(tool, candidates, input.configPathOverride, (path) =>
    existenceCache.get(path) ?? false
  );

  const warnings: string[] = [];
  let safe = true;
  const changes: FileChange[] = [];

  const configBefore = await readTextIfExists(candidate.path);
  const launcher = resolveMcpLauncher(ctx.projectPath);
  const entry = buildMcpEntry(tool, launcher);

  try {
    const merged = mergeMcpConfig(tool, configBefore, entry);
    changes.push({
      path: candidate.path,
      kind: 'mcp-config',
      action: merged.action,
      before: configBefore,
      after: merged.after,
      note: `${candidate.label}: ${merged.note}`,
    });
  } catch (error) {
    safe = false;
    warnings.push(error instanceof Error ? error.message : String(error));
    changes.push({
      path: candidate.path,
      kind: 'mcp-config',
      action: 'unchanged',
      before: configBefore,
      after: configBefore ?? '',
      note: 'skipped: existing file is not safe to modify',
    });
  }

  const skillPath = input.skillPathOverride ? resolve(input.skillPathOverride) : tool.skillPath(ctx);
  const skillBefore = await readTextIfExists(skillPath);
  const skillAfter = renderSkillMarkdown({
    projectPath: ctx.projectPath,
    projectName: ctx.projectPath.split(/[\\/]/).filter(Boolean).pop() ?? 'project',
    toolName: tool.name,
    launcherDisplay: launcher.display,
    mcpConfigPath: candidate.path,
  });
  changes.push({
    path: skillPath,
    kind: 'skill',
    action: skillBefore === null ? 'create' : skillBefore === skillAfter ? 'unchanged' : 'update',
    before: skillBefore,
    after: skillAfter,
    note: 'agent skill — enforces the tracked workflow',
  });

  const rulesPath = input.rulesPathOverride ? resolve(input.rulesPathOverride) : tool.rulesPath(ctx);
  const rulesBefore = await readTextIfExists(rulesPath);
  const rulesMerged = mergeRulesFile(rulesBefore, renderRulesBlock());
  changes.push({
    path: rulesPath,
    kind: 'rules',
    action: rulesMerged.action,
    before: rulesBefore,
    after: rulesMerged.after,
    note: 'concise rules block appended between pulsegraph markers',
  });

  if (candidate.scope === 'global') {
    warnings.push(
      `This will modify a global config (${candidate.path}). A timestamped .pulsegraph-backup-* copy is created first.`
    );
  }

  return {
    toolId: tool.id,
    toolName: tool.name,
    projectPath: ctx.projectPath,
    configPath: candidate.path,
    configLabel: candidate.label,
    changes,
    warnings,
    safe,
    launcherDisplay: launcher.display,
  };
}

export interface ApplyOptions {
  /** Must be true: connectors are never modified without explicit approval. */
  approved: boolean;
  now?: Date;
}

export interface ApplyResult {
  toolId: ToolId;
  applied: Array<{ path: string; kind: ChangeKind; action: ChangeAction }>;
  skipped: Array<{ path: string; reason: string }>;
  backups: string[];
  plan: ConnectorPlan;
}

export async function applyConnectorPlan(
  plan: ConnectorPlan,
  options: ApplyOptions
): Promise<ApplyResult> {
  if (options.approved !== true) {
    throw new PulseGraphError(
      'CONNECTOR_UNSAFE',
      'Connector changes require explicit user approval (approved: true).'
    );
  }
  if (!plan.safe) {
    throw new PulseGraphError(
      'CONNECTOR_UNSAFE',
      `Refusing to apply: ${plan.warnings.join(' ')}`
    );
  }

  const suffix = timestampSuffix(options.now ?? new Date());
  const applied: ApplyResult['applied'] = [];
  const skipped: ApplyResult['skipped'] = [];
  const backups: string[] = [];

  for (const change of plan.changes) {
    if (change.action === 'unchanged') {
      skipped.push({ path: change.path, reason: 'already up to date' });
      continue;
    }

    const exists = await fileExists(change.path);
    if (exists) {
      const backupPath = `${change.path}.pulsegraph-backup-${suffix}`;
      await fs.copyFile(change.path, backupPath);
      backups.push(backupPath);
    }

    await ensureDir(dirname(change.path));
    await atomicWriteFile(change.path, change.after);
    applied.push({ path: change.path, kind: change.kind, action: change.action });
  }

  return { toolId: plan.toolId, applied, skipped, backups, plan };
}

/** Audit trail file kept next to the event log. */
export async function recordConnectorAudit(
  projectPath: string,
  result: ApplyResult
): Promise<string> {
  const auditDir = join(projectPath, '.pulsegraph');
  await ensureDir(auditDir);
  const auditPath = join(auditDir, 'connector-audit.jsonl');
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    toolId: result.toolId,
    configPath: result.plan.configPath,
    applied: result.applied,
    backups: result.backups,
  });
  await fs.appendFile(auditPath, `${line}\n`, 'utf8');
  return auditPath;
}
