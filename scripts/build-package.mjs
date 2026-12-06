#!/usr/bin/env node
/**
 * Assemble the publishable package into `dist-package/`.
 *
 * npm refuses `npm install -g` for any package whose manifest declares
 * `workspaces` ("Workspaces not supported for global packages"), even though
 * the workspaces are not shipped. Publishing therefore happens from a small
 * folder with a plain manifest that contains only the launcher, the bundled
 * CLI and the dashboard.
 *
 *   npm run package                 # build + assemble
 *   npm publish ./dist-package      # or: npm pack ./dist-package
 */
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'dist-package');

const rootManifest = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const { workspaces, devDependencies, scripts, files, ...publishable } = rootManifest;

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

await cp(resolve(root, 'bin'), resolve(out, 'bin'), { recursive: true });
await cp(resolve(root, 'LICENSE'), resolve(out, 'LICENSE'));
await cp(resolve(root, 'README.md'), resolve(out, 'README.md'));
await mkdir(resolve(out, 'packages/cli/dist'), { recursive: true });
await cp(
  resolve(root, 'packages/cli/dist/index.js'),
  resolve(out, 'packages/cli/dist/index.js')
);
await cp(resolve(root, 'packages/ui/dist'), resolve(out, 'packages/ui/dist'), { recursive: true });

await writeFile(resolve(out, 'package.json'), `${JSON.stringify(publishable, null, 2)}\n`);

process.stdout.write(`[package] ${out}\n`);
