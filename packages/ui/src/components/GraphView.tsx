/**
 * GraphView - Main Node Graph Visualization Component
 * 
 * Interactive canvas for rendering knowledge graph nodes and edges.
 * Supports pan/zoom, selection, hover, keyboard navigation, and GSAP animations.
 * 
 * Design tokens: uses @pulsegraph/tokens 3-layer spine
 * Motion: GSAP via @gsap/react, reduced-motion safe
 * Accessibility: WCAG AA, keyboard-first, focus-visible
 */

import React, {
  useState,
  useCallback,
  useRef,
  useEffect,
  useMemo,
  memo,
  type MouseEvent,
  type KeyboardEvent,
  type WheelEvent,
} from 'react';
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import type { KnowledgeNode, KnowledgeEdge, KnowledgeGraph, GraphFilterState, Viewport } from '../types';
import {
  filterGraphNodes,
  getNodeStyle,
  getEdgeStyle,
  hitTestNode,
  screenToGraph,
  graphToScreen,
  fitToViewport,
  getConnectedNodes,
  DEFAULT_FILTER_STATE,
  debounce,
} from '../lib/graph-utils';

interface GraphViewProps {
  graph: KnowledgeGraph;
  filter: GraphFilterState;
  viewport: Viewport;
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
  highlightedEdgeIds: Set<string>;
  onViewportChange: (viewport: Viewport) => void;
  onNodeClick: (node: KnowledgeNode | null) => void;
  onNodeHover: (node: KnowledgeNode | null) => void;
  onNodeSelect: (nodeId: string | null) => void;
  onBackgroundClick: () => void;
  layout: 'force' | 'hierarchical' | 'circular' | 'cluster';
  reducedMotion: boolean;
}

/** Edge component with GSAP animations */
const GraphEdge = memo(function GraphEdge({
  edge,
  nodes,
  viewport,
  highlighted,
  dimmed,
}: {
  edge: KnowledgeEdge;
  nodes: Map<string, KnowledgeNode>;
  viewport: Viewport;
  highlighted: boolean;
  dimmed: boolean;
}) {
  const pathRef = useRef<SVGPathElement>(null);
  const isMounted = useRef(true);
  const source = nodes.get(edge.source);
  const target = nodes.get(edge.target);

  // Every hook runs before any early return. Culling an edge when it leaves the
  // viewport used to sit above useGSAP, so panning changed the hook count and
  // React threw #310.
  const geometry = useMemo(() => {
    if (!source?.position || !target?.position) return null;

    const sourceScreen = graphToScreen(source.position.x, source.position.y, viewport);
    const targetScreen = graphToScreen(target.position.x, target.position.y, viewport);
    const dx = targetScreen.x - sourceScreen.x;
    const dy = targetScreen.y - sourceScreen.y;
    const distance = Math.max(1, Math.sqrt(dx * dx + dy * dy));

    const margin = 100 / viewport.zoom;
    const onScreen =
      Math.max(sourceScreen.x, targetScreen.x) >= -margin &&
      Math.min(sourceScreen.x, targetScreen.x) <= viewport.width + margin &&
      Math.max(sourceScreen.y, targetScreen.y) >= -margin &&
      Math.min(sourceScreen.y, targetScreen.y) <= viewport.height + margin;

    const midX = (sourceScreen.x + targetScreen.x) / 2;
    const midY = (sourceScreen.y + targetScreen.y) / 2;
    const perpX = (-dy / distance) * 30;
    const perpY = (dx / distance) * 30;

    const sourceStyle = getNodeStyle(source);
    const targetStyle = getNodeStyle(target);
    const startX = sourceScreen.x + (dx / distance) * sourceStyle.radius * viewport.zoom;
    const startY = sourceScreen.y + (dy / distance) * sourceStyle.radius * viewport.zoom;
    const endX = targetScreen.x - (dx / distance) * targetStyle.radius * viewport.zoom;
    const endY = targetScreen.y - (dy / distance) * targetStyle.radius * viewport.zoom;

    const pathData =
      distance > 200
        ? `M ${startX} ${startY} Q ${midX + perpX} ${midY + perpY} ${endX} ${endY}`
        : `M ${startX} ${startY} L ${endX} ${endY}`;

    return {
      pathData,
      onScreen,
      style: getEdgeStyle(edge, highlighted ? 'highlighted' : dimmed ? 'dimmed' : 'default'),
    };
  }, [source, target, viewport, edge, highlighted, dimmed]);

  const pathData = geometry?.pathData ?? '';

  // GSAP entrance animation
  useGSAP(() => {
    if (!pathRef.current || isMounted.current) return;
    if (document.documentElement.dataset.motion === 'reduced' || 
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    
    const path = pathRef.current;
    const length = path.getTotalLength();
    
    gsap.fromTo(path, 
      { strokeDashoffset: length, strokeDasharray: length },
      { strokeDashoffset: 0, duration: 0.4, ease: 'power2.out' }
    );
  }, [edge.id, pathData]);

  useEffect(() => {
    isMounted.current = true;
    return () => { isMounted.current = false; };
  }, []);

  if (!geometry || !geometry.onScreen) return null;

  const { style } = geometry;

  return (
    <path
      ref={pathRef}
      d={pathData}
      stroke={style.stroke}
      strokeWidth={style.strokeWidth}
      strokeDasharray={style.strokeDasharray}
      strokeLinecap="round"
      opacity={style.opacity}
      markerEnd={style.markerEnd}
      fill="none"
      style={{
        transition: 'stroke 0.15s ease, stroke-width 0.15s ease, opacity 0.15s ease',
        willChange: 'stroke, stroke-width, opacity',
      }}
      data-edge-id={edge.id}
      data-edge-type={edge.type}
    />
  );
});

/**
 * Nodes keep a readable screen size while zoomed out, but the compensation is
 * capped: at 0.3× the uncapped factor inflates every disc into its neighbour.
 */
function NODE_SCALE_CAP(zoom: number): number {
  return Math.min(1.5, Math.max(0.8, 1 / zoom));
}

/** Node component with GSAP animations */
const GraphNode = memo(function GraphNode({
  node,
  viewport,
  selected,
  hovered,
  dimmed,
  onClick,
  onHover,
  onMouseDown,
}: {
  node: KnowledgeNode;
  viewport: Viewport;
  selected: boolean;
  hovered: boolean;
  dimmed: boolean;
  onClick: () => void;
  onHover: () => void;
  onMouseDown: (e: React.MouseEvent<SVGGElement>) => void;
}) {
  // Hooks must run in the same order every render: the culling decision and a
  // missing position cannot sit above useGSAP, or panning across the graph
  // changes the hook count and React throws #310.
  const nodeRef = useRef<SVGGElement>(null);
  const isMounted = useRef(true);

  const screenPos = node.position
    ? graphToScreen(node.position.x, node.position.y, viewport)
    : { x: 0, y: 0 };
  const state = selected ? 'selected' : hovered ? 'hover' : dimmed ? 'dimmed' : 'default';
  const style = getNodeStyle(node, state);

  const margin = 50 / viewport.zoom;
  const onScreen =
    Boolean(node.position) &&
    screenPos.x >= -margin &&
    screenPos.x <= viewport.width + margin &&
    screenPos.y >= -margin &&
    screenPos.y <= viewport.height + margin;

  // GSAP hover/selection animations
  useGSAP(() => {
    if (!nodeRef.current || isMounted.current) return;
    if (document.documentElement.dataset.motion === 'reduced' || 
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    
    const circle = nodeRef.current.querySelector('circle[data-node-circle]');
    if (!circle) return;

    if (selected) {
      gsap.to(circle, {
        r: style.radius + 2,
        duration: 0.2,
        ease: 'power2.out',
      });
    } else if (hovered) {
      gsap.to(circle, {
        r: style.radius + 1,
        duration: 0.15,
        ease: 'power2.out',
      });
    } else {
      gsap.to(circle, {
        r: style.radius,
        duration: 0.15,
        ease: 'power2.out',
      });
    }
  }, [selected, hovered, style.radius]);

  useEffect(() => {
    isMounted.current = true;
    return () => { isMounted.current = false; };
  }, []);

  if (!onScreen) return null;

  return (
    <g
      ref={nodeRef}
      onClick={onClick}
      onMouseEnter={onHover}
      onMouseDown={onMouseDown}
      style={{ cursor: 'pointer' }}
      transform={`translate(${screenPos.x}, ${screenPos.y}) scale(${NODE_SCALE_CAP(viewport.zoom)})`}
      data-node-id={node.id}
      data-node-type={node.type}
    >
      <circle
        data-node-circle="true"
        r={style.radius}
        fill={style.fill}
        stroke={style.stroke}
        strokeWidth={style.strokeWidth}
        style={{
          transition: 'r 0.15s ease, fill 0.15s ease, stroke 0.15s ease, stroke-width 0.15s ease',
        }}
      />
      <text
        x={0}
        y={style.radius + 16}
        textAnchor="middle"
        fontSize={style.fontSize}
        fontWeight={style.fontWeight as any}
        fill="var(--pg-graph-ink-1)"
        stroke="var(--pg-canvas)"
        strokeWidth={3}
        strokeLinejoin="round"
        style={{
          pointerEvents: 'none',
          userSelect: 'none',
          fontFamily: 'var(--pg-font-sans)',
          // A canvas-coloured halo keeps the label readable where edges and
          // neighbouring labels pass underneath it.
          paintOrder: 'stroke',
        }}
      >
        {node.label.length > 26 ? node.label.slice(0, 24) + '…' : node.label}
      </text>
      {selected && (
        <circle
          r={style.radius + 4}
          fill="none"
          stroke="var(--pg-graph-accent)"
          strokeWidth={2 / viewport.zoom}
          strokeDasharray="4 4"
          style={{ pointerEvents: 'none' }}
        />
      )}
    </g>
  );
});

/** Minimap component */
const Minimap = memo(function Minimap({
  graph,
  viewport,
  nodes,
  onClick,
}: {
  graph: KnowledgeGraph;
  viewport: Viewport;
  nodes: KnowledgeNode[];
  onClick: (x: number, y: number) => void;
}) {
  const size = 180;
  const padding = 10;
  const bounds = nodes.reduce((acc, node) => {
    if (!node.position) return acc;
    return {
      minX: Math.min(acc.minX, node.position.x),
      minY: Math.min(acc.minY, node.position.y),
      maxX: Math.max(acc.maxX, node.position.x),
      maxY: Math.max(acc.maxY, node.position.y),
    };
  }, { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });

  if (bounds.minX === Infinity) return null;

  const graphWidth = bounds.maxX - bounds.minX;
  const graphHeight = bounds.maxY - bounds.minY;
  const scale = Math.min((size - padding * 2) / graphWidth, (size - padding * 2) / graphHeight);
  const offsetX = size / 2 - (bounds.minX + bounds.maxX) / 2 * scale;
  const offsetY = size / 2 - (bounds.minY + bounds.maxY) / 2 * scale;

  const viewportRect = {
    x: viewport.x * scale + offsetX,
    y: viewport.y * scale + offsetY,
    width: viewport.width * scale,
    height: viewport.height * scale,
  };

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    onClick(x, y);
  };

  return (
    <div className="panel overflow-hidden" style={{ position: 'relative', width: size, height: size, boxShadow: 'var(--pg-elevate)' }}>
      <svg width={size} height={size} onClick={handleClick} style={{ pointerEvents: 'auto' }}>
        <rect x={0} y={0} width={size} height={size} fill="var(--pg-graph-minimap-bg)" rx={8} />
        <g transform={`translate(${offsetX}, ${offsetY}) scale(${scale})`}>
          {nodes.map(node => {
            if (!node.position) return null;
            const style = getNodeStyle(node);
            return (
              <circle
                key={node.id}
                cx={node.position.x}
                cy={node.position.y}
                r={Math.max(1.5, style.radius / 3)}
                fill={style.fill}
                stroke={style.stroke}
                strokeWidth={0.5}
                opacity={0.7}
              />
            );
          })}
        </g>
        <rect
          x={viewportRect.x}
          y={viewportRect.y}
          width={viewportRect.width}
          height={viewportRect.height}
          fill="none"
          stroke="var(--pg-graph-accent)"
          strokeWidth={2}
          rx={2}
          style={{ pointerEvents: 'none' }}
        />
      </svg>
    </div>
  );
});

/** Main GraphView component */
export const GraphView = memo(function GraphView({
  graph,
  filter,
  viewport,
  selectedNodeId,
  hoveredNodeId,
  highlightedEdgeIds,
  onViewportChange,
  onNodeClick,
  onNodeHover,
  onNodeSelect,
  onBackgroundClick,
  layout,
  reducedMotion,
}: GraphViewProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [viewportStart, setViewportStart] = useState<Viewport | null>(null);
  const [nodeDrag, setNodeDrag] = useState<{ nodeId: string; startX: number; startY: number } | null>(null);
  
  const filtered = useMemo(
    () => filterGraphNodes(graph, filter),
    [graph, filter]
  );

  const nodesArray = useMemo(
    () => Array.from(filtered.nodes.values()).sort((a, b) => {
      const aSel = a.id === selectedNodeId ? 3 : a.id === hoveredNodeId ? 2 : 1;
      const bSel = b.id === selectedNodeId ? 3 : b.id === hoveredNodeId ? 2 : 1;
      if (aSel !== bSel) return bSel - aSel;
      return 0;
    }),
    [filtered.nodes, selectedNodeId, hoveredNodeId]
  );

  const edgesArray = useMemo(
    () => Array.from(filtered.edges.values()),
    [filtered.edges]
  );

  const handleWheel = useCallback((e: WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
    const newZoom = Math.min(Math.max(viewport.zoom * zoomFactor, 0.1), 5);
    
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    
    const graphPos = screenToGraph(mouseX, mouseY, viewport);
    const newX = mouseX - graphPos.x * newZoom;
    const newY = mouseY - graphPos.y * newZoom;
    
    onViewportChange({
      ...viewport,
      x: newX,
      y: newY,
      zoom: newZoom,
    });
  }, [viewport, onViewportChange]);

  const handleMouseDown = useCallback((e: MouseEvent<SVGSVGElement>) => {
    if (e.button !== 0 || e.target !== svgRef.current) return;
    if (e.shiftKey || e.altKey) return;
    
    setDragging(true);
    setDragStart({ x: e.clientX, y: e.clientY });
    setViewportStart(viewport);
    e.preventDefault();
  }, [viewport]);

  const handleMouseMove = useCallback((e: MouseEvent<SVGSVGElement>) => {
    if (!dragging || !dragStart || !viewportStart) return;
    
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    
    onViewportChange({
      ...viewportStart,
      x: viewportStart.x + dx,
      y: viewportStart.y + dy,
    });
  }, [dragging, dragStart, viewportStart, onViewportChange]);

  const handleMouseUp = useCallback(() => {
    setDragging(false);
    setDragStart(null);
    setViewportStart(null);
  }, []);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.target !== svgRef.current && e.target !== document.body) return;
    
    const panAmount = 50 / viewport.zoom;
    let dx = 0, dy = 0;
    
    switch (e.key) {
      case 'ArrowLeft': dx = panAmount; break;
      case 'ArrowRight': dx = -panAmount; break;
      case 'ArrowUp': dy = panAmount; break;
      case 'ArrowDown': dy = -panAmount; break;
      case '+':
      case '=': 
        onViewportChange({ ...viewport, zoom: Math.min(viewport.zoom * 1.2, 5) });
        return;
      case '-':
        onViewportChange({ ...viewport, zoom: Math.max(viewport.zoom / 1.2, 0.1) });
        return;
      case '0':
        onViewportChange(fitToViewport(nodesArray, viewport));
        return;
      case 'Escape':
        onNodeSelect(null);
        onNodeHover(null);
        return;
      default:
        return;
    }
    
    e.preventDefault();
    onViewportChange({ ...viewport, x: viewport.x + dx, y: viewport.y + dy });
  }, [viewport, nodesArray, onViewportChange, onNodeSelect, onNodeHover]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown as unknown as EventListener);
    window.addEventListener('mousemove', handleMouseMove as unknown as EventListener);
    window.addEventListener('mouseup', handleMouseUp as unknown as EventListener);
    return () => {
      window.removeEventListener('keydown', handleKeyDown as unknown as EventListener);
      window.removeEventListener('mousemove', handleMouseMove as unknown as EventListener);
      window.removeEventListener('mouseup', handleMouseUp as unknown as EventListener);
    };
  }, [handleKeyDown, handleMouseMove, handleMouseUp]);

  const handleBackgroundClick = useCallback((e: MouseEvent<SVGSVGElement>) => {
    if (e.target === svgRef.current) {
      onBackgroundClick();
    }
  }, [onBackgroundClick]);

  const handleDoubleClick = useCallback((e: MouseEvent<SVGSVGElement>) => {
    if (e.target === svgRef.current) {
      onViewportChange(fitToViewport(nodesArray, viewport));
    }
  }, [nodesArray, viewport, onViewportChange]);

  const markerId = 'arrowhead';

  return (
    <div 
      className="relative h-full w-full overflow-hidden"
      style={{ touchAction: 'none', background: 'var(--pg-canvas)' }}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      role="application"
      aria-label="Knowledge graph visualization"
    >
      <svg
        ref={svgRef}
        width="100%"
        height="100%"
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onClick={handleBackgroundClick}
        onDoubleClick={handleDoubleClick}
        style={{
          cursor: dragging ? 'grabbing' : 'grab',
          touchAction: 'none',
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
        }}
      >
        <defs>
          <marker
            id={markerId}
            markerWidth={10}
            markerHeight={10}
            refX={8}
            refY={3}
            orient="auto"
            markerUnits="strokeWidth"
          >
            <path d="M0,0 L0,6 L9,3 z" fill="var(--pg-graph-ink-3)" />
          </marker>
        </defs>
        
        <g style={{ pointerEvents: 'none' }}>
          {edgesArray.map(edge => (
            <GraphEdge
              key={edge.id}
              edge={edge}
              nodes={graph.nodes}
              viewport={viewport}
              highlighted={highlightedEdgeIds.has(edge.id)}
              dimmed={Boolean(selectedNodeId) && !highlightedEdgeIds.has(edge.id) && 
                !getConnectedNodes(graph, selectedNodeId!).some(n => n.id === edge.source || n.id === edge.target)}
            />
          ))}
        </g>
        
        <g>
          {nodesArray.map(node => {
            const isSelected = node.id === selectedNodeId;
            const isHovered = node.id === hoveredNodeId;
            const isDimmed = Boolean(selectedNodeId) && 
              node.id !== selectedNodeId && 
              !getConnectedNodes(graph, selectedNodeId!).some(n => n.id === node.id);
            
            return (
              <GraphNode
                key={node.id}
                node={node}
                viewport={viewport}
                selected={isSelected}
                hovered={isHovered}
                dimmed={isDimmed}
                onClick={() => {
                  onNodeClick(node);
                  onNodeSelect(node.id);
                }}
                onHover={() => onNodeHover(node)}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  if (!isSelected) {
                    setNodeDrag({ nodeId: node.id, startX: e.clientX, startY: e.clientY });
                  }
                }}
              />
            );
          })}
        </g>
      </svg>
      
      <div style={{ position: 'absolute', bottom: 12, left: 12, zIndex: 10 }}>
        <Minimap
          graph={graph}
          viewport={viewport}
          nodes={nodesArray}
          onClick={(x, y) => {
            const scale = 180 / Math.max(
              Math.max(...nodesArray.map(n => n.position?.x || 0)) - Math.min(...nodesArray.map(n => n.position?.x || 0)),
              Math.max(...nodesArray.map(n => n.position?.y || 0)) - Math.min(...nodesArray.map(n => n.position?.y || 0))
            ) || 1;
            const bounds = nodesArray.reduce((acc, node) => {
              if (!node.position) return acc;
              return {
                minX: Math.min(acc.minX, node.position.x),
                minY: Math.min(acc.minY, node.position.y),
                maxX: Math.max(acc.maxX, node.position.x),
                maxY: Math.max(acc.maxY, node.position.y),
              };
            }, { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
            
            if (bounds.minX !== Infinity) {
              const graphX = (x - 90 + bounds.minX * scale) / scale;
              const graphY = (y - 90 + bounds.minY * scale) / scale;
              onViewportChange({
                ...viewport,
                x: viewport.width / 2 - graphX * viewport.zoom,
                y: viewport.height / 2 - graphY * viewport.zoom,
              });
            }
          }}
        />
      </div>
      
      <div style={{ position: 'absolute', top: 12, right: 12, zIndex: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <button
          className="btn-icon"
          onClick={() => onViewportChange({ ...viewport, zoom: Math.min(viewport.zoom * 1.2, 5) })}
          aria-label="Zoom in"
          title="Zoom in"
        >
          <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <circle cx={11} cy={11} r={8} />
            <line x1={21} y1={21} x2={16.65} y2={16.65} />
            <line x1={11} y1={8} x2={11} y2={14} />
            <line x1={8} y1={11} x2={14} y2={11} />
          </svg>
        </button>
        <button
          className="btn-icon"
          onClick={() => onViewportChange({ ...viewport, zoom: Math.max(viewport.zoom / 1.2, 0.1) })}
          aria-label="Zoom out"
          title="Zoom out"
        >
          <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <circle cx={11} cy={11} r={8} />
            <line x1={21} y1={21} x2={16.65} y2={16.65} />
            <line x1={8} y1={11} x2={14} y2={11} />
          </svg>
        </button>
        <button
          className="btn-icon"
          onClick={() => onViewportChange(fitToViewport(nodesArray, viewport))}
          aria-label="Fit to view"
          title="Fit to view (double-click the canvas)"
        >
          <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <rect x={3} y={3} width={18} height={18} rx={2} ry={2} />
          </svg>
        </button>
      </div>
      
      <div style={{ position: 'absolute', bottom: 12, right: 12, zIndex: 10 }}>
        <span className="panel-inset mono px-2 py-1 text-pulse-ink-2">
          {nodesArray.length} nodes · {edgesArray.length} edges
        </span>
      </div>
    </div>
  );
});

GraphView.displayName = 'GraphView';