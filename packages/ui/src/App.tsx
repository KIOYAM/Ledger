import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Boxes, LayoutGrid, ListTree, Network, PlugZap, GitGraph } from 'lucide-react';
import Header from './components/Header';
import NeuralFlow from './components/NeuralFlow';
import Kanban from './components/Kanban';
import Timeline from './components/Timeline';
import Connectors from './components/Connectors';
import Workspace from './components/Workspace';
import NodeDrawer from './components/NodeDrawer';
import { GraphView } from './components/GraphView';
import CommandPalette, { type PaletteTab } from './components/CommandPalette';
import { EmptyState, ErrorState, LoadingState } from './components/States';
import { useGraphData } from './lib/useGraphData';
import { apiPost } from './lib/api';
import type { KnowledgeGraph, KnowledgeNode, KnowledgeEdge, GraphFilterState, Viewport } from './types';
import { DEFAULT_FILTER_STATE } from './lib/graph-utils';
import { layoutForce, layoutHierarchical, layoutCluster } from './lib/graph-utils';

type TabId = 'flow' | 'kanban' | 'timeline' | 'connectors' | 'workspace' | 'graph';

const TABS: Array<{ id: TabId; label: string; short: string; icon: typeof Network }> = [
  { id: 'flow', label: 'Neural Flow', short: 'Flow', icon: Network },
  { id: 'graph', label: 'Knowledge Graph', short: 'Graph', icon: GitGraph },
  { id: 'kanban', label: 'Kanban', short: 'Kanban', icon: LayoutGrid },
  { id: 'timeline', label: 'Daily Timeline', short: 'Timeline', icon: ListTree },
  { id: 'connectors', label: 'Connectors & Projects', short: 'Connectors', icon: PlugZap },
  { id: 'workspace', label: 'Workspace', short: 'Workspace', icon: Boxes },
];

export default function App() {
  const { data, connected, error, staticMode, reload } = useGraphData();
  const [tab, setTab] = useState<TabId>('flow');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  
  // Graph view state
  const [graphViewport, setGraphViewport] = useState<Viewport>({
    x: 0, y: 0, zoom: 1, width: 800, height: 600,
  });
  const [graphFilter, setGraphFilter] = useState<GraphFilterState>(DEFAULT_FILTER_STATE);
  const [graphSelectedNode, setGraphSelectedNode] = useState<string | null>(null);
  const [graphHoveredNode, setGraphHoveredNode] = useState<string | null>(null);
  const [graphHighlightedEdges, setGraphHighlightedEdges] = useState<Set<string>>(new Set());
  const [graphLayout, setGraphLayout] = useState<'force' | 'hierarchical' | 'circular' | 'cluster'>('cluster');
  const [graphData, setGraphData] = useState<KnowledgeGraph | null>(null);
  
  // Load graph data when on graph tab
  useEffect(() => {
    if (tab === 'graph' && data) {
      // Convert PulseGraph data to KnowledgeGraph format
      const nodes = new Map<string, KnowledgeNode>();
      const edges = new Map<string, KnowledgeEdge>();
      
      data.nodes.forEach(node => {
        nodes.set(node.id, {
          id: node.id,
          type: 'task',
          label: node.title,
          detail: node.reason,
          category: node.categories[0],
          status: node.status,
          metadata: {
            origin: node.origin,
            agentTool: node.agentTool,
            workDone: node.workDone,
            filesTouched: node.filesTouched,
            impactAreas: node.impactAreas,
            milestones: node.milestones?.length ?? 0,
            timestamps: node.timestamps,
          },
        });
      });
      
      data.edges.forEach(edge => {
        edges.set(edge.id, {
          id: edge.id,
          source: edge.sourceNodeId,
          target: edge.targetNodeId,
          type: edge.relation,
          relation: edge.relation,
          weight: 1,
          metadata: {},
        });
      });
      
      // Apply layout to position nodes
      const nodesArray = Array.from(nodes.values());
      const edgesArray = Array.from(edges.values());
      const viewportWidth = 1200;
      const viewportHeight = 800;
      
      let positions: Map<string, { x: number; y: number }>;
      
      switch (graphLayout) {
        case 'force':
          positions = layoutForce(nodesArray, edgesArray, { width: viewportWidth, height: viewportHeight });
          break;
        case 'hierarchical':
          positions = layoutHierarchical(nodesArray, edgesArray, { width: viewportWidth, height: viewportHeight });
          break;
        case 'circular':
          // Use force layout as fallback for circular
          positions = layoutForce(nodesArray, edgesArray, { width: viewportWidth, height: viewportHeight });
          break;
        case 'cluster':
        default:
          positions = layoutCluster(nodesArray, edgesArray, { width: viewportWidth, height: viewportHeight });
          break;
      }
      
      // Apply positions to nodes
      positions.forEach((pos, nodeId) => {
        const node = nodes.get(nodeId);
        if (node) {
          nodes.set(nodeId, { ...node, position: pos });
        }
      });
      
      setGraphData({
        nodes,
        edges,
        metadata: {
          projectName: data.project.name,
          projectRoot: data.project.rootPath,
          nodeCount: nodes.size,
          edgeCount: edges.size,
          generatedAt: new Date().toISOString(),
          version: data.version ?? 1,
        },
      });
    }
  }, [tab, data, graphLayout]);

  const selected = useMemo(
    () => (selectedId ? data?.nodes.find((node) => node.id === selectedId) ?? null : null),
    [data?.nodes, selectedId]
  );

  const openNode = (id: string) => setSelectedId(id);
  /** Open the drawer in place: the view you clicked from stays put. */
  const jumpToNode = (id: string) => setSelectedId(id);

  // One shortcut for the whole app; the palette is the fallback when the
  // user does not remember which board holds a task.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((value) => !value);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /** Switch the server's active project, then land on the requested node. */
  const openProject = async (rootPath: string, nodeId?: string) => {
    await apiPost('/api/attach', { path: rootPath });
    setSelectedId(nodeId ?? null);
    setTab('flow');
    await reload();
  };

  if (!data) {
    return (
      <div className="flex h-full flex-col">
        <Header
          data={null}
          connected={false}
          staticMode={staticMode}
          onRefresh={() => void reload()}
          onOpenPalette={() => setPaletteOpen(true)}
        />
        {error ? <ErrorState message={error} onRetry={() => void reload()} /> : <LoadingState />}
      </div>
    );
  }

  const isEmpty = data.nodes.length === 0;
  const open = data.counts.pending + data.counts.inProgress;

  const countFor = (id: TabId): number => {
    if (id === 'flow') return data.nodes.length;
    if (id === 'graph') return graphData?.metadata.nodeCount ?? 0;
    if (id === 'kanban') return open;
    return 0;
  };

  return (
    <div className="flex h-full flex-col">
      <Header
        data={data}
        connected={connected}
        staticMode={staticMode}
        onRefresh={() => void reload()}
        onOpenPalette={() => setPaletteOpen(true)}
      />

      <nav
        role="tablist"
        aria-label="Dashboard views"
        className="flex shrink-0 items-stretch gap-0.5 overflow-x-auto border-b border-pulse-hairline bg-pulse-canvas px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {TABS.filter((entry) => entry.id !== 'workspace' || !staticMode).map(({ id, label, short, icon: Icon }) => {
          const active = tab === id;
          const count = countFor(id);
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={active}
              aria-controls="dashboard-panel"
              onClick={() => setTab(id)}
              className={`relative flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-2.5 text-caption font-medium transition-colors duration-fast ease-craft ${
                active ? 'text-pulse-ink-1' : 'text-pulse-ink-3 hover:text-pulse-ink-1'
              }`}
            >
              <Icon
                size={13}
                aria-hidden="true"
                className={active ? 'text-pulse-primary' : 'text-pulse-ink-3'}
              />
              <span className="sm:hidden">{short}</span>
              <span className="hidden sm:inline">{label}</span>
              {count !== undefined && (
                <span className="font-mono text-micro tabular-nums text-pulse-ink-3">{count}</span>
              )}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-pulse-primary"
                />
              )}
            </button>
          );
        })}
      </nav>

      {error && !staticMode && (
        <p className="flex shrink-0 items-center gap-2 border-b border-amber-500/20 bg-amber-500/[0.06] px-5 py-1.5 text-caption text-pulse-warn">
          <AlertTriangle size={12} aria-hidden="true" />
          <span className="truncate">{error}</span>
        </p>
      )}

      <main
        role="tabpanel"
        id="dashboard-panel"
        aria-labelledby={`tab-${tab}`}
        className="relative min-h-0 flex-1 overflow-hidden"
      >
        {isEmpty && tab !== 'connectors' ? (
          <EmptyState
            onGoToConnectors={() => setTab('connectors')}
            onAttach={async (path) => {
              await apiPost('/api/attach', { path });
              await reload();
            }}
          />
        ) : tab === 'flow' ? (
          <NeuralFlow nodes={data.nodes} edges={data.edges} selectedId={selectedId} onSelect={openNode} />
        ) : tab === 'graph' ? (
          <div className="h-full w-full">
            {graphData && (
              <GraphView
                graph={graphData}
                filter={graphFilter}
                viewport={graphViewport}
                selectedNodeId={graphSelectedNode}
                hoveredNodeId={graphHoveredNode}
                highlightedEdgeIds={graphHighlightedEdges}
                onViewportChange={setGraphViewport}
                onNodeClick={(node) => { setGraphSelectedNode(node?.id ?? null); setGraphHoveredNode(node?.id ?? null); }}
                onNodeHover={(node) => setGraphHoveredNode(node?.id ?? null)}
                onNodeSelect={setGraphSelectedNode}
                onBackgroundClick={() => { setGraphSelectedNode(null); setGraphHoveredNode(null); }}
                layout={graphLayout}
                reducedMotion={false}
              />
            )}
            {!graphData && (
              <div className="flex h-full items-center justify-center text-pulse-ink-3">
                Loading knowledge graph…
              </div>
            )}
          </div>
        ) : tab === 'kanban' ? (
          <Kanban nodes={data.nodes} onSelect={jumpToNode} />
        ) : tab === 'timeline' ? (
          <Timeline nodes={data.nodes} onSelect={jumpToNode} />
        ) : tab === 'workspace' ? (
          <Workspace activeRoot={data.project.rootPath} onOpenProject={openProject} />
        ) : (
          <Connectors data={data} staticMode={staticMode} onReload={reload} />
        )}
      </main>

      <CommandPalette
        open={paletteOpen}
        nodes={data.nodes}
        onClose={() => setPaletteOpen(false)}
        onOpenTask={jumpToNode}
        onOpenView={(tab: PaletteTab) => setTab(tab)}
      />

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
