import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  RULES_BEGIN,
  RULES_END,
  applyConnectorPlan,
  detectTools,
  mergeRulesFile,
  planConnector,
  renderRulesBlock,
} from '../src/index.js';

let projectPath: string;
let homeDir: string;

beforeEach(async () => {
  projectPath = await mkdtemp(join(tmpdir(), 'pulsegraph-conn-'));
  homeDir = await mkdtemp(join(tmpdir(), 'pulsegraph-home-'));
});

afterEach(async () => {
  await rm(projectPath, { recursive: true, force: true });
  await rm(homeDir, { recursive: true, force: true });
});

describe('connector planning (dry run)', () => {
  it('plans without touching the filesystem', async () => {
    const plan = await planConnector({ toolId: 'claude-code', projectPath, homeDir });

    expect(plan.safe).toBe(true);
    expect(plan.configPath.endsWith('.mcp.json')).toBe(true);
    expect(plan.changes.map((change) => change.kind)).toEqual(['mcp-config', 'skill', 'rules']);
    expect(plan.changes.every((change) => change.action === 'create')).toBe(true);

    const leftovers = await readdir(projectPath);
    expect(leftovers).toHaveLength(0);
  });

  it('preserves unrelated config keys when merging', async () => {
    await writeFile(
      join(projectPath, '.mcp.json'),
      JSON.stringify({ mcpServers: { other: { command: 'other-server' } }, custom: true }, null, 2),
      'utf8'
    );

    const plan = await planConnector({ toolId: 'claude-code', projectPath, homeDir });
    const parsed = JSON.parse(plan.changes[0]!.after) as {
      mcpServers: Record<string, unknown>;
      custom: boolean;
    };

    expect(plan.changes[0]!.action).toBe('update');
    expect(parsed.custom).toBe(true);
    expect(parsed.mcpServers.other).toEqual({ command: 'other-server' });
    expect(parsed.mcpServers.pulsegraph).toBeTruthy();
  });

  it('refuses to plan around an unparseable config', async () => {
    await writeFile(join(projectPath, '.mcp.json'), '{ this is not json', 'utf8');
    const plan = await planConnector({ toolId: 'claude-code', projectPath, homeDir });

    expect(plan.safe).toBe(false);
    expect(plan.changes[0]!.action).toBe('unchanged');
    expect(plan.warnings.join(' ')).toContain('not valid JSON');

    await expect(applyConnectorPlan(plan, { approved: true })).rejects.toThrow(/Refusing to apply/);
    expect(await readFile(join(projectPath, '.mcp.json'), 'utf8')).toBe('{ this is not json');
  });

  it('uses OpenCode’s local-mcp shape', async () => {
    const plan = await planConnector({ toolId: 'opencode', projectPath, homeDir });
    const parsed = JSON.parse(plan.changes[0]!.after) as {
      mcp: { pulsegraph: { type: string; command: string[]; enabled: boolean } };
    };

    expect(plan.configPath.endsWith('opencode.json')).toBe(true);
    expect(parsed.mcp.pulsegraph.type).toBe('local');
    expect(parsed.mcp.pulsegraph.enabled).toBe(true);
    expect(Array.isArray(parsed.mcp.pulsegraph.command)).toBe(true);
    expect(parsed.mcp.pulsegraph.command).toContain('mcp');
  });
});

describe('connector apply', () => {
  it('requires explicit approval', async () => {
    const plan = await planConnector({ toolId: 'claude-code', projectPath, homeDir });
    await expect(applyConnectorPlan(plan, { approved: false })).rejects.toThrow(/approval/);
  });

  it('backs up, merges, injects the skill and the rules block', async () => {
    await writeFile(join(projectPath, '.mcp.json'), '{"mcpServers":{}}\n', 'utf8');
    await writeFile(join(projectPath, 'CLAUDE.md'), '# Existing project notes\n', 'utf8');

    const plan = await planConnector({ toolId: 'claude-code', projectPath, homeDir });
    const result = await applyConnectorPlan(plan, { approved: true });

    expect(result.applied).toHaveLength(3);
    expect(result.backups).toHaveLength(2);
    for (const backup of result.backups) {
      expect(backup).toContain('.pulsegraph-backup-');
    }

    const config = JSON.parse(await readFile(join(projectPath, '.mcp.json'), 'utf8')) as {
      mcpServers: { pulsegraph: { args: string[] } };
    };
    expect(config.mcpServers.pulsegraph.args).toContain('mcp');
    expect(config.mcpServers.pulsegraph.args).toContain('--project');

    const skill = await readFile(
      join(projectPath, '.claude', 'skills', 'pulsegraph', 'SKILL.md'),
      'utf8'
    );
    expect(skill).toContain('get_project_context');
    expect(skill).toContain('start_task');
    expect(skill).toContain('complete_task');
    expect(skill).toContain('rawEvidence');

    const rules = await readFile(join(projectPath, 'CLAUDE.md'), 'utf8');
    expect(rules).toContain('# Existing project notes');
    expect(rules).toContain(RULES_BEGIN);
    expect(rules.match(new RegExp(RULES_BEGIN, 'g'))).toHaveLength(1);
  });

  it('is idempotent on a second run', async () => {
    const first = await planConnector({ toolId: 'claude-code', projectPath, homeDir });
    await applyConnectorPlan(first, { approved: true });

    const second = await planConnector({ toolId: 'claude-code', projectPath, homeDir });
    expect(second.changes.every((change) => change.action === 'unchanged')).toBe(true);

    const result = await applyConnectorPlan(second, { approved: true });
    expect(result.applied).toHaveLength(0);
    expect(result.skipped).toHaveLength(3);
  });

  it('writes to a custom path override', async () => {
    const custom = join(projectPath, 'configs', 'custom-mcp.json');
    const plan = await planConnector({
      toolId: 'antigravity',
      projectPath,
      homeDir,
      configPathOverride: custom,
    });
    expect(plan.configPath).toBe(custom);

    await applyConnectorPlan(plan, { approved: true });
    const parsed = JSON.parse(await readFile(custom, 'utf8')) as { mcpServers: Record<string, unknown> };
    expect(parsed.mcpServers.pulsegraph).toBeTruthy();
  });
});

describe('detection', () => {
  it('reports not_found for a clean machine, then connected after apply', async () => {
    const before = await detectTools({ projectPath, homeDir, platform: 'linux', env: {} });
    expect(before).toHaveLength(4);
    expect(before.every((tool) => tool.status === 'not_found')).toBe(true);

    const plan = await planConnector({ toolId: 'freebuff', projectPath, homeDir });
    await applyConnectorPlan(plan, { approved: true });

    const after = await detectTools({ projectPath, homeDir, platform: 'linux', env: {} });
    const freebuff = after.find((tool) => tool.id === 'freebuff');
    expect(freebuff?.status).toBe('connected');
    expect(freebuff?.skillExists).toBe(true);
    expect(freebuff?.rulesInjected).toBe(true);
  });

  it('detects an installed tool from its config directory', async () => {
    await mkdir(join(homeDir, '.config', 'opencode'), { recursive: true });
    const tools = await detectTools({ projectPath, homeDir, platform: 'linux', env: {} });
    const opencode = tools.find((tool) => tool.id === 'opencode');
    expect(opencode?.status).toBe('detected');
  });
});

describe('rules merging', () => {
  it('creates, updates in place, then reports unchanged', () => {
    const block = renderRulesBlock();
    const created = mergeRulesFile(null, block);
    expect(created.action).toBe('create');

    const updated = mergeRulesFile(`${created.after}\nmore notes\n`, block);
    expect(updated.action).toBe('unchanged');

    const replaced = mergeRulesFile(
      `head\n${RULES_BEGIN}\nold text\n${RULES_END}\ntail\n`,
      block
    );
    expect(replaced.action).toBe('update');
    expect(replaced.after.match(new RegExp(RULES_BEGIN, 'g'))).toHaveLength(1);
    expect(replaced.after).not.toContain('old text');
    expect(replaced.after).toContain('tail');
  });
});
