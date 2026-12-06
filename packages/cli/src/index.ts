import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isPulseGraphError } from '@pulsegraph/core';
import { booleanFlag, numberFlag, parseArgs, stringFlag } from './args.js';
import { runUiCommand } from './commands/ui.js';
import { runMcpCommand } from './commands/mcp.js';
import { runBootstrapCommand } from './commands/bootstrap.js';
import { runExportCommand } from './commands/export.js';
import { runPassphraseCommand } from './commands/passphrase.js';

export const VERSION = '1.0.0';

const HELP = `PulseGraph — local-first AI agent project tracker & visual memory

Usage:
  pulsegraph ui        [--project <path>] [--port 4321] [--no-open] [--passphrase <value>]
  pulsegraph mcp       [--project <path>]
  pulsegraph bootstrap [--project <path>] [--commits 80] [--force] [--json]
  pulsegraph export    [--project <path>] [--out <file>]
  pulsegraph passphrase [set|status|remove] [--file <path>]

Commands:
  ui         Start the live dashboard (http://127.0.0.1:4321) with Server-Sent Events.
  mcp        Run the stdio MCP server for AI agents (memory, tracking, proof gate).
  bootstrap  Deterministically rebuild a baseline graph from git history, manifests,
             README and TODO/FIXME markers (mid-project adoption).
  export     Compile .pulsegraph/report.html — a single offline HTML snapshot.
  passphrase Set, inspect or remove the dashboard passphrase (scrypt hash in
             ~/.pulsegraph/auth.json). When set, the dashboard requires unlocking.

Options:
  -p, --project <path>   Target project folder (default: cwd / $PULSEGRAPH_PROJECT)
      --port <number>    Dashboard port (default 4321)
      --no-open          Do not open the browser
      --commits <n>      Commits to scan during bootstrap (default 80)
      --force            Rebuild an existing baseline
      --json             Print the raw scan digest (bootstrap)
      --out <file>       Report output path (export)
      --passphrase <v>   One-off dashboard passphrase (prefer $PULSEGRAPH_PASSPHRASE:
                         command-line values are visible in shell history)
      --file <path>      Read the passphrase from a file (passphrase set)
  -h, --help             Show this help
  -v, --version          Print the version

Data lives in <project>/.pulsegraph/ — events.jsonl (append-only) + graph.json
(materialized) + report.html. No database, no server, no lock-in.
`;

export async function main(argv: readonly string[] = process.argv.slice(2)): Promise<number> {
  const args = parseArgs(argv);

  if (booleanFlag(args, 'version') || args.command === 'version') {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  if (booleanFlag(args, 'help') || args.command === 'help') {
    process.stdout.write(HELP);
    return 0;
  }

  if (!args.command) {
    process.stdout.write(HELP);
    return 1;
  }

  const projectPath =
    stringFlag(args, 'project') ?? process.env.PULSEGRAPH_PROJECT ?? process.cwd();
  const templatePath = stringFlag(args, 'template');

  try {
    switch (args.command) {
      case 'ui': {
        await runUiCommand({
          projectPath: resolve(projectPath),
          ...(numberFlag(args, 'port') !== undefined ? { port: numberFlag(args, 'port')! } : {}),
          open: !booleanFlag(args, 'no-open'),
          ...(stringFlag(args, 'passphrase') ?? process.env.PULSEGRAPH_PASSPHRASE
            ? { passphrase: stringFlag(args, 'passphrase') ?? process.env.PULSEGRAPH_PASSPHRASE! }
            : {}),
          ...(templatePath ? { templatePath } : {}),
        });
        return 0;
      }
      case 'mcp': {
        await runMcpCommand({
          projectPath: resolve(projectPath),
          ...(templatePath ? { templatePath } : {}),
        });
        return 0;
      }
      case 'bootstrap': {
        await runBootstrapCommand({
          projectPath: resolve(projectPath),
          ...(numberFlag(args, 'commits') !== undefined
            ? { maxCommits: numberFlag(args, 'commits')! }
            : {}),
          force: booleanFlag(args, 'force'),
          json: booleanFlag(args, 'json'),
          ...(templatePath ? { templatePath } : {}),
        });
        return 0;
      }
      case 'export': {
        await runExportCommand({
          projectPath: resolve(projectPath),
          ...(stringFlag(args, 'out') ? { outputPath: stringFlag(args, 'out')! } : {}),
          ...(templatePath ? { templatePath } : {}),
        });
        return 0;
      }
      case 'passphrase': {
        await runPassphraseCommand({
          ...(args.positional[0] ? { action: args.positional[0] } : {}),
          ...(stringFlag(args, 'file') ? { file: stringFlag(args, 'file')! } : {}),
        });
        return 0;
      }
      default: {
        process.stderr.write(`Unknown command "${args.command}".\n\n${HELP}`);
        return 1;
      }
    }
  } catch (error) {
    if (isPulseGraphError(error)) {
      process.stderr.write(`pulsegraph: ${error.message}\n`);
      return 1;
    }
    process.stderr.write(
      `pulsegraph: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`
    );
    return 1;
  }
}

const entry = process.argv[1];
const invokedDirectly =
  entry !== undefined && pathToFileURL(resolve(entry)).href === import.meta.url;

if (invokedDirectly) {
  void main().then((code) => {
    if (code !== 0) process.exitCode = code;
  });
}
