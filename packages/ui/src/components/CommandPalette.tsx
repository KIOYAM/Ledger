import { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ArrowRight, CornerDownLeft, FileText, LayoutGrid, ListTree, Network, PlugZap, Search } from 'lucide-react';
import type { TaskNode } from '../types';
import { formatDate } from '../lib/format';

export type PaletteTab = 'flow' | 'kanban' | 'timeline' | 'connectors';

const VIEWS: Array<{ tab: PaletteTab; label: string; icon: typeof Network }> = [
  { tab: 'flow', label: 'Neural Flow', icon: Network },
  { tab: 'kanban', label: 'Kanban board', icon: LayoutGrid },
  { tab: 'timeline', label: 'Daily timeline', icon: ListTree },
  { tab: 'connectors', label: 'Connectors & projects', icon: PlugZap },
];

type Row =
  | { kind: 'task'; id: string; node: TaskNode }
  | { kind: 'view'; id: string; tab: PaletteTab; label: string; icon: typeof Network };

const MAX_TASKS = 7;

/**
 * Keyboard entry point for the whole dashboard: every task and every view is
 * one query away, so a user never has to remember which board holds what.
 */
export default function CommandPalette({
  open,
  nodes,
  onClose,
  onOpenTask,
  onOpenView,
}: {
  open: boolean;
  nodes: TaskNode[];
  onClose: () => void;
  onOpenTask: (id: string) => void;
  onOpenView: (tab: PaletteTab) => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  // The palette arrives, it does not slide: a short scale settle makes it feel
  // placed under the cursor without delaying the first keystroke.
  useGSAP(
    () => {
      if (!open || !panelRef.current) return;
      const media = gsap.matchMedia();
      media.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from(panelRef.current, {
          y: -6,
          scale: 0.985,
          opacity: 0,
          duration: 0.18,
          ease: 'power2.out',
          clearProps: 'opacity,transform',
        });
      });
      return () => media.revert();
    },
    { dependencies: [open], scope: panelRef }
  );

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  const rows = useMemo<Row[]>(() => {
    const term = query.trim().toLowerCase();
    const viewRows: Row[] = VIEWS.filter((view) => !term || view.label.toLowerCase().includes(term)).map(
      (view) => ({ kind: 'view', id: `view-${view.tab}`, tab: view.tab, label: view.label, icon: view.icon })
    );
    const taskRows: Row[] = (term
      ? nodes.filter((node) =>
          [node.title, node.reason, node.agentTool, ...node.filesTouched, ...node.impactAreas]
            .join(' ')
            .toLowerCase()
            .includes(term)
        )
      : nodes
          .filter((node) => node.status !== 'completed')
          .slice(0, MAX_TASKS)
    )
      .slice(0, MAX_TASKS)
      .map((node) => ({ kind: 'task', id: node.id, node }));

    return [...taskRows, ...viewRows];
  }, [nodes, query]);

  useEffect(() => {
    setActive((current) => Math.min(current, Math.max(rows.length - 1, 0)));
  }, [rows.length]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-row-index="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open) return null;

  const choose = (row: Row | undefined) => {
    if (!row) return;
    if (row.kind === 'task') onOpenTask(row.node.id);
    else onOpenView(row.tab);
    onClose();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((current) => (current + 1) % Math.max(rows.length, 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((current) => (current - 1 + rows.length) % Math.max(rows.length, 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(rows[active]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[12vh]">
      <button
        type="button"
        aria-label="Close search"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-[color:var(--pg-scrim)]"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Search tasks and views"
        onKeyDown={onKeyDown}
        className="relative w-full max-w-[560px] overflow-hidden rounded-[12px] border border-pulse-hairline bg-pulse-panel shadow-[0_40px_90px_-50px_rgba(0,0,0,0.75)]"
      >
        <div className="flex items-center gap-2 border-b border-pulse-hairline px-3.5 py-2.5">
          <Search size={14} className="shrink-0 text-pulse-ink-3" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            name="palette-search"
            autoComplete="off"
            spellCheck={false}
            placeholder="Search tasks, files, modules, views…"
            aria-label="Search tasks, files, modules and views"
            aria-controls="palette-results"
            aria-activedescendant={rows[active] ? `palette-row-${rows[active].id}` : undefined}
            className="min-w-0 flex-1 bg-transparent text-title text-pulse-ink-1 placeholder:text-pulse-ink-3"
          />
          <kbd className="hidden shrink-0 rounded-[4px] border border-pulse-hairline px-1.5 py-0.5 font-mono text-micro text-pulse-ink-3 sm:block">
            esc
          </kbd>
        </div>

        <div ref={listRef} id="palette-results" role="listbox" className="max-h-[52vh] overflow-y-auto p-1.5">
          {rows.length === 0 && (
            <p className="px-3 py-6 text-center text-caption text-pulse-ink-3">
              No task matches “{query.trim()}”. Try a file name or a module.
            </p>
          )}

          {rows.map((row, index) => {
            const selected = index === active;
            const isFirstTask = index === 0 && row.kind === 'task';
            return (
              <div key={row.id}>
                {isFirstTask && <p className="px-2 pb-1 pt-1.5 text-micro text-pulse-ink-3">Tasks</p>}
                {row.kind === 'view' && index === rows.length - VIEWS.length && (
                  <p className="px-2 pb-1 pt-2 text-micro text-pulse-ink-3">Views</p>
                )}
                <button
                  type="button"
                  id={`palette-row-${row.id}`}
                  data-row-index={index}
                  role="option"
                  aria-selected={selected}
                  tabIndex={-1}
                  onMouseMove={() => setActive(index)}
                  onClick={() => choose(row)}
                  className={`flex w-full items-center gap-2.5 rounded-[7px] px-2 py-2 text-left ${
                    selected ? 'bg-pulse-accent-soft' : ''
                  }`}
                >
                  {row.kind === 'task' ? (
                    <>
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] border ${
                          row.node.status === 'awaiting_proof'
                            ? 'border-orange-500/30 bg-orange-500/10 text-pulse-attention'
                            : row.node.status === 'in_progress'
                              ? 'border-pulse-primary/30 bg-pulse-accent-soft text-pulse-primary'
                              : 'border-pulse-hairline text-pulse-ink-3'
                        }`}
                      >
                        <FileText size={11} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body font-medium text-pulse-ink-1">
                          {row.node.title}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-micro text-pulse-ink-3">
                          <span className="truncate">{row.node.agentTool}</span>
                          <span className="shrink-0">{formatDate(row.node.timestamps.createdAt)}</span>
                        </span>
                      </span>
                      {selected && <CornerDownLeft size={12} className="shrink-0 text-pulse-ink-3" aria-hidden="true" />}
                    </>
                  ) : (
                    <>
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] border border-pulse-hairline text-pulse-ink-3">
                        <row.icon size={11} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-body text-pulse-ink-1">{row.label}</span>
                      <ArrowRight size={12} className="shrink-0 text-pulse-ink-3" aria-hidden="true" />
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
