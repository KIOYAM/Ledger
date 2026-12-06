/**
 * GraphFilterBar - Reusable Filter Component with Variant Parameters
 * 
 * Variants:
 * - dashboard: subtle tint, compact size, sidebar placement
 * - kanban: prominent badge, larger touch target, column header placement
 * - workspace: filter chip style, project-level scope
 * 
 * Uses @pulsegraph/tokens 3-layer design token system
 */

import React, { memo, useState, useCallback, useMemo, useEffect, type ChangeEvent } from 'react';
import type { GraphNodeType, GraphEdgeType, GraphFilterState, TaskCategory, TaskStatus } from '../types';
import { DEFAULT_FILTER_STATE } from '../lib/graph-utils';

export type FilterBarVariant = 'dashboard' | 'kanban' | 'workspace';

interface GraphFilterBarProps {
  variant?: FilterBarVariant;
  filter: GraphFilterState;
  onFilterChange: (filter: Partial<GraphFilterState>) => void;
  availableNodeTypes: GraphNodeType[];
  availableEdgeTypes: GraphEdgeType[];
  availableStatuses: TaskStatus[];
  availableCategories: TaskCategory[];
  nodeCount: number;
  edgeCount: number;
  onSearch?: (query: string) => void;
  onLayoutChange?: (layout: 'force' | 'hierarchical' | 'circular' | 'cluster') => void;
  currentLayout?: 'force' | 'hierarchical' | 'circular' | 'cluster';
  className?: string;
}

/** Variant-specific styling using design tokens */
const VARIANT_STYLES: Record<FilterBarVariant, {
  container: React.CSSProperties;
  section: React.CSSProperties;
  chip: React.CSSProperties;
  chipActive: React.CSSProperties;
  input: React.CSSProperties;
  select: React.CSSProperties;
  button: React.CSSProperties;
  label: React.CSSProperties;
  count: React.CSSProperties;
  gap: number;
  padding: string | number;
  borderRadius: number;
}> = {
  dashboard: {
    container: { display: 'flex', flexDirection: 'column', gap: 12 },
    section: { display: 'flex', flexDirection: 'column', gap: 6 },
    chip: { 
      padding: '4px 8px', 
      fontSize: '10px', 
      borderRadius: 6,
      border: '1px solid var(--pg-graph-hairline)',
      background: 'var(--pg-filter-dashboard-bg)',
      color: 'var(--pg-filter-dashboard-text)',
      cursor: 'pointer',
      transition: 'all 0.15s ease',
      whiteSpace: 'nowrap',
    },
    chipActive: {
      background: 'var(--pg-filter-dashboard-selected-bg)',
      borderColor: 'var(--pg-filter-dashboard-selected-border)',
      color: 'var(--pg-filter-dashboard-selected-text)',
    },
    input: {
      padding: '6px 10px',
      fontSize: '11px',
      borderRadius: 6,
      border: '1px solid var(--pg-graph-hairline)',
      background: 'var(--pg-graph-panel)',
      color: 'var(--pg-graph-ink-1)',
      width: '100%',
      outline: 'none',
    },
    select: {
      padding: '6px 10px',
      fontSize: '11px',
      borderRadius: 6,
      border: '1px solid var(--pg-graph-hairline)',
      background: 'var(--pg-graph-panel)',
      color: 'var(--pg-graph-ink-1)',
      cursor: 'pointer',
    },
    button: {
      padding: '6px 12px',
      fontSize: '11px',
      borderRadius: 6,
      border: '1px solid var(--pg-graph-hairline)',
      background: 'var(--pg-graph-panel)',
      color: 'var(--pg-graph-ink-1)',
      cursor: 'pointer',
      transition: 'all 0.15s ease',
    },
    label: {
      fontSize: '10px',
      fontWeight: '500',
      color: 'var(--pg-graph-ink-3)',
      textTransform: 'uppercase',
      letterSpacing: '0.05em',
    },
    count: {
      fontSize: '11px',
      color: 'var(--pg-graph-ink-3)',
      fontFamily: 'var(--pg-font-mono)',
    },
    gap: 8,
    padding: 12,
    borderRadius: 10,
  },
  kanban: {
    container: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
    section: { display: 'flex', alignItems: 'center', gap: 6 },
    chip: {
      padding: '6px 12px',
      fontSize: '11px',
      borderRadius: 'var(--pg-graph-radius-chip)',
      border: '1px solid var(--pg-graph-hairline)',
      background: 'var(--pg-filter-kanban-bg)',
      color: 'var(--pg-filter-kanban-text)',
      cursor: 'pointer',
      transition: 'all 0.15s ease',
      whiteSpace: 'nowrap',
      fontWeight: '500',
    },
    chipActive: {
      background: 'var(--pg-filter-kanban-selected-bg)',
      borderColor: 'var(--pg-filter-kanban-selected-border)',
      color: 'var(--pg-filter-kanban-selected-text)',
      boxShadow: '0 0 0 1px var(--pg-filter-kanban-selected-border), 0 4px 12px rgba(56,189,248,0.3)',
    },
    input: {
      padding: '8px 14px',
      fontSize: '12px',
      borderRadius: 8,
      border: '1px solid var(--pg-graph-hairline)',
      background: 'var(--pg-graph-panel)',
      color: 'var(--pg-graph-ink-1)',
      minWidth: 200,
      outline: 'none',
    },
    select: {
      padding: '8px 14px',
      fontSize: '12px',
      borderRadius: 8,
      border: '1px solid var(--pg-graph-hairline)',
      background: 'var(--pg-graph-panel)',
      color: 'var(--pg-graph-ink-1)',
      cursor: 'pointer',
    },
    button: {
      padding: '8px 16px',
      fontSize: '12px',
      borderRadius: 8,
      border: '1px solid var(--pg-graph-hairline)',
      background: 'var(--pg-graph-panel)',
      color: 'var(--pg-graph-ink-1)',
      cursor: 'pointer',
      fontWeight: '500',
      transition: 'all 0.15s ease',
    },
    label: {
      fontSize: '11px',
      fontWeight: '600',
      color: 'var(--pg-graph-ink-2)',
    },
    count: {
      fontSize: '12px',
      fontWeight: '600',
      color: 'var(--pg-graph-accent)',
      fontFamily: 'var(--pg-font-mono)',
    },
    gap: 8,
    padding: '8px 12px',
    borderRadius: 8,
  },
  workspace: {
    container: { display: 'flex', flexWrap: 'wrap', gap: 6 },
    section: { display: 'flex', alignItems: 'center', gap: 4 },
    chip: {
      padding: '3px 8px',
      fontSize: '10px',
      borderRadius: 4,
      border: '1px solid var(--pg-graph-hairline)',
      background: 'var(--pg-filter-workspace-bg)',
      color: 'var(--pg-filter-workspace-text)',
      cursor: 'pointer',
      transition: 'all 0.15s ease',
      whiteSpace: 'nowrap',
    },
    chipActive: {
      background: 'var(--pg-filter-workspace-selected-bg)',
      borderColor: 'var(--pg-filter-workspace-selected-border)',
      color: 'var(--pg-filter-workspace-selected-text)',
    },
    input: {
      padding: '5px 10px',
      fontSize: '11px',
      borderRadius: 4,
      border: '1px solid var(--pg-graph-hairline)',
      background: 'var(--pg-graph-panel)',
      color: 'var(--pg-graph-ink-1)',
      flex: 1,
      minWidth: 150,
      outline: 'none',
    },
    select: {
      padding: '5px 10px',
      fontSize: '11px',
      borderRadius: 4,
      border: '1px solid var(--pg-graph-hairline)',
      background: 'var(--pg-graph-panel)',
      color: 'var(--pg-graph-ink-1)',
      cursor: 'pointer',
    },
    button: {
      padding: '5px 10px',
      fontSize: '11px',
      borderRadius: 4,
      border: '1px solid var(--pg-graph-hairline)',
      background: 'var(--pg-graph-panel)',
      color: 'var(--pg-graph-ink-1)',
      cursor: 'pointer',
    },
    label: {
      fontSize: '9px',
      fontWeight: '500',
      color: 'var(--pg-graph-ink-3)',
      textTransform: 'uppercase',
      letterSpacing: '0.03em',
    },
    count: {
      fontSize: '10px',
      color: 'var(--pg-graph-ink-3)',
      fontFamily: 'var(--pg-font-mono)',
    },
    gap: 6,
    padding: 8,
    borderRadius: 6,
  },
};

/** Filter chip component */
const FilterChip = memo(function FilterChip({
  label,
  active,
  onClick,
  count,
  variant,
  removable,
  onRemove,
}: {
  label: string;
  active: boolean;
  onClick?: () => void;
  count?: number;
  variant: FilterBarVariant;
  removable?: boolean;
  onRemove?: () => void;
}) {
  const styles = VARIANT_STYLES[variant];
  
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        ...styles.chip,
        ...(active ? styles.chipActive : {}),
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
      }}
      aria-pressed={active}
    >
      {label}
      {count !== undefined && (
        <span style={{
          background: active ? 'var(--pg-graph-accent)' : 'var(--pg-graph-hairline)',
          color: active ? 'var(--pg-graph-ink-1)' : 'var(--pg-graph-ink-3)',
          borderRadius: 10,
          padding: '0 5px',
          fontSize: '9px',
          fontWeight: '600',
          fontFamily: 'var(--pg-font-mono)',
        }}>
          {count}
        </span>
      )}
      {removable && onRemove && (
        <button
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          style={{
            background: 'none',
            border: 'none',
            color: active ? 'var(--pg-graph-ink-1)' : 'var(--pg-graph-ink-3)',
            cursor: 'pointer',
            padding: 0,
            display: 'flex',
            lineHeight: 1,
          }}
          aria-label={`Remove ${label} filter`}
        >
          <svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <line x1={18} y1={6} x2={6} y2={18} />
            <line x1={6} y1={6} x2={18} y2={18} />
          </svg>
        </button>
      )}
    </button>
  );
});

FilterChip.displayName = 'FilterChip';

/** Search input with debounce */
const SearchInput = memo(function SearchInput({
  value,
  onChange,
  placeholder,
  variant,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  variant: FilterBarVariant;
}) {
  const styles = VARIANT_STYLES[variant];
  const [localValue, setLocalValue] = useState(value);

  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    setLocalValue(newValue);
    onChange(newValue);
  };

  return (
    <input
      type="search"
      value={localValue}
      onChange={handleChange}
      placeholder={placeholder}
      style={styles.input}
      aria-label="Search nodes"
    />
  );
});

SearchInput.displayName = 'SearchInput';

/** Main GraphFilterBar component */
export const GraphFilterBar = memo(function GraphFilterBar({
  variant = 'dashboard',
  filter,
  onFilterChange,
  availableNodeTypes = [],
  availableEdgeTypes = [],
  availableStatuses = [],
  availableCategories = [],
  nodeCount,
  edgeCount,
  onSearch,
  onLayoutChange,
  currentLayout = 'cluster',
  className,
}: GraphFilterBarProps) {
  const styles = VARIANT_STYLES[variant];
  const [searchQuery, setSearchQuery] = useState(filter.searchQuery);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    types: true,
    statuses: true,
    categories: variant !== 'workspace',
    edges: variant !== 'workspace',
  });

  const debouncedSearch = useMemo(
    () => {
      let timeoutId: ReturnType<typeof setTimeout>;
      return (query: string) => {
        clearTimeout(timeoutId);
        timeoutId = setTimeout(() => {
          onFilterChange({ searchQuery: query });
          onSearch?.(query);
        }, 300);
      };
    },
    [onFilterChange, onSearch]
  );

  const handleSearchChange = (query: string) => {
    setSearchQuery(query);
    debouncedSearch(query);
  };

  const toggleSection = (section: string) => {
    setExpandedSections(prev => ({ ...prev, [section]: !prev[section] }));
  };

  const renderChipGroup = ({
    label,
    items,
    activeItems,
    sectionKey,
    getLabel,
    getCount,
    onToggle,
    removable = false,
  }: {
    label: string;
    items: string[];
    activeItems: string[];
    sectionKey: string;
    getLabel: (item: string) => string;
    getCount?: (item: string) => number;
    onToggle: (item: string) => void;
    removable?: boolean;
  }) => {
    if (items.length === 0) return null;
    const expanded = expandedSections[sectionKey] !== false;

    return (
      <div key={sectionKey} style={styles.section}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <span style={styles.label}>{label}</span>
          <button
            type="button"
            onClick={() => toggleSection(sectionKey)}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--pg-graph-ink-3)',
              cursor: 'pointer',
              padding: 2,
              lineHeight: 1,
            }}
            aria-expanded={expanded}
            aria-label={expanded ? `Collapse ${label}` : `Expand ${label}`}
          >
            <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <polyline points={`${expanded ? '18 15 12 9 6 15' : '6 9 12 15 18 9'}`} />
            </svg>
          </button>
        </div>
        {expanded && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: styles.gap }}>
            {items.map(item => {
              const active = activeItems.includes(item);
              return (
                <FilterChip
                  key={item}
                  label={getLabel(item)}
                  active={active}
                  count={getCount?.(item)}
                  variant={variant}
                  onClick={() => onToggle(item)}
                  removable={removable && active}
                  onRemove={() => onToggle(item)}
                />
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className={`panel ${className || ''}`}
      style={{
        ...styles.container,
        padding: styles.padding,
        borderRadius: styles.borderRadius,
        gap: styles.gap,
      }}
      role="search"
      aria-label="Graph filters"
    >
      <div style={styles.section}>
        <SearchInput
          value={searchQuery}
          onChange={handleSearchChange}
          placeholder={variant === 'dashboard' ? 'Search nodes…' : 'Search…'}
          variant={variant}
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => { setSearchQuery(''); handleSearchChange(''); }}
            style={{ ...styles.button, padding: '4px 8px', fontSize: '10px' }}
            aria-label="Clear search"
          >
            Clear
          </button>
        )}
      </div>

      {variant !== 'workspace' && (
        <>
          {renderChipGroup({
            label: 'Node Types',
            items: availableNodeTypes,
            activeItems: filter.nodeTypes,
            sectionKey: 'types',
            getLabel: (t) => t.replace('_', ' '),
            onToggle: (type) => {
              const newTypes = (filter.nodeTypes as string[]).includes(type)
                ? (filter.nodeTypes as string[]).filter(t => t !== type)
                : [...(filter.nodeTypes as string[]), type];
              onFilterChange({ nodeTypes: newTypes as GraphNodeType[] });
            },
            removable: true,
          })}

          {renderChipGroup({
            label: 'Status',
            items: availableStatuses,
            activeItems: filter.statuses,
            sectionKey: 'statuses',
            getLabel: (s) => s.replace('_', ' '),
            onToggle: (status) => {
              const newStatuses = (filter.statuses as string[]).includes(status)
                ? (filter.statuses as string[]).filter(s => s !== status)
                : [...(filter.statuses as string[]), status];
              onFilterChange({ statuses: newStatuses as TaskStatus[] });
            },
            removable: true,
          })}

          {renderChipGroup({
            label: 'Categories',
            items: availableCategories,
            activeItems: filter.categories,
            sectionKey: 'categories',
            getLabel: (c) => c,
            onToggle: (category) => {
              const newCategories = (filter.categories as string[]).includes(category)
                ? (filter.categories as string[]).filter(c => c !== category)
                : [...(filter.categories as string[]), category];
              onFilterChange({ categories: newCategories as TaskCategory[] });
            },
            removable: true,
          })}
        </>
      )}

      {availableEdgeTypes.length > 0 && (
        renderChipGroup({
          label: 'Edge Types',
          items: availableEdgeTypes,
          activeItems: filter.edgeTypes,
          sectionKey: 'edges',
          getLabel: (e) => e.replace('_', ' '),
          onToggle: (edgeType) => {
            const newEdgeTypes = (filter.edgeTypes as string[]).includes(edgeType)
              ? (filter.edgeTypes as string[]).filter(e => e !== edgeType)
              : [...(filter.edgeTypes as string[]), edgeType];
            onFilterChange({ edgeTypes: newEdgeTypes as GraphEdgeType[] });
          },
          removable: true,
        })
      )}

      {onLayoutChange && (
        <div style={styles.section}>
          <span style={styles.label}>Layout</span>
          <select
            value={currentLayout}
            onChange={(e) => onLayoutChange(e.target.value as any)}
            style={styles.select}
            aria-label="Graph layout"
          >
            <option value="force">Force Directed</option>
            <option value="hierarchical">Hierarchical</option>
            <option value="circular">Circular</option>
            <option value="cluster">Clustered</option>
          </select>
        </div>
      )}

      <div style={styles.section}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={filter.showEdges}
            onChange={(e) => onFilterChange({ showEdges: e.target.checked })}
            style={{ width: 14, height: 14, accentColor: 'var(--pg-graph-accent)' }}
          />
          <span style={{ fontSize: '11px', color: 'var(--pg-graph-ink-2)' }}>Show Edges</span>
        </label>
      </div>

      {(filter.nodeTypes.length > 0 || filter.statuses.length > 0 || 
        filter.categories.length > 0 || filter.edgeTypes.length > 0 || filter.searchQuery) && (
      <div style={styles.section}>
        <button
          type="button"
          onClick={() => onFilterChange({
            nodeTypes: [],
            statuses: [],
            categories: [],
            edgeTypes: [],
            searchQuery: '',
          })}
          style={{ ...styles.button, color: 'var(--pg-graph-danger)', borderColor: 'var(--pg-graph-danger)' }}
        >
          Clear All Filters
        </button>
      </div>
      )}

      <div style={{ ...styles.count, marginTop: 'auto', textAlign: variant === 'dashboard' ? 'left' : 'center' }}>
        {nodeCount} nodes · {edgeCount} edges
        {filter.searchQuery && ` · filtered`}
      </div>
    </div>
  );
});

GraphFilterBar.displayName = 'GraphFilterBar';

/** Compact filter chips for inline use */
export const FilterChips = memo(function FilterChips({
  filters,
  variant = 'dashboard',
  onRemove,
  maxVisible = 5,
}: {
  filters: Array<{ key: string; label: string; count?: number }>;
  variant?: FilterBarVariant;
  onRemove: (key: string) => void;
  maxVisible?: number;
}) {
  const styles = VARIANT_STYLES[variant];
  const visible = filters.slice(0, maxVisible);
  const hidden = filters.length - maxVisible;

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: styles.gap }}>
      {visible.map(f => (
        <FilterChip
          key={f.key}
          label={f.label}
          active={true}
          count={f.count}
          variant={variant}
          removable
          onRemove={() => onRemove(f.key)}
        />
      ))}
      {hidden > 0 && (
        <span style={{ ...styles.chip, color: 'var(--pg-graph-ink-3)' }}>
          +{hidden} more
        </span>
      )}
    </div>
  );
});

FilterChips.displayName = 'FilterChips';