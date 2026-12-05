import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, FileCode2, FolderGit2, Layers, Search, TriangleAlert } from 'lucide-react';
import type { WorkspacePayload, WorkspaceProject, WorkspaceSearchResult } from '../types';
import { apiGet } from '../lib/api';
import { trimPath } from '../lib/format';
import { accentFor, categoryLabel } from '../lib/meta';
import { ProgressBar } from './Progress';
import { StatusGlyph } from './TaskNodeCard';

export interface WorkspaceProps {
  activeRoot: string;
  onOpenProject: (rootPath: string, nodeId?: string) => Promise<void>;
}

export default function Workspace({ activeRoot, onOpenProject }: WorkspaceProps) {
  const [payload, setPayload] = useState<WorkspacePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<WorkspaceSearchResult[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setPayload(await apiGet<WorkspacePayload>('/api/workspace'));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, []);

  // Initial load plus reload on focus and when the active project changes.
  useEffect(() => {
    void load();
  }, [load, activeRoot]);

  // Poll workspace every 15 seconds and re-fetch on window focus so non-active
  // projects stay fresh without per-project watchers.
  useEffect(() => {
    const interval = window.setInterval(load, 15_000);
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [load]);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setResults(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void apiGet<{ results: WorkspaceSearchResult[] }>(
        `/api/workspace/search?q=${encodeURIComponent(term)}`
      )
        .then((response) => {
          if (!cancelled) setResults(response.results);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const openProject = async (rootPath: string, nodeId?: string) => {
    setBusy(rootPath);
    try {
      await onOpenProject(rootPath, nodeId);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-content space-y-6 px-5 py-6">
        <header>
          <p className="eyebrow">Workspace</p>
          <h1 className="mt-1.5 text-display font-semibold text-pulse-ink-1">Every project you track</h1>
          <p className="mt-1.5 max-w-[70ch] text-body text-pulse-ink-2">
            Each project keeps its own append-only log. This view reads them side by side — nothing is
            merged and no state is copied, so a project stays portable.
          </p>
        </header>

        {error && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-[8px] border border-red-500/25 bg-red-500/[0.07] px-3 py-2 text-caption text-pulse-danger"
          >
            <TriangleAlert size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}

        {payload && (
          <div className="flex flex-wrap items-stretch divide-y divide-pulse-hairline overflow-hidden rounded-[10px] border border-pulse-hairline bg-pulse-panel sm:flex-nowrap sm:divide-x sm:divide-y-0">
            <Metric label="projects" value={payload.totals.projects} emphasis />
            <Metric label="tasks" value={payload.totals.total} />
            <Metric label="open" value={payload.totals.open} emphasis />
            <Metric
              label="awaiting proof"
              value={payload.totals.awaitingProof}
              tone={payload.totals.awaitingProof > 0 ? 'attention' : undefined}
            />
            <Metric label="completed" value={payload.totals.completed} />
            <Metric
              label="milestones"
              value={
                payload.totals.milestonesTotal > 0
                  ? `${payload.totals.milestonesDone}/${payload.totals.milestonesTotal}`
                  : '—'
              }
            />
          </div>
        )}

        <section>
          <div className="mb-2 flex items-center gap-2">
            <h2 className="eyebrow">Project memory</h2>
            <span className="h-px flex-1 bg-pulse-hairline" aria-hidden="true" />
            <span className="text-micro text-pulse-ink-3">search titles, reasons, files, modules</span>
          </div>

          <div className="relative">
            <Search
              size={13}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-pulse-ink-3"
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="e.g. checkout, payments/webhook.ts, rounding"
              aria-label="Search every project"
              className="w-full rounded-[8px] border border-pulse-hairline bg-pulse-inset py-2 pl-9 pr-3 text-body text-pulse-ink-1 placeholder:text-pulse-ink-3 focus:border-pulse-primary"
            />
          </div>

          {results && results.length === 0 && (
            <p className="mt-2 text-caption text-pulse-ink-3">
              No task in any attached project mentions “{query.trim()}”.
            </p>
          )}

          {results && results.length > 0 && (
            <ul className="mt-2 overflow-hidden rounded-[8px] border border-pulse-hairline">
              {results.map((result) => (
                <li key={`${result.projectRoot}:${result.nodeId}`} className="border-b border-pulse-hairline last:border-0">
                  <button
                    type="button"
                    onClick={() => void openProject(result.projectRoot, result.nodeId)}
                    className="grid w-full grid-cols-[1fr_auto] items-center gap-2 bg-pulse-panel px-3 py-2 text-left transition-colors duration-fast ease-craft hover:bg-pulse-panel-raised"
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <StatusGlyph status={result.status} />
                        <span className="truncate text-caption text-pulse-ink-1">{result.title}</span>
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-[15px] text-micro text-pulse-ink-3">
                        <span className="flex items-center gap-1">
                          <FolderGit2 size={9} aria-hidden="true" />
                          {result.projectName}
                        </span>
                        <span className="font-mono">{result.percent}%</span>
                        {result.matchedOn.map((match) => (
                          <span key={match} className="flex items-center gap-1">
                            <FileCode2 size={9} aria-hidden="true" />
                            {match}
                          </span>
                        ))}
                      </span>
                    </span>
                    <ArrowUpRight size={12} className="text-pulse-ink-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <div className="mb-2 flex items-center gap-2">
            <h2 className="eyebrow">Projects</h2>
            <span className="h-px flex-1 bg-pulse-hairline" aria-hidden="true" />
            <span className="text-micro text-pulse-ink-3">{payload?.projects.length ?? 0} attached</span>
          </div>

          {!payload ? (
            <div className="h-[240px] rounded-[10px] border border-pulse-hairline bg-pulse-panel" aria-busy="true" />
          ) : (
            <div className="grid gap-3 xl:grid-cols-2">
              {payload.projects.map((project) => (
                <ProjectCard
                  key={project.rootPath}
                  project={project}
                  busy={busy === project.rootPath}
                  onOpen={() => void openProject(project.rootPath)}
                  onOpenNode={(nodeId) => void openProject(project.rootPath, nodeId)}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function ProjectCard({
  project,
  busy,
  onOpen,
  onOpenNode,
}: {
  project: WorkspaceProject;
  busy: boolean;
  onOpen: () => void;
  onOpenNode: (nodeId: string) => void;
}) {
  const progress = {
    source: project.progress.milestonesTotal > 0 ? ('milestones' as const) : ('stage' as const),
    done: project.progress.milestonesDone,
    total: project.progress.milestonesTotal,
    percent: project.progress.percent,
    pending: 0,
    pendingTitles: [],
    verified: false,
  };

  return (
    <article className={`panel flex flex-col p-4 ${project.active ? 'border-pulse-primary/40' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-pulse-hairline bg-pulse-panel-raised">
          <Layers size={13} className="text-pulse-ink-2" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 text-body font-semibold text-pulse-ink-1">
            <span className="truncate">{project.name}</span>
            {project.active && (
              <span className="shrink-0 rounded-[4px] bg-pulse-accent-soft px-1 text-micro font-medium text-pulse-primary">
                active
              </span>
            )}
          </h3>
          <p className="truncate font-mono text-micro text-pulse-ink-3" title={project.rootPath}>
            {trimPath(project.rootPath, 52)}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpen}
          disabled={busy || !project.exists}
          className="shrink-0 rounded-[6px] border border-pulse-hairline bg-pulse-panel-raised px-2.5 py-1.5 text-micro font-medium text-pulse-ink-1 transition-colors duration-fast ease-craft hover:border-pulse-hairline-strong disabled:opacity-40"
        >
          {busy ? 'Opening…' : 'Open'}
        </button>
      </div>

      {!project.exists ? (
        <p className="mt-3 rounded-[6px] border border-amber-500/25 bg-amber-500/[0.06] px-2.5 py-2 text-caption text-pulse-warn">
          No readable <code className="font-mono">.pulsegraph/graph.json</code> in this folder. Attach it
          from Connectors to create one.
        </p>
      ) : (
        <>
          {project.scopeSummary && (
            <p className="mt-2 line-clamp-2 text-caption leading-relaxed text-pulse-ink-2">
              {project.scopeSummary}
            </p>
          )}

          {project.techStack.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {project.techStack.slice(0, 6).map((tech) => (
                <span key={tech} className="chip border-pulse-hairline bg-white/[0.03] text-pulse-ink-3">
                  {tech}
                </span>
              ))}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-micro text-pulse-ink-3">
            <span>
              <span className="font-mono text-pulse-ink-1">{project.counts.total}</span> tasks
            </span>
            <span>
              <span className="font-mono text-pulse-ink-1">
                {project.counts.pending + project.counts.inProgress}
              </span>{' '}
              open
            </span>
            {project.counts.awaitingProof > 0 && (
              <span className="text-pulse-attention">
                {project.counts.awaitingProof} awaiting proof
              </span>
            )}
            {project.counts.unprovenCompleted > 0 && (
              <span className="text-pulse-warn">{project.counts.unprovenCompleted} unproven done</span>
            )}
          </div>

          <div className="mt-3">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-micro text-pulse-ink-3">
                {project.progress.milestonesTotal > 0
                  ? 'Milestone completion'
                  : 'Stage-estimated completion'}
              </span>
              <span className="font-mono text-micro text-pulse-ink-2">
                {project.progress.milestonesTotal > 0
                  ? `${project.progress.milestonesDone}/${project.progress.milestonesTotal}`
                  : `${project.progress.percent}%`}
              </span>
            </div>
            <ProgressBar progress={progress} />
          </div>

          {project.open.length > 0 && (
            <ul className="mt-3 space-y-1 border-t border-pulse-hairline pt-2">
              {project.open.map((node) => (
                <li key={node.id}>
                  <button
                    type="button"
                    onClick={() => onOpenNode(node.id)}
                    className="flex w-full items-center gap-2 rounded-[6px] px-1.5 py-1 text-left transition-colors duration-fast ease-craft hover:bg-white/[0.03]"
                  >
                    <StatusGlyph status={node.status} />
                    <span className="min-w-0 flex-1 truncate text-caption text-pulse-ink-2">
                      {node.title}
                    </span>
                    <span
                      className="shrink-0 text-micro"
                      style={{ color: accentFor(node.categories) }}
                      title={categoryLabel(node.categories)}
                    >
                      {node.percent}%
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </article>
  );
}

function Metric({
  label,
  value,
  emphasis,
  tone,
}: {
  label: string;
  value: number | string;
  emphasis?: boolean;
  tone?: 'attention';
}) {
  return (
    <div className="flex flex-1 flex-row items-baseline gap-2 px-3.5 py-2 leading-none sm:flex-col sm:justify-center sm:gap-1">
      <span
        className={`font-mono text-metric font-semibold tabular-nums ${
          tone === 'attention'
            ? 'text-pulse-attention'
            : emphasis
              ? 'text-pulse-ink-1'
              : 'text-pulse-ink-2'
        }`}
      >
        {value}
      </span>
      <span className="whitespace-nowrap text-micro text-pulse-ink-3">{label}</span>
    </div>
  );
}
