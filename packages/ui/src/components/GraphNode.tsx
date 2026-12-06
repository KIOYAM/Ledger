/**
 * GraphNode - Reusable Node Component with Variant Support
 * 
 * Variants:
 * - dashboard: subtle, compact, sidebar placement
 * - kanban: prominent badge, larger touch target, column header
 * - workspace: filter chip style, project-level scope
 * 
 * Types: task, file, commit, milestone, proof, symbol, module, web_page, web_dependency
 * States: default, hover, selected, dimmed
 * 
 * Uses @pulsegraph/tokens 3-layer design token system
 */

import React, { memo, useMemo, type SVGProps } from 'react';
import type { KnowledgeNode, GraphNodeType, TaskCategory, TaskStatus } from '../types';
import { getNodeStyle } from '../lib/graph-utils';

export type NodeVariant = 'dashboard' | 'kanban' | 'workspace' | 'minimap';
export type NodeSize = 'small' | 'medium' | 'large';

interface GraphNodeProps {
  node: KnowledgeNode;
  variant?: NodeVariant;
  size?: NodeSize;
  state?: 'default' | 'hover' | 'selected' | 'dimmed';
  position?: { x: number; y: number };
  viewportZoom?: number;
  onClick?: (node: KnowledgeNode) => void;
  onHover?: (node: KnowledgeNode) => void;
  onMouseDown?: (e: React.MouseEvent<SVGGElement>, node: KnowledgeNode) => void;
  showLabel?: boolean;
  showIcon?: boolean;
  className?: string;
}

/** Variant-specific configurations using design tokens */
const VARIANT_CONFIG: Record<NodeVariant, {
  radius: { small: number; medium: number; large: number };
  fontSize: { small: string; medium: string; large: string };
  padding: number;
  showLabel: boolean;
  showIcon: boolean;
  strokeWidth: number;
}> = {
  dashboard: {
    radius: { small: 5, medium: 8, large: 12 },
    fontSize: { small: '9px', medium: '11px', large: '13px' },
    padding: 12,
    showLabel: true,
    showIcon: true,
    strokeWidth: 1.5,
  },
  kanban: {
    radius: { small: 8, medium: 12, large: 16 },
    fontSize: { small: '10px', medium: '12px', large: '14px' },
    padding: 16,
    showLabel: true,
    showIcon: true,
    strokeWidth: 2,
  },
  workspace: {
    radius: { small: 4, medium: 6, large: 8 },
    fontSize: { small: '8px', medium: '10px', large: '11px' },
    padding: 8,
    showLabel: true,
    showIcon: false,
    strokeWidth: 1,
  },
  minimap: {
    radius: { small: 1.5, medium: 2, large: 3 },
    fontSize: { small: '6px', medium: '7px', large: '8px' },
    padding: 2,
    showLabel: false,
    showIcon: false,
    strokeWidth: 0.5,
  },
};

/** Node type color mapping - using CSS custom properties from design tokens */
const NODE_TYPE_CONFIG: Record<GraphNodeType, { bg: string; border: string; text: string; icon: string }> = {
  task: { bg: 'var(--pg-node-task)', border: 'var(--pg-node-task)', text: 'var(--pg-node-task)', icon: '▣' },
  file: { bg: 'var(--pg-node-file)', border: 'var(--pg-node-file)', text: 'var(--pg-node-file)', icon: '📄' },
  commit: { bg: 'var(--pg-node-commit)', border: 'var(--pg-node-commit)', text: 'var(--pg-node-commit)', icon: '⌁' },
  milestone: { bg: 'var(--pg-node-milestone)', border: 'var(--pg-node-milestone)', text: 'var(--pg-node-milestone)', icon: '◇' },
  proof: { bg: 'var(--pg-node-proof)', border: 'var(--pg-node-proof)', text: 'var(--pg-node-proof)', icon: '✓' },
  symbol: { bg: 'var(--pg-node-default)', border: 'var(--pg-node-default)', text: 'var(--pg-node-default)', icon: 'ƒ' },
  module: { bg: 'var(--pg-node-default)', border: 'var(--pg-node-default)', text: 'var(--pg-node-default)', icon: '◈' },
  web_page: { bg: 'var(--pg-node-default)', border: 'var(--pg-node-default)', text: 'var(--pg-node-default)', icon: '🌐' },
  web_dependency: { bg: 'var(--pg-node-default)', border: 'var(--pg-node-default)', text: 'var(--pg-node-default)', icon: '🔗' },
};

/** Status indicator colors - using semantic tokens */
const STATUS_COLORS: Record<TaskStatus, string> = {
  pending: 'var(--pg-graph-warn)',
  in_progress: 'var(--pg-graph-info)',
  awaiting_proof: 'var(--pg-graph-attention)',
  completed: 'var(--pg-graph-ok)',
};

export const GraphNode = memo(function GraphNode({
  node,
  variant = 'dashboard',
  size = 'medium',
  state = 'default',
  position,
  viewportZoom = 1,
  onClick,
  onHover,
  onMouseDown,
  showLabel = true,
  showIcon = true,
  className,
}: GraphNodeProps) {
  const config = VARIANT_CONFIG[variant];
  const typeConfig = NODE_TYPE_CONFIG[node.type] || NODE_TYPE_CONFIG.task;
  const baseStyle = getNodeStyle(node, state);
  
  const radius = config.radius[size];
  const fontSize = config.fontSize[size];
  const strokeWidth = config.strokeWidth / viewportZoom;

  let fill = baseStyle.fill;
  let stroke = baseStyle.stroke;
  
  if (state === 'dimmed') {
    fill = `${fill}80`;
    stroke = `${stroke}80`;
  }

  const handleClick = (e: React.MouseEvent<SVGGElement>) => {
    e.stopPropagation();
    onClick?.(node);
  };

  const handleMouseEnter = (e: React.MouseEvent<SVGGElement>) => {
    e.stopPropagation();
    onHover?.(node);
  };

  const handleMouseDown = (e: React.MouseEvent<SVGGElement>) => {
    e.stopPropagation();
    onMouseDown?.(e, node);
  };

  const transform = position 
    ? `translate(${position.x}, ${position.y}) scale(${1 / viewportZoom})`
    : undefined;

  return (
    <g
      className={className}
      transform={transform}
      onClick={handleClick}
      onMouseEnter={handleMouseEnter}
      onMouseDown={handleMouseDown}
      style={{ cursor: onClick ? 'pointer' : 'default' }}
      data-node-id={node.id}
      data-node-type={node.type}
    >
      <circle
        r={radius}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        style={{
          transition: 'r 0.15s ease, fill 0.15s ease, stroke 0.15s ease, stroke-width 0.15s ease',
          filter: state === 'selected' ? 'drop-shadow(0 0 8px currentColor)' : 'none',
        }}
      />
      
      {config.showIcon && showIcon && (
        <text
          x={0}
          y={radius * 0.35}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={radius * 1.2}
          fill={typeConfig.text}
          style={{ pointerEvents: 'none', userSelect: 'none' }}
        >
          {typeConfig.icon}
        </text>
      )}

      {node.status && variant !== 'minimap' && (
        <circle
          r={radius + 2 / viewportZoom}
          fill="none"
          stroke={STATUS_COLORS[node.status]}
          strokeWidth={1.5 / viewportZoom}
          strokeDasharray="3 3"
          style={{ pointerEvents: 'none' }}
        />
      )}

      {state === 'selected' && (
        <circle
          r={radius + 4 / viewportZoom}
          fill="none"
          stroke="var(--pg-graph-accent)"
          strokeWidth={2 / viewportZoom}
          strokeDasharray="4 4"
          style={{ pointerEvents: 'none' }}
        />
      )}

      {config.showLabel && showLabel && variant !== 'minimap' && (
        <text
          x={0}
          y={radius + config.padding / viewportZoom}
          textAnchor="middle"
          dominantBaseline="hanging"
          fontSize={fontSize}
          fontWeight={state === 'selected' ? '600' : '500'}
          fill="var(--pg-graph-ink-1)"
          style={{
            pointerEvents: 'none',
            userSelect: 'none',
            fontFamily: 'var(--pg-font-sans)',
            maxWidth: 140 * viewportZoom,
          }}
        >
          {node.label.length > 22 ? node.label.slice(0, 20) + '…' : node.label}
        </text>
      )}

      {variant === 'dashboard' && state === 'hover' && (
        <foreignObject
          x={-100}
          y={-radius - 60}
          width={200}
          height={50}
          style={{ pointerEvents: 'none' }}
        >
          <div style={{
            background: 'var(--pg-graph-panel-raised)',
            border: '1px solid var(--pg-graph-hairline)',
            borderRadius: 6,
            padding: '4px 8px',
            fontSize: '10px',
            color: 'var(--pg-graph-ink-2)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            boxShadow: 'var(--pg-graph-shadow-tooltip)',
          }}>
            {node.detail}
          </div>
        </foreignObject>
      )}
    </g>
  );
});

GraphNode.displayName = 'GraphNode';

/** Node tooltip/popover for detailed view */
export interface GraphNodeTooltipProps {
  node: KnowledgeNode;
  position: { x: number; y: number };
  onClose: () => void;
}

export const GraphNodeTooltip = memo(function GraphNodeTooltip({
  node,
  position,
  onClose,
}: GraphNodeTooltipProps) {
  const typeConfig = NODE_TYPE_CONFIG[node.type] || NODE_TYPE_CONFIG.task;

  return (
    <div
      style={{
        position: 'fixed',
        left: position.x + 16,
        top: position.y + 16,
        zIndex: 1000,
        background: 'var(--pg-graph-tooltip-bg)',
        border: '1px solid var(--pg-graph-hairline)',
        borderRadius: 'var(--pg-graph-radius-tooltip)',
        padding: 'var(--pg-graph-tooltip-padding)',
        minWidth: 280,
        maxWidth: 400,
        boxShadow: 'var(--pg-graph-shadow-tooltip)',
        fontFamily: 'var(--pg-font-sans)',
        color: 'var(--pg-graph-ink-1)',
      }}
      role="dialog"
      aria-label={`Node details: ${node.label}`}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 12 }}>
        <div style={{
          width: 32,
          height: 32,
          borderRadius: 8,
          background: typeConfig.bg,
          border: `2px solid ${typeConfig.border}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '16px',
        }}>
          {typeConfig.icon}
        </div>
        <div style={{ flex: 1 }}>
          <h3 style={{ margin: 0, fontSize: '14px', fontWeight: '600', color: 'var(--pg-graph-ink-1)' }}>
            {node.label}
          </h3>
          <span className="chip" style={{ marginTop: 4 }}>
            {node.type}
            {node.category && ` · ${node.category}`}
            {node.status && ` · ${node.status}`}
          </span>
        </div>
        <button
          onClick={onClose}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--pg-graph-ink-3)',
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

      <p style={{ margin: '0 0 12px', fontSize: '12px', color: 'var(--pg-graph-ink-2)', lineHeight: 1.5 }}>
        {node.detail}
      </p>

      {node.metadata && Object.keys(node.metadata).length > 0 && (
        <details style={{ marginBottom: 12 }}>
          <summary style={{ cursor: 'pointer', fontSize: '11px', color: 'var(--pg-graph-ink-3)', marginBottom: 8 }}>
            Metadata
          </summary>
          <dl style={{ margin: 0, fontSize: '10px', color: 'var(--pg-graph-ink-2)' }}>
            {Object.entries(node.metadata).map(([key, value]) => (
              <div key={key} style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
                <dt style={{ color: 'var(--pg-graph-ink-3)', minWidth: 80 }}>{key}:</dt>
                <dd style={{ margin: 0, wordBreak: 'break-all' }}>{String(value)}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}

      {(() => {
        const filesTouched = node.metadata.filesTouched;
        if (!Array.isArray(filesTouched) || filesTouched.length === 0) return null;
        return (
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: '11px', color: 'var(--pg-graph-ink-3)', marginBottom: 4 }}>
              Files Touched ({filesTouched.length})
            </div>
            <ul style={{ margin: 0, paddingLeft: 16, fontSize: '10px', color: 'var(--pg-graph-ink-2)' }}>
              {filesTouched.slice(0, 5).map((file, i) => (
                <li key={i} style={{ marginBottom: 2 }}>{String(file)}</li>
              ))}
              {filesTouched.length > 5 && (
                <li style={{ color: 'var(--pg-graph-ink-3)' }}>+{filesTouched.length - 5} more</li>
              )}
            </ul>
          </div>
        );
      })()}

      {(() => {
        const impactAreas = node.metadata.impactAreas;
        if (!Array.isArray(impactAreas) || impactAreas.length === 0) return null;
        return (
          <div>
            <div style={{ fontSize: '11px', color: 'var(--pg-graph-ink-3)', marginBottom: 4 }}>
              Impact Areas
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {impactAreas.map((area, i) => (
                <span key={i} className="chip" style={{ fontSize: '9px' }}>
                  {String(area)}
                </span>
              ))}
            </div>
          </div>
        );
      })()}
    </div>
  );
});

GraphNodeTooltip.displayName = 'GraphNodeTooltip';