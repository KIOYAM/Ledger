import { useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { AlertTriangle, Bot, Search, ShieldCheck } from 'lucide-react';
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
          y: 6,
          opacity: 0,
          duration: 0.22,
          stagger: { each: 0.01, from: 'start' },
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
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-pulse-hairline px-4 py-2">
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
            className="field w-52 py-1.5 pl-7 pr-2"
          />
        </div>

        <span className="font-mono text-micro tabular-nums text-pulse-ink-3">
          {filtered.length}/{nodes.length}
        </span>
      </div>

      <div
        ref={gridRef}
        className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 md:grid-cols-2 xl:grid-cols-4"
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
              className="flex min-h-[220px] min-w-0 flex-col rounded-[12px] border border-pulse-hairline bg-pulse-inset"
            >
              <header className="sticky top-0 z-10 flex shrink-0 items-center gap-2 rounded-t-[12px] border-b border-pulse-hairline bg-pulse-inset/95 px-3 py-2 backdrop-blur-sm">
                <StatusGlyph status={column.status} />
                <h2 className="truncate text-caption font-semibold text-pulse-ink-2">{column.title}</h2>
                <span className="ml-auto shrink-0 font-mono text-micro tabular-nums text-pulse-ink-3">
                  {items.length}
                </span>
              </header>

              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
                {items.length === 0 ? (
                  <p className="rounded-[8px] border border-dashed border-pulse-hairline px-3 py-8 text-center text-caption leading-relaxed text-pulse-ink-3">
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
  const needsAttention = node.status === 'awaiting_proof';
  const unproven = node.status === 'completed' && !node.proof?.verified;

  return (
    <button
      type="button"
      data-kanban-card
      onClick={() => onSelect(node.id)}
      className={`group w-full rounded-[10px] border bg-pulse-panel p-2.5 text-left transition-[border-color,box-shadow] duration-fast ease-craft hover:border-pulse-hairline-strong hover:shadow-[0_10px_24px_-20px_rgba(0,0,0,0.55)] ${
        node.status === 'pending' ? 'border-dashed border-pulse-hairline-strong' : 'border-pulse-hairline'
      }`}
    >
      <div className="flex items-start gap-2">
        <span
          aria-hidden="true"
          className="mt-[7px] h-[6px] w-[6px] shrink-0 rounded-[1px]"
          style={{ background: accent }}
        />
        <p className="line-clamp-2 min-w-0 flex-1 text-body font-medium leading-[19px] text-pulse-ink-1">
          {node.title}
        </p>
      </div>

      <div className="mt-2 flex items-center gap-2 pl-[14px] text-micro text-pulse-ink-3">
        <span className="shrink-0 font-medium" style={{ color: accent }}>
          {categoryLabel(node.categories)}
        </span>
        <span className="flex min-w-0 items-center gap-1">
          <Bot size={10} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{node.agentTool}</span>
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5 font-mono tabular-nums">
          {node.proof?.verified && <ShieldCheck size={10} className="text-pulse-ok" aria-hidden="true" />}
          {formatDate(node.timestamps.completedAt ?? node.timestamps.createdAt)}
        </span>
      </div>

      {(needsAttention || unproven) && (
        <p className="mt-2 flex items-center gap-1.5 rounded-[6px] bg-pulse-inset px-2 py-1 text-micro text-pulse-attention">
          <AlertTriangle size={10} aria-hidden="true" />
          {needsAttention
            ? 'Completion rejected — evidence required'
            : 'Completed without proof — unverified'}
        </p>
      )}
      {node.status === 'pending' && node.impactAreas.length > 0 && (
        <p className="mt-1.5 truncate pl-[14px] font-mono text-micro text-pulse-ink-3">
          {node.impactAreas.slice(0, 2).join(', ')}
        </p>
      )}
    </button>
  );
}
