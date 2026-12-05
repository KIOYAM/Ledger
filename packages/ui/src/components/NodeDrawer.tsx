import { useEffect } from 'react';
import {
  ArrowRight,
  Bot,
  Check,
  Clock,
  FileCode2,
  GitBranch,
  Hash,
  Layers,
  PlayCircle,
  ShieldCheck,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { GraphEdge, TaskNode } from '../types';
import {
  CATEGORY_META,
  ORIGIN_META,
  PROOF_TYPE_LABEL,
  STATUS_META,
  accentFor,
  categoryLabel,
  isMixed,
} from '../lib/meta';
import { neighboursOf } from '../lib/layout';
import { formatDateTime, formatDuration, shortId } from '../lib/format';

export interface NodeDrawerProps {
  node: TaskNode;
  nodes: TaskNode[];
  edges: GraphEdge[];
  onClose: () => void;
  onSelect: (id: string) => void;
}

export default function NodeDrawer({ node, nodes, edges, onClose, onSelect }: NodeDrawerProps) {
  const accent = accentFor(node.categories);
  const status = STATUS_META[node.status];
  const origin = ORIGIN_META[node.origin];
  const { parents, children } = neighboursOf(node.id, nodes, edges);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const startedMs = node.timestamps.startedAt ? new Date(node.timestamps.startedAt).getTime() : null;
  const completedMs = node.timestamps.completedAt
    ? new Date(node.timestamps.completedAt).getTime()
    : null;

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <button
        type="button"
        aria-label="Close details"
        className="flex-1 bg-black/55 backdrop-blur-[1px]"
        onClick={onClose}
      />
      <aside className="animate-slide-in flex h-full w-full max-w-[460px] flex-col border-l border-pulse-border bg-[#0a111e] shadow-2xl">
        <header className="flex items-start gap-3 border-b border-pulse-border px-5 py-4">
          <span
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold"
            style={{ background: `${accent}22`, color: accent }}
          >
            {isMixed(node.categories) ? 'MIX' : CATEGORY_META[node.categories[0] ?? 'chore'].short.toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold leading-snug text-slate-100">{node.title}</h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="chip" style={{ background: status.tint, color: status.color, borderColor: `${status.color}44` }}>
                {status.label}
              </span>
              <span className="chip border-white/10 bg-white/5 text-slate-400">{categoryLabel(node.categories)}</span>
              <span className="chip border-white/10 bg-white/5" style={{ color: origin.color }}>
                {origin.label}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-white/5 hover:text-slate-200"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          <Section icon={Hash} title="Reason">
            <p className="text-[12.5px] leading-relaxed text-slate-300">{node.reason}</p>
          </Section>

          {node.workDone && (
            <Section icon={Check} title="Work done">
              <p className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-slate-300">
                {node.workDone}
              </p>
            </Section>
          )}

          <Section icon={node.proof?.verified ? ShieldCheck : ShieldAlert} title="Proof">
            {node.proof ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span
                    className="chip"
                    style={{
                      background: node.proof.verified ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)',
                      color: node.proof.verified ? '#22c55e' : '#ef4444',
                      borderColor: node.proof.verified ? 'rgba(34,197,94,0.35)' : 'rgba(239,68,68,0.35)',
                    }}
                  >
                    {node.proof.verified ? 'verified' : 'unverified'}
                  </span>
                  <span className="chip border-white/10 bg-white/5 text-slate-400">
                    {PROOF_TYPE_LABEL[node.proof.proofType] ?? node.proof.proofType}
                  </span>
                  {node.proof.commandOrHash && (
                    <code className="mono rounded bg-white/5 px-1.5 py-0.5 text-slate-400">
                      {node.proof.commandOrHash}
                    </code>
                  )}
                </div>
                <p className="text-[12px] text-slate-400">{node.proof.summary}</p>
                <pre className="max-h-64 overflow-auto rounded-lg border border-pulse-border/70 bg-black/40 p-3 font-mono text-[10.5px] leading-relaxed text-emerald-200/90">
{node.proof.rawEvidence}
                </pre>
              </div>
            ) : (
              <p className="text-[12px] text-slate-500">
                {node.status === 'completed'
                  ? 'This node was completed without recorded proof.'
                  : 'No proof yet — completion requires test/build/git evidence.'}
              </p>
            )}
          </Section>

          <Section icon={Layers} title="Impact areas">
            {node.impactAreas.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {node.impactAreas.map((area) => (
                  <span key={area} className="chip border-cyan-500/25 bg-cyan-500/10 text-cyan-300">
                    {area}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-[12px] text-slate-500">No impact areas recorded.</p>
            )}
          </Section>

          <Section icon={FileCode2} title={`Files touched (${node.filesTouched.length})`}>
            {node.filesTouched.length > 0 ? (
              <ul className="space-y-1">
                {node.filesTouched.map((file) => (
                  <li key={file} className="mono truncate rounded bg-white/5 px-2 py-1 text-slate-400">
                    {file}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[12px] text-slate-500">No files recorded.</p>
            )}
          </Section>

          <Section icon={Clock} title="Timeline">
            <dl className="space-y-1.5 text-[11.5px]">
              <TimeRow label="Created" value={formatDateTime(node.timestamps.createdAt)} />
              <TimeRow label="Started" value={formatDateTime(node.timestamps.startedAt)} />
              <TimeRow label="Completed" value={formatDateTime(node.timestamps.completedAt)} />
              <TimeRow label="Pushed" value={formatDateTime(node.timestamps.pushedAt)} />
              {startedMs !== null && completedMs !== null && (
                <TimeRow label="Duration" value={formatDuration(startedMs, completedMs)} />
              )}
            </dl>
          </Section>

          {(parents.length > 0 || children.length > 0) && (
            <Section icon={GitBranch} title="Connected nodes">
              <div className="space-y-1.5">
                {parents.map(({ node: parent, relation }) => (
                  <button
                    key={`p-${parent.id}`}
                    type="button"
                    onClick={() => onSelect(parent.id)}
                    className="flex w-full items-center gap-2 rounded-lg border border-pulse-border/60 bg-white/[0.02] px-2.5 py-1.5 text-left transition-colors hover:border-sky-500/40 hover:bg-sky-500/5"
                  >
                    <span className="mono text-[9px] uppercase text-slate-500">{relation}</span>
                    <span className="flex-1 truncate text-[11.5px] text-slate-300">{parent.title}</span>
                    <ArrowRight size={11} className="text-slate-600" />
                  </button>
                ))}
                {children.map(({ node: child, relation }) => (
                  <button
                    key={`c-${child.id}`}
                    type="button"
                    onClick={() => onSelect(child.id)}
                    className="flex w-full items-center gap-2 rounded-lg border border-pulse-border/60 bg-white/[0.02] px-2.5 py-1.5 text-left transition-colors hover:border-sky-500/40 hover:bg-sky-500/5"
                  >
                    <PlayCircle size={11} className="text-purple-400" />
                    <span className="flex-1 truncate text-[11.5px] text-slate-300">{child.title}</span>
                    <span className="mono text-[9px] uppercase text-slate-500">{relation}</span>
                  </button>
                ))}
              </div>
            </Section>
          )}
        </div>

        <footer className="flex items-center gap-3 border-t border-pulse-border px-5 py-3 text-[10.5px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <Bot size={11} /> {node.agentTool}
          </span>
          <code className="mono truncate">{shortId(node.id)}</code>
          <span className="ml-auto inline-flex items-center gap-1">
            <Hash size={10} /> {node.filesTouched.length} file(s)
          </span>
        </footer>
      </aside>
    </div>
  );
}

function Section({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Clock;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h3 className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
        <Icon size={11} /> {title}
      </h3>
      {children}
    </section>
  );
}

function TimeRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-white/5 pb-1.5 last:border-0">
      <dt className="text-slate-500">{label}</dt>
      <dd className="mono text-right text-slate-300">{value}</dd>
    </div>
  );
}
