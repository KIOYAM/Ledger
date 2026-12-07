import { useMemo } from 'react';
import { ArrowUpRight, Bot, CheckCircle2, Clock, GitMerge, PlayCircle } from 'lucide-react';
import type { TaskCategory, TaskNode } from '../types';
import { accentFor, categoryLabel, MIXED_META, RECORD_META, STATUS_META } from '../lib/meta';
import { dayKey, formatDayHeading, formatDuration, formatTime } from '../lib/format';

type EventKind = 'started' | 'completed' | 'pushed';

interface TimelineEvent {
  key: string;
  nodeId: string;
  title: string;
  kind: EventKind;
  at: string;
  agentTool: string;
  categories: TaskCategory[];
  status: TaskNode['status'];
  durationMs?: number;
}

// Kind colours come from the shared palette so a timeline dot matches the same
// event everywhere else, instead of drifting to its own near-miss greens.
const KIND_META: Record<EventKind, { label: string; color: string; icon: typeof PlayCircle }> = {
  started: { label: 'started', color: RECORD_META.started.color, icon: PlayCircle },
  completed: { label: 'completed', color: RECORD_META.completed.color, icon: CheckCircle2 },
  pushed: { label: 'pushed', color: MIXED_META.color, icon: GitMerge },
};

export interface TimelineProps {
  nodes: TaskNode[];
  onSelect: (id: string) => void;
}

export default function Timeline({ nodes, onSelect }: TimelineProps) {
  const days = useMemo(() => {
    const events: TimelineEvent[] = [];

    for (const node of nodes) {
      const startMs = node.timestamps.startedAt ? new Date(node.timestamps.startedAt).getTime() : null;
      const completedMs = node.timestamps.completedAt
        ? new Date(node.timestamps.completedAt).getTime()
        : null;

      const base = {
        nodeId: node.id,
        title: node.title,
        agentTool: node.agentTool,
        categories: node.categories,
        status: node.status,
      };

      if (node.timestamps.startedAt) {
        events.push({ ...base, key: `${node.id}-started`, kind: 'started', at: node.timestamps.startedAt });
      }
      if (node.timestamps.completedAt) {
        events.push({
          ...base,
          key: `${node.id}-completed`,
          kind: 'completed',
          at: node.timestamps.completedAt,
          ...(startMs !== null ? { durationMs: Math.max(0, completedMs! - startMs) } : {}),
        });
      }
      if (node.timestamps.pushedAt && node.timestamps.pushedAt !== node.timestamps.completedAt) {
        events.push({ ...base, key: `${node.id}-pushed`, kind: 'pushed', at: node.timestamps.pushedAt });
      }
      if (!node.timestamps.startedAt && !node.timestamps.completedAt && node.timestamps.createdAt) {
        events.push({ ...base, key: `${node.id}-created`, kind: 'started', at: node.timestamps.createdAt });
      }
    }

    const grouped = new Map<string, TimelineEvent[]>();
    for (const event of events) {
      const key = dayKey(event.at);
      const list = grouped.get(key) ?? [];
      list.push(event);
      grouped.set(key, list);
    }

    return Array.from(grouped.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([day, dayEvents]) => ({
        day,
        events: dayEvents.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()),
        completed: dayEvents.filter((event) => event.kind === 'completed').length,
      }));
  }, [nodes]);

  if (days.length === 0) {
    return (
      <div className="h-full overflow-y-auto px-5 py-10">
        <div className="mx-auto max-w-[560px]">
          <p className="eyebrow">Daily timeline</p>
          <h2 className="mt-2 text-display font-semibold text-pulse-ink-1">No timestamped activity</h2>
          <p className="mt-2 text-body text-pulse-ink-2">
            Events appear once an agent calls <code className="font-mono text-pulse-ink-1">start_task</code> and{' '}
            <code className="font-mono text-pulse-ink-1">complete_task</code>. Bootstrapped history only
            carries committed work.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[860px] px-4 pb-8 pt-3">
        {days.map(({ day, events, completed }) => (
          <section key={day}>
            <header className="sticky top-0 z-10 -mx-2 flex items-center gap-2.5 bg-pulse-canvas px-2 py-2.5">
              <h2 className="text-caption font-semibold text-pulse-ink-2">
                {formatDayHeading(day)}
              </h2>
              <span className="font-mono text-micro tabular-nums text-pulse-ink-3">
                {events.length} event{events.length === 1 ? '' : 's'}
                {completed > 0 ? `, ${completed} completed` : ''}
              </span>
              <span className="h-px flex-1 bg-pulse-hairline" aria-hidden="true" />
            </header>

            <ol className="ml-[5px] border-l border-pulse-hairline">
              {events.map((event) => {
                const meta = KIND_META[event.kind];
                const Icon = meta.icon;
                const accent = accentFor(event.categories);
                return (
                  <li key={event.key} className="relative pl-4">
                    <span
                      aria-hidden="true"
                      className="absolute -left-[3.5px] top-[19px] h-[7px] w-[7px] rounded-full ring-4 ring-pulse-canvas"
                      style={{ background: meta.color }}
                    />
                    <button
                      type="button"
                      onClick={() => onSelect(event.nodeId)}
                      className="group my-0.5 grid w-full grid-cols-[72px_1fr_auto] items-start gap-2 rounded-[6px] px-2 py-1.5 text-left transition-colors duration-fast ease-craft hover:bg-pulse-inset"
                    >
                      <span className="whitespace-nowrap pt-0.5 font-mono text-micro tabular-nums text-pulse-ink-3">
                        {formatTime(event.at)}
                      </span>

                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5">
                          <Icon size={11} style={{ color: meta.color }} className="shrink-0" aria-hidden="true" />
                          <span className="truncate text-body text-pulse-ink-1 group-hover:text-pulse-ink-1">
                            {event.title}
                          </span>
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-[17px] text-micro text-pulse-ink-3">
                          <span style={{ color: meta.color }}>{meta.label}</span>
                          <span style={{ color: accent }}>{categoryLabel(event.categories)}</span>
                          <span className="flex items-center gap-1">
                            <Bot size={9} aria-hidden="true" />
                            {event.agentTool}
                          </span>
                        </span>
                      </span>

                      <span className="flex shrink-0 items-center gap-2 pt-0.5">
                        {event.durationMs !== undefined && (
                          <span className="hidden items-center gap-1 font-mono text-micro text-pulse-ink-3 sm:flex">
                            <Clock size={9} aria-hidden="true" />
                            {formatDuration(0, event.durationMs)}
                          </span>
                        )}
                        {event.kind !== 'completed' && (
                          <span
                            className="h-[6px] w-[6px] rounded-full"
                            style={{ background: STATUS_META[event.status].color }}
                            title={STATUS_META[event.status].label}
                          />
                        )}
                        <ArrowUpRight
                          size={11}
                          className="text-pulse-ink-3 transition-colors duration-fast group-hover:text-pulse-ink-1"
                          aria-hidden="true"
                        />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
}
