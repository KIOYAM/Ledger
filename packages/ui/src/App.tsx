import { useMemo, useState } from 'react';
import { LayoutGrid, ListTree, Network, PlugZap, Sparkles } from 'lucide-react';
import Header from './components/Header';
import NeuralFlow from './components/NeuralFlow';
import Kanban from './components/Kanban';
import Timeline from './components/Timeline';
import Connectors from './components/Connectors';
import NodeDrawer from './components/NodeDrawer';
import { useGraphData } from './lib/useGraphData';

type TabId = 'flow' | 'kanban' | 'timeline' | 'connectors';

const TABS: Array<{ id: TabId; label: string; icon: typeof Network }> = [
  { id: 'flow', label: 'Neural Flow', icon: Network },
  { id: 'kanban', label: 'Kanban', icon: LayoutGrid },
  { id: 'timeline', label: 'Daily Timeline', icon: ListTree },
  { id: 'connectors', label: 'Connectors & Projects', icon: PlugZap },
];

export default function App() {
  const { data, connected, error, staticMode, reload } = useGraphData();
  const [tab, setTab] = useState<TabId>('flow');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selected = useMemo(
    () => (selectedId ? data?.nodes.find((node) => node.id === selectedId) ?? null : null),
    [data?.nodes, selectedId]
  );

  const openNode = (id: string) => setSelectedId(id);
  const jumpToNode = (id: string) => {
    setSelectedId(id);
    setTab('flow');
  };

  if (!data) {
    return (
      <div className="flex h-full flex-col">
        <Header data={null} connected={false} staticMode={staticMode} onRefresh={() => void reload()} />
        <div className="flex flex-1 items-center justify-center">
          <div className="flex flex-col items-center gap-3 text-center">
            {error ? (
              <>
                <span className="text-[12px] text-red-400">{error}</span>
                <button
                  type="button"
                  onClick={() => void reload()}
                  className="rounded-lg border border-pulse-border px-3 py-1.5 text-[11px] text-slate-300 hover:border-sky-500/40"
                >
                  Retry
                </button>
              </>
            ) : (
              <>
                <span className="h-6 w-6 animate-spin rounded-full border-2 border-sky-500/30 border-t-sky-400" />
                <span className="text-[11.5px] text-slate-500">Loading project graph…</span>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  const isEmpty = data.nodes.length === 0;

  return (
    <div className="flex h-full flex-col">
      <Header data={data} connected={connected} staticMode={staticMode} onRefresh={() => void reload()} />

      <nav className="flex items-center gap-1 border-b border-pulse-border/70 bg-[#070b14]/60 px-4">
        {TABS.map(({ id, label, icon: Icon }) => {
          const count =
            id === 'flow'
              ? data.nodes.length
              : id === 'kanban'
                ? data.counts.pending + data.counts.inProgress + data.counts.awaitingProof
                : id === 'timeline'
                  ? undefined
                  : undefined;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`relative flex items-center gap-1.5 px-3 py-2.5 text-[11.5px] font-medium transition-colors ${
                tab === id ? 'text-sky-300' : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              <Icon size={13} />
              {label}
              {count !== undefined && (
                <span className="mono rounded bg-white/5 px-1 text-[9.5px] text-slate-400">{count}</span>
              )}
              {tab === id && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-sky-400" />}
            </button>
          );
        })}
        {error && !staticMode && (
          <span className="ml-auto text-[10px] text-amber-400">{error}</span>
        )}
      </nav>

      <main className="relative flex-1 overflow-hidden">
        {isEmpty && tab !== 'connectors' ? (
          <EmptyState onGoToConnectors={() => setTab('connectors')} />
        ) : tab === 'flow' ? (
          <NeuralFlow nodes={data.nodes} edges={data.edges} selectedId={selectedId} onSelect={openNode} />
        ) : tab === 'kanban' ? (
          <Kanban nodes={data.nodes} onSelect={jumpToNode} />
        ) : tab === 'timeline' ? (
          <Timeline nodes={data.nodes} onSelect={jumpToNode} />
        ) : (
          <Connectors data={data} staticMode={staticMode} onReload={reload} />
        )}
      </main>

      {selected && (
        <NodeDrawer
          node={selected}
          nodes={data.nodes}
          edges={data.edges}
          onClose={() => setSelectedId(null)}
          onSelect={openNode}
        />
      )}
    </div>
  );
}

function EmptyState({ onGoToConnectors }: { onGoToConnectors: () => void }) {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="panel max-w-lg p-6 text-center">
        <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500/20 to-purple-500/20 ring-1 ring-inset ring-white/10">
          <Sparkles size={18} className="text-sky-300" />
        </span>
        <h2 className="mt-3 text-[14px] font-semibold text-slate-100">No graph yet</h2>
        <p className="mt-2 text-[11.5px] leading-relaxed text-slate-500">
          Two ways to start: connect an AI tool so its agent records every task through the MCP
          server, or bootstrap an existing repository from its git history.
        </p>
        <div className="mt-4 grid gap-2 text-left">
          <Step index="1" title="Connect a tool" body="Merges the MCP entry, backs up configs, injects the agent skill." />
          <Step index="2" title="Bootstrap or start a task" body="Rebuild history from git, or let the agent call start_task." />
        </div>
        <button
          type="button"
          onClick={onGoToConnectors}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-[11.5px] font-medium text-sky-200 hover:bg-sky-500/25"
        >
          <PlugZap size={12} /> Open connectors
        </button>
      </div>
    </div>
  );
}

function Step({ index, title, body }: { index: string; title: string; body: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-pulse-border/60 bg-white/[0.02] px-3 py-2">
      <span className="mono mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded bg-sky-500/15 text-[9px] text-sky-300">
        {index}
      </span>
      <div>
        <p className="text-[11.5px] font-medium text-slate-200">{title}</p>
        <p className="text-[10.5px] text-slate-500">{body}</p>
      </div>
    </div>
  );
}
