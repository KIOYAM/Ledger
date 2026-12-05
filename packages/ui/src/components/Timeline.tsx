import { useMemo } from 'react';
import { ArrowUpRight, Bot, CheckCircle2, Clock, GitMerge, PlayCircle } from 'lucide-react';
import type { TaskCategory, TaskNode } from '../types';
import { accentFor, categoryLabel, STATUS_META } from '../lib/meta';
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

const KIND_META: Record<EventKind, { label: string; color: string; icon: typeof PlayCircle }> = {
  started: { label: 'started', color: '#38bdf8', icon: PlayCircle },
  completed: { label: 'completed', color: '#22c55e', icon: CheckCircle2 },
  pushed: { label: 'pushed', color: '#a855f7', icon: GitMerge },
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
        events.push({
          ...base,
          key: `${node.id}-started`,
          kind: 'started',
          at: node.timestamps.startedAt,
        });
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
        events.push({
          ...base,
          key: `${node.id}-pushed`,
          kind: 'pushed',
          at: node.timestamps.pushedAt,
        });
      }
      if (!node.timestamps.startedAt && !node.timestamps.completedAt && node.timestamps.createdAt) {
        events.push({
          ...base,
          key: `${node.id}-created`,
          kind: 'started',
          at: node.timestamps.createdAt,
        });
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
      }));
  }, [nodes]);

  if (days.length === 0) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="flex flex-col items-center gap-2 text-center">
          <Clock size={22} className="text-slate-700" />
          <p className="text-[12px] text-slate-500">No timestamped activity yet.</p>
          <p className="text-[11px] text-slate-600">
            Timestamps appear when an agent calls <code className="mono text-slate-400">start_task</code> and{' '}
            <code className="mono text-slate-400">complete_task</code>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto px-4 py-4">
      <div className="mx-auto max-w-3xl space-y-6">
        {days.map(({ day, events }) => (
          <section key={day}>
            <div className="mb-2 flex items-center gap-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                {formatDayHeading(day)}
              </h2>
              <span className="mono rounded bg-white/5 px-1.5 text-[10px] text-slate-500">
                {events.length} event{events.length === 1 ? '' : 's'}
              </span>
              <div className="h-px flex-1 bg-pulse-border/60" />
            </div>

            <ol className="relative ml-1 space-y-1.5 border-l border-pulse-border/60 pl-4">
              {events.map((event) => {
                const meta = KIND_META[event.kind];
                const Icon = meta.icon;
                const accent = accentFor(event.categories);
                return (
                  <li key={event.key} className="relative">
                    <span
                      className="absolute -left-[21px] top-2 flex h-3 w-3 items-center justify-center rounded-full ring-2 ring-[#070b14]"
                      style={{ background: meta.color }}
                    />
                    <button
                      type="button"
                      onClick={() => onSelect(event.nodeId)}
                      className="group flex w-full items-center gap-2.5 rounded-lg border border-transparent px-2 py-1.5 text-left transition-colors hover:border-pulse-border/70 hover:bg-white/[0.03]"
                    >
                      <span className="mono w-16 shrink-0 text-[10px] text-slate-500">
                        {formatTime(event.at)}
                      </span>
                      <Icon size={12} style={{ color: meta.color }} className="shrink-0" />
                      <span className="mono w-[68px] shrink-0 text-[9.5px] uppercase tracking-wide" style={{ color: meta.color }}>
                        {meta.label}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[12px] text-slate-200 group-hover:text-white">
                        {event.title}
                      </span>
                      <span
                        className="hidden shrink-0 rounded px-1.5 py-0.5 text-[9px] sm:inline"
                        style={{ background: `${accent}18`, color: accent }}
                      >
                        {categoryLabel(event.categories)}
                      </span>
                      <span className="hidden shrink-0 items-center gap-1 text-[9.5px] text-slate-500 md:inline-flex">
                        <Bot size={9} /> {event.agentTool}
                      </span>
                      {event.durationMs !== undefined && (
                        <span className="mono hidden shrink-0 items-center gap-1 text-[9.5px] text-slate-500 lg:inline-flex">
                          <Clock size={9} />
                          {formatDuration(0, event.durationMs)}
                        </span>
                      )}
                      {event.kind !== 'completed' && (
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ background: STATUS_META[event.status].color }}
                        />
                      )}
                      <ArrowUpRight size={11} className="shrink-0 text-slate-700 group-hover:text-slate-400" />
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
