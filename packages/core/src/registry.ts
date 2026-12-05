import { promises as fs } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { atomicWriteFile, fileExists, isoNow, readTextIfExists } from './util.js';

/**
 * Tiny local registry of projects the user has attached.
 *
 * It lives in the user's home directory because its whole purpose is to let the
 * dashboard switch between independent project folders. It holds no task data —
 * that always stays inside each project's own `.pulsegraph/` folder.
 */

export interface RegisteredProject {
  name: string;
  rootPath: string;
  attachedAt: string;
  lastOpenedAt: string;
  bootstrapped: boolean;
}

export interface RegistryState {
  version: 1;
  activeProjectPath: string | null;
  projects: RegisteredProject[];
}

export function registryDir(): string {
  // Overridable so tests and sandboxes never touch the real user registry.
  if (process.env.PULSEGRAPH_REGISTRY_DIR) return resolve(process.env.PULSEGRAPH_REGISTRY_DIR);
  if (process.env.PULSEGRAPH_HOME) return join(process.env.PULSEGRAPH_HOME, '.pulsegraph');
  return join(homedir(), '.pulsegraph');
}

export function registryPath(): string {
  return join(registryDir(), 'registry.json');
}

export function emptyRegistry(): RegistryState {
  return { version: 1, activeProjectPath: null, projects: [] };
}

export async function readRegistry(): Promise<RegistryState> {
  const raw = await readTextIfExists(registryPath());
  if (!raw) return emptyRegistry();
  try {
    const parsed = JSON.parse(raw) as Partial<RegistryState>;
    const projects = Array.isArray(parsed.projects)
      ? parsed.projects.filter(
          (project): project is RegisteredProject =>
            typeof project?.rootPath === 'string' && typeof project?.name === 'string'
        )
      : [];
    return {
      version: 1,
      activeProjectPath: typeof parsed.activeProjectPath === 'string' ? parsed.activeProjectPath : null,
      projects,
    };
  } catch {
    return emptyRegistry();
  }
}

export async function writeRegistry(state: RegistryState): Promise<void> {
  await atomicWriteFile(registryPath(), `${JSON.stringify(state, null, 2)}\n`);
}

export async function registerProject(input: {
  name: string;
  rootPath: string;
  bootstrapped?: boolean;
  makeActive?: boolean;
}): Promise<RegistryState> {
  const state = await readRegistry();
  const rootPath = resolve(input.rootPath);
  const timestamp = isoNow();
  const existing = state.projects.find((project) => resolve(project.rootPath) === rootPath);

  if (existing) {
    existing.name = input.name;
    existing.lastOpenedAt = timestamp;
    if (typeof input.bootstrapped === 'boolean') existing.bootstrapped = input.bootstrapped;
  } else {
    state.projects.push({
      name: input.name,
      rootPath,
      attachedAt: timestamp,
      lastOpenedAt: timestamp,
      bootstrapped: input.bootstrapped ?? false,
    });
  }

  if (input.makeActive !== false) state.activeProjectPath = rootPath;
  await writeRegistry(state);
  return state;
}

export async function removeProject(rootPath: string): Promise<RegistryState> {
  const state = await readRegistry();
  const target = resolve(rootPath);
  state.projects = state.projects.filter((project) => resolve(project.rootPath) !== target);
  if (state.activeProjectPath && resolve(state.activeProjectPath) === target) {
    state.activeProjectPath = state.projects[0]?.rootPath ?? null;
  }
  await writeRegistry(state);
  return state;
}

export async function ensureRegistryDir(): Promise<void> {
  if (!(await fileExists(registryDir()))) {
    await fs.mkdir(registryDir(), { recursive: true });
  }
}
