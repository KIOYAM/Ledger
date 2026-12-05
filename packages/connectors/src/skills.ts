import { promises as fs } from 'node:fs';
import { join, resolve } from 'node:path';
import { PulseGraphError } from '@pulsegraph/core';
import { atomicWriteFile, ensureDir, fileExists, readTextIfExists } from '@pulsegraph/core';
import { renderSkillMarkdown } from './skill.js';
import { makePathContext, type PathContext, type ToolId } from './tools.js';

/**
 * Skill discovery and injection.
 *
 * "Finding" is a real scan of the skill folders each tool reads; "injecting"
 * writes the same rendered skill the connector plan would write, through the
 * same backup rule. Nothing is declared installed unless the file is on disk.
 */

const TOOL_LABEL: Record<ToolId, string> = {
  'claude-code': 'Claude Code',
  opencode: 'OpenCode',
  antigravity: 'Antigravity',
  freebuff: 'Freebuff',
};

export interface SkillRoot {
  path: string;
  scope: 'global' | 'project';
  tool: ToolId;
  label: string;
  exists: boolean;
}

export interface DiscoveredSkill {
  name: string;
  description: string;
  path: string;
  scope: 'global' | 'project';
  tool: ToolId;
  /** True when this file is PulseGraph's own injected skill. */
  injected: boolean;
}

export interface SkillDiscovery {
  roots: SkillRoot[];
  skills: DiscoveredSkill[];
  /** Tools whose PulseGraph skill exists at this scope. */
  injectedTools: Partial<Record<'global' | 'project', ToolId[]>>;
}

/** Skill folders each tool actually reads, per scope. */
export function skillRoots(ctx: PathContext): Array<{ dir: string; tool: ToolId; label: string; file?: string }> {
  return [
    {
      dir: join(ctx.projectPath, '.claude', 'skills'),
      tool: 'claude-code',
      label: 'Claude Code (project)',
    },
    { dir: join(ctx.homeDir, '.claude', 'skills'), tool: 'claude-code', label: 'Claude Code (global)' },
    {
      dir: join(ctx.projectPath, '.opencode', 'skills'),
      tool: 'opencode',
      label: 'OpenCode (project)',
    },
    {
      dir: join(ctx.env.XDG_CONFIG_HOME || join(ctx.homeDir, '.config'), 'opencode', 'skills'),
      tool: 'opencode',
      label: 'OpenCode (global)',
    },
    { dir: join(ctx.projectPath, '.agent', 'rules'), tool: 'antigravity', label: 'Antigravity (project)' },
    { dir: join(ctx.homeDir, '.agent', 'rules'), tool: 'antigravity', label: 'Antigravity (global)' },
    {
      dir: join(ctx.projectPath, '.freebuff', 'skills'),
      tool: 'freebuff',
      label: 'Freebuff (project)',
    },
    { dir: join(ctx.homeDir, '.freebuff', 'skills'), tool: 'freebuff', label: 'Freebuff (global)' },
  ];
}

/** Minimal frontmatter read: `name:` and `description:` at the top of SKILL.md. */
function parseFrontmatter(text: string): { name?: string; description?: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return {};
  const result: { name?: string; description?: string } = {};
  for (const line of match[1]!.split(/\r?\n/)) {
    const field = /^(name|description):\s*(.+)$/.exec(line.trim());
    if (field) result[field[1] as 'name' | 'description'] = field[2]!.replace(/^["']|["']$/g, '');
  }
  return result;
}

async function listSkillsIn(dir: string, tool: ToolId, scope: 'global' | 'project'): Promise<DiscoveredSkill[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => null);
  if (!entries) return [];

  const skills: DiscoveredSkill[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const file = join(dir, entry.name, 'SKILL.md');
    const text = await readTextIfExists(file);
    if (!text) continue;
    const meta = parseFrontmatter(text);
    skills.push({
      name: meta.name || entry.name,
      description: meta.description || '',
      path: file,
      scope,
      tool,
      injected: entry.name === 'pulsegraph' || text.includes('pulsegraph'),
    });
  }

  // Antigravity keeps a flat rules file rather than skill folders.
  const flat = join(dir, 'PULSEGRAPH_SKILL.md');
  if (await fileExists(flat)) {
    const text = (await readTextIfExists(flat)) ?? '';
    const meta = parseFrontmatter(text);
    skills.push({
      name: meta.name || 'pulsegraph',
      description: meta.description || '',
      path: flat,
      scope,
      tool,
      injected: true,
    });
  }

  return skills;
}

export async function discoverSkills(options: {
  projectPath: string;
  homeDir?: string;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
}): Promise<SkillDiscovery> {
  const ctx = makePathContext(options);
  const roots: SkillRoot[] = [];
  const skills: DiscoveredSkill[] = [];

  for (const root of skillRoots(ctx)) {
    const exists = await fileExists(root.dir);
    const scope = root.label.includes('(global)') ? 'global' : 'project';
    roots.push({ path: root.dir, scope, tool: root.tool, label: root.label, exists });
    if (exists) skills.push(...(await listSkillsIn(root.dir, root.tool, scope)));
  }

  const injectedTools: SkillDiscovery['injectedTools'] = {};
  for (const skill of skills) {
    if (!skill.injected) continue;
    const list = injectedTools[skill.scope] ?? [];
    if (!list.includes(skill.tool)) list.push(skill.tool);
    injectedTools[skill.scope] = list;
  }

  return { roots, skills, injectedTools };
}

export interface SkillInjectionResult {
  scope: 'global' | 'project';
  written: Array<{ path: string; action: 'create' | 'update' | 'unchanged'; tool: ToolId }>;
  backups: string[];
  skipped: Array<{ tool: ToolId; reason: string }>;
}

function timestampSuffix(now: Date): string {
  return now.toISOString().replace(/[:.]/g, '-');
}

/**
 * Writes the PulseGraph skill into every tool's folder for one scope.
 *
 * Global scope is opt-in and every overwritten file gets a timestamped backup,
 * because those folders are shared by every project on the machine.
 */
export async function injectPulseGraphSkill(options: {
  projectPath: string;
  scope: 'global' | 'project';
  toolIds?: ToolId[];
  homeDir?: string;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  approved: boolean;
  now?: Date;
}): Promise<SkillInjectionResult> {
  if (options.approved !== true) {
    throw new PulseGraphError(
      'CONNECTOR_UNSAFE',
      'Skill injection requires explicit user approval (approved: true).'
    );
  }

  const ctx = makePathContext(options);
  const now = options.now ?? new Date();
  const projectName = resolve(ctx.projectPath).split(/[\\/]/).filter(Boolean).pop() ?? 'project';
  const wanted = options.toolIds && options.toolIds.length > 0 ? new Set(options.toolIds) : null;

  const result: SkillInjectionResult = { scope: options.scope, written: [], backups: [], skipped: [] };

  for (const root of skillRoots(ctx)) {
    const scope = root.label.includes('(global)') ? 'global' : 'project';
    if (scope !== options.scope) continue;
    if (wanted && !wanted.has(root.tool)) continue;

    const target =
      root.tool === 'antigravity'
        ? join(root.dir, 'PULSEGRAPH_SKILL.md')
        : join(root.dir, 'pulsegraph', 'SKILL.md');

    try {
      const before = await readTextIfExists(target);
      const after = renderSkillMarkdown({
        projectPath: ctx.projectPath,
        projectName,
        toolName: TOOL_LABEL[root.tool],
        launcherDisplay: 'npx pulsegraph',
        mcpConfigPath:
          options.scope === 'global' ? 'tool global config' : join(ctx.projectPath, 'tool config'),
        scope: options.scope,
      });

      if (before === after) {
        result.written.push({ path: target, action: 'unchanged', tool: root.tool });
        continue;
      }

      await ensureDir(join(target, '..'));
      if (before !== null) {
        const backup = `${target}.pulsegraph-backup-${timestampSuffix(now)}`;
        await atomicWriteFile(backup, before);
        result.backups.push(backup);
      }
      await atomicWriteFile(target, after);
      result.written.push({ path: target, action: before === null ? 'create' : 'update', tool: root.tool });
    } catch (error) {
      result.skipped.push({
        tool: root.tool,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return result;
}
