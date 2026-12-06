import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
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
import { fitToViewport, layoutForce, layoutHierarchical, layoutCluster } from './lib/graph-utils';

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
  const graphHostRef = useRef<HTMLDivElement | null>(null);

  // The canvas has to know its real size. Layout coordinates are absolute, so
  // the 800×600 default viewport pushed every cluster node off-screen.
  useEffect(() => {
    const element = graphHostRef.current;
    if (tab !== 'graph' || !element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      setGraphViewport((current) =>
        current.width === rect.width && current.height === rect.height
          ? current
          : { ...current, width: rect.width, height: rect.height }
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [tab]);

  // Fit the nodes whenever the canvas was measured or the layout changed.
  // Cluster and force layouts place nodes at negative coordinates, so a
  // viewport anchored at 0,0 always clipped the left and top of the graph.
  useEffect(() => {
    if (tab !== 'graph' || !graphData) return;
    setGraphViewport((current) => {
      if (current.width < 100 || current.height < 100) return current;
      return fitToViewport(Array.from(graphData.nodes.values()), current, 72);
    });
  }, [tab, graphData, graphLayout, graphViewport.width, graphViewport.height]);
  
  // Create graph data from PulseGraph data - runs whenever data or layout changes
  const createGraphData = useCallback(() => {
    if (!data) return null;
    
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
    
    // Apply layout to position nodes. Bounds come from the real canvas: a
    // hardcoded 1200×800 placed clusters outside a smaller viewport, and the
    // fit that followed shrank every label to nothing.
    const nodesArray = Array.from(nodes.values());
    const edgesArray = Array.from(edges.values());
    const viewportWidth = Math.max(640, graphViewport.width);
    const viewportHeight = Math.max(480, graphViewport.height);
    
    let positions: Map<string, { x: number; y: number }>;
    
    switch (graphLayout) {
      case 'force':
        positions = layoutForce(nodesArray, edgesArray, { width: viewportWidth, height: viewportHeight });
        break;
      case 'hierarchical':
        positions = layoutHierarchical(nodesArray, edgesArray, { width: viewportWidth, height: viewportHeight });
        break;
      case 'circular':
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
    
    return {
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
    };
  }, [data, graphLayout, graphViewport.width, graphViewport.height]);
  
  // Create/update graph data whenever data or layout changes
  useEffect(() => {
    const graph = createGraphData();
    if (graph) {
      setGraphData(graph);
    }
  }, [createGraphData]);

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

  // Only tabs that carry a countable collection show a number; a constant
  // "0" next to Timeline reads as an error, not information.
  const countFor = (id: TabId): number | null => {
    if (id === 'flow') return data.nodes.length;
    if (id === 'graph') return graphData?.metadata.nodeCount ?? 0;
    if (id === 'kanban') return open;
    return null;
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
        className="flex shrink-0 items-stretch gap-1 overflow-x-auto border-b border-pulse-hairline bg-pulse-canvas px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
              className={`relative -mb-px flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-2.5 py-2.5 text-caption font-medium transition-colors duration-fast ease-craft ${
                active
                  ? 'border-pulse-primary text-pulse-ink-1'
                  : 'border-transparent text-pulse-ink-3 hover:border-pulse-hairline-strong hover:text-pulse-ink-1'
              }`}
            >
              <Icon size={14} aria-hidden="true" className={active ? 'text-pulse-primary' : ''} />
              <span className="sm:hidden">{short}</span>
              <span className="hidden sm:inline">{label}</span>
              {count !== null && (
                <span
                  className={`rounded-[4px] px-1 py-px font-mono text-micro tabular-nums ${
                    active
                      ? 'bg-pulse-accent-soft text-pulse-primary'
                      : 'bg-pulse-inset text-pulse-ink-3'
                  }`}
                >
                  {count}
                </span>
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
          <div className="h-full w-full" ref={graphHostRef}>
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
                onNodeHover={(node) => {
                  setGraphHoveredNode(node?.id ?? null);
                  if (!graphData || !node) {
                    setGraphHighlightedEdges(new Set());
                    return;
                  }
                  // Hovering a node lights the edges that actually touch it, so
                  // the eye follows one relationship instead of all of them.
                  const touching = new Set<string>();
                  graphData.edges.forEach((edge) => {
                    if (edge.source === node.id || edge.target === node.id) touching.add(edge.id);
                  });
                  setGraphHighlightedEdges(touching);
                }}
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
