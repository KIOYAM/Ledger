import { useCallback, useMemo, useState } from 'react';
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  type Edge as FlowEdge,
  type Node as FlowNode,
  type NodeTypes,
} from '@xyflow/react';
import { ArrowDownUp, ArrowRightLeft, Network, MousePointerClick } from 'lucide-react';
import type { GraphEdge, TaskNode } from '../types';
import { layoutGraph, type LayoutDirection } from '../lib/layout';
import { RELATION_META, STATUS_META } from '../lib/meta';
import TaskNodeCard from './TaskNodeCard';

const nodeTypes: NodeTypes = { task: TaskNodeCard };

export interface NeuralFlowProps {
  nodes: TaskNode[];
  edges: GraphEdge[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export default function NeuralFlow({ nodes, edges, selectedId, onSelect }: NeuralFlowProps) {
  const [direction, setDirection] = useState<LayoutDirection>('LR');

  const positioned = useMemo(() => layoutGraph(nodes, edges, direction), [nodes, edges, direction]);

  const flowNodes = useMemo<FlowNode[]>(
    () =>
      positioned.map(({ node, position }) => ({
        id: node.id,
        type: 'task',
        position,
        data: { node },
        selected: node.id === selectedId,
        draggable: false,
      })),
    [positioned, selectedId]
  );

  const flowEdges = useMemo<FlowEdge[]>(() => {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    return edges
      .filter((edge) => byId.has(edge.sourceNodeId) && byId.has(edge.targetNodeId))
      .map((edge) => {
        const meta = RELATION_META[edge.relation];
        const animated = byId.get(edge.sourceNodeId)?.status === 'in_progress';
        return {
          id: edge.id,
          source: edge.sourceNodeId,
          target: edge.targetNodeId,
          type: 'smoothstep',
          animated,
          style: {
            stroke: meta.color,
            strokeWidth: edge.relation === 'suggested_next' ? 1.5 : 1.8,
            strokeDasharray: meta.dashed ? '5 4' : undefined,
            opacity: 0.85,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: meta.color,
            width: 16,
            height: 16,
          },
          label: meta.dashed ? 'next' : undefined,
          labelStyle: { fill: '#94a3b8', fontSize: 9, fontFamily: 'ui-monospace, monospace' },
          labelBgStyle: { fill: '#0b1220', fillOpacity: 0.9 },
          labelBgPadding: [4, 2] as [number, number],
          labelBgBorderRadius: 4,
        };
      });
  }, [edges, nodes]);

  const handleNodeClick = useCallback(
    (_: unknown, node: FlowNode) => onSelect(node.id),
    [onSelect]
  );

  return (
    <div className="relative h-full w-full">
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        onNodeClick={handleNodeClick}
        fitView
        fitViewOptions={{ padding: 0.18, maxZoom: 1.1 }}
        minZoom={0.15}
        maxZoom={1.6}
        proOptions={{ hideAttribution: true }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        className="bg-transparent"
      >
        <Background color="#16203300" gap={22} size={1.2} />
        <Controls showInteractive={false} position="bottom-right" />
        <MiniMap
          pannable
          zoomable
          position="bottom-left"
          maskColor="rgba(7,11,20,0.75)"
          nodeColor={(node) => {
            const data = node.data as unknown as { node?: TaskNode };
            const status = data?.node?.status ?? 'pending';
            return STATUS_META[status].color;
          }}
        />
      </ReactFlow>

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3">
        <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-pulse-border/70 bg-pulse-surface/80 px-2.5 py-1.5 text-[11px] text-slate-400 backdrop-blur">
          <Network size={13} className="text-sky-400" />
          <span>
            {nodes.length} node{nodes.length === 1 ? '' : 's'} · {edges.length} link
            {edges.length === 1 ? '' : 's'}
          </span>
        </div>
        <div className="pointer-events-auto flex overflow-hidden rounded-lg border border-pulse-border/70 bg-pulse-surface/80 backdrop-blur">
          <button
            type="button"
            onClick={() => setDirection('LR')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] transition-colors ${
              direction === 'LR' ? 'bg-sky-500/15 text-sky-300' : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Left to right"
          >
            <ArrowRightLeft size={12} /> LR
          </button>
          <button
            type="button"
            onClick={() => setDirection('TB')}
            className={`flex items-center gap-1.5 border-l border-white/5 px-2.5 py-1.5 text-[11px] transition-colors ${
              direction === 'TB' ? 'bg-sky-500/15 text-sky-300' : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Top to bottom"
          >
            <ArrowDownUp size={12} /> TB
          </button>
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2">
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 rounded-lg border border-pulse-border/60 bg-pulse-surface/85 px-3 py-1.5 text-[10px] text-slate-400 backdrop-blur">
          <LegendDot color="#ef4444" label="Bug fix" />
          <LegendDot color="#3b82f6" label="Enhancement" />
          <LegendDot color="#a855f7" label="Mixed" />
          <LegendDot color="#fbbf24" label="Pending" dashed />
          <LegendDot color="#22c55e" label="Completed" />
          <LegendDot color="#94a3b8" label="Historical" />
          <span className="hidden items-center gap-1 text-slate-500 sm:inline-flex">
            <MousePointerClick size={11} /> click a node for proof
          </span>
        </div>
      </div>
    </div>
  );
}

function LegendDot({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className="h-2 w-2 rounded-sm"
        style={{
          border: `1px ${dashed ? 'dashed' : 'solid'} ${color}`,
          background: dashed ? 'transparent' : color,
        }}
      />
      {label}
    </span>
  );
}
