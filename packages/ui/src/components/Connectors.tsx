import { useCallback, useEffect, useRef, useState } from 'react';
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
  SkillDiscovery,
  SkillInjectionResult,
} from '../types';
import { ApiError, apiGet, apiPost } from '../lib/api';
import { trimPath } from '../lib/format';
import SkillsPanel from './SkillsPanel';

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
  connected: { label: 'Connected', className: 'border-emerald-500/25 bg-emerald-500/[0.08] text-pulse-ok' },
  detected: { label: 'Detected', className: 'border-sky-500/25 bg-sky-500/[0.08] text-pulse-primary' },
  not_found: { label: 'Not found', className: 'border-pulse-hairline bg-white/[0.03] text-pulse-ink-3' },
};

const ACTION_STYLE: Record<ConnectorPlan['changes'][number]['action'], string> = {
  create: 'border-emerald-500/25 bg-emerald-500/[0.08] text-pulse-ok',
  update: 'border-amber-500/25 bg-amber-500/[0.08] text-pulse-warn',
  unchanged: 'border-pulse-hairline bg-white/[0.03] text-pulse-ink-3',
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
  const [skills, setSkills] = useState<SkillDiscovery | null>(null);
  const [skillScope, setSkillScope] = useState<'project' | 'global'>('project');
  const [skillResult, setSkillResult] = useState<SkillInjectionResult | null>(null);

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

  const loadSkills = useCallback(async () => {
    try {
      setSkills(await apiGet<SkillDiscovery>('/api/skills'));
    } catch {
      setSkills(null);
    }
  }, []);

  useEffect(() => {
    if (staticMode) return;
    void loadTools();
    void loadProjects();
    void loadSkills();
  }, [loadProjects, loadTools, loadSkills, staticMode, data?.project.rootPath]);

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

  const injectSkills = async () => {
    setBusy('skills');
    setError(null);
    setNotice(null);
    setSkillResult(null);
    try {
      const result = await apiPost<SkillInjectionResult>('/api/skills/inject', {
        scope: skillScope,
        approved: true,
      });
      setSkillResult(result);
      await loadSkills();
      setNotice(
        `Skill written to ${result.written.filter((item) => item.action !== 'unchanged').length} folder(s) for ${skillScope} scope.`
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
      <div className="h-full overflow-y-auto px-5 py-10">
        <div className="mx-auto max-w-[560px] panel p-5">
          <Plug size={16} className="text-pulse-ink-3" aria-hidden="true" />
          <h2 className="mt-2 text-body font-semibold text-pulse-ink-1">Standalone snapshot</h2>
          <p className="mt-1 text-caption text-pulse-ink-2">
            Connectors and project switching need the live dashboard. Run{' '}
            <code className="rounded-[4px] border border-pulse-hairline bg-pulse-inset px-1 font-mono text-caption text-pulse-ink-1">
              pulsegraph ui
            </code>{' '}
            to reconnect.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-content space-y-7 px-5 py-6">
        <header>
          <p className="eyebrow">Workspace</p>
          <h1 className="mt-1.5 text-display font-semibold text-pulse-ink-1">Connectors &amp; projects</h1>
          <p className="mt-1.5 max-w-[68ch] text-body text-pulse-ink-2">
            Every change below is previewed as a diff first. PulseGraph backs up each file it touches,
            writes outside the project only where the tool itself requires it, and records an audit trail.
          </p>
        </header>

        {(error || notice) && (
          <div
            role="status"
            className={`flex items-start gap-2 rounded-[8px] border px-3 py-2 text-caption ${
              error
                ? 'border-red-500/25 bg-red-500/[0.07] text-pulse-danger'
                : 'border-emerald-500/25 bg-emerald-500/[0.07] text-pulse-ok'
            }`}
          >
            {error ? (
              <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
            ) : (
              <Check size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
            )}
            <span className="flex-1 whitespace-pre-wrap">{error ?? notice}</span>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setNotice(null);
              }}
              aria-label="Dismiss message"
              className="shrink-0 rounded-[4px] p-0.5 hover:bg-white/[0.06]"
            >
              <X size={12} aria-hidden="true" />
            </button>
          </div>
        )}

        <Section
          title="Project"
          aside={
            <span className="flex items-center gap-1 font-mono text-micro text-pulse-ink-3">
              <Layers size={10} aria-hidden="true" /> {data?.counts.total ?? 0} nodes
            </span>
          }
        >
          <div className="panel p-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-pulse-hairline bg-pulse-panel-raised">
                <FolderOpen size={13} className="text-pulse-ink-2" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-body font-semibold text-pulse-ink-1">
                  {data?.project.name ?? 'No project attached'}
                </h3>
                <p className="mt-0.5 break-all font-mono text-caption text-pulse-ink-3">
                  {data?.project.rootPath ?? '—'}
                </p>
                {data?.project.scopeSummary && (
                  <p className="mt-2 max-w-[80ch] text-caption leading-relaxed text-pulse-ink-2">
                    {data.project.scopeSummary}
                  </p>
                )}
                {data && data.project.techStack.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {data.project.techStack.map((tech) => (
                      <span key={tech} className="chip border-pulse-hairline bg-white/[0.03] text-pulse-ink-3">
                        {tech}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-pulse-hairline pt-3">
              <input
                value={attachPath}
                onChange={(event) => setAttachPath(event.target.value)}
                placeholder="Path to another project folder"
                aria-label="Path to attach"
                className="min-w-[220px] flex-1 rounded-[6px] border border-pulse-hairline bg-pulse-inset px-2.5 py-1.5 font-mono text-caption text-pulse-ink-1 placeholder:text-pulse-ink-3 focus:border-pulse-primary"
              />
              <button
                type="button"
                onClick={() => void attach(attachPath)}
                disabled={busy === 'attach' || attachPath.trim().length === 0}
                className="rounded-[6px] border border-pulse-hairline bg-pulse-panel-raised px-3 py-1.5 text-micro font-medium text-pulse-ink-1 transition-colors duration-fast ease-craft hover:border-pulse-hairline-strong disabled:opacity-40"
              >
                {busy === 'attach' ? 'Attaching…' : 'Attach & switch'}
              </button>
            </div>

            {projects.length > 1 && (
              <ul className="mt-3 space-y-1 border-t border-pulse-hairline pt-3">
                {projects.map((project) => {
                  const active = project.rootPath === data?.project.rootPath;
                  return (
                    <li key={project.rootPath}>
                      <button
                        type="button"
                        disabled={active}
                        onClick={() => void attach(project.rootPath)}
                        className={`flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-left transition-colors duration-fast ease-craft ${
                          active
                            ? 'bg-pulse-accent-soft text-pulse-ink-1'
                            : 'text-pulse-ink-2 hover:bg-white/[0.03]'
                        }`}
                        title={project.rootPath}
                      >
                        <span
                          className={`h-[6px] w-[6px] shrink-0 rounded-full ${
                            active ? 'bg-pulse-primary' : 'bg-pulse-hairline-strong'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate text-caption">{project.name}</span>
                        {active && <span className="text-micro text-pulse-ink-3">active</span>}
                        <span className="ml-auto shrink-0 font-mono text-micro text-pulse-ink-3">
                          {trimPath(project.rootPath, 38)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Section>

        <Section title="Mid-project bootstrap">
          <div className="panel flex flex-wrap items-start gap-4 p-4">
            <div className="min-w-0 flex-1">
              <h3 className="flex items-center gap-1.5 text-body font-semibold text-pulse-ink-1">
                <ScanSearch size={13} className="text-pulse-ink-2" aria-hidden="true" />
                Reconstruct history from git
              </h3>
              <p className="mt-1 max-w-[76ch] text-caption leading-relaxed text-pulse-ink-2">
                Reads the last 80 commits, manifests, README and TODO/FIXME markers. Historical nodes
                carry a commit hash as proof; open markers become pending work. Deterministic — no model
                is involved.
              </p>
              {data?.project.bootstrapped && (
                <p className="mt-1.5 text-micro text-pulse-ink-3">
                  Already bootstrapped. Running again rebuilds the graph from the same evidence.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void bootstrap()}
              disabled={busy === 'bootstrap'}
              className="flex shrink-0 items-center gap-1.5 rounded-[6px] border border-pulse-hairline bg-pulse-panel-raised px-3 py-1.5 text-micro font-medium text-pulse-ink-1 transition-colors duration-fast ease-craft hover:border-pulse-hairline-strong disabled:opacity-40"
            >
              <ScanSearch size={12} aria-hidden="true" />
              {busy === 'bootstrap' ? 'Scanning…' : 'Bootstrap project'}
            </button>
          </div>
        </Section>

        <SkillsPanel refreshKey={data?.project.rootPath} />

        <Section
          title="AI tool connectors"
          aside={<span className="text-micro text-pulse-ink-3">backup → merge MCP entry → skill + rules</span>}
        >
          <div className="grid gap-3 md:grid-cols-2">
            {tools === null
              ? Array.from({ length: 4 }).map((_, index) => (
                  <div
                    key={index}
                    aria-hidden="true"
                    className="h-[196px] rounded-[10px] border border-pulse-hairline bg-pulse-panel"
                  />
                ))
              : tools.map((tool) => {
                  const style = STATUS_STYLE[tool.status];
                  return (
                    <article key={tool.id} className="panel flex flex-col p-4">
                      <div className="flex items-center gap-2">
                        <h3 className="text-body font-semibold text-pulse-ink-1">{tool.name}</h3>
                        <span className={`chip ml-auto ${style.className}`}>{style.label}</span>
                      </div>
                      <p className="mt-1 text-caption leading-relaxed text-pulse-ink-2">{tool.tagline}</p>

                      <ul className="panel-inset mt-3 divide-y divide-pulse-hairline">
                        {tool.configs.map((config) => (
                          <li
                            key={config.path}
                            className="flex items-center gap-2 px-2.5 py-1.5 text-micro text-pulse-ink-3"
                            title={config.path}
                          >
                            <span
                              className={`h-[6px] w-[6px] shrink-0 rounded-full ${
                                config.hasPulseGraphEntry
                                  ? 'bg-pulse-ok'
                                  : config.exists
                                    ? 'bg-pulse-warn'
                                    : 'bg-pulse-hairline-strong'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="truncate font-mono">{trimPath(config.path, 42)}</span>
                            <span className="ml-auto shrink-0 uppercase">{config.scope}</span>
                          </li>
                        ))}
                      </ul>

                      <div className="mt-2 flex flex-wrap gap-1">
                        <span className="chip border-pulse-hairline bg-white/[0.03] text-pulse-ink-3">
                          <FileCode2 size={10} aria-hidden="true" /> skill{' '}
                          {tool.skillExists ? 'present' : 'missing'}
                        </span>
                        <span className="chip border-pulse-hairline bg-white/[0.03] text-pulse-ink-3">
                          rules {tool.rulesInjected ? 'injected' : 'pending'}
                        </span>
                      </div>

                      <div className="mt-auto flex items-center gap-2 pt-3">
                        <button
                          type="button"
                          onClick={() => void preview(tool.id)}
                          disabled={busy === tool.id}
                          className="flex items-center gap-1.5 rounded-[6px] border border-pulse-hairline bg-pulse-panel-raised px-2.5 py-1.5 text-micro font-medium text-pulse-ink-1 transition-colors duration-fast ease-craft hover:border-pulse-hairline-strong disabled:opacity-40"
                        >
                          <Terminal size={11} aria-hidden="true" />
                          {busy === tool.id ? 'Planning…' : 'Preview changes'}
                        </button>
                        <a
                          href={tool.docsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="ml-auto flex items-center gap-1 text-micro text-pulse-ink-3 hover:text-pulse-ink-1"
                        >
                          docs <ExternalLink size={9} aria-hidden="true" />
                        </a>
                      </div>
                    </article>
                  );
                })}
          </div>
        </Section>

        <Section title="Offline report">
          <div className="panel flex flex-wrap items-center gap-3 p-4">
            <span className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-pulse-hairline bg-pulse-panel-raised">
              <Download size={14} className="text-pulse-ink-2" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-body font-semibold text-pulse-ink-1">One self-contained HTML file</h3>
              <p className="text-caption text-pulse-ink-2">
                Full graph, proof evidence and timeline. Opens without the server, safe to commit.
              </p>
            </div>
            <a
              href="/api/report"
              className="flex items-center gap-1.5 rounded-[6px] border border-pulse-hairline bg-pulse-panel-raised px-3 py-1.5 text-micro font-medium text-pulse-ink-1 transition-colors duration-fast ease-craft hover:border-pulse-hairline-strong"
            >
              <Download size={11} aria-hidden="true" /> Download report.html
            </a>
          </div>
        </Section>

        {applyResult && (
          <Section title="Last connector run">
            <div className="panel-inset divide-y divide-pulse-hairline text-caption">
              {applyResult.applied.map((item) => (
                <p key={item.path} className="truncate px-3 py-1.5 font-mono text-pulse-ink-2">
                  {item.action} · {item.path}
                </p>
              ))}
              {applyResult.backups.map((backup) => (
                <p key={backup} className="truncate px-3 py-1.5 font-mono text-pulse-ink-3">
                  backup · {backup}
                </p>
              ))}
              <p className="truncate px-3 py-1.5 font-mono text-pulse-ink-3">audit · {applyResult.auditPath}</p>
            </div>
          </Section>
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

function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="eyebrow">{title}</h2>
        <span className="h-px flex-1 bg-pulse-hairline" aria-hidden="true" />
        {aside}
      </div>
      {children}
    </section>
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
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close preview"
        tabIndex={-1}
        className="absolute inset-0 bg-[color:var(--pg-scrim)]"
        onClick={onCancel}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pg-plan-title"
        className="relative flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-[10px] border border-pulse-hairline bg-pulse-canvas"
        style={{ boxShadow: '0 40px 90px -40px rgba(0, 0, 0, 0.95)' }}
      >
        <header className="flex items-start gap-3 border-b border-pulse-hairline px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="eyebrow">Preview</p>
            <h2 id="pg-plan-title" className="mt-1 text-body font-semibold text-pulse-ink-1">
              {plan.toolName}
            </h2>
            <p className="mt-0.5 break-all font-mono text-micro text-pulse-ink-3">{plan.launcherDisplay}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onCancel}
            aria-label="Close preview"
            className="flex h-7 w-7 items-center justify-center rounded-[6px] text-pulse-ink-3 transition-colors duration-fast hover:bg-white/[0.05] hover:text-pulse-ink-1"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {plan.warnings.map((warning) => (
            <p
              key={warning}
              className="flex items-start gap-2 rounded-[6px] border border-amber-500/25 bg-amber-500/[0.07] px-2.5 py-2 text-caption text-pulse-warn"
            >
              <AlertTriangle size={12} className="mt-0.5 shrink-0" aria-hidden="true" /> {warning}
            </p>
          ))}
          {!plan.safe && (
            <p className="rounded-[6px] border border-red-500/25 bg-red-500/[0.07] px-2.5 py-2 text-caption text-pulse-danger">
              Blocked: an existing config could not be parsed safely, so nothing will be written.
            </p>
          )}

          {plan.changes.map((change) => (
            <article key={change.path} className="overflow-hidden rounded-[8px] border border-pulse-hairline">
              <header className="flex flex-wrap items-center gap-2 border-b border-pulse-hairline bg-pulse-panel px-3 py-2">
                <span className={`chip ${ACTION_STYLE[change.action]}`}>{change.action}</span>
                <span className="min-w-0 flex-1 truncate font-mono text-micro text-pulse-ink-2" title={change.path}>
                  {change.path}
                </span>
                <span className="text-micro uppercase text-pulse-ink-3">{change.kind}</span>
              </header>
              <p className="bg-pulse-panel px-3 py-1.5 text-micro text-pulse-ink-3">{change.note}</p>
              <pre className="max-h-44 overflow-auto border-t border-pulse-hairline bg-pulse-inset px-3 py-2 font-mono text-micro leading-relaxed text-pulse-ink-2">
{change.after.slice(0, 2400)}
{change.after.length > 2400 ? '\n… (truncated preview)' : ''}
              </pre>
            </article>
          ))}
        </div>

        <footer className="flex flex-wrap items-center gap-2 border-t border-pulse-hairline px-4 py-3">
          <p className="flex-1 text-micro text-pulse-ink-3">
            A timestamped <code className="font-mono">.pulsegraph-backup-*</code> copy is written before
            any existing file is changed.
          </p>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-[6px] border border-pulse-hairline px-3 py-1.5 text-micro text-pulse-ink-2 transition-colors duration-fast hover:text-pulse-ink-1"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onApply}
            disabled={busy || !plan.safe}
            className="flex items-center gap-1.5 rounded-[6px] border border-emerald-500/30 bg-emerald-500/[0.12] px-3 py-1.5 text-micro font-medium text-pulse-ok transition-colors duration-fast ease-craft hover:bg-emerald-500/20 disabled:opacity-40"
          >
            <PlugZap size={11} aria-hidden="true" />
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
