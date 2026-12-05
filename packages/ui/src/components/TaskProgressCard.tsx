import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { Bot, Check, Code2, GitBranch, Orbit, Terminal, Zap } from 'lucide-react';
import { cn } from '../lib/cn';

export interface TaskProgressItem {
  id: string;
  label: string;
  done?: boolean;
  at?: string;
}

export interface AgentIdentity {
  name: string;
  /** Which agent wrote the work; the icon is the tool's, not a generic bot. */
  runId: string;
}

const AGENT_ICONS: Array<{ match: RegExp; icon: typeof Bot; tone: string }> = [
  { match: /claude/i, icon: Terminal, tone: 'var(--pg-attention)' },
  { match: /opencode/i, icon: Code2, tone: 'var(--pg-accent)' },
  { match: /antigravity/i, icon: Orbit, tone: '#a78bfa' },
  { match: /freebuff/i, icon: Zap, tone: 'var(--pg-ok)' },
  { match: /git/i, icon: GitBranch, tone: 'var(--pg-ink-3)' },
];

function agentIcon(name: string) {
  return AGENT_ICONS.find((entry) => entry.match.test(name)) ?? {
    icon: Bot,
    tone: 'var(--pg-ink-3)',
  };
}

export interface TaskProgressCardProps {
  title: string;
  items: TaskProgressItem[];
  done: number;
  total: number;
  percent: number;
  /** True when the percentage is a stage estimate rather than declared work. */
  estimated?: boolean;
  statusLabel: string;
  categoryLabel?: string;
  agent: AgentIdentity;
  className?: string;
}

/**
 * The task's own progress card: declared milestones on a rail, a real
 * percentage, and the agent run that produced it. Every value comes from the
 * graph — nothing here is editable, because the dashboard is read-only.
 */
export default function TaskProgressCard({
  title,
  items,
  done,
  total,
  percent,
  estimated,
  statusLabel,
  categoryLabel,
  agent,
  className,
}: TaskProgressCardProps) {
  const { icon: Icon, tone } = agentIcon(agent.name);
  const barRef = useRef<HTMLDivElement | null>(null);

  // The bar travels to its value once, on mount. Reduced motion gets the value.
  useGSAP(
    () => {
      const element = barRef.current;
      if (!element) return;
      const media = gsap.matchMedia();
      media.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(
          element,
          { width: 0 },
          { width: `${percent}%`, duration: 0.6, ease: 'power2.out' }
        );
      });
      media.add('(prefers-reduced-motion: reduce)', () => {
        gsap.set(element, { width: `${percent}%` });
      });
      return () => media.revert();
    },
    { dependencies: [percent], scope: barRef }
  );

  return (
    <div
      className={cn(
        'w-full rounded-[12px] border border-pulse-hairline bg-pulse-panel p-4',
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-title font-semibold text-pulse-ink-1">{title}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="chip border-pulse-hairline bg-pulse-inset text-pulse-ink-2">
              {statusLabel}
            </span>
            {categoryLabel && (
              <span className="chip border-pulse-hairline bg-pulse-inset text-pulse-ink-2">
                {categoryLabel}
              </span>
            )}
            {estimated && (
              <span className="chip border-pulse-hairline bg-pulse-inset text-pulse-ink-3">
                stage estimate
              </span>
            )}
          </div>
        </div>

        <div className="shrink-0 text-right">
          <p className="font-mono text-metric font-semibold tabular-nums text-pulse-ink-1">{percent}%</p>
          <p className="font-mono text-micro tabular-nums text-pulse-ink-3">
            {done} of {total || '—'}
          </p>
        </div>
      </div>

      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-pulse-inset">
        <div
          ref={barRef}
          className="h-full rounded-full bg-pulse-ok"
          style={{ width: `${percent}%` }}
        />
      </div>

      {items.length > 0 ? (
        <ul className="relative mt-3 space-y-0.5 pl-5">
          <span
            aria-hidden="true"
            className="absolute bottom-2 left-[9px] top-1.5 w-px bg-pulse-hairline"
          />
          {items.map((item) => (
            <li key={item.id} className="relative">
              <span
                aria-hidden="true"
                className="absolute -left-[11px] top-1/2 h-px w-2.5 bg-pulse-hairline"
              />
              <div className="flex items-center gap-2.5 rounded-[6px] px-2 py-1.5">
                <span
                  aria-hidden="true"
                  className={cn(
                    'grid h-4 w-4 shrink-0 place-items-center rounded-full border',
                    item.done
                      ? 'border-pulse-ok bg-pulse-ok text-pulse-panel'
                      : 'border-pulse-hairline-strong'
                  )}
                >
                  {item.done && <Check size={9} strokeWidth={3} />}
                </span>
                <span
                  className={cn(
                    'min-w-0 flex-1 truncate text-caption',
                    item.done ? 'text-pulse-ink-3 line-through' : 'text-pulse-ink-1'
                  )}
                >
                  {item.label}
                </span>
                {item.done && item.at && (
                  <time className="shrink-0 font-mono text-micro text-pulse-ink-3">{item.at}</time>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-caption leading-relaxed text-pulse-ink-3">
          No milestones declared. Pending work is not countable, so this percentage only reflects the
          stage the task reached.
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-pulse-hairline pt-3">
        <span
          className="grid h-5 w-5 shrink-0 place-items-center rounded-[5px] border border-pulse-hairline"
          style={{ color: tone }}
          title={agent.name}
        >
          <Icon size={11} aria-hidden="true" />
        </span>
        <span className="min-w-0 truncate text-micro font-medium text-pulse-ink-2">{agent.name}</span>
        <span className="ml-auto shrink-0 font-mono text-micro text-pulse-ink-3" title="Run id for this recording">
          {agent.runId}
        </span>
      </div>
    </div>
  );
}
