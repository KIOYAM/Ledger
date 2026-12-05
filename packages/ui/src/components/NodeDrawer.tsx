import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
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
import { formatDateTime, formatDuration, formatTime, shortId } from '../lib/format';
import { taskProgress } from '../lib/progress';
import { ProgressBar } from './Progress';

export interface NodeDrawerProps {
  node: TaskNode;
  nodes: TaskNode[];
  edges: GraphEdge[];
  onClose: () => void;
  onSelect: (id: string) => void;
}

const FOCUSABLE = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export default function NodeDrawer({ node, nodes, edges, onClose, onSelect }: NodeDrawerProps) {
  const accent = accentFor(node.categories);
  const status = STATUS_META[node.status];
  const origin = ORIGIN_META[node.origin];
  const { parents, children } = neighboursOf(node.id, nodes, edges);
  const panelRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  // Modal contract: focus moves in, Tab stays in, Escape closes, focus returns.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null
      );
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, [onClose]);

  /**
   * One signature effect for this view: the panel slides in and its sections
   * follow it, 6px each, so the eye lands on the title before the body. Nothing
   * animates under reduced-motion — the final state is simply set.
   */
  useGSAP(
    () => {
      const media = gsap.matchMedia();
      media.add('(prefers-reduced-motion: no-preference)', () => {
        gsap
          .timeline({ defaults: { ease: 'power2.out' } })
          .from(panelRef.current, { x: 28, opacity: 0, duration: 0.3 })
          .from(
            '[data-drawer-reveal]',
            { y: 6, opacity: 0, duration: 0.24, stagger: 0.035, clearProps: 'opacity,transform' },
            0.06
          )
          // Verified proof is the one state worth a distinct beat: it settles
          // into place instead of merely appearing.
          .from(
            '[data-proof-stamp]',
            {
              scale: 0.975,
              opacity: 0,
              transformOrigin: 'left top',
              duration: 0.3,
              ease: 'power2.out',
              clearProps: 'opacity,transform',
            },
            0.12
          );
      });
      media.add('(prefers-reduced-motion: reduce)', () => {
        gsap.set([panelRef.current, '[data-drawer-reveal]'], { clearProps: 'all' });
      });
      return () => media.revert();
    },
    { scope: panelRef }
  );

  const startedMs = node.timestamps.startedAt ? new Date(node.timestamps.startedAt).getTime() : null;
  const completedMs = node.timestamps.completedAt
    ? new Date(node.timestamps.completedAt).getTime()
    : null;

  const needsAttention = node.status === 'awaiting_proof' || (node.status === 'completed' && !node.proof?.verified);
  const progress = taskProgress(node);
  const milestones = node.milestones ?? [];

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <button
        type="button"
        aria-label="Close details"
        tabIndex={-1}
        className="flex-1 bg-[color:var(--pg-scrim)]"
        onClick={onClose}
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pg-drawer-title"
        className="flex h-full w-full max-w-[480px] flex-col border-l border-pulse-hairline bg-pulse-canvas"
        style={{ boxShadow: '-24px 0 60px -30px rgba(0, 0, 0, 0.95)' }}
      >
        <header data-drawer-reveal className="shrink-0 border-b border-pulse-hairline px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="h-[7px] w-[7px] shrink-0 rounded-[1px]" style={{ background: accent }} />
            <span className="eyebrow" style={{ color: accent }}>
              {isMixed(node.categories) ? 'Mixed' : CATEGORY_META[node.categories[0] ?? 'chore'].label}
            </span>
            <span className="mx-1 h-3 w-px bg-pulse-hairline" aria-hidden="true" />
            <span
              className={`flex items-center gap-1.5 text-micro font-medium ${
                needsAttention ? 'text-pulse-attention' : 'text-pulse-ink-3'
              }`}
            >
              <span
                className={`h-[6px] w-[6px] rounded-full ${
                  node.status === 'completed' ? 'rounded-[1px]' : ''
                }`}
                style={{ background: status.color }}
                aria-hidden="true"
              />
              {status.label}
            </span>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              className="ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-pulse-ink-3 transition-colors duration-fast ease-craft hover:bg-white/[0.05] hover:text-pulse-ink-1"
              aria-label="Close details"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>

          <h2 id="pg-drawer-title" className="mt-2.5 text-heading font-semibold text-pulse-ink-1">
            {node.title}
          </h2>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="chip border-pulse-hairline bg-pulse-panel text-pulse-ink-2">
              {categoryLabel(node.categories)}
            </span>
            <span className="chip border-pulse-hairline bg-pulse-panel" style={{ color: origin.color }}>
              {origin.label}
            </span>
            <span className="chip border-pulse-hairline bg-pulse-panel text-pulse-ink-3">
              <Bot size={10} aria-hidden="true" /> {node.agentTool}
            </span>
          </div>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <Section title="Why this work">
            <p className="text-body leading-relaxed text-pulse-ink-2">{node.reason}</p>
          </Section>

          {node.workDone && (
            <Section title="What changed">
              <p className="whitespace-pre-wrap text-body leading-relaxed text-pulse-ink-2">
                {node.workDone}
              </p>
            </Section>
          )}

          <Section
            title="Completion"
            aside={
              <span className="font-mono text-micro text-pulse-ink-2">
                {progress.source === 'milestones'
                  ? `${progress.done}/${progress.total}`
                  : `${progress.percent}%`}
              </span>
            }
          >
            <ProgressBar progress={progress} />
            {milestones.length > 0 ? (
              <ul className="mt-3 space-y-1.5">
                {milestones.map((milestone) => (
                  <li key={milestone.id} className="flex items-start gap-2 text-caption">
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-[13px] w-[13px] shrink-0 items-center justify-center rounded-[3px] border ${
                        milestone.done
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-pulse-ok'
                          : 'border-pulse-hairline-strong'
                      }`}
                    >
                      {milestone.done && <Check size={9} />}
                    </span>
                    <span
                      className={`min-w-0 flex-1 ${
                        milestone.done ? 'text-pulse-ink-3 line-through' : 'text-pulse-ink-1'
                      }`}
                    >
                      {milestone.title}
                    </span>
                    {milestone.done && milestone.doneAt && (
                      <time className="shrink-0 font-mono text-micro text-pulse-ink-3">
                        {formatTime(milestone.doneAt)}
                      </time>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-caption text-pulse-ink-3">
                No milestones declared, so {progress.percent}% is a stage estimate — pending work is not
                countable. Agents can pass <code className="font-mono">milestones</code> to{' '}
                <code className="font-mono">start_task</code>.
              </p>
            )}
            {progress.pendingTitles.length > 0 && (
              <p className="mt-2 text-micro text-pulse-attention">
                {progress.pending} step{progress.pending === 1 ? '' : 's'} left: {progress.pendingTitles.slice(0, 2).join(', ')}
                {progress.pendingTitles.length > 2 ? ' …' : ''}
              </p>
            )}
          </Section>

          <Section
            title="Proof"
            aside={
              <span
                className={`flex items-center gap-1 text-micro font-medium ${
                  node.proof?.verified ? 'text-pulse-ok' : 'text-pulse-attention'
                }`}
              >
                {node.proof?.verified ? (
                  <ShieldCheck size={11} aria-hidden="true" />
                ) : (
                  <ShieldAlert size={11} aria-hidden="true" />
                )}
                {node.proof ? (node.proof.verified ? 'verified' : 'rejected') : 'none'}
              </span>
            }
          >
            {node.proof ? (
              <div
                className="panel-inset overflow-hidden"
                {...(node.proof.verified ? { 'data-proof-stamp': '' } : {})}
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-pulse-hairline px-3 py-2">
                  <span className="text-micro font-medium text-pulse-ink-2">
                    {PROOF_TYPE_LABEL[node.proof.proofType] ?? node.proof.proofType}
                  </span>
                  {node.proof.commandOrHash && (
                    <code className="min-w-0 truncate font-mono text-micro text-pulse-ink-3">
                      {node.proof.commandOrHash}
                    </code>
                  )}
                </div>
                <p className="px-3 py-2 text-caption text-pulse-ink-2">{node.proof.summary}</p>
                <pre className="max-h-64 overflow-auto border-t border-pulse-hairline bg-pulse-inset px-3 py-2.5 font-mono text-caption leading-relaxed text-pulse-ink-1">
{node.proof.rawEvidence}
                </pre>
              </div>
            ) : (
              <p className="text-caption text-pulse-ink-3">
                {node.status === 'completed'
                  ? 'Completed without recorded proof — treat as unverified.'
                  : 'No proof yet. Completion is refused until tests, a build log or a git hash is submitted.'}
              </p>
            )}
          </Section>

          <Section title="Impact areas" aside={<span className="mono text-pulse-ink-3">{node.impactAreas.length}</span>}>
            {node.impactAreas.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {node.impactAreas.map((area) => (
                  <span key={area} className="chip border-cyan-500/25 bg-cyan-500/[0.08] text-cyan-300">
                    {area}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-caption text-pulse-ink-3">No impact areas recorded.</p>
            )}
          </Section>

          <Section
            title="Files touched"
            aside={<span className="mono text-pulse-ink-3">{node.filesTouched.length}</span>}
          >
            {node.filesTouched.length > 0 ? (
              <ul className="panel-inset divide-y divide-pulse-hairline">
                {node.filesTouched.map((file) => (
                  <li key={file} className="truncate px-2.5 py-1.5 font-mono text-caption text-pulse-ink-2" title={file}>
                    {file}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-caption text-pulse-ink-3">No files recorded.</p>
            )}
          </Section>

          <Section title="Timeline">
            <dl className="text-caption">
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
            <Section title="Connected">
              <div className="space-y-1.5">
                {parents.map(({ node: parent, relation }) => (
                  <button
                    key={`p-${parent.id}`}
                    type="button"
                    onClick={() => onSelect(parent.id)}
                    className="flex w-full items-center gap-2 rounded-[8px] border border-pulse-hairline bg-pulse-panel px-2.5 py-1.5 text-left transition-colors duration-fast ease-craft hover:border-pulse-hairline-strong"
                  >
                    <span className="mono shrink-0 text-pulse-ink-3">{relation}</span>
                    <span className="flex-1 truncate text-caption text-pulse-ink-2">{parent.title}</span>
                    <ArrowRight size={11} className="shrink-0 text-pulse-ink-3" aria-hidden="true" />
                  </button>
                ))}
                {children.map(({ node: child, relation }) => (
                  <button
                    key={`c-${child.id}`}
                    type="button"
                    onClick={() => onSelect(child.id)}
                    className="flex w-full items-center gap-2 rounded-[8px] border border-pulse-hairline bg-pulse-panel px-2.5 py-1.5 text-left transition-colors duration-fast ease-craft hover:border-pulse-hairline-strong"
                  >
                    <PlayCircle size={11} className="shrink-0 text-pulse-ink-3" aria-hidden="true" />
                    <span className="flex-1 truncate text-caption text-pulse-ink-2">{child.title}</span>
                    <span className="mono shrink-0 text-pulse-ink-3">{relation}</span>
                  </button>
                ))}
              </div>
            </Section>
          )}

          {node.workDone && (
            <p className="flex items-center gap-1.5 text-micro text-pulse-ink-3">
              <Check size={10} aria-hidden="true" /> Recorded by the agent, not independently verified
              beyond the proof above.
            </p>
          )}
        </div>

        <footer className="flex shrink-0 items-center gap-3 border-t border-pulse-hairline px-5 py-3 text-micro text-pulse-ink-3">
          <span className="flex items-center gap-1">
            <Layers size={10} aria-hidden="true" /> {node.impactAreas.length} area(s)
          </span>
          <span className="flex items-center gap-1">
            <FileCode2 size={10} aria-hidden="true" /> {node.filesTouched.length} file(s)
          </span>
          <span className="ml-auto flex items-center gap-1">
            <Hash size={10} aria-hidden="true" />
            <code className="font-mono">{shortId(node.id)}</code>
          </span>
        </footer>
      </aside>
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
    <section data-drawer-reveal>
      <div className="mb-2 flex items-center gap-2">
        <h3 className="eyebrow">{title}</h3>
        <span className="h-px flex-1 bg-pulse-hairline" aria-hidden="true" />
        {aside}
      </div>
      {children}
    </section>
  );
}

function TimeRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-pulse-hairline py-1.5 last:border-0">
      <dt className="text-pulse-ink-3">{label}</dt>
      <dd className="font-mono text-pulse-ink-2">{value}</dd>
    </div>
  );
}
