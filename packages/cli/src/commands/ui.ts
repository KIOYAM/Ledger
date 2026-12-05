import { resolve } from 'node:path';
import { promises as fs } from 'node:fs';
import { PULSEGRAPH_DIR, PulseGraphError, errorMessage, hashPassphrase, readAuthConfig } from '@pulsegraph/core';
import { startServer } from '@pulsegraph/server';

export interface UiCommandOptions {
  projectPath: string;
  port?: number;
  open?: boolean;
  templatePath?: string;
  /** One-off passphrase (not stored); falls back to the saved scrypt record. */
  passphrase?: string;
}

export async function runUiCommand(options: UiCommandOptions): Promise<void> {
  const projectRoot = resolve(options.projectPath);
  const stat = await fs.stat(projectRoot).catch(() => null);
  if (!stat || !stat.isDirectory()) {
    throw new PulseGraphError('NOT_FOUND', `Project folder does not exist: ${projectRoot}`);
  }

  const credential = options.passphrase
    ? hashPassphrase(options.passphrase)
    : await readAuthConfig();

  const server = await startServer({
    projectRoot,
    port: options.port ?? 4321,
    host: '127.0.0.1',
    open: options.open !== false,
    credential,
    ...(options.templatePath ? { templatePath: options.templatePath } : {}),
  });

  const graph = await server.state();
  process.stdout.write(
    [
      '',
      '  PulseGraph MCP — local agent memory dashboard',
      '  ---------------------------------------------',
      `  Dashboard : ${server.url}`,
      `  Project   : ${server.projectRoot}`,
      `  Data      : ${server.projectRoot}${process.platform === 'win32' ? '\\' : '/'}${PULSEGRAPH_DIR}`,
      `  Graph     : ${graph.nodes.length} node(s), ${graph.edges.length} edge(s)`,
      `  Access    : ${credential ? 'locked (passphrase required)' : 'open (local only)'}`,
      '',
      '  Next: open "Connectors & Projects" to connect your AI tool and inject the skill.',
      '  Press Ctrl+C to stop.',
      '',
    ].join('\n')
  );

  await new Promise<void>((done) => {
    let closing = false;
    const shutdown = () => {
      if (closing) return;
      closing = true;
      void server
        .close()
        .catch((error: unknown) => {
          process.stderr.write(`[pulsegraph] shutdown error: ${errorMessage(error)}\n`);
        })
        .finally(() => done());
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  });
}
