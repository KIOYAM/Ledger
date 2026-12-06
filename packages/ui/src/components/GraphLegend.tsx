/**
 * GraphLegend - Node/Edge Type Legend Component
 * 
 * Shows color mapping for node types, edge types, statuses, and categories.
 * Click to isolate/filter by type.
 * 
 * Uses @pulsegraph/tokens 3-layer design token system
 */

import React, { memo, useState, type ChangeEvent } from 'react';
import type { GraphNodeType, GraphEdgeType, TaskCategory, TaskStatus } from '../types';

interface GraphLegendProps {
  nodeTypes: GraphNodeType[];
  edgeTypes: GraphEdgeType[];
  statuses: TaskStatus[];
  categories: TaskCategory[];
  onNodeTypeClick?: (type: GraphNodeType) => void;
  onEdgeTypeClick?: (type: GraphEdgeType) => void;
  onStatusClick?: (status: TaskStatus) => void;
  onCategoryClick?: (category: TaskCategory) => void;
  isolatedType?: GraphNodeType | GraphEdgeType | TaskStatus | TaskCategory | null;
  variant?: 'dashboard' | 'compact' | 'full';
  className?: string;
}

/** Node type configuration using design tokens */
const NODE_TYPE_CONFIG: Record<GraphNodeType, { label: string; color: string; icon: string; description: string }> = {
  task: { label: 'Task', color: 'var(--pg-node-task)', icon: '▣', description: 'Work items and milestones' },
  file: { label: 'File', color: 'var(--pg-node-file)', icon: '📄', description: 'Source code files' },
  commit: { label: 'Commit', color: 'var(--pg-node-commit)', icon: '⌁', description: 'Git commits' },
  milestone: { label: 'Milestone', color: 'var(--pg-node-milestone)', icon: '◇', description: 'Task sub-goals' },
  proof: { label: 'Proof', color: 'var(--pg-node-proof)', icon: '✓', description: 'Verified completions' },
  symbol: { label: 'Symbol', color: 'var(--pg-node-default)', icon: 'ƒ', description: 'Functions, classes, types' },
  module: { label: 'Module', color: 'var(--pg-node-default)', icon: '◈', description: 'Code modules/packages' },
  web_page: { label: 'Web Page', color: 'var(--pg-node-default)', icon: '🌐', description: 'Analyzed web pages' },
  web_dependency: { label: 'Web Dep', color: 'var(--pg-node-default)', icon: '🔗', description: 'External dependencies' },
};

/** Edge type configuration using design tokens */
const EDGE_TYPE_CONFIG: Record<GraphEdgeType, { label: string; color: string; dash: string; description: string }> = {
  leads_to: { label: 'Leads To', color: 'var(--pg-edge-leads_to)', dash: 'none', description: 'Sequential task flow' },
  fixes: { label: 'Fixes', color: 'var(--pg-edge-fixes)', dash: 'none', description: 'Bug fix relationship' },
  depends_on: { label: 'Depends On', color: 'var(--pg-edge-depends_on)', dash: 'none', description: 'Dependency' },
  impacts: { label: 'Impacts', color: 'var(--pg-edge-impacts)', dash: 'none', description: 'Affects area' },
  suggested_next: { label: 'Suggested Next', color: 'var(--pg-edge-suggested_next)', dash: '5,5', description: 'AI-suggested follow-up' },
  imports: { label: 'Imports', color: 'var(--pg-edge-imports)', dash: '3,3', description: 'Code imports' },
  exports: { label: 'Exports', color: 'var(--pg-edge-exports)', dash: '3,3', description: 'Code exports' },
  calls: { label: 'Calls', color: 'var(--pg-edge-calls)', dash: '2,2', description: 'Function calls' },
  extends: { label: 'Extends', color: 'var(--pg-edge-extends)', dash: 'none', description: 'Class inheritance' },
  references: { label: 'References', color: 'var(--pg-edge-references)', dash: '4,4', description: 'Cross-references' },
  contains: { label: 'Contains', color: 'var(--pg-edge-contains)', dash: 'none', description: 'File contains symbol' },
};

/** Status configuration using design tokens */
const STATUS_CONFIG: Record<TaskStatus, { label: string; color: string; description: string }> = {
  pending: { label: 'Pending', color: 'var(--pg-graph-warn)', description: 'Not yet started' },
  in_progress: { label: 'In Progress', color: 'var(--pg-graph-info)', description: 'Currently being worked on' },
  awaiting_proof: { label: 'Awaiting Proof', color: 'var(--pg-graph-attention)', description: 'Waiting for verification' },
  completed: { label: 'Completed', color: 'var(--pg-graph-ok)', description: 'Verified complete' },
};

/** Category configuration using design tokens */
const CATEGORY_CONFIG: Record<TaskCategory, { label: string; color: string; description: string }> = {
  bugfix: { label: 'Bug Fix', color: 'var(--pg-graph-danger)', description: 'Fixing defects' },
  enhancement: { label: 'Enhancement', color: 'var(--pg-graph-info)', description: 'New features' },
  refactor: { label: 'Refactor', color: 'var(--pg-graph-warn)', description: 'Code restructuring' },
  docs: { label: 'Documentation', color: 'var(--pg-graph-attention)', description: 'Documentation updates' },
  chore: { label: 'Chore', color: 'var(--pg-graph-ink-3)', description: 'Maintenance tasks' },
};

/** Legend item component */
const LegendItem = memo(function LegendItem<T extends string>({
  key,
  config,
  active,
  isolated,
  onClick,
  showDescription = false,
}: {
  key: T;
  config: { label: string; color: string; icon?: string; description: string };
  active: boolean;
  isolated: T | null;
  onClick: (key: T | string) => void;
  showDescription?: boolean;
}) {
  const isIsolated = isolated === key;
  const isDimmed = isolated && !isIsolated && !active;

  return (
    <button
      type="button"
      onClick={() => onClick(key)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 12px',
        borderRadius: 8,
        border: `1px solid ${isIsolated ? config.color : 'var(--pg-graph-hairline)'}`,
        background: isIsolated 
          ? `${config.color}15` 
          : active 
            ? 'var(--pg-graph-panel)' 
            : 'var(--pg-graph-inset)',
        color: isDimmed ? 'var(--pg-graph-ink-3)' : 'var(--pg-graph-ink-1)',
        cursor: isIsolated ? 'default' : 'pointer',
        transition: 'all 0.15s ease',
        width: '100%',
        textAlign: 'left',
        opacity: isDimmed ? 0.5 : 1,
      }}
      disabled={isIsolated}
      aria-pressed={isIsolated}
    >
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 28,
        height: 28,
        borderRadius: 6,
        background: config.color,
        color: '#fff',
        fontSize: config.icon ? '14px' : '12px',
        fontWeight: '600',
        flexShrink: 0,
      }}>
        {config.icon || '●'}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ 
          fontWeight: active || isIsolated ? '600' : '500', 
          fontSize: '12px',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}>
          {config.label}
        </div>
        {showDescription && (
          <div style={{ 
            fontSize: '10px', 
            color: 'var(--pg-graph-ink-3)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}>
            {config.description}
          </div>
        )}
      </div>
      {isIsolated && (
        <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={config.color} strokeWidth={2}>
          <path d="M20 6L9 17l-5-5" />
        </svg>
      )}
    </button>
  );
});

LegendItem.displayName = 'LegendItem';

/** Edge legend item */
const EdgeLegendItem = memo(function EdgeLegendItem({
  key,
  config,
  active,
  isolated,
  onClick,
}: {
  key: GraphEdgeType;
  config: { label: string; color: string; dash: string; description: string };
  active: boolean;
  isolated: GraphEdgeType | null;
  onClick: (key: GraphEdgeType | string) => void;
}) {
  const isIsolated = isolated === key;
  const isDimmed = isolated && !isIsolated && !active;

  return (
    <button
      type="button"
      onClick={() => onClick(key)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 12px',
        borderRadius: 8,
        border: `1px solid ${isIsolated ? config.color : 'var(--pg-graph-hairline)'}`,
        background: isIsolated ? `${config.color}15` : active ? 'var(--pg-graph-panel)' : 'var(--pg-graph-inset)',
        color: isDimmed ? 'var(--pg-graph-ink-3)' : 'var(--pg-graph-ink-1)',
        cursor: isIsolated ? 'default' : 'pointer',
        transition: 'all 0.15s ease',
        width: '100%',
        textAlign: 'left',
        opacity: isDimmed ? 0.5 : 1,
      }}
      disabled={isIsolated}
      aria-pressed={isIsolated}
    >
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        width: 60,
        flexShrink: 0,
      }}>
        <svg width={40} height={8} viewBox="0 0 40 8">
          <line 
            x1={0} y1={4} x2={40} y2={4} 
            stroke={config.color} 
            strokeWidth={2} 
            strokeDasharray={config.dash === 'none' ? 'none' : config.dash}
            strokeLinecap="round"
          />
          <polygon points="36,1 40,4 36,7" fill={config.color} />
        </svg>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ 
          fontWeight: active || isIsolated ? '600' : '500', 
          fontSize: '12px',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}>
          {config.label}
        </div>
        <div style={{ 
          fontSize: '10px', 
          color: 'var(--pg-graph-ink-3)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}>
          {config.description}
        </div>
      </div>
      {isIsolated && (
        <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={config.color} strokeWidth={2}>
          <path d="M20 6L9 17l-5-5" />
        </svg>
      )}
    </button>
  );
});

EdgeLegendItem.displayName = 'EdgeLegendItem';

/** Main GraphLegend component */
export const GraphLegend = memo(function GraphLegend({
  nodeTypes = [],
  edgeTypes = [],
  statuses = [],
  categories = [],
  onNodeTypeClick,
  onEdgeTypeClick,
  onStatusClick,
  onCategoryClick,
  isolatedType = null,
  variant = 'dashboard',
  className,
}: GraphLegendProps) {
  const [expanded, setExpanded] = useState({
    nodes: true,
    edges: true,
    statuses: true,
    categories: variant !== 'compact',
  });

  const handleNodeTypeClick = (type: string) => {
    onNodeTypeClick?.(type as GraphNodeType);
  };

  const handleEdgeTypeClick = (type: string) => {
    onEdgeTypeClick?.(type as GraphEdgeType);
  };

  const handleStatusClick = (status: string) => {
    onStatusClick?.(status as TaskStatus);
  };

  const handleCategoryClick = (category: string) => {
    onCategoryClick?.(category as TaskCategory);
  };

  // Store variant check to avoid TypeScript narrowing issues
  const isCompact = variant === 'compact';

  const Section = ({ 
    title, 
    children, 
    key: sectionKey,
    defaultExpanded = true,
  }: { 
    title: string; 
    children: React.ReactNode; 
    key: string;
    defaultExpanded?: boolean;
  }) => {
    const [isOpen, setIsOpen] = useState(() => expanded[sectionKey as keyof typeof expanded] ?? defaultExpanded);
    
    return (
      <details style={{ marginBottom: 12 }} open={isOpen}>
        <summary style={{ 
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: 'space-between',
          padding: '8px 0',
          cursor: 'pointer',
          fontWeight: '600',
          fontSize: '11px',
          color: 'var(--pg-graph-ink-2)',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
        }}>
          {title}
          <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <polyline points={isOpen ? '18 15 12 9 6 15' : '6 9 12 15 18 9'} />
          </svg>
        </summary>
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {children}
        </div>
      </details>
    );
  };

  if (isCompact) {
    return (
      <div className={`panel ${className || ''}`} style={{ padding: 12 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {nodeTypes.map(type => {
            const config = NODE_TYPE_CONFIG[type];
            const isIsolated = isolatedType === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => handleNodeTypeClick(type)}
                disabled={isIsolated}
                aria-pressed={isIsolated}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 10px',
                  borderRadius: 'var(--pg-graph-radius-chip)',
                  border: `1px solid ${isIsolated ? config.color : 'var(--pg-graph-hairline)'}`,
                  background: isIsolated ? `${config.color}15` : 'var(--pg-graph-inset)',
                  color: isIsolated ? config.color : 'var(--pg-graph-ink-2)',
                  fontSize: '10px',
                  fontWeight: '500',
                  cursor: isIsolated ? 'default' : 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <span style={{
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  background: config.color,
                  flexShrink: 0,
                }} />
                {config.label}
              </button>
            );
          })}
          {edgeTypes.length > 0 && (
            <>
              <div style={{ width: 1, height: 20, background: 'var(--pg-graph-hairline)', margin: '0 8' }} />
              {edgeTypes.map(type => {
                const config = EDGE_TYPE_CONFIG[type];
                const isIsolated = isolatedType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => handleEdgeTypeClick(type)}
                    disabled={isIsolated}
                    aria-pressed={isIsolated}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '4px 10px',
                      borderRadius: 'var(--pg-graph-radius-chip)',
                      border: `1px solid ${isIsolated ? config.color : 'var(--pg-graph-hairline)'}`,
                      background: isIsolated ? `${config.color}15` : 'var(--pg-graph-inset)',
                      color: isIsolated ? config.color : 'var(--pg-graph-ink-2)',
                      fontSize: '10px',
                      fontWeight: '500',
                      cursor: isIsolated ? 'default' : 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <svg width={16} height={8} viewBox="0 0 16 8">
                      <line x1={0} y1={4} x2={16} y2={4} stroke={config.color} strokeWidth={1.5} strokeDasharray={config.dash === 'none' ? 'none' : config.dash} strokeLinecap="round" />
                      <polygon points="14,1 16,4 14,7" fill={config.color} />
                    </svg>
                    {config.label}
                  </button>
                );
              })}
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`panel ${className || ''}`} style={{ padding: 16, minWidth: 280, maxWidth: 360 }}>
      <div style={{ 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'space-between',
        marginBottom: 16,
        paddingBottom: 12,
        borderBottom: '1px solid var(--pg-graph-hairline)',
      }}>
        <h3 style={{ margin: 0, fontSize: '13px', fontWeight: '600', color: 'var(--pg-graph-ink-1)' }}>
          Legend
        </h3>
        {isolatedType && (
          <button
            type="button"
            onClick={() => {
              onNodeTypeClick?.(isolatedType as GraphNodeType);
              onEdgeTypeClick?.(isolatedType as GraphEdgeType);
              onStatusClick?.(isolatedType as TaskStatus);
              onCategoryClick?.(isolatedType as TaskCategory);
            }}
            style={{
              padding: '4px 8px',
              fontSize: '10px',
              borderRadius: 4,
              border: '1px solid var(--pg-graph-hairline)',
              background: 'var(--pg-graph-panel)',
              color: 'var(--pg-graph-danger)',
              cursor: 'pointer',
            }}
          >
            Clear Filter
          </button>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {nodeTypes.length > 0 && (
          <Section title="Node Types" key="nodes" defaultExpanded={true}>
            {nodeTypes.map(type => {
              const config = NODE_TYPE_CONFIG[type];
              const active = !isolatedType || isolatedType === type;
              return (
                <LegendItem
                  key={type}
                  config={config}
                  active={active}
                  isolated={isolatedType as GraphNodeType | null}
                  onClick={handleNodeTypeClick}
                  showDescription={true}
                />
              );
            })}
          </Section>
        )}

        {edgeTypes.length > 0 && (
          <Section title="Edge Types" key="edges" defaultExpanded={true}>
            {edgeTypes.map(type => {
              const config = EDGE_TYPE_CONFIG[type];
              const active = !isolatedType || isolatedType === type;
              return (
                <EdgeLegendItem
                  key={type}
                  config={config}
                  active={active}
                  isolated={isolatedType as GraphEdgeType | null}
                  onClick={handleEdgeTypeClick}
                />
              );
            })}
          </Section>
        )}

        {statuses.length > 0 && (
          <Section title="Task Status" key="statuses" defaultExpanded={true}>
            {statuses.map(status => {
              const config = STATUS_CONFIG[status];
              const active = !isolatedType || isolatedType === status;
              return (
                <LegendItem
                  key={status}
                  config={config}
                  active={active}
                  isolated={isolatedType as TaskStatus | null}
                  onClick={handleStatusClick}
                  showDescription={true}
                />
              );
            })}
          </Section>
        )}

        {categories.length > 0 && (
          <Section title="Categories" key="categories" defaultExpanded={!isCompact}>
            {categories.map(category => {
              const config = CATEGORY_CONFIG[category];
              const active = !isolatedType || isolatedType === category;
              return (
                <LegendItem
                  key={category}
                  config={config}
                  active={active}
                  isolated={isolatedType as TaskCategory | null}
                  onClick={handleCategoryClick}
                  showDescription={true}
                />
              );
            })}
          </Section>
        )}
      </div>

      {isolatedType && (
        <div style={{ 
          marginTop: 16, 
          padding: 12, 
          background: 'var(--pg-graph-accent-soft)', 
          border: '1px solid var(--pg-graph-accent)',
          borderRadius: 8,
          fontSize: '11px',
          color: 'var(--pg-graph-accent)',
        }}>
          Filtering by: <strong>{isolatedType}</strong>. Click "Clear Filter" to show all.
        </div>
      )}
    </div>
  );
});

GraphLegend.displayName = 'GraphLegend';