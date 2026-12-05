#!/usr/bin/env node
/**
 * PulseGraph launcher.
 *
 * The published bin points at the compiled CLI. Building first is deliberate:
 * it keeps startup instant and means `pulsegraph` never needs a TS loader at
 * runtime. `npm run build` produces it, and `npm install` on a clone does too
 * once the postinstall hint is followed (see README).
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = join(root, 'packages', 'cli', 'dist', 'index.js');

if (!existsSync(cliPath)) {
  process.stderr.write(
    [
      'pulsegraph: the CLI has not been built yet.',
      '',
      'Run this once from the repository root:',
      '  npm install && npm run build',
      '',
      `Expected: ${cliPath}`,
      '',
    ].join('\n')
  );
  process.exit(1);
}

const { main } = await import(pathToFileURL(cliPath).href);
const code = await main(process.argv.slice(2));
if (typeof code === 'number' && code !== 0) {
  process.exit(code);
}
