/**
 * GraphLegend - Node/Edge Type Legend Component
 * 
 * Shows color mapping for node types, edge types, statuses, and categories.
 * Click to isolate/filter by type.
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

/** Node type configuration */
const NODE_TYPE_CONFIG: Record<GraphNodeType, { label: string; color: string; icon: string; description: string }> = {
  task: { label: 'Task', color: '#3b82f6', icon: '▣', description: 'Work items and milestones' },
  file: { label: 'File', color: '#22c55e', icon: '📄', description: 'Source code files' },
  commit: { label: 'Commit', color: '#f59e0b', icon: '⌁', description: 'Git commits' },
  milestone: { label: 'Milestone', color: '#a855f7', icon: '◇', description: 'Task sub-goals' },
  proof: { label: 'Proof', color: '#10b981', icon: '✓', description: 'Verified completions' },
  symbol: { label: 'Symbol', color: '#6366f1', icon: 'ƒ', description: 'Functions, classes, types' },
  module: { label: 'Module', color: '#14b8a6', icon: '◈', description: 'Code modules/packages' },
  web_page: { label: 'Web Page', color: '#ec4899', icon: '🌐', description: 'Analyzed web pages' },
  web_dependency: { label: 'Web Dep', color: '#f43f5e', icon: '🔗', description: 'External dependencies' },
};

/** Edge type configuration */
const EDGE_TYPE_CONFIG: Record<GraphEdgeType, { label: string; color: string; dash: string; description: string }> = {
  leads_to: { label: 'Leads To', color: '#3b82f6', dash: 'none', description: 'Sequential task flow' },
  fixes: { label: 'Fixes', color: '#ef4444', dash: 'none', description: 'Bug fix relationship' },
  depends_on: { label: 'Depends On', color: '#f59e0b', dash: 'none', description: 'Dependency' },
  impacts: { label: 'Impacts', color: '#a855f7', dash: 'none', description: 'Affects area' },
  suggested_next: { label: 'Suggested Next', color: '#22c55e', dash: '5,5', description: 'AI-suggested follow-up' },
  imports: { label: 'Imports', color: '#6366f1', dash: '3,3', description: 'Code imports' },
  exports: { label: 'Exports', color: '#14b8a6', dash: '3,3', description: 'Code exports' },
  calls: { label: 'Calls', color: '#ec4899', dash: '2,2', description: 'Function calls' },
  extends: { label: 'Extends', color: '#f97316', dash: 'none', description: 'Class inheritance' },
  references: { label: 'References', color: '#84cc16', dash: '4,4', description: 'Cross-references' },
  contains: { label: 'Contains', color: '#64748b', dash: 'none', description: 'File contains symbol' },
};

/** Status configuration */
const STATUS_CONFIG: Record<TaskStatus, { label: string; color: string; description: string }> = {
  pending: { label: 'Pending', color: '#fbbf24', description: 'Not yet started' },
  in_progress: { label: 'In Progress', color: '#3b82f6', description: 'Currently being worked on' },
  awaiting_proof: { label: 'Awaiting Proof', color: '#f97316', description: 'Waiting for verification' },
  completed: { label: 'Completed', color: '#22c55e', description: 'Verified complete' },
};

/** Category configuration */
const CATEGORY_CONFIG: Record<TaskCategory, { label: string; color: string; description: string }> = {
  bugfix: { label: 'Bug Fix', color: '#ef4444', description: 'Fixing defects' },
  enhancement: { label: 'Enhancement', color: '#3b82f6', description: 'New features' },
  refactor: { label: 'Refactor', color: '#f59e0b', description: 'Code restructuring' },
  docs: { label: 'Documentation', color: '#06b6d4', description: 'Documentation updates' },
  chore: { label: 'Chore', color: '#64748b', description: 'Maintenance tasks' },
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
        border: `1px solid ${isIsolated ? config.color : 'var(--pg-hairline)'}`,
        background: isIsolated 
          ? `${config.color}15` 
          : active 
            ? 'var(--pg-panel)' 
            : 'var(--pg-inset)',
        color: isDimmed ? 'var(--pg-ink-3)' : 'var(--pg-ink-1)',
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
            color: 'var(--pg-ink-3)',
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
        border: `1px solid ${isIsolated ? config.color : 'var(--pg-hairline)'}`,
        background: isIsolated ? `${config.color}15` : active ? 'var(--pg-panel)' : 'var(--pg-inset)',
        color: isDimmed ? 'var(--pg-ink-3)' : 'var(--pg-ink-1)',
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
          color: 'var(--pg-ink-3)',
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
          color: 'var(--pg-ink-2)',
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
                  borderRadius: 20,
                  border: `1px solid ${isIsolated ? config.color : 'var(--pg-hairline)'}`,
                  background: isIsolated ? `${config.color}15` : 'var(--pg-inset)',
                  color: isIsolated ? config.color : 'var(--pg-ink-2)',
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
              <div style={{ width: 1, height: 20, background: 'var(--pg-hairline)', margin: '0 8' }} />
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
                      borderRadius: 20,
                      border: `1px solid ${isIsolated ? config.color : 'var(--pg-hairline)'}`,
                      background: isIsolated ? `${config.color}15` : 'var(--pg-inset)',
                      color: isIsolated ? config.color : 'var(--pg-ink-2)',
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
        borderBottom: '1px solid var(--pg-hairline)',
      }}>
        <h3 style={{ margin: 0, fontSize: '13px', fontWeight: '600', color: 'var(--pg-ink-1)' }}>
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
              border: '1px solid var(--pg-hairline)',
              background: 'var(--pg-panel)',
              color: 'var(--pg-danger)',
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
          background: 'var(--pg-accent-soft)', 
          border: '1px solid var(--pg-accent)',
          borderRadius: 8,
          fontSize: '11px',
          color: 'var(--pg-accent)',
        }}>
          Filtering by: <strong>{isolatedType}</strong>. Click "Clear Filter" to show all.
        </div>
      )}
    </div>
  );
});

GraphLegend.displayName = 'GraphLegend';