import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** AI coding tools PulseGraph can wire itself into. */
export type ToolId = 'claude-code' | 'opencode' | 'antigravity' | 'freebuff';

export type ConfigFormat = 'mcpServers' | 'opencode';

export interface PathContext {
  projectPath: string;
  homeDir: string;
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
}

export interface ConfigCandidate {
  path: string;
  label: string;
  scope: 'project' | 'global';
  /** Safe to create from scratch when it does not exist. */
  createIfMissing: boolean;
}

export interface ToolDefinition {
  id: ToolId;
  name: string;
  tagline: string;
  configFormat: ConfigFormat;
  configCandidates: (ctx: PathContext) => ConfigCandidate[];
  skillPath: (ctx: PathContext) => string;
  rulesPath: (ctx: PathContext) => string;
  /** Directories whose presence implies the tool is installed. */
  detectionDirs: (ctx: PathContext) => string[];
  docsUrl: string;
}

export function makePathContext(input: {
  projectPath: string;
  homeDir?: string;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
}): PathContext {
  return {
    projectPath: resolve(input.projectPath),
    homeDir: input.homeDir ?? homedir(),
    platform: input.platform ?? process.platform,
    env: input.env ?? process.env,
  };
}

function xdgConfigHome(ctx: PathContext): string {
  return ctx.env.XDG_CONFIG_HOME || join(ctx.homeDir, '.config');
}

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    id: 'claude-code',
    name: 'Claude Code',
    tagline: 'Anthropic’s terminal agent — project `.mcp.json` + CLAUDE.md instructions',
    configFormat: 'mcpServers',
    configCandidates: (ctx) => [
      {
        path: join(ctx.projectPath, '.mcp.json'),
        label: 'Project .mcp.json',
        scope: 'project',
        createIfMissing: true,
      },
      {
        path: join(ctx.homeDir, '.claude.json'),
        label: 'Global ~/.claude.json',
        scope: 'global',
        createIfMissing: false,
      },
    ],
    skillPath: (ctx) => join(ctx.projectPath, '.claude', 'skills', 'pulsegraph', 'SKILL.md'),
    rulesPath: (ctx) => join(ctx.projectPath, 'CLAUDE.md'),
    detectionDirs: (ctx) => [join(ctx.homeDir, '.claude'), join(ctx.homeDir, '.claude.json')],
    docsUrl: 'https://docs.anthropic.com/en/docs/claude-code',
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    tagline: 'Open-source terminal agent — opencode.json `mcp` block + skills folder',
    configFormat: 'opencode',
    configCandidates: (ctx) => {
      const candidates: ConfigCandidate[] = [
        {
          path: join(ctx.projectPath, 'opencode.json'),
          label: 'Project opencode.json',
          scope: 'project',
          createIfMissing: true,
        },
        {
          path: join(xdgConfigHome(ctx), 'opencode', 'opencode.json'),
          label: 'Global ~/.config/opencode/opencode.json',
          scope: 'global',
          createIfMissing: true,
        },
      ];
      if (ctx.platform === 'win32' && ctx.env.APPDATA) {
        candidates.push({
          path: join(ctx.env.APPDATA, 'opencode', 'opencode.json'),
          label: 'Global %APPDATA%/opencode/opencode.json',
          scope: 'global',
          createIfMissing: false,
        });
      }
      return candidates;
    },
    skillPath: (ctx) => join(ctx.projectPath, '.opencode', 'skills', 'pulsegraph', 'SKILL.md'),
    rulesPath: (ctx) => join(ctx.projectPath, 'AGENTS.md'),
    detectionDirs: (ctx) => [
      join(ctx.projectPath, '.opencode'),
      join(xdgConfigHome(ctx), 'opencode'),
      ...(ctx.env.APPDATA ? [join(ctx.env.APPDATA, 'opencode')] : []),
    ],
    docsUrl: 'https://opencode.ai/docs',
  },
  {
    id: 'antigravity',
    name: 'Antigravity',
    tagline: 'Google’s agentic IDE — MCP config JSON + `.agent/rules/` memory',
    configFormat: 'mcpServers',
    configCandidates: (ctx) => [
      {
        path: join(ctx.projectPath, '.agent', 'mcp_config.json'),
        label: 'Project .agent/mcp_config.json',
        scope: 'project',
        createIfMissing: true,
      },
      {
        path: join(ctx.homeDir, '.gemini', 'antigravity', 'mcp_config.json'),
        label: 'Global ~/.gemini/antigravity/mcp_config.json',
        scope: 'global',
        createIfMissing: true,
      },
    ],
    skillPath: (ctx) => join(ctx.projectPath, '.agent', 'rules', 'PULSEGRAPH_SKILL.md'),
    rulesPath: (ctx) => join(ctx.projectPath, 'AGENTS.md'),
    detectionDirs: (ctx) => [
      join(ctx.homeDir, '.gemini', 'antigravity'),
      join(ctx.projectPath, '.agent'),
    ],
    docsUrl: 'https://antigravity.google/docs',
  },
  {
    id: 'freebuff',
    name: 'FreeBuff',
    tagline: 'Freebuff desktop agent — `.freebuff/mcp.json` + skills folder',
    configFormat: 'mcpServers',
    configCandidates: (ctx) => [
      {
        path: join(ctx.projectPath, '.freebuff', 'mcp.json'),
        label: 'Project .freebuff/mcp.json',
        scope: 'project',
        createIfMissing: true,
      },
      {
        path: join(ctx.homeDir, '.freebuff', 'mcp.json'),
        label: 'Global ~/.freebuff/mcp.json',
        scope: 'global',
        createIfMissing: false,
      },
    ],
    skillPath: (ctx) => join(ctx.projectPath, '.freebuff', 'skills', 'pulsegraph', 'SKILL.md'),
    rulesPath: (ctx) => join(ctx.projectPath, 'AGENTS.md'),
    detectionDirs: (ctx) => [join(ctx.projectPath, '.freebuff'), join(ctx.homeDir, '.freebuff')],
    docsUrl: 'https://freebuff.com',
  },
];

export function getToolDefinition(id: ToolId): ToolDefinition {
  const definition = TOOL_DEFINITIONS.find((tool) => tool.id === id);
  if (!definition) {
    throw new Error(`Unknown tool id "${id}". Expected one of: ${TOOL_DEFINITIONS.map((t) => t.id).join(', ')}`);
  }
  return definition;
}

export interface McpLauncher {
  command: string;
  args: string[];
  env: Record<string, string>;
  /** How the entry will look once written. */
  display: string;
}

const connectorsDir = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(connectorsDir, '..', '..', '..');

export function resolveRepositoryRoot(): string {
  return repositoryRoot;
}

/**
 * The MCP entry launches this repository's own bin with the current Node
 * binary, so a cloned install never depends on a globally linked `pulsegraph`.
 */
export function resolveMcpLauncher(projectPath: string): McpLauncher {
  const binPath = join(repositoryRoot, 'bin', 'pulsegraph.mjs');
  const command = process.execPath;
  const args = existsSync(binPath)
    ? [binPath, 'mcp', '--project', projectPath]
    : ['-y', 'pulsegraph', 'mcp', '--project', projectPath];
  const effectiveCommand = existsSync(binPath) ? command : 'npx';

  return {
    command: effectiveCommand,
    args,
    env: { PULSEGRAPH_PROJECT: projectPath },
    display: `${effectiveCommand} ${args.join(' ')}`,
  };
}

export interface McpServerEntry {
  command: string;
  args: string[];
  env: Record<string, string>;
}

export function buildMcpEntry(tool: ToolDefinition, launcher: McpLauncher): Record<string, unknown> {
  if (tool.configFormat === 'opencode') {
    return {
      type: 'local',
      command: [launcher.command, ...launcher.args],
      enabled: true,
      environment: launcher.env,
    };
  }
  return {
    command: launcher.command,
    args: launcher.args,
    env: launcher.env,
  };
}
