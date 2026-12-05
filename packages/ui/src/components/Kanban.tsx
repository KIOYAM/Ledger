import { useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { Bot, Search, ShieldCheck } from 'lucide-react';
import type { TaskCategory, TaskNode, TaskStatus } from '../types';
import { STATUS_META, accentFor, categoryLabel, isMixed } from '../lib/meta';
import { formatDate } from '../lib/format';
import { StatusGlyph } from './TaskNodeCard';

type CategoryFilter = 'all' | 'bugfix' | 'enhancement' | 'mixed' | 'refactor' | 'docs' | 'chore';

const COLUMNS: Array<{ status: TaskStatus; title: string; empty: string }> = [
  { status: 'pending', title: 'Pending / Suggested', empty: 'No queued or suggested work' },
  { status: 'in_progress', title: 'In Progress', empty: 'No agent is working right now' },
  { status: 'awaiting_proof', title: 'Awaiting Proof', empty: 'No completions waiting on evidence' },
  { status: 'completed', title: 'Completed', empty: 'Nothing proven complete yet' },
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
  const gridRef = useRef<HTMLDivElement | null>(null);

  // A filter is a new answer to the same question, so the cards it returns
  // arrive together rather than snapping into place. Never on first paint.
  const settled = useRef(false);
  useGSAP(
    () => {
      if (!settled.current) {
        settled.current = true;
        return;
      }
      const media = gsap.matchMedia();
      media.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('[data-kanban-card]', {
          y: 7,
          opacity: 0,
          duration: 0.24,
          stagger: { each: 0.012, from: 'start' },
          ease: 'power2.out',
          clearProps: 'opacity,transform',
        });
      });
      return () => media.revert();
    },
    { dependencies: [filter, search], scope: gridRef }
  );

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
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-pulse-hairline px-4 py-2.5">
        <div
          role="group"
          aria-label="Filter by category"
          className="flex flex-wrap items-center gap-0.5 rounded-[8px] border border-pulse-hairline bg-pulse-panel p-0.5"
        >
          {FILTERS.map((option) => {
            const active = filter === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(option.id)}
                className={`rounded-[6px] px-2 py-1 text-micro font-medium transition-colors duration-fast ease-craft ${
                  active
                    ? 'bg-pulse-accent-soft text-pulse-primary'
                    : 'text-pulse-ink-3 hover:text-pulse-ink-1'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <div className="relative ml-auto">
          <Search
            size={12}
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-pulse-ink-3"
          />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search title, file, module…"
            aria-label="Search tasks"
            className="w-56 rounded-[6px] border border-pulse-hairline bg-pulse-inset py-1.5 pl-7 pr-2 text-caption text-pulse-ink-1 placeholder:text-pulse-ink-3 focus:border-pulse-primary"
          />
        </div>

        <span className="font-mono text-micro tabular-nums text-pulse-ink-3">
          {filtered.length}/{nodes.length}
        </span>
      </div>

      <div
        ref={gridRef}
        className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-4 md:grid-cols-2 xl:grid-cols-4"
      >
        {COLUMNS.map((column) => {
          const items = filtered
            .filter((node) => node.status === column.status)
            .sort((a, b) => {
              const key = (node: TaskNode) =>
                new Date(
                  node.timestamps.completedAt ?? node.timestamps.startedAt ?? node.timestamps.createdAt
                ).getTime();
              return key(b) - key(a);
            });

          return (
            <section
              key={column.status}
              className="flex min-h-[240px] flex-col rounded-[10px] bg-pulse-canvas"
            >
              <header className="flex shrink-0 items-center gap-2 border-b border-pulse-hairline px-3 py-2">
                <StatusGlyph status={column.status} />
                <h2 className="truncate text-caption font-semibold text-pulse-ink-2">
                  {column.title}
                </h2>
                <span
                  className={`ml-auto shrink-0 rounded-full px-1.5 py-px font-mono text-micro tabular-nums ${{
                    pending: 'bg-pulse-inset text-pulse-ink-3',
                    in_progress: 'bg-pulse-accent-soft text-pulse-primary',
                    awaiting_proof: 'bg-orange-500/10 text-pulse-attention',
                    completed: 'bg-emerald-500/10 text-pulse-ok',
                  }[column.status]}`}
                >
                  {items.length}
                </span>
              </header>

              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
                {items.length === 0 ? (
                  <p className="rounded-[8px] border border-dashed border-pulse-hairline px-3 py-7 text-center text-caption leading-relaxed text-pulse-ink-3">
                    {column.empty}
                  </p>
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
      data-kanban-card
      onClick={() => onSelect(node.id)}
      className="w-full rounded-[8px] border border-pulse-hairline bg-pulse-panel p-2.5 text-left transition-[border-color,box-shadow,transform] duration-fast ease-craft motion-safe:hover:-translate-y-px hover:border-pulse-hairline-strong hover:shadow-[0_8px_20px_-16px_rgba(0,0,0,0.55)]"
      style={{
        borderStyle: node.status === 'pending' ? 'dashed' : 'solid',
        boxShadow: `inset 2px 0 0 ${accent}`,
      }}
    >
      <p className="line-clamp-2 text-body font-medium text-pulse-ink-1">{node.title}</p>

      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-micro font-medium" style={{ color: accent }}>
          {categoryLabel(node.categories)}
        </span>
        <span className="flex items-center gap-1 text-micro text-pulse-ink-3">
          <Bot size={9} aria-hidden="true" />
          {node.agentTool}
        </span>
        <span className="ml-auto flex items-center gap-1 font-mono text-micro text-pulse-ink-3">
          {node.proof?.verified && <ShieldCheck size={10} className="text-pulse-ok" aria-hidden="true" />}
          {formatDate(node.timestamps.completedAt ?? node.timestamps.createdAt)}
        </span>
      </div>

      {node.status === 'awaiting_proof' && (
        <p className="mt-2 rounded-[4px] bg-orange-500/[0.08] px-1.5 py-1 text-micro text-pulse-attention">
          Completion rejected — evidence required
        </p>
      )}
      {node.status === 'pending' && status.dashed && node.impactAreas.length > 0 && (
        <p className="mt-2 truncate font-mono text-micro text-pulse-ink-3">
          {node.impactAreas.slice(0, 2).join(', ')}
        </p>
      )}
    </button>
  );
}
