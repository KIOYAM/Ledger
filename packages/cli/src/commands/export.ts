import { resolve } from 'node:path';
import { promises as fs } from 'node:fs';
import { PulseGraphError, PulseGraphStorage, writeReport } from '@pulsegraph/core';

export interface ExportCommandOptions {
  projectPath: string;
  outputPath?: string;
  templatePath?: string;
}

export async function runExportCommand(options: ExportCommandOptions): Promise<void> {
  const projectRoot = resolve(options.projectPath);
  const stat = await fs.stat(projectRoot).catch(() => null);
  if (!stat || !stat.isDirectory()) {
    throw new PulseGraphError('NOT_FOUND', `Project folder does not exist: ${projectRoot}`);
  }

  const storage = new PulseGraphStorage({ projectRoot });
  storage.setWarningSink((message) => process.stderr.write(`[pulsegraph] ${message}\n`));
  await storage.initialize();
  const graph = await storage.getGraph();

  const outputPath = options.outputPath
    ? resolve(options.outputPath)
    : resolve(projectRoot, '.pulsegraph', 'report.html');

  const written = await writeReport({
    projectRoot,
    graph,
    outputPath,
    ...(options.templatePath ? { templatePath: options.templatePath } : {}),
  });

  const size = (await fs.stat(written)).size;
  process.stdout.write(
    [
      '',
      '  Standalone report written',
      '  ---------------------------------------------',
      `  File  : ${written}`,
      `  Size  : ${(size / 1024).toFixed(1)} KB`,
      `  Nodes : ${graph.nodes.length} · Edges: ${graph.edges.length}`,
      '  Open it directly in any browser — it works offline.',
      '',
    ].join('\n')
  );
}
