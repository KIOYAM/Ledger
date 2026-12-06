/**
 * GraphEdge - Reusable Edge Component with Variant Support
 * 
 * Variants:
 * - dashboard: standard curved edges with arrowheads
 * - kanban: straight edges, prominent for column relationships
 * - workspace: subtle, minimal style
 * 
 * Types: leads_to, fixes, depends_on, impacts, suggested_next, imports, exports, calls, extends, references, contains
 */

import React, { memo, useMemo } from 'react';
import type { KnowledgeEdge, KnowledgeNode, GraphEdgeType } from '../types';
import { getEdgeStyle, graphToScreen } from '../lib/graph-utils';

export type EdgeVariant = 'dashboard' | 'kanban' | 'workspace';

interface GraphEdgeProps {
  edge: KnowledgeEdge;
  sourceNode: KnowledgeNode | undefined;
  targetNode: KnowledgeNode | undefined;
  variant?: EdgeVariant;
  viewport: {
    x: number;
    y: number;
    zoom: number;
    width: number;
    height: number;
  };
  highlighted?: boolean;
  dimmed?: boolean;
  animated?: boolean;
  onClick?: (edge: KnowledgeEdge) => void;
  className?: string;
}

/** Edge type styling */
const EDGE_TYPE_CONFIG: Record<GraphEdgeType, { color: string; dash?: string; label: string; weight: number }> = {
  leads_to: { color: '#3b82f6', dash: '0', label: 'leads to', weight: 1.5 },
  fixes: { color: '#ef4444', dash: '0', label: 'fixes', weight: 1.5 },
  depends_on: { color: '#f59e0b', dash: '0', label: 'depends on', weight: 1.5 },
  impacts: { color: '#a855f7', dash: '0', label: 'impacts', weight: 1.5 },
  suggested_next: { color: '#22c55e', dash: '5,5', label: 'suggested', weight: 1 },
  imports: { color: '#6366f1', dash: '3,3', label: 'imports', weight: 1 },
  exports: { color: '#14b8a6', dash: '3,3', label: 'exports', weight: 1 },
  calls: { color: '#ec4899', dash: '2,2', label: 'calls', weight: 1 },
  extends: { color: '#f97316', dash: '0', label: 'extends', weight: 1.5 },
  references: { color: '#84cc16', dash: '4,4', label: 'references', weight: 1 },
  contains: { color: '#64748b', dash: '0', label: 'contains', weight: 1 },
};

/** Variant configurations */
const VARIANT_CONFIG: Record<EdgeVariant, {
  baseWidth: number;
  highlightWidth: number;
  dimmedOpacity: number;
  showArrowhead: boolean;
  curveFactor: number;
  showLabel: boolean;
}> = {
  dashboard: {
    baseWidth: 1.5,
    highlightWidth: 3,
    dimmedOpacity: 0.2,
    showArrowhead: true,
    curveFactor: 30,
    showLabel: false,
  },
  kanban: {
    baseWidth: 2,
    highlightWidth: 4,
    dimmedOpacity: 0.3,
    showArrowhead: true,
    curveFactor: 0,
    showLabel: true,
  },
  workspace: {
    baseWidth: 1,
    highlightWidth: 2,
    dimmedOpacity: 0.15,
    showArrowhead: false,
    curveFactor: 20,
    showLabel: false,
  },
};

export const GraphEdge = memo(function GraphEdge({
  edge,
  sourceNode,
  targetNode,
  variant = 'dashboard',
  viewport,
  highlighted = false,
  dimmed = false,
  animated = false,
  onClick,
  className,
}: GraphEdgeProps) {
  const config = VARIANT_CONFIG[variant];
  const typeConfig = EDGE_TYPE_CONFIG[edge.type] || EDGE_TYPE_CONFIG.depends_on;

  if (!sourceNode?.position || !targetNode?.position) return null;

  const sourceScreen = graphToScreen(sourceNode.position.x, sourceNode.position.y, viewport);
  const targetScreen = graphToScreen(targetNode.position.x, targetNode.position.y, viewport);

  const dx = targetScreen.x - sourceScreen.x;
  const dy = targetScreen.y - sourceScreen.y;
  const distance = Math.sqrt(dx * dx + dy * dy);

  const margin = 100 / viewport.zoom;
  if (
    Math.max(sourceScreen.x, targetScreen.x) < -margin ||
    Math.min(sourceScreen.x, targetScreen.x) > viewport.width + margin ||
    Math.max(sourceScreen.y, targetScreen.y) < -margin ||
    Math.min(sourceScreen.y, targetScreen.y) > viewport.height + margin
  ) {
    return null;
  }

  const sourceRadius = 8 / viewport.zoom;
  const targetRadius = 8 / viewport.zoom;
  
  const startX = sourceScreen.x + (dx / distance) * sourceRadius;
  const startY = sourceScreen.y + (dy / distance) * sourceRadius;
  const endX = targetScreen.x - (dx / distance) * targetRadius;
  const endY = targetScreen.y - (dy / distance) * targetRadius;

  let strokeWidth = config.baseWidth / viewport.zoom;
  let opacity = dimmed ? config.dimmedOpacity : (highlighted ? 1 : 0.6);
  let stroke = typeConfig.color;

  if (highlighted) {
    strokeWidth = config.highlightWidth / viewport.zoom;
    opacity = 1;
  }

  let pathData: string;
  
  if (config.curveFactor > 0 && distance > 50) {
    const midX = (startX + endX) / 2;
    const midY = (startY + endY) / 2;
    const perpX = -dy / distance * config.curveFactor;
    const perpY = dx / distance * config.curveFactor;
    
    pathData = `M ${startX} ${startY} Q ${midX + perpX} ${midY + perpY} ${endX} ${endY}`;
  } else {
    pathData = `M ${startX} ${startY} L ${endX} ${endY}`;
  }

  const markerId = `arrowhead-${edge.type}-${variant}`;

  return (
    <g className={className} data-edge-id={edge.id} data-edge-type={edge.type}>
      <defs>
        {config.showArrowhead && (
          <marker
            id={markerId}
            markerWidth={10}
            markerHeight={10}
            refX={8}
            refY={3}
            orient="auto"
            markerUnits="strokeWidth"
          >
            <path d="M0,0 L0,6 L9,3 z" fill={stroke} opacity={opacity} />
          </marker>
        )}
      </defs>

      <path
        d={pathData}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={typeConfig.dash || 'none'}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={opacity}
        markerEnd={config.showArrowhead ? `url(#${markerId})` : 'none'}
        fill="none"
        style={{
          transition: animated ? 'stroke 0.15s ease, stroke-width 0.15s ease, opacity 0.15s ease' : 'none',
          cursor: onClick ? 'pointer' : 'default',
        }}
        onClick={onClick ? (e) => { e.stopPropagation(); onClick(edge); } : undefined}
      />

      {config.showLabel && variant === 'kanban' && distance > 60 && (
        <text
          x={(startX + endX) / 2}
          y={(startY + endY) / 2 - 8}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={10 / viewport.zoom}
          fontWeight={500}
          fill={stroke}
          opacity={opacity * 0.8}
          style={{ pointerEvents: 'none', userSelect: 'none', fontFamily: 'inherit' }}
        >
          {typeConfig.label}
        </text>
      )}

      {animated && highlighted && config.showArrowhead && (
        <animateMotion
          path={pathData}
          dur="2s"
          repeatCount="indefinite"
          rotate="auto"
        >
          <polygon
            points="0,0 8,3 0,6"
            fill={stroke}
            opacity={0.8}
          />
        </animateMotion>
      )}
    </g>
  );
});

GraphEdge.displayName = 'GraphEdge';

/** Edge tooltip for detailed view */
export interface GraphEdgeTooltipProps {
  edge: KnowledgeEdge;
  sourceNode: KnowledgeNode | undefined;
  targetNode: KnowledgeNode | undefined;
  position: { x: number; y: number };
  onClose: () => void;
}

export const GraphEdgeTooltip = memo(function GraphEdgeTooltip({
  edge,
  sourceNode,
  targetNode,
  position,
  onClose,
}: GraphEdgeTooltipProps) {
  const typeConfig = EDGE_TYPE_CONFIG[edge.type] || EDGE_TYPE_CONFIG.depends_on;

  return (
    <div
      style={{
        position: 'fixed',
        left: position.x + 16,
        top: position.y + 16,
        zIndex: 1000,
        background: 'var(--pg-panel-raised)',
        border: '1px solid var(--pg-hairline)',
        borderRadius: 10,
        padding: 16,
        minWidth: 260,
        maxWidth: 360,
        boxShadow: '0 12px 40px -12px rgba(0,0,0,0.5)',
        fontFamily: 'Instrument Sans, ui-sans-serif, system-ui',
        color: 'var(--pg-ink-1)',
      }}
      role="dialog"
      aria-label={`Edge details: ${typeConfig.label}`}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{
            display: 'inline-block',
            width: 12,
            height: 12,
            borderRadius: 2,
            background: typeConfig.color,
          }} />
          <span style={{ fontWeight: '600', fontSize: '13px' }}>
            {typeConfig.label}
          </span>
        </div>
        <button
          onClick={onClose}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--pg-ink-3)',
            cursor: 'pointer',
            padding: 4,
            lineHeight: 1,
          }}
          aria-label="Close"
        >
          <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <line x1={18} y1={6} x2={6} y2={18} />
            <line x1={6} y1={6} x2={18} y2={18} />
          </svg>
        </button>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}>
        {sourceNode && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: '11px', color: 'var(--pg-ink-3)' }}>from</span>
            <span style={{ fontWeight: '500', fontSize: '12px' }}>{sourceNode.label}</span>
            <span className="chip" style={{ fontSize: '9px' }}>{sourceNode.type}</span>
          </div>
        )}
        <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={typeConfig.color} strokeWidth={2} style={{ flexShrink: 0 }}>
          <line x1={4} y1={12} x2={20} y2={12} />
          <polyline points="16 8 20 12 16 16" />
        </svg>
        {targetNode && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: '11px', color: 'var(--pg-ink-3)' }}>to</span>
            <span style={{ fontWeight: '500', fontSize: '12px' }}>{targetNode.label}</span>
            <span className="chip" style={{ fontSize: '9px' }}>{targetNode.type}</span>
          </div>
        )}
      </div>

      {edge.metadata && Object.keys(edge.metadata).length > 0 && (
        <details>
          <summary style={{ cursor: 'pointer', fontSize: '11px', color: 'var(--pg-ink-3)', marginBottom: 8 }}>
            Metadata
          </summary>
          <dl style={{ margin: 0, fontSize: '10px', color: 'var(--pg-ink-2)' }}>
            {Object.entries(edge.metadata).map(([key, value]) => (
              <div key={key} style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
                <dt style={{ color: 'var(--pg-ink-3)', minWidth: 80 }}>{key}:</dt>
                <dd style={{ margin: 0, wordBreak: 'break-all' }}>{String(value)}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}

      <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--pg-hairline)', fontSize: '10px', color: 'var(--pg-ink-3)' }}>
        Weight: {edge.weight} · ID: {edge.id.slice(0, 8)}...
      </div>
    </div>
  );
});

GraphEdgeTooltip.displayName = 'GraphEdgeTooltip';