import { resolve } from 'node:path';
import { runStdioMcp } from '@pulsegraph/mcp-server';

export interface McpCommandOptions {
  projectPath: string;
  templatePath?: string;
}

export async function runMcpCommand(options: McpCommandOptions): Promise<void> {
  await runStdioMcp({
    projectRoot: resolve(options.projectPath),
    ...(options.templatePath ? { templatePath: options.templatePath } : {}),
  });
}
