import { promises as fs } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { PulseGraphError } from './errors.js';
import { truncate, uniq } from './util.js';

/**
 * Deterministic Codebase Archaeology.
 *
 * Everything here is derived from the filesystem and `git` output: no model is
 * involved, so an agent can trust the digest as ground truth. The AI layer only
 * *interprets* this digest when it calls `seed_baseline_graph`.
 */

export interface CommitInfo {
  hash: string;
  shortHash: string;
  author: string;
  date: string;
  subject: string;
  filesChanged: number;
  insertions: number;
  deletions: number;
  files: string[];
}

export interface TodoHit {
  file: string;
  line: number;
  type: 'TODO' | 'FIXME' | 'HACK' | 'BUG' | 'XXX' | 'NOTE';
  text: string;
}

export interface DirectorySummary {
  path: string;
  files: number;
}

export interface ManifestSummary {
  name: string;
  kind: 'json' | 'toml' | 'text' | 'other';
  summary: string;
  excerpt: string;
}

export interface CodebaseDigest {
  projectName: string;
  rootPath: string;
  gitAvailable: boolean;
  isGitRepo: boolean;
  gitBranch: string | null;
  headCommit: string | null;
  commitsScanned: number;
  recentCommits: CommitInfo[];
  fileCount: number;
  totalLoc: number;
  directoryStructure: DirectorySummary[];
  manifestFiles: ManifestSummary[];
  techStack: string[];
  languages: Array<{ extension: string; files: number }>;
  packageScripts: Record<string, string>;
  readmeExcerpt: string | null;
  todoComments: TodoHit[];
  hasTests: boolean;
  testFiles: string[];
  scopeSummary: string;
  generatedAt: string;
  warnings: string[];
}

export interface ScanOptions {
  projectPath: string;
  maxCommits?: number;
  maxFiles?: number;
  onWarning?: (message: string) => void;
}

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.hg',
  '.svn',
  'dist',
  'build',
  'out',
  '.next',
  '.nuxt',
  '.svelte-kit',
  'coverage',
  '.pulsegraph',
  '.turbo',
  '.cache',
  '.venv',
  'venv',
  '__pycache__',
  'target',
  'vendor',
  'Pods',
  '.idea',
  '.vscode-test',
]);

const CODE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.rb',
  '.go',
  '.rs',
  '.java',
  '.kt',
  '.kts',
  '.cs',
  '.cpp',
  '.cc',
  '.c',
  '.h',
  '.hpp',
  '.php',
  '.swift',
  '.scala',
  '.sh',
  '.bash',
  '.ps1',
  '.sql',
  '.vue',
  '.svelte',
]);

const MANIFEST_FILES = [
  'package.json',
  'tsconfig.json',
  'pyproject.toml',
  'requirements.txt',
  'setup.py',
  'Cargo.toml',
  'go.mod',
  'pom.xml',
  'build.gradle',
  'build.gradle.kts',
  'composer.json',
  'Gemfile',
  'deno.json',
  'pnpm-workspace.yaml',
];

const TODO_PATTERN = /(?:^|\s)(?:\/\/|#|--|\*|\/\*|<!--)\s*(TODO|FIXME|HACK|BUG|XXX|NOTE)\b[:]?\s*(.{0,180})/i;

const MAX_FILE_BYTES = 512 * 1024;

async function readFileSafe(path: string): Promise<string | null> {
  try {
    const stat = await fs.stat(path);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES * 4) return null;
    return await fs.readFile(path, 'utf8');
  } catch {
    return null;
  }
}

interface WalkEntry {
  path: string;
  size: number;
}

async function walk(root: string, maxFiles: number): Promise<{ files: WalkEntry[]; truncated: boolean }> {
  const files: WalkEntry[] = [];
  let truncated = false;

  const visit = async (dir: string): Promise<void> => {
    if (files.length >= maxFiles) {
      truncated = true;
      return;
    }
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (files.length >= maxFiles) {
        truncated = true;
        return;
      }
      if (entry.name.startsWith('.') && entry.name !== '.env.example' && entry.name !== '.github') {
        continue;
      }
      if (IGNORED_DIRS.has(entry.name)) continue;
      const full = join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        await visit(full);
      } else if (entry.isFile()) {
        try {
          const stat = await fs.stat(full);
          files.push({ path: full, size: stat.size });
        } catch {
          // unreadable file, skip
        }
      }
    }
  };

  await visit(root);
  return { files, truncated };
}

async function git(
  cwd: string,
  args: string[]
): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  const { execFile } = await import('node:child_process');
  return new Promise((resolve) => {
    execFile(
      'git',
      args,
      { cwd, maxBuffer: 32 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        resolve({
          ok: !error,
          stdout: stdout?.toString() ?? '',
          stderr: stderr?.toString() ?? '',
        });
      }
    );
  });
}

async function readCommits(
  root: string,
  maxCommits: number,
  warnings: string[]
): Promise<{ commits: CommitInfo[]; branch: string | null; head: string | null; isRepo: boolean; gitAvailable: boolean }> {
  const branchResult = await git(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const isRepo = branchResult.ok;
  if (!isRepo) {
    if (/not a git repository/i.test(branchResult.stderr)) {
      return { commits: [], branch: null, head: null, isRepo: false, gitAvailable: true };
    }
    if (/ENOENT/i.test(branchResult.stderr) || branchResult.stderr.length === 0) {
      warnings.push('git executable not available; baseline built from the filesystem only.');
      return { commits: [], branch: null, head: null, isRepo: false, gitAvailable: false };
    }
    warnings.push(`git rev-parse failed: ${branchResult.stderr.trim()}`);
    return { commits: [], branch: null, head: null, isRepo: false, gitAvailable: true };
  }

  const headResult = await git(root, ['rev-parse', 'HEAD']);
  const head = headResult.ok ? headResult.stdout.trim() : null;
  const branch = branchResult.stdout.trim() || null;

  const logResult = await git(root, [
    'log',
    `-n${maxCommits}`,
    '--date=iso-strict',
    '--pretty=format:%x1e%H%x1f%an%x1f%aI%x1f%s',
    '--shortstat',
  ]);
  if (!logResult.ok) {
    warnings.push(`git log failed: ${logResult.stderr.trim()}`);
    return { commits: [], branch, head, isRepo: true, gitAvailable: true };
  }

  const nameResult = await git(root, [
    'log',
    `-n${maxCommits}`,
    '--name-only',
    '--pretty=format:%x1e%H',
  ]);

  const filesByHash = new Map<string, string[]>();
  if (nameResult.ok) {
    for (const chunk of nameResult.stdout.split('\x1e')) {
      const trimmed = chunk.trim();
      if (!trimmed) continue;
      const [hash, ...rest] = trimmed.split('\n');
      if (!hash) continue;
      const files = rest
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith('.pulsegraph/'))
        .slice(0, 50);
      filesByHash.set(hash.trim(), files);
    }
  }

  const commits: CommitInfo[] = [];
  for (const chunk of logResult.stdout.split('\x1e')) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;
    const newlineIndex = trimmed.indexOf('\n');
    const header = newlineIndex === -1 ? trimmed : trimmed.slice(0, newlineIndex);
    const statText = newlineIndex === -1 ? '' : trimmed.slice(newlineIndex + 1);
    const [hash, author, date, subject] = header.split('\x1f');
    if (!hash || !date) continue;

    const filesChanged = Number(/(\d+)\s+files? changed/.exec(statText)?.[1] ?? 0);
    const insertions = Number(/(\d+)\s+insertions?\(\+\)/.exec(statText)?.[1] ?? 0);
    const deletions = Number(/(\d+)\s+deletions?\(-\)/.exec(statText)?.[1] ?? 0);

    commits.push({
      hash: hash.trim(),
      shortHash: hash.trim().slice(0, 8),
      author: (author ?? 'unknown').trim(),
      date: date.trim(),
      subject: (subject ?? '').trim() || '(no subject)',
      filesChanged,
      insertions,
      deletions,
      files: filesByHash.get(hash.trim()) ?? [],
    });
  }

  return { commits, branch, head, isRepo: true, gitAvailable: true };
}

function categorizeCommit(subject: string): 'bugfix' | 'enhancement' | 'refactor' | 'docs' | 'chore' {
  const value = subject.toLowerCase();
  if (/^(fix|hotfix|bugfix)\b/.test(value) || /\b(fix|bug|patch|crash|regression)\b/.test(value)) {
    return 'bugfix';
  }
  if (/^(feat|feature)\b/.test(value) || /\b(add|implement|support|introduce|create)\b/.test(value)) {
    return 'enhancement';
  }
  if (/\b(refactor|rewrite|restructure|rename|simplify|cleanup|clean up)\b/.test(value)) {
    return 'refactor';
  }
  if (/\b(docs?|readme|comment|documentation)\b/.test(value)) {
    return 'docs';
  }
  return 'chore';
}

const STACK_SIGNALS: Array<{ test: (deps: string[], files: string[]) => boolean; label: string }> = [
  { label: 'React', test: (deps) => deps.some((d) => d === 'react' || d === 'react-dom') },
  { label: 'Next.js', test: (deps) => deps.some((d) => d === 'next') },
  { label: 'Vue', test: (deps) => deps.some((d) => d === 'vue') },
  { label: 'Svelte', test: (deps) => deps.some((d) => d === 'svelte' || d === '@sveltejs/kit') },
  { label: 'Vite', test: (deps) => deps.some((d) => d === 'vite') },
  { label: 'TypeScript', test: (deps, files) => deps.includes('typescript') || files.some((f) => f.endsWith('.ts') || f.endsWith('.tsx')) },
  { label: 'Tailwind CSS', test: (deps) => deps.some((d) => d.startsWith('tailwindcss')) },
  { label: 'Express', test: (deps) => deps.some((d) => d === 'express') },
  { label: 'Fastify', test: (deps) => deps.some((d) => d === 'fastify') },
  { label: 'Vitest', test: (deps) => deps.some((d) => d === 'vitest') },
  { label: 'Jest', test: (deps) => deps.some((d) => d === 'jest') },
  { label: 'Prisma', test: (deps) => deps.some((d) => d.startsWith('@prisma/') || d === 'prisma') },
  { label: 'Electron', test: (deps) => deps.some((d) => d === 'electron') },
  { label: 'React Native', test: (deps) => deps.some((d) => d === 'react-native' || d === 'expo') },
];

function detectStack(
  deps: string[],
  files: string[],
  manifests: Map<string, string>
): string[] {
  const stack = new Set<string>();
  for (const signal of STACK_SIGNALS) {
    if (signal.test(deps, files)) stack.add(signal.label);
  }
  if (manifests.has('pyproject.toml') || manifests.has('requirements.txt') || manifests.has('setup.py')) {
    stack.add('Python');
  }
  if (manifests.has('Cargo.toml')) stack.add('Rust');
  if (manifests.has('go.mod')) stack.add('Go');
  if (manifests.has('pom.xml') || manifests.has('build.gradle') || manifests.has('build.gradle.kts')) {
    stack.add('Java/Kotlin');
  }
  if (manifests.has('composer.json')) stack.add('PHP');
  if (manifests.has('Gemfile')) stack.add('Ruby');
  return Array.from(stack);
}

function summarizeManifest(name: string, content: string): ManifestSummary {
  const kind: ManifestSummary['kind'] = name.endsWith('.json')
    ? 'json'
    : name.endsWith('.toml')
      ? 'toml'
      : 'text';

  if (name === 'package.json') {
    try {
      const pkg = JSON.parse(content) as {
        name?: string;
        version?: string;
        scripts?: Record<string, string>;
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const deps = Object.keys(pkg.dependencies ?? {}).length;
      const devDeps = Object.keys(pkg.devDependencies ?? {}).length;
      const scripts = Object.keys(pkg.scripts ?? {}).length;
      return {
        name,
        kind,
        summary: `${pkg.name ?? 'unnamed'}@${pkg.version ?? '0.0.0'} · ${deps} deps · ${devDeps} devDeps · ${scripts} scripts`,
        excerpt: truncate(content, 1500),
      };
    } catch {
      return { name, kind, summary: 'package.json exists but is not valid JSON', excerpt: truncate(content, 400) };
    }
  }

  const lineCount = content.split('\n').filter((line) => line.trim().length > 0).length;
  return {
    name,
    kind,
    summary: `${lineCount} non-empty line(s)`,
    excerpt: truncate(content, 1200),
  };
}

/**
 * Scans a project deterministically and returns a compact digest an agent can
 * reason about without reading the whole repository.
 */
export async function scanExistingProject(options: ScanOptions): Promise<CodebaseDigest> {
  const root = options.projectPath;
  const maxCommits = options.maxCommits ?? 80;
  const maxFiles = options.maxFiles ?? 4000;
  const warnings: string[] = [];
  const warn = (message: string) => {
    warnings.push(message);
    options.onWarning?.(message);
  };

  const stat = await fs.stat(root).catch(() => null);
  if (!stat || !stat.isDirectory()) {
    throw new PulseGraphError('NOT_FOUND', `Project directory not found: ${root}`);
  }

  const { commits, branch, head, isRepo, gitAvailable } = await readCommits(root, maxCommits, warnings);
  if (!isRepo) warn('Directory is not a git repository; historical nodes will come from the filesystem only.');
  if (commits.length > 0 && commits.every((c) => c.filesChanged === 0)) {
    warn('git returned no file statistics (shallow clone or first commit).');
  }

  const walkResult = await walk(root, maxFiles);
  if (walkResult.truncated) warn(`File walk stopped at ${maxFiles} files.`);

  const relativeFiles = walkResult.files.map((entry) => ({
    relative: entry.path.slice(root.length + 1).split('\\').join('/'),
    size: entry.size,
    absolute: entry.path,
  }));

  // Directory structure: top-level directory file counts.
  const dirCounts = new Map<string, number>();
  for (const file of relativeFiles) {
    const parts = file.relative.split('/');
    if (parts.length > 1) {
      dirCounts.set(parts[0]!, (dirCounts.get(parts[0]!) ?? 0) + 1);
    }
  }
  const directoryStructure: DirectorySummary[] = Array.from(dirCounts.entries())
    .map(([path, files]) => ({ path, files }))
    .sort((a, b) => b.files - a.files)
    .slice(0, 40);

  // Manifests
  const manifestContents = new Map<string, string>();
  const manifestFiles: ManifestSummary[] = [];
  for (const name of MANIFEST_FILES) {
    const content = await readFileSafe(join(root, name));
    if (content === null) continue;
    manifestContents.set(name, content);
    manifestFiles.push(summarizeManifest(name, content));
  }

  let packageScripts: Record<string, string> = {};
  let depNames: string[] = [];
  const pkgContent = manifestContents.get('package.json');
  if (pkgContent) {
    try {
      const pkg = JSON.parse(pkgContent) as {
        scripts?: Record<string, string>;
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      packageScripts = pkg.scripts ?? {};
      depNames = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})];
    } catch {
      warn('package.json could not be parsed; dependency detection skipped.');
    }
  }

  // Languages
  const extCounts = new Map<string, number>();
  for (const file of relativeFiles) {
    const ext = extname(file.relative).toLowerCase();
    if (!ext) continue;
    extCounts.set(ext, (extCounts.get(ext) ?? 0) + 1);
  }
  const languages = Array.from(extCounts.entries())
    .filter(([ext]) => CODE_EXTENSIONS.has(ext))
    .map(([extension, files]) => ({ extension, files }))
    .sort((a, b) => b.files - a.files)
    .slice(0, 15);

  const testFiles = relativeFiles
    .filter((file) => /\.(test|spec)\.[cm]?[jt]sx?$|__tests__\/|_test\.(py|go|rb)$|Tests?\//.test(file.relative))
    .map((file) => file.relative)
    .slice(0, 60);

  // README
  const readmeName = relativeFiles.find((file) => /^readme(\.md|\.mdx|\.txt|\.rst)?$/i.test(file.relative));
  const readmeRaw = readmeName ? await readFileSafe(readmeName.absolute) : null;
  const readmeExcerpt = readmeRaw ? truncate(readmeRaw.replace(/\r\n/g, '\n'), 1800) : null;

  // TODO/FIXME sweep with a LOC estimate.
  const todoComments: TodoHit[] = [];
  let totalLoc = 0;
  for (const file of relativeFiles) {
    const ext = extname(file.relative).toLowerCase();
    if (!CODE_EXTENSIONS.has(ext)) continue;
    if (file.size > MAX_FILE_BYTES) continue;
    const content = await readFileSafe(file.absolute);
    if (!content || content.includes('\u0000')) continue;
    const lines = content.split('\n');
    totalLoc += lines.length;
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index]!;
      if (line.length > 400) continue;
      const match = TODO_PATTERN.exec(line);
      if (!match) continue;
      todoComments.push({
        file: file.relative,
        line: index + 1,
        type: match[1]!.toUpperCase() as TodoHit['type'],
        text: truncate(truncate(match[2] ?? '', 180).trim(), 180),
      });
      if (todoComments.length >= 120) break;
    }
    if (todoComments.length >= 120) break;
  }

  const techStack = detectStack(depNames, relativeFiles.map((f) => f.relative), manifestContents);
  const projectName =
    (pkgContent ? safePackageName(pkgContent) : null) ?? basename(root) ?? 'project';

  const topDirs = directoryStructure
    .slice(0, 6)
    .map((dir) => `${dir.path} (${dir.files})`)
    .join(', ');

  const languagesLabel = languages
    .slice(0, 4)
    .map((lang) => `${lang.extension} ×${lang.files}`)
    .join(', ');

  const scopeSummary = [
    `"${projectName}" is a ${techStack.length > 0 ? techStack.join(' / ') : 'source'} project with ${relativeFiles.length} files (${totalLoc} LOC scanned)${topDirs ? ` across ${topDirs}` : ''}.`,
    languagesLabel ? `Primary file types: ${languagesLabel}.` : '',
    commits.length > 0
      ? `Recent history: ${commits.length} commit(s), latest "${commits[0]!.subject}" (${commits[0]!.date}).`
      : 'No git history available.',
    testFiles.length > 0 ? `Tests present (${testFiles.length} test file(s)).` : 'No test files detected.',
    todoComments.length > 0 ? `${todoComments.length} TODO/FIXME marker(s) found.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  return {
    projectName,
    rootPath: root,
    gitAvailable,
    isGitRepo: isRepo,
    gitBranch: branch,
    headCommit: head,
    commitsScanned: commits.length,
    recentCommits: commits,
    fileCount: relativeFiles.length,
    totalLoc,
    directoryStructure,
    manifestFiles,
    techStack,
    languages,
    packageScripts,
    readmeExcerpt,
    todoComments,
    hasTests: testFiles.length > 0,
    testFiles,
    scopeSummary,
    generatedAt: new Date().toISOString(),
    warnings,
  };
}

function safePackageName(content: string): string | null {
  try {
    const pkg = JSON.parse(content) as { name?: string };
    return pkg.name && pkg.name.trim().length > 0 ? pkg.name.trim() : null;
  } catch {
    return null;
  }
}

export { categorizeCommit };
