#!/usr/bin/env node
/**
 * Bundle the CLI into one file for publishing.
 *
 * `@pulsegraph/*` packages are private workspaces: nothing installs them from a
 * registry. They are aliased into the bundle, while genuine npm dependencies
 * (express, zod, the MCP SDK) stay external and are declared in the root
 * package.json. The output replaces `packages/cli/dist/index.js`, so the
 * launcher path, and the UI-template lookup in `@pulsegraph/core`, keep
 * resolving exactly as they do in a checkout.
 */
import { build } from 'esbuild';
import { rename, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cliDir = resolve(root, 'packages/cli/dist');
const entry = resolve(cliDir, 'index.js');
const temp = resolve(cliDir, '.index.bundle.js');

const internal = {
  '@pulsegraph/core': resolve(root, 'packages/core/dist/index.js'),
  '@pulsegraph/connectors': resolve(root, 'packages/connectors/dist/index.js'),
  '@pulsegraph/mcp-server': resolve(root, 'packages/mcp-server/dist/index.js'),
  '@pulsegraph/server': resolve(root, 'packages/server/dist/index.js'),
};

await build({
  entryPoints: [entry],
  outfile: temp,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  // Keep real dependencies external so Node installs the declared versions.
  packages: 'external',
  alias: internal,
  logLevel: 'warning',
  legalComments: 'none',
});

// rename() refuses to overwrite on Windows, so remove first. The stale tsc
// sourcemap describes the unbundled file and must not ship.
await rm(entry, { force: true });
await rename(temp, entry);
await rm(resolve(cliDir, 'index.js.map'), { force: true });

process.stdout.write(`[bundle] packages/cli/dist/index.js (${Object.keys(internal).length} workspaces inlined)\n`);
