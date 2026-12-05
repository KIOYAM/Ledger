import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  ExternalLink,
  FileCode2,
  FolderOpen,
  Layers,
  Plug,
  PlugZap,
  ScanSearch,
  Terminal,
  X,
} from 'lucide-react';
import type {
  BootstrapResult,
  ConnectorApplyResult,
  ConnectorPlan,
  DetectedTool,
  GraphPayload,
} from '../types';
import { ApiError, apiGet, apiPost } from '../lib/api';
import { trimPath } from '../lib/format';

interface RegisteredProject {
  name: string;
  rootPath: string;
  attachedAt: string;
  lastOpenedAt: string;
  bootstrapped: boolean;
}

export interface ConnectorsProps {
  data: GraphPayload | null;
  staticMode: boolean;
  onReload: () => Promise<void>;
}

const STATUS_STYLE: Record<DetectedTool['status'], { label: string; className: string }> = {
  connected: { label: 'Connected', className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' },
  detected: { label: 'Detected', className: 'border-sky-500/30 bg-sky-500/10 text-sky-300' },
  not_found: { label: 'Not found', className: 'border-slate-500/30 bg-slate-500/10 text-slate-400' },
};

const ACTION_STYLE: Record<ConnectorPlan['changes'][number]['action'], string> = {
  create: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  update: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  unchanged: 'border-slate-500/30 bg-slate-500/10 text-slate-400',
};

export default function Connectors({ data, staticMode, onReload }: ConnectorsProps) {
  const [tools, setTools] = useState<DetectedTool[] | null>(null);
  const [projects, setProjects] = useState<RegisteredProject[]>([]);
  const [plan, setPlan] = useState<ConnectorPlan | null>(null);
  const [applyResult, setApplyResult] = useState<ConnectorApplyResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [attachPath, setAttachPath] = useState('');

  const loadTools = useCallback(async () => {
    try {
      const response = await apiGet<{ tools: DetectedTool[] }>('/api/connectors');
      setTools(response.tools);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, []);

  const loadProjects = useCallback(async () => {
    try {
      const response = await apiGet<{ active: string; projects: RegisteredProject[] }>('/api/projects');
      setProjects(response.projects);
    } catch {
      setProjects([]);
    }
  }, []);

  useEffect(() => {
    if (staticMode) return;
    void loadTools();
    void loadProjects();
  }, [loadProjects, loadTools, staticMode, data?.project.rootPath]);

  const preview = async (toolId: DetectedTool['id']) => {
    setBusy(toolId);
    setError(null);
    setNotice(null);
    setApplyResult(null);
    try {
      setPlan(await apiPost<ConnectorPlan>('/api/connectors/preview', { toolId }));
    } catch (cause) {
      setError(describe(cause));
    } finally {
      setBusy(null);
    }
  };

  const apply = async () => {
    if (!plan) return;
    setBusy(plan.toolId);
    setError(null);
    try {
      const result = await apiPost<ConnectorApplyResult>('/api/connectors/apply', {
        toolId: plan.toolId,
        approved: true,
      });
      setApplyResult(result);
      setPlan(null);
      await loadTools();
      setNotice(
        `Connected ${plan.toolName}. ${result.applied.length} file(s) written, ${result.backups.length} backup(s) created.`
      );
    } catch (cause) {
      setError(describe(cause));
    } finally {
      setBusy(null);
    }
  };

  const bootstrap = async () => {
    setBusy('bootstrap');
    setError(null);
    setNotice(null);
    try {
      const result = await apiPost<BootstrapResult>('/api/bootstrap', {});
      await onReload();
      await loadProjects();
      setNotice(
        `Bootstrapped ${result.digest.projectName}: ${result.historicalNodes} historical + ${result.pendingNodes} pending node(s) from ${result.digest.commitsScanned} commit(s).`
      );
    } catch (cause) {
      setError(describe(cause));
    } finally {
      setBusy(null);
    }
  };

  const attach = async (path: string) => {
    if (!path.trim()) return;
    setBusy('attach');
    setError(null);
    setNotice(null);
    try {
      await apiPost('/api/attach', { path: path.trim() });
      await onReload();
      await loadProjects();
      await loadTools();
      setAttachPath('');
      setNotice(`Attached ${path.trim()}`);
    } catch (cause) {
      setError(describe(cause));
    } finally {
      setBusy(null);
    }
  };

  if (staticMode) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="panel max-w-md p-6 text-center">
          <Plug size={22} className="mx-auto text-slate-600" />
          <h2 className="mt-3 text-[13px] font-semibold text-slate-200">Standalone report</h2>
          <p className="mt-2 text-[11.5px] leading-relaxed text-slate-500">
            This is an offline snapshot — connectors and project switching need the live dashboard.
            Run <code className="mono rounded bg-white/5 px-1">pulsegraph ui</code> to reconnect.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto px-4 py-4">
      <div className="mx-auto max-w-5xl space-y-4">
        {(error || notice) && (
          <div
            className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[11.5px] ${
              error
                ? 'border-red-500/30 bg-red-500/10 text-red-300'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
            }`}
          >
            {error ? <AlertTriangle size={13} className="mt-0.5" /> : <Check size={13} className="mt-0.5" />}
            <span className="flex-1 whitespace-pre-wrap">{error ?? notice}</span>
            <button type="button" onClick={() => { setError(null); setNotice(null); }} aria-label="Dismiss">
              <X size={12} />
            </button>
          </div>
        )}

        <section className="panel p-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/10 text-sky-300">
              <FolderOpen size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[12.5px] font-semibold text-slate-200">Project</h2>
              <p className="mono mt-1 break-all text-[10.5px] text-slate-500">
                {data?.project.rootPath ?? '—'}
              </p>
              {data?.project.scopeSummary && (
                <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
                  {data.project.scopeSummary}
                </p>
              )}
              {data && data.project.techStack.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {data.project.techStack.map((tech) => (
                    <span key={tech} className="chip border-white/10 bg-white/5 text-slate-400">
                      {tech}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <span className="chip border-white/10 bg-white/5 text-slate-400">
              <Layers size={11} /> {data?.counts.total ?? 0} nodes
            </span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-pulse-border/60 pt-3">
            <input
              value={attachPath}
              onChange={(event) => setAttachPath(event.target.value)}
              placeholder="D:\path\to\another\project"
              className="min-w-[240px] flex-1 rounded-lg border border-pulse-border bg-[#0b1220] px-2.5 py-1.5 font-mono text-[11px] text-slate-200 outline-none placeholder:text-slate-600 focus:border-sky-500/50"
            />
            <button
              type="button"
              onClick={() => void attach(attachPath)}
              disabled={busy === 'attach' || attachPath.trim().length === 0}
              className="rounded-lg border border-pulse-border bg-pulse-surface px-3 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:border-sky-500/40 disabled:opacity-40"
            >
              {busy === 'attach' ? 'Attaching…' : 'Attach & switch'}
            </button>
          </div>

          {projects.length > 1 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {projects
                .filter((project) => project.rootPath !== data?.project.rootPath)
                .map((project) => (
                  <button
                    key={project.rootPath}
                    type="button"
                    onClick={() => void attach(project.rootPath)}
                    className="chip border-pulse-border bg-white/[0.02] text-slate-400 transition-colors hover:border-sky-500/40 hover:text-sky-300"
                    title={project.rootPath}
                  >
                    {project.name}
                  </button>
                ))}
            </div>
          )}
        </section>

        <section className="panel p-4">
          <div className="mb-3 flex items-center gap-2">
            <ScanSearch size={14} className="text-purple-300" />
            <h2 className="text-[12.5px] font-semibold text-slate-200">Mid-project bootstrap</h2>
            <span className="chip border-white/10 bg-white/5 text-slate-500">git + filesystem</span>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-500">
            Deterministically reconstruct history from the last 80 commits, manifests, README and
            TODO/FIXME markers. Creates historical nodes (with commit proof) and pending nodes, then
            wires the starting graph. No model involved — nothing is invented.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void bootstrap()}
              disabled={busy === 'bootstrap'}
              className="flex items-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-500/15 px-3 py-1.5 text-[11px] font-medium text-purple-200 transition-colors hover:bg-purple-500/25 disabled:opacity-50"
            >
              <ScanSearch size={12} />
              {busy === 'bootstrap' ? 'Scanning…' : 'Bootstrap existing project'}
            </button>
            {data?.project.bootstrapped && (
              <span className="text-[10.5px] text-slate-500">Already bootstrapped — run again to rebuild.</span>
            )}
          </div>
        </section>

        <section>
          <div className="mb-2 flex items-center gap-2 px-1">
            <PlugZap size={14} className="text-sky-300" />
            <h2 className="text-[12.5px] font-semibold text-slate-200">AI tool connectors</h2>
            <span className="text-[10px] text-slate-500">
              backup → merge MCP entry → inject skill + rules
            </span>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {tools === null
              ? Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="panel h-40 animate-pulse" />
                ))
              : tools.map((tool) => {
                  const style = STATUS_STYLE[tool.status];
                  return (
                    <article key={tool.id} className="panel flex flex-col p-4">
                      <div className="flex items-start gap-2">
                        <h3 className="text-[12.5px] font-semibold text-slate-200">{tool.name}</h3>
                        <span className={`chip ml-auto ${style.className}`}>{style.label}</span>
                      </div>
                      <p className="mt-1 text-[10.5px] leading-relaxed text-slate-500">{tool.tagline}</p>

                      <ul className="mt-2.5 space-y-1">
                        {tool.configs.map((config) => (
                          <li
                            key={config.path}
                            className="flex items-center gap-1.5 text-[10px] text-slate-500"
                            title={config.path}
                          >
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                config.hasPulseGraphEntry
                                  ? 'bg-emerald-400'
                                  : config.exists
                                    ? 'bg-amber-400'
                                    : 'bg-slate-600'
                              }`}
                            />
                            <span className="mono truncate">{trimPath(config.path, 42)}</span>
                            <span className="ml-auto shrink-0 text-[9px] uppercase tracking-wide text-slate-600">
                              {config.scope}
                            </span>
                          </li>
                        ))}
                      </ul>

                      <div className="mt-2 flex flex-wrap gap-1">
                        <span className="chip border-white/10 bg-white/5 text-slate-500">
                          <FileCode2 size={10} /> skill {tool.skillExists ? 'present' : 'missing'}
                        </span>
                        <span className="chip border-white/10 bg-white/5 text-slate-500">
                          rules {tool.rulesInjected ? 'injected' : 'pending'}
                        </span>
                      </div>

                      <div className="mt-auto flex items-center gap-2 pt-3">
                        <button
                          type="button"
                          onClick={() => void preview(tool.id)}
                          disabled={busy === tool.id}
                          className="flex items-center gap-1.5 rounded-lg border border-pulse-border bg-pulse-surface px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:border-sky-500/40 hover:text-sky-200 disabled:opacity-50"
                        >
                          <Terminal size={11} />
                          {busy === tool.id ? 'Planning…' : 'Preview changes'}
                        </button>
                        <a
                          href={tool.docsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="ml-auto flex items-center gap-1 text-[10px] text-slate-500 hover:text-slate-300"
                        >
                          docs <ExternalLink size={9} />
                        </a>
                      </div>
                    </article>
                  );
                })}
          </div>
        </section>

        <section className="panel flex flex-wrap items-center gap-3 p-4">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-300">
            <Download size={15} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[12.5px] font-semibold text-slate-200">Standalone HTML report</h2>
            <p className="text-[10.5px] text-slate-500">
              One self-contained file with the full graph, proof evidence and timeline. Works offline.
            </p>
          </div>
          <a
            href="/api/report"
            className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-medium text-emerald-200 transition-colors hover:bg-emerald-500/20"
          >
            <Download size={12} /> Download report.html
          </a>
        </section>

        {applyResult && (
          <section className="panel p-4">
            <h2 className="text-[12px] font-semibold text-emerald-300">Connector applied</h2>
            <ul className="mt-2 space-y-1 text-[10.5px] text-slate-400">
              {applyResult.applied.map((item) => (
                <li key={item.path} className="mono truncate">
                  ✓ {item.action} · {item.path}
                </li>
              ))}
              {applyResult.backups.map((backup) => (
                <li key={backup} className="mono truncate text-slate-500">
                  ↺ backup · {backup}
                </li>
              ))}
              <li className="text-slate-500">audit · {applyResult.auditPath}</li>
            </ul>
          </section>
        )}
      </div>

      {plan && (
        <PlanModal
          plan={plan}
          busy={busy === plan.toolId}
          onCancel={() => setPlan(null)}
          onApply={() => void apply()}
        />
      )}
    </div>
  );
}

function PlanModal({
  plan,
  busy,
  onCancel,
  onApply,
}: {
  plan: ConnectorPlan;
  busy: boolean;
  onCancel: () => void;
  onApply: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button type="button" aria-label="Close preview" className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={onCancel} />
      <div className="relative flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-pulse-border bg-[#0a111e] shadow-2xl">
        <header className="flex items-start gap-3 border-b border-pulse-border px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[13px] font-semibold text-slate-100">Preview — {plan.toolName}</h2>
            <p className="mono mt-1 break-all text-[10px] text-slate-500">{plan.launcherDisplay}</p>
          </div>
          <button type="button" onClick={onCancel} className="rounded p-1 text-slate-500 hover:bg-white/5 hover:text-slate-200">
            <X size={14} />
          </button>
        </header>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {plan.warnings.map((warning) => (
            <p key={warning} className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[10.5px] text-amber-300">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" /> {warning}
            </p>
          ))}
          {!plan.safe && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-2 text-[10.5px] text-red-300">
              This plan is blocked because an existing config could not be parsed safely.
            </p>
          )}

          {plan.changes.map((change) => (
            <article key={change.path} className="rounded-lg border border-pulse-border/70 bg-[#0d1524]">
              <header className="flex flex-wrap items-center gap-2 border-b border-pulse-border/60 px-3 py-2">
                <span className={`chip ${ACTION_STYLE[change.action]}`}>{change.action}</span>
                <span className="mono truncate text-[10.5px] text-slate-300" title={change.path}>
                  {change.path}
                </span>
                <span className="ml-auto text-[9.5px] uppercase tracking-wide text-slate-500">
                  {change.kind}
                </span>
              </header>
              <p className="px-3 py-1.5 text-[10.5px] text-slate-500">{change.note}</p>
              <pre className="max-h-44 overflow-auto border-t border-pulse-border/50 bg-black/40 px-3 py-2 font-mono text-[10px] leading-relaxed text-slate-400">
{change.after.slice(0, 2400)}
{change.after.length > 2400 ? '\n… (truncated preview)' : ''}
              </pre>
            </article>
          ))}
        </div>

        <footer className="flex items-center gap-2 border-t border-pulse-border px-4 py-3">
          <p className="flex-1 text-[10px] text-slate-500">
            A timestamped <code className="mono">.pulsegraph-backup-*</code> copy is written before any existing file is changed.
          </p>
          <button type="button" onClick={onCancel} className="rounded-lg border border-pulse-border px-3 py-1.5 text-[11px] text-slate-400 hover:text-slate-200">
            Cancel
          </button>
          <button
            type="button"
            onClick={onApply}
            disabled={busy || !plan.safe}
            className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-medium text-emerald-200 transition-colors hover:bg-emerald-500/25 disabled:opacity-40"
          >
            <PlugZap size={12} />
            {busy ? 'Connecting…' : 'Connect & inject skill'}
          </button>
        </footer>
      </div>
    </div>
  );
}

function describe(cause: unknown): string {
  if (cause instanceof ApiError) return cause.message;
  return cause instanceof Error ? cause.message : String(cause);
}
