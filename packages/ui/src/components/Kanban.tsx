import { useMemo, useState } from 'react';
import { Bot, Clock, Search, ShieldCheck, ClipboardList } from 'lucide-react';
import type { TaskCategory, TaskNode, TaskStatus } from '../types';
import { CATEGORY_META, STATUS_META, accentFor, categoryLabel, isMixed } from '../lib/meta';
import { formatDateTime } from '../lib/format';

type CategoryFilter = 'all' | 'bugfix' | 'enhancement' | 'mixed' | 'refactor' | 'docs' | 'chore';

const COLUMNS: Array<{ status: TaskStatus; title: string; hint: string }> = [
  { status: 'pending', title: 'Pending / Suggested', hint: 'queued work and AI follow-ups' },
  { status: 'in_progress', title: 'In Progress', hint: 'claimed by an agent' },
  { status: 'awaiting_proof', title: 'Awaiting Proof', hint: 'completion was refused' },
  { status: 'completed', title: 'Completed', hint: 'verified with evidence' },
];

const FILTERS: Array<{ id: CategoryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'bugfix', label: 'Bug Fix' },
  { id: 'enhancement', label: 'Enhancement' },
  { id: 'mixed', label: 'Both' },
  { id: 'refactor', label: 'Refactor' },
  { id: 'docs', label: 'Docs' },
  { id: 'chore', label: 'Chore' },
];

export interface KanbanProps {
  nodes: TaskNode[];
  onSelect: (id: string) => void;
}

export default function Kanban({ nodes, onSelect }: KanbanProps) {
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return nodes.filter((node) => {
      if (filter === 'mixed' && !isMixed(node.categories)) return false;
      if (filter !== 'all' && filter !== 'mixed' && !node.categories.includes(filter as TaskCategory)) {
        return false;
      }
      if (!term) return true;
      return (
        node.title.toLowerCase().includes(term) ||
        node.reason.toLowerCase().includes(term) ||
        node.agentTool.toLowerCase().includes(term) ||
        node.filesTouched.some((file) => file.toLowerCase().includes(term)) ||
        node.impactAreas.some((area) => area.toLowerCase().includes(term))
      );
    });
  }, [filter, nodes, search]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-pulse-border/60 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1">
          {FILTERS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setFilter(option.id)}
              className={`rounded-md px-2 py-1 text-[10.5px] font-medium transition-colors ${
                filter === option.id
                  ? 'bg-sky-500/15 text-sky-300'
                  : 'text-slate-500 hover:bg-white/5 hover:text-slate-300'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="relative ml-auto">
          <Search size={12} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search title, file, module…"
            className="w-56 rounded-lg border border-pulse-border bg-[#0b1220] py-1.5 pl-7 pr-2 text-[11px] text-slate-200 outline-none placeholder:text-slate-600 focus:border-sky-500/50"
          />
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 gap-3 overflow-y-auto p-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((column) => {
          const items = filtered
            .filter((node) => node.status === column.status)
            .sort((a, b) => {
              const key = (node: TaskNode) =>
                new Date(
                  node.timestamps.completedAt ??
                    node.timestamps.startedAt ??
                    node.timestamps.createdAt
                ).getTime();
              return key(b) - key(a);
            });
          const meta = STATUS_META[column.status];

          return (
            <section
              key={column.status}
              className="flex min-h-[220px] flex-col rounded-xl border border-pulse-border/60 bg-[#0a111e]/60"
            >
              <header className="flex items-center gap-2 border-b border-pulse-border/60 px-3 py-2">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: meta.color }} />
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  {column.title}
                </h2>
                <span className="mono rounded bg-white/5 px-1.5 text-[10px] text-slate-400">
                  {items.length}
                </span>
              </header>
              <p className="px-3 pt-2 text-[9.5px] uppercase tracking-wide text-slate-600">
                {column.hint}
              </p>
              <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
                {items.length === 0 ? (
                  <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed border-pulse-border/50 py-6 text-center">
                    <ClipboardList size={14} className="text-slate-700" />
                    <span className="text-[10px] text-slate-600">empty</span>
                  </div>
                ) : (
                  items.map((node) => <KanbanCard key={node.id} node={node} onSelect={onSelect} />)
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function KanbanCard({ node, onSelect }: { node: TaskNode; onSelect: (id: string) => void }) {
  const accent = accentFor(node.categories);
  const status = STATUS_META[node.status];

  return (
    <button
      type="button"
      onClick={() => onSelect(node.id)}
      className="w-full rounded-lg border border-pulse-border/70 bg-[#0d1524] p-2.5 text-left transition-all hover:border-sky-500/40 hover:bg-[#101a2c]"
      style={{ borderLeft: `3px solid ${accent}` }}
    >
      <div className="flex items-start gap-1.5">
        <span className="line-clamp-2 flex-1 text-[11.5px] font-medium leading-snug text-slate-200">
          {node.title}
        </span>
        {node.proof?.verified && <ShieldCheck size={11} className="mt-0.5 shrink-0 text-emerald-400" />}
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <span
          className="rounded px-1.5 py-0.5 text-[9px] font-medium"
          style={{ background: CATEGORY_META[node.categories[0] ?? 'chore'].tint, color: accent }}
        >
          {categoryLabel(node.categories)}
        </span>
        <span className="inline-flex items-center gap-0.5 text-[9px] text-slate-500">
          <Bot size={9} /> {node.agentTool}
        </span>
        <span className="ml-auto inline-flex items-center gap-0.5 text-[9px] text-slate-600">
          <Clock size={9} />
          {formatDateTime(node.timestamps.completedAt ?? node.timestamps.createdAt).split(' · ')[0]}
        </span>
      </div>

      {node.status === 'awaiting_proof' && (
        <p className="mt-1.5 rounded bg-orange-500/10 px-1.5 py-1 text-[9.5px] text-orange-300">
          Completion rejected — evidence required
        </p>
      )}
      {node.status === 'pending' && status.dashed && node.impactAreas.length > 0 && (
        <p className="mono mt-1.5 truncate text-[9.5px] text-slate-600">
          {node.impactAreas.slice(0, 2).join(' · ')}
        </p>
      )}
    </button>
  );
}
