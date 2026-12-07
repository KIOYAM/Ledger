import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  type Edge as FlowEdge,
  type Node as FlowNode,
  type NodeTypes,
  type ReactFlowInstance,
} from '@xyflow/react';
import { ArrowDownUp, ArrowRightLeft, MousePointerClick, Network } from 'lucide-react';
import type { GraphEdge, TaskNode, TaskStatus } from '../types';
import { layoutGraph, NODE_HEIGHT, NODE_WIDTH, type LayoutDirection } from '../lib/layout';
import { CATEGORY_META, MIXED_META, RELATION_META, STATUS_META } from '../lib/meta';
import TaskNodeCard, { StatusGlyph, type TaskNodeData } from './TaskNodeCard';

const nodeTypes: NodeTypes = { task: TaskNodeCard };

const PANEL = 'rounded-[10px] border border-pulse-hairline bg-pulse-panel shadow-[var(--pg-elevate)]';

const CATEGORY_LEGEND: Array<{ label: string; color: string }> = [
  { label: 'Bug fix', color: CATEGORY_META.bugfix.color },
  { label: 'Enhancement', color: CATEGORY_META.enhancement.color },
  { label: 'Mixed', color: MIXED_META.color },
  { label: 'Refactor', color: CATEGORY_META.refactor.color },
  { label: 'Docs', color: CATEGORY_META.docs.color },
  { label: 'Chore', color: CATEGORY_META.chore.color },
];

const STATUS_LEGEND: TaskStatus[] = ['pending', 'in_progress', 'awaiting_proof', 'completed'];

/** Smallest zoom at which a card's title is still readable. */
const READABLE_ZOOM = 0.78;
const FIT_PADDING = 40;

export interface NeuralFlowProps {
  nodes: TaskNode[];
  edges: GraphEdge[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export default function NeuralFlow({ nodes, edges, selectedId, onSelect }: NeuralFlowProps) {
  const [direction, setDirection] = useState<LayoutDirection>('LR');
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [instance, setInstance] = useState<ReactFlowInstance<FlowNode, FlowEdge> | null>(null);

  const positioned = useMemo(() => layoutGraph(nodes, edges, direction), [nodes, edges, direction]);

  const flowNodes = useMemo<FlowNode[]>(
    () =>
      positioned.map(({ node, position }) => ({
        id: node.id,
        type: 'task',
        position,
        data: { node, direction } satisfies TaskNodeData,
        selected: node.id === selectedId,
        draggable: false,
      })),
    [positioned, selectedId, direction]
  );

  const flowEdges = useMemo<FlowEdge[]>(() => {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    return edges
      .filter((edge) => byId.has(edge.sourceNodeId) && byId.has(edge.targetNodeId))
      .map((edge) => {
        const meta = RELATION_META[edge.relation];
        const suggested = edge.relation === 'suggested_next';
        return {
          id: edge.id,
          source: edge.sourceNodeId,
          target: edge.targetNodeId,
          type: 'smoothstep',
          // No idle animation: the dash pattern and hue already say "suggested".
          style: {
            stroke: meta.color,
            strokeWidth: suggested ? 1.4 : 1.6,
            strokeDasharray: meta.dashed ? '5 4' : undefined,
            opacity: edge.relation === 'leads_to' ? 0.55 : 0.8,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: meta.color,
            width: 14,
            height: 14,
          },
          label: suggested ? 'next' : undefined,
          labelStyle: {
            fill: 'var(--pg-ink-3)',
            fontSize: 10,
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          },
          labelBgStyle: { fill: 'var(--pg-canvas)', fillOpacity: 1 },
          labelBgPadding: [3, 2] as [number, number],
          labelBgBorderRadius: 3,
        };
      });
  }, [edges, nodes]);

  const handleNodeClick = useCallback((_: unknown, node: FlowNode) => onSelect(node.id), [onSelect]);

  // React Flow's `fitView` + `minZoom` combination clamps the zoom but keeps the
  // translate computed for the unclamped fit, which parked wide graphs entirely
  // off-screen on first paint. Fit the graph ourselves: centre it when it fits at
  // a readable zoom, otherwise pin its top-left corner inside the viewport and
  // let the minimap carry the overview.
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper || !instance || positioned.length === 0) return;

    const fitToBounds = () => {
      const width = wrapper.clientWidth;
      const height = wrapper.clientHeight;
      if (width === 0 || height === 0) return;

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const { position } of positioned) {
        minX = Math.min(minX, position.x);
        minY = Math.min(minY, position.y);
        maxX = Math.max(maxX, position.x + NODE_WIDTH);
        maxY = Math.max(maxY, position.y + NODE_HEIGHT);
      }

      const boundsWidth = Math.max(1, maxX - minX);
      const boundsHeight = Math.max(1, maxY - minY);
      const fitZoom = Math.min(
        (width - FIT_PADDING * 2) / boundsWidth,
        (height - FIT_PADDING * 2) / boundsHeight,
        1
      );
      const zoom = Math.max(fitZoom, READABLE_ZOOM);
      const centreX = -(minX + boundsWidth / 2) * zoom + width / 2;
      const centreY = -(minY + boundsHeight / 2) * zoom + height / 2;
      const fits = fitZoom >= READABLE_ZOOM;

      instance.setViewport(
        {
          x: fits ? centreX : Math.max(centreX, -minX * zoom + FIT_PADDING),
          y: fits ? centreY : Math.max(centreY, -minY * zoom + FIT_PADDING),
          zoom,
        },
        { duration: 0 }
      );
    };

    fitToBounds();
    const observer = new ResizeObserver(fitToBounds);
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, [positioned, instance]);

  return (
    <div ref={wrapperRef} className="relative h-full w-full">
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        onNodeClick={handleNodeClick}
        onInit={setInstance}
        defaultViewport={{ x: 0, y: 0, zoom: READABLE_ZOOM }}
        minZoom={0.12}
        maxZoom={1.6}
        proOptions={{ hideAttribution: true }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        className="bg-transparent"
      >
        <Background color="var(--pg-hairline)" gap={22} size={1} />
        <Controls showInteractive={false} position="bottom-right" />
        <MiniMap
          pannable
          zoomable
          position="bottom-left"
          className="!hidden !h-[104px] !w-[168px] lg:!block"
          maskColor="rgba(15, 23, 42, 0.1)"
          nodeColor={(node) => {
            const data = node.data as unknown as { node?: TaskNode };
            const status = data?.node?.status ?? 'pending';
            return STATUS_META[status].color;
          }}
        />
      </ReactFlow>

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3">
        <div
          className={`pointer-events-auto flex items-center gap-2 px-2.5 py-1.5 text-caption text-pulse-ink-3 ${PANEL}`}
        >
          <Network size={12} className="text-pulse-primary" aria-hidden="true" />
          <span className="font-mono font-medium tabular-nums text-pulse-ink-1">{nodes.length}</span>
          <span>node{nodes.length === 1 ? '' : 's'}</span>
          <span className="h-3 w-px bg-pulse-hairline" aria-hidden="true" />
          <span className="font-mono font-medium tabular-nums text-pulse-ink-1">{edges.length}</span>
          <span>link{edges.length === 1 ? '' : 's'}</span>
        </div>

        <div
          className={`pointer-events-auto flex shrink-0 overflow-hidden ${PANEL}`}
          role="group"
          aria-label="Graph direction"
        >
          <button
            type="button"
            onClick={() => setDirection('LR')}
            aria-pressed={direction === 'LR'}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-caption font-medium transition-colors duration-fast ease-craft ${
              direction === 'LR'
                ? 'bg-pulse-accent-soft text-pulse-primary'
                : 'text-pulse-ink-3 hover:text-pulse-ink-1'
            }`}
            title="Left to right"
          >
            <ArrowRightLeft size={12} aria-hidden="true" /> LR
          </button>
          <button
            type="button"
            onClick={() => setDirection('TB')}
            aria-pressed={direction === 'TB'}
            className={`flex items-center gap-1.5 border-l border-pulse-hairline px-2.5 py-1.5 text-caption font-medium transition-colors duration-fast ease-craft ${
              direction === 'TB'
                ? 'bg-pulse-accent-soft text-pulse-primary'
                : 'text-pulse-ink-3 hover:text-pulse-ink-1'
            }`}
            title="Top to bottom"
          >
            <ArrowDownUp size={12} aria-hidden="true" /> TB
          </button>
        </div>
      </div>

      {/* Legend sits above the minimap column and keeps one row: two rows of
          tiny swatches competed with the graph for the bottom of the screen. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-3 hidden justify-center pl-3 pr-12 md:flex md:pl-[196px]">
        <div className={`pointer-events-auto flex max-w-[900px] flex-wrap items-center gap-x-2.5 gap-y-1 px-3 py-1.5 ${PANEL}`}>
          {CATEGORY_LEGEND.map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1.5 text-micro text-pulse-ink-2">
              <span
                className="h-[7px] w-[7px] rounded-[1px]"
                style={{ background: item.color }}
                aria-hidden="true"
              />
              {item.label}
            </span>
          ))}
          <span className="h-3 w-px bg-pulse-hairline" aria-hidden="true" />
          {STATUS_LEGEND.map((status) => (
            <span key={status} className="inline-flex items-center gap-1.5 text-micro text-pulse-ink-2">
              <StatusGlyph status={status} />
              {STATUS_META[status].label}
            </span>
          ))}
          <span className="hidden items-center gap-1 text-micro text-pulse-ink-3 xl:inline-flex">
            <MousePointerClick size={10} aria-hidden="true" />
            Click a node for its proof
          </span>
        </div>
      </div>
    </div>
  );
}
