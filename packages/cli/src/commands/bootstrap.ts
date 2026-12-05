import { resolve } from 'node:path';
import { promises as fs } from 'node:fs';
import {
  PulseGraphError,
  PulseGraphStorage,
  buildBaselineFromDigest,
  createReportHook,
  scanExistingProject,
} from '@pulsegraph/core';

export interface BootstrapCommandOptions {
  projectPath: string;
  maxCommits?: number;
  force?: boolean;
  json?: boolean;
  templatePath?: string;
}

export async function runBootstrapCommand(options: BootstrapCommandOptions): Promise<void> {
  const projectRoot = resolve(options.projectPath);
  const stat = await fs.stat(projectRoot).catch(() => null);
  if (!stat || !stat.isDirectory()) {
    throw new PulseGraphError('NOT_FOUND', `Project folder does not exist: ${projectRoot}`);
  }

  const warn = (message: string) => process.stderr.write(`[pulsegraph] ${message}\n`);
  const digest = await scanExistingProject({
    projectPath: projectRoot,
    maxCommits: options.maxCommits ?? 80,
    onWarning: warn,
  });

  if (options.json) {
    process.stdout.write(`${JSON.stringify(digest, null, 2)}\n`);
    return;
  }

  const storage = new PulseGraphStorage({
    projectRoot,
    onGraphChanged: createReportHook({ projectRoot, ...(options.templatePath ? { templatePath: options.templatePath } : {}) }),
  });
  storage.setWarningSink(warn);
  await storage.initialize();

  const existing = await storage.getGraph();
  if (existing.project.bootstrapped && !options.force) {
    throw new PulseGraphError(
      'ALREADY_BOOTSTRAPPED',
      `"${existing.project.name}" already has a baseline with ${existing.nodes.length} node(s). Re-run with --force to rebuild it from git history.`
    );
  }

  await storage.attachProject({
    name: digest.projectName,
    scopeSummary: digest.scopeSummary,
    techStack: digest.techStack,
  });

  const baseline = buildBaselineFromDigest(digest, { projectRoot });
  const result = await storage.seedBaselineGraph({
    scopeSummary: baseline.project.scopeSummary,
    techStack: baseline.project.techStack,
    historicalNodes: baseline.historicalNodes,
    initialPendingNodes: baseline.initialPendingNodes,
    edges: baseline.edges,
    force: options.force === true,
  });

  process.stdout.write(
    [
      '',
      `  Bootstrapped "${digest.projectName}"`,
      '  ---------------------------------------------',
      `  Commits scanned : ${digest.commitsScanned}`,
      `  Files           : ${digest.fileCount} (${digest.totalLoc} LOC)`,
      `  Tech stack      : ${digest.techStack.join(', ') || 'undetected'}`,
      `  TODO/FIXME      : ${digest.todoComments.length}`,
      `  Historical nodes: ${result.historicalNodes}`,
      `  Pending nodes   : ${result.pendingNodes}`,
      `  Edges           : ${result.edgesCreated}`,
      '',
      `  Report : ${storage.reportPath}`,
      `  Graph  : ${storage.graphPath}`,
      `  Events : ${storage.eventsPath}`,
      '',
      '  Open the dashboard:  pulsegraph ui --project ' + JSON.stringify(projectRoot),
      '',
    ].join('\n')
  );
}
