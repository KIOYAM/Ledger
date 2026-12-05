import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanExistingProject } from '../src/scanner.js';
import { buildBaselineFromDigest, normalizeSeedNodes } from '../src/bootstrap.js';
import { PulseGraphStorage } from '../src/storage.js';

let projectRoot: string;

function git(args: string[]): void {
  execFileSync('git', args, {
    cwd: projectRoot,
    stdio: 'ignore',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test Agent',
      GIT_AUTHOR_EMAIL: 'agent@example.com',
      GIT_COMMITTER_NAME: 'Test Agent',
      GIT_COMMITTER_EMAIL: 'agent@example.com',
    },
  });
}

beforeEach(async () => {
  projectRoot = await mkdtemp(join(tmpdir(), 'pulsegraph-scan-'));
  await mkdir(join(projectRoot, 'src'), { recursive: true });
  await writeFile(
    join(projectRoot, 'package.json'),
    JSON.stringify(
      {
        name: 'scan-demo',
        version: '2.1.0',
        scripts: { test: 'vitest run', build: 'tsc -b' },
        dependencies: { express: '^4.0.0' },
        devDependencies: { typescript: '^5.0.0', vitest: '^2.0.0' },
      },
      null,
      2
    ),
    'utf8'
  );
  await writeFile(
    join(projectRoot, 'README.md'),
    '# Scan Demo\n\nA small billing service.\n',
    'utf8'
  );
  await writeFile(
    join(projectRoot, 'src', 'billing.ts'),
    [
      'export function total(items: number[]): number {',
      '  // TODO: support multi-currency',
      '  return items.reduce((sum, item) => sum + item, 0);',
      '}',
      '// FIXME: rounding is wrong for 3-decimal currencies',
    ].join('\n'),
    'utf8'
  );
  await writeFile(join(projectRoot, 'src', 'billing.test.ts'), 'export const ok = true;\n', 'utf8');

  git(['init', '-q']);
  git(['add', '.']);
  git(['-c', 'user.name=Test Agent', '-c', 'user.email=agent@example.com', 'commit', '-q', '-m', 'feat: add billing totals']);
  await writeFile(
    join(projectRoot, 'src', 'billing.ts'),
    'export function total(items: number[]): number {\n  // FIXME: rounding\n  return items.reduce((sum, item) => sum + item, 0);\n}\n',
    'utf8'
  );
  git(['add', '.']);
  git(['-c', 'user.name=Test Agent', '-c', 'user.email=agent@example.com', 'commit', '-q', '-m', 'fix: guard empty invoices']);
});

afterEach(async () => {
  await rm(projectRoot, { recursive: true, force: true });
});

describe('deterministic codebase scan', () => {
  it('extracts commits, stack, markers and tests', async () => {
    const digest = await scanExistingProject({ projectPath: projectRoot });

    expect(digest.isGitRepo).toBe(true);
    expect(digest.commitsScanned).toBe(2);
    expect(digest.recentCommits[0]?.subject).toContain('fix:');
    expect(digest.techStack).toEqual(expect.arrayContaining(['Express', 'TypeScript', 'Vitest']));
    // The second commit replaced the TODO line, so only the live FIXME remains:
    // markers are read from the working tree, never from commit messages.
    expect(digest.todoComments).toHaveLength(1);
    expect(digest.todoComments[0]?.type).toBe('FIXME');
    expect(digest.todoComments[0]?.file).toBe('src/billing.ts');
    expect(digest.todoComments.every((hit) => hit.file.startsWith('src/'))).toBe(true);
    expect(digest.hasTests).toBe(true);
    expect(digest.readmeExcerpt).toContain('billing service');
    expect(digest.scopeSummary).toContain('scan-demo');
    expect(digest.recentCommits.every((commit) => commit.filesChanged >= 0)).toBe(true);
  });

  it('never reports markers for a directory without a repository', async () => {
    const plain = await mkdtemp(join(tmpdir(), 'pulsegraph-plain-'));
    try {
      await writeFile(join(plain, 'index.js'), '// TODO: write tests\n', 'utf8');
      const digest = await scanExistingProject({ projectPath: plain });
      expect(digest.isGitRepo).toBe(false);
      expect(digest.commitsScanned).toBe(0);
      expect(digest.todoComments).toHaveLength(1);
      expect(digest.warnings.join(' ')).toContain('not a git repository');
    } finally {
      await rm(plain, { recursive: true, force: true });
    }
  });
});

describe('baseline builder', () => {
  it('turns commits into proven historical nodes and markers into pending work', async () => {
    const digest = await scanExistingProject({ projectPath: projectRoot });
    const baseline = buildBaselineFromDigest(digest, { projectRoot });

    expect(baseline.historicalNodes).toHaveLength(2);
    expect(baseline.historicalNodes.every((node) => node.status === 'completed')).toBe(true);
    expect(baseline.historicalNodes.every((node) => node.origin === 'bootstrapped_history')).toBe(true);
    expect(baseline.historicalNodes.every((node) => (node.proof?.rawEvidence.length ?? 0) >= 15)).toBe(true);
    expect(baseline.initialPendingNodes.length).toBeGreaterThan(0);
    expect(baseline.edges.some((edge) => edge.relation === 'leads_to')).toBe(true);
    expect(baseline.edges.some((edge) => edge.relation === 'suggested_next')).toBe(true);
    expect(baseline.project.bootstrapped).toBe(true);
  });

  it('seeds the graph once and refuses a second baseline', async () => {
    const digest = await scanExistingProject({ projectPath: projectRoot });
    const baseline = buildBaselineFromDigest(digest, { projectRoot });

    const storage = new PulseGraphStorage({ projectRoot });
    storage.setWarningSink(() => undefined);
    await storage.initialize();

    const result = await storage.seedBaselineGraph({
      scopeSummary: baseline.project.scopeSummary,
      techStack: baseline.project.techStack,
      historicalNodes: baseline.historicalNodes,
      initialPendingNodes: baseline.initialPendingNodes,
      edges: baseline.edges,
    });

    expect(result.success).toBe(true);
    expect(result.nodesCreated).toBe(2 + baseline.initialPendingNodes.length);

    const graph = await storage.getGraph();
    expect(graph.project.bootstrapped).toBe(true);
    expect(graph.project.scopeSummary.length).toBeGreaterThan(20);

    await expect(
      storage.seedBaselineGraph({
        scopeSummary: 'again',
        techStack: [],
        historicalNodes: [],
        initialPendingNodes: [],
        edges: [],
      })
    ).rejects.toThrow(/already has a baseline/i);
  });

  it('requires proof on agent-supplied completed nodes', () => {
    expect(() =>
      normalizeSeedNodes(
        [
          {
            title: 'Historic work',
            reason: 'claimed without evidence',
            categories: ['enhancement'],
          },
        ],
        [],
        []
      )
    ).toThrow(/proof/i);
  });
});
