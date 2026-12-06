/**
 * PulseGraph Design Tokens — TypeScript API
 * 3-layer token spine: primitive → semantic → component
 * Graph-specific tokens for Knowledge Node Engine
 */

// ============================================================================
// TYPESET — Typography System (modular scale, tracking, leading, micro-typography)
// ============================================================================

export * from './typeset';

// ============================================================================
// PRIMITIVE TOKENS — Raw values, never used directly in components
// ============================================================================

export const primitive = {
  color: {
    neutral: {
      0: '#ffffff',
      50: '#fafafa',
      100: '#f4f4f5',
      200: '#e4e4e7',
      300: '#d4d4d8',
      400: '#a1a1aa',
      500: '#71717a',
      600: '#52525b',
      700: '#3f3f46',
      800: '#27272a',
      900: '#18181b',
      950: '#09090b',
    },
    accent: {
      sky: {
        50: '#f0f9ff',
        100: '#e0f2fe',
        200: '#bae6fd',
        300: '#7dd3fc',
        400: '#38bdf8',
        500: '#0ea5e9',
        600: '#0284c7',
        700: '#0369a1',
        800: '#075985',
        900: '#0c4a6e',
      },
      violet: {
        50: '#faf5ff',
        100: '#f3e8ff',
        200: '#e9d5ff',
        300: '#d8b4fe',
        400: '#c084fc',
        500: '#a855f7',
        600: '#9333ea',
        700: '#7e22ce',
        800: '#6b21a8',
        900: '#581c87',
      },
      emerald: {
        50: '#f0fdf4',
        100: '#dcfce7',
        200: '#bbf7d0',
        300: '#86efac',
        400: '#4ade80',
        500: '#22c55e',
        600: '#16a34a',
        700: '#15803d',
        800: '#166534',
        900: '#14532d',
      },
      amber: {
        50: '#fffbeb',
        100: '#fef3c7',
        200: '#fde68a',
        300: '#fcd34d',
        400: '#fbbf24',
        500: '#f59e0b',
        600: '#d97706',
        700: '#b45309',
        800: '#92400e',
        900: '#78350f',
      },
    },
    categorical: {
      task: '#38bdf8',
      file: '#34d399',
      commit: '#fbbf24',
      milestone: '#a78bfa',
      proof: '#f97316',
      default: '#71717a',
    },
    status: {
      success: '#22c55e',
      warning: '#f59e0b',
      danger: '#ef4444',
      info: '#38bdf8',
    },
  },
  spacing: {
    base: 4,
    scale: [0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64],
  },
  radius: {
    none: 0,
    sm: 4,
    md: 8,
    lg: 12,
    xl: 16,
    full: 9999,
  },
  shadow: {
    none: 'none',
    xs: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
    sm: '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
    md: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
    lg: '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)',
    xl: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
    glow: '0 0 0 1px var(--pg-accent) / 25%, 0 12px 40px -12px var(--pg-accent) / 35%',
    inner: 'inset 0 2px 4px 0 rgb(0 0 0 / 0.05)',
  },
  motion: {
    duration: {
      instant: 0,
      fast: 120,
      base: 200,
      slow: 320,
      layout: 400,
    },
    easing: {
      linear: 'linear',
      craft: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      enter: 'cubic-bezier(0.16, 1, 0.3, 1)',
      exit: 'cubic-bezier(0.4, 0, 1, 1)',
    },
  },
  zIndex: {
    base: 0,
    dropdown: 100,
    sticky: 200,
    modal: 300,
    popover: 400,
    toast: 500,
    tooltip: 600,
  },
  borderWidth: {
    none: 0,
    hairline: 1,
    thin: 1,
    medium: 2,
    thick: 3,
  },
} as const;

// ============================================================================
// SEMANTIC TOKENS — Roles, map primitives to purpose, switch per theme
// ============================================================================

export const semantic = {
  color: {
    surface: {
      canvas: 'var(--pg-graph-canvas)',
      panel: 'var(--pg-graph-panel)',
      panelRaised: 'var(--pg-graph-panel-raised)',
      inset: 'var(--pg-graph-inset)',
      overlay: 'var(--pg-graph-overlay)',
    },
    border: {
      hairline: 'var(--pg-graph-hairline)',
      strong: 'var(--pg-graph-hairline-strong)',
      focus: 'var(--pg-graph-focus)',
      selection: 'var(--pg-graph-selection)',
    },
    text: {
      primary: 'var(--pg-graph-ink-1)',
      secondary: 'var(--pg-graph-ink-2)',
      muted: 'var(--pg-graph-ink-3)',
      inverse: 'var(--pg-graph-canvas)',
      accent: 'var(--pg-graph-accent)',
    },
    status: {
      success: 'var(--pg-graph-ok)',
      warning: 'var(--pg-graph-warn)',
      danger: 'var(--pg-graph-danger)',
      attention: 'var(--pg-graph-attention)',
    },
    graph: {
      node: {
        task: 'var(--pg-node-task)',
        file: 'var(--pg-node-file)',
        commit: 'var(--pg-node-commit)',
        milestone: 'var(--pg-node-milestone)',
        proof: 'var(--pg-node-proof)',
        default: 'var(--pg-node-default)',
      },
      nodeBorder: {
        default: 'var(--pg-node-border)',
        selected: 'var(--pg-node-border-selected)',
        hover: 'var(--pg-node-border-hover)',
      },
      edge: {
        default: 'var(--pg-edge-default)',
        muted: 'var(--pg-edge-muted)',
        highlighted: 'var(--pg-edge-highlighted)',
        relation: {
          leads_to: 'var(--pg-edge-leads_to)',
          fixes: 'var(--pg-edge-fixes)',
          depends_on: 'var(--pg-edge-depends_on)',
          impacts: 'var(--pg-edge-impacts)',
          suggested_next: 'var(--pg-edge-suggested_next)',
        },
      },
      background: {
        canvas: 'var(--pg-graph-canvas)',
        minimap: 'var(--pg-graph-minimap-bg)',
        tooltip: 'var(--pg-graph-tooltip-bg)',
      },
    },
  },
  spacing: {
    component: {
      xs: 4,
      sm: 8,
      md: 12,
      lg: 16,
      xl: 24,
    },
    layout: {
      sidebar: 280,
      minimap: 200,
      detailPanel: 320,
      header: 48,
      toolbar: 40,
    },
  },
  radius: {
    component: {
      node: 8,
      chip: 9999,
      panel: 12,
      tooltip: 8,
      button: 4,
    },
  },
  shadow: {
    component: {
      node: 'var(--pg-graph-shadow-node)',
      nodeHover: 'var(--pg-graph-shadow-node-hover)',
      nodeSelected: 'var(--pg-graph-shadow-node-selected)',
      panel: 'var(--pg-graph-shadow-panel)',
      modal: 'var(--pg-graph-shadow-modal)',
      tooltip: 'var(--pg-graph-shadow-tooltip)',
    },
  },
  motion: {
    component: {
      nodeEnter: { duration: 120, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      nodeExit: { duration: 120, easing: 'cubic-bezier(0.4, 0, 1, 1)' },
      edgeDraw: { duration: 300, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
      layoutMorph: { duration: 400, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
      tooltip: { duration: 150, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', delay: 150 },
      panel: { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    },
  },
} as const;

// ============================================================================
// COMPONENT TOKENS — Map semantics to component props
// ============================================================================

export const component = {
  GraphCanvas: {
    background: 'var(--pg-graph-canvas)',
    minimapBackground: 'var(--pg-graph-minimap-bg)',
    minimapBorder: 'var(--pg-graph-hairline)',
    viewportIndicator: 'var(--pg-graph-focus)',
  },
  GraphNode: {
    size: {
      sm: 28,
      md: 36,
      lg: 44,
    },
    labelMaxWidth: 120,
    labelFontSize: 12,
    labelFontWeight: 500,
    borderWidth: 1,
    borderRadius: 8,
    shadow: 'var(--pg-graph-shadow-node)',
    shadowHover: 'var(--pg-graph-shadow-node-hover)',
    shadowSelected: 'var(--pg-graph-shadow-node-selected)',
    fill: {
      task: 'var(--pg-node-task)',
      file: 'var(--pg-node-file)',
      commit: 'var(--pg-node-commit)',
      milestone: 'var(--pg-node-milestone)',
      proof: 'var(--pg-node-proof)',
      default: 'var(--pg-node-default)',
    },
    border: {
      default: 'var(--pg-node-border)',
      selected: 'var(--pg-node-border-selected)',
      hover: 'var(--pg-node-border-hover)',
    },
  },
  GraphEdge: {
    strokeWidth: 1.5,
    strokeWidthHighlighted: 2.5,
    strokeColor: 'var(--pg-edge-default)',
    strokeColorMuted: 'var(--pg-edge-muted)',
    strokeColorHighlighted: 'var(--pg-edge-highlighted)',
    arrowSize: 8,
    curveTension: 0.15,
    relationColor: {
      leads_to: 'var(--pg-edge-leads_to)',
      fixes: 'var(--pg-edge-fixes)',
      depends_on: 'var(--pg-edge-depends_on)',
      impacts: 'var(--pg-edge-impacts)',
      suggested_next: 'var(--pg-edge-suggested_next)',
    },
    labelFontSize: 10,
    labelFontWeight: 500,
    labelTextTransform: 'uppercase',
    labelLetterSpacing: '0.05em',
  },
  GraphFilterBar: {
    height: 40,
    background: 'var(--pg-graph-panel)',
    border: 'var(--pg-graph-hairline)',
    chipGap: 8,
    chipPaddingX: 12,
    chipPaddingY: 4,
    chipRadius: 9999,
    chipFontSize: 11,
    chipFontWeight: 500,
    variant: {
      dashboard: {
        background: 'var(--pg-filter-dashboard-bg)',
        text: 'var(--pg-filter-dashboard-text)',
        border: 'var(--pg-filter-dashboard-border)',
        selectedBackground: 'var(--pg-filter-dashboard-selected-bg)',
        selectedText: 'var(--pg-filter-dashboard-selected-text)',
        selectedBorder: 'var(--pg-filter-dashboard-selected-border)',
        size: 'compact' as const,
        iconSize: 14,
      },
      kanban: {
        background: 'var(--pg-filter-kanban-bg)',
        text: 'var(--pg-filter-kanban-text)',
        border: 'var(--pg-filter-kanban-border)',
        selectedBackground: 'var(--pg-filter-kanban-selected-bg)',
        selectedText: 'var(--pg-filter-kanban-selected-text)',
        selectedBorder: 'var(--pg-filter-kanban-selected-border)',
        size: 'prominent' as const,
        iconSize: 16,
        badge: true,
      },
      workspace: {
        background: 'var(--pg-filter-workspace-bg)',
        text: 'var(--pg-filter-workspace-text)',
        border: 'var(--pg-filter-workspace-border)',
        selectedBackground: 'var(--pg-filter-workspace-selected-bg)',
        selectedText: 'var(--pg-filter-workspace-selected-text)',
        selectedBorder: 'var(--pg-filter-workspace-selected-border)',
        size: 'chip' as const,
        iconSize: 12,
      },
    },
  },
  GraphLegend: {
    background: 'var(--pg-legend-bg)',
    border: 'var(--pg-legend-border)',
    radius: 12,
    padding: 12,
    itemGap: 8,
    iconSize: 12,
    labelFontSize: 11,
    labelFontWeight: 500,
    labelColor: 'var(--pg-legend-label-color)',
  },
  GraphTooltip: {
    background: 'var(--pg-tooltip-bg)',
    border: 'var(--pg-tooltip-border)',
    radius: 8,
    shadow: 'var(--pg-tooltip-shadow)',
    padding: 8,
    titleFontSize: 12,
    titleFontWeight: 600,
    titleColor: 'var(--pg-tooltip-title-color)',
    bodyFontSize: 11,
    bodyColor: 'var(--pg-tooltip-body-color)',
    metaFontSize: 10,
    metaColor: 'var(--pg-tooltip-meta-color)',
    maxWidth: 280,
  },
  NodeDetailPanel: {
    width: 320,
    background: 'var(--pg-detail-bg)',
    border: 'var(--pg-detail-border)',
    radius: 12,
    shadow: 'var(--pg-detail-shadow)',
    headerPadding: 16,
    contentPadding: 12,
    titleFontSize: 14,
    titleFontWeight: 600,
    metaFontSize: 11,
    metaColor: 'var(--pg-detail-meta-color)',
  },
} as const;

// ============================================================================
// TYPE EXPORTS
// ============================================================================

export type PrimitiveTokens = typeof primitive;
export type SemanticTokens = typeof semantic;
export type ComponentTokens = typeof component;

export type GraphNodeType = keyof typeof primitive.color.categorical;
export type GraphEdgeRelation = keyof typeof semantic.color.graph.edge.relation;
export type FilterVariant = keyof typeof component.GraphFilterBar.variant;

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/** Get node fill color by type */
export function getNodeFill(type: GraphNodeType): string {
  return primitive.color.categorical[type] ?? primitive.color.categorical.default;
}

/** Get edge color by relation type */
export function getEdgeColor(relation: GraphEdgeRelation): string {
  return semantic.color.graph.edge.relation[relation];
}

/** Get filter variant tokens */
export function getFilterVariant(variant: FilterVariant) {
  return component.GraphFilterBar.variant[variant];
}

/** Check if reduced motion is preferred */
export function prefersReducedMotion(): boolean {
  if (typeof globalThis === 'undefined') return false;
  const win = globalThis as { window?: { matchMedia?: (query: string) => { matches: boolean } } };
  if (!win.window?.matchMedia) return false;
  return win.window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Get motion duration respecting reduced motion preference */
export function getMotionDuration(duration: number): number {
  return prefersReducedMotion() ? 0 : duration;
}

// ============================================================================
// CSS VARIABLE HELPERS (for runtime use)
// ============================================================================

export const cssVars = {
  // Surfaces
  canvas: 'var(--pg-graph-canvas)',
  panel: 'var(--pg-graph-panel)',
  panelRaised: 'var(--pg-graph-panel-raised)',
  inset: 'var(--pg-graph-inset)',
  minimapBg: 'var(--pg-graph-minimap-bg)',
  tooltipBg: 'var(--pg-graph-tooltip-bg)',

  // Borders
  hairline: 'var(--pg-graph-hairline)',
  hairlineStrong: 'var(--pg-graph-hairline-strong)',
  focus: 'var(--pg-graph-focus)',
  selection: 'var(--pg-graph-selection)',

  // Text
  ink1: 'var(--pg-graph-ink-1)',
  ink2: 'var(--pg-graph-ink-2)',
  ink3: 'var(--pg-graph-ink-3)',
  accent: 'var(--pg-graph-accent)',

  // Status
  ok: 'var(--pg-graph-ok)',
  warn: 'var(--pg-graph-warn)',
  danger: 'var(--pg-graph-danger)',
  attention: 'var(--pg-graph-attention)',

  // Node colors
  nodeTask: 'var(--pg-node-task)',
  nodeFile: 'var(--pg-node-file)',
  nodeCommit: 'var(--pg-node-commit)',
  nodeMilestone: 'var(--pg-node-milestone)',
  nodeProof: 'var(--pg-node-proof)',
  nodeDefault: 'var(--pg-node-default)',

  // Edge colors
  edgeDefault: 'var(--pg-edge-default)',
  edgeMuted: 'var(--pg-edge-muted)',
  edgeHighlighted: 'var(--pg-edge-highlighted)',
  edgeLeadsTo: 'var(--pg-edge-leads_to)',
  edgeFixes: 'var(--pg-edge-fixes)',
  edgeDependsOn: 'var(--pg-edge-depends_on)',
  edgeImpacts: 'var(--pg-edge-impacts)',
  edgeSuggestedNext: 'var(--pg-edge-suggested_next)',

  // Spacing
  sidebarWidth: 'var(--pg-graph-sidebar-width)',
  minimapWidth: 'var(--pg-graph-minimap-width)',
  detailWidth: 'var(--pg-graph-detail-width)',
  headerHeight: 'var(--pg-graph-header-height)',
  toolbarHeight: 'var(--pg-graph-toolbar-height)',

  // Radius
  radiusNode: 'var(--pg-graph-radius-node)',
  radiusChip: 'var(--pg-graph-radius-chip)',
  radiusPanel: 'var(--pg-graph-radius-panel)',
  radiusTooltip: 'var(--pg-graph-radius-tooltip)',
  radiusButton: 'var(--pg-graph-radius-button)',

  // Shadows
  shadowNode: 'var(--pg-graph-shadow-node)',
  shadowNodeHover: 'var(--pg-graph-shadow-node-hover)',
  shadowNodeSelected: 'var(--pg-graph-shadow-node-selected)',
  shadowPanel: 'var(--pg-graph-shadow-panel)',
  shadowTooltip: 'var(--pg-graph-shadow-tooltip)',

  // Motion
  durationFast: 'var(--pg-graph-duration-fast)',
  durationBase: 'var(--pg-graph-duration-base)',
  durationSlow: 'var(--pg-graph-duration-slow)',
  durationLayout: 'var(--pg-graph-duration-layout)',
  easingCraft: 'var(--pg-graph-easing-craft)',
  easingEnter: 'var(--pg-graph-easing-enter)',
  easingExit: 'var(--pg-graph-easing-exit)',

  // Z-index
  zCanvas: 'var(--pg-z-graph-canvas)',
  zMinimap: 'var(--pg-z-minimap)',
  zToolbar: 'var(--pg-z-toolbar)',
  zSidebar: 'var(--pg-z-sidebar)',
  zDetailPanel: 'var(--pg-z-detail-panel)',
  zTooltip: 'var(--pg-z-tooltip)',
  zModal: 'var(--pg-z-modal)',
} as const;

// ============================================================================
// TAILWIND CONFIG HELPER
// ============================================================================

/**
 * Tailwind config extension for graph tokens
 * Use in tailwind.config.js: extend: graphTailwindConfig()
 */
export function graphTailwindConfig() {
  return {
    colors: {
      graph: {
        canvas: 'var(--pg-graph-canvas)',
        panel: 'var(--pg-graph-panel)',
        'panel-raised': 'var(--pg-graph-panel-raised)',
        inset: 'var(--pg-graph-inset)',
        minimap: 'var(--pg-graph-minimap-bg)',
        tooltip: 'var(--pg-graph-tooltip-bg)',
        hairline: 'var(--pg-graph-hairline)',
        'hairline-strong': 'var(--pg-graph-hairline-strong)',
        focus: 'var(--pg-graph-focus)',
        selection: 'var(--pg-graph-selection)',
        ink: {
          1: 'var(--pg-graph-ink-1)',
          2: 'var(--pg-graph-ink-2)',
          3: 'var(--pg-graph-ink-3)',
        },
        accent: 'var(--pg-graph-accent)',
        ok: 'var(--pg-graph-ok)',
        warn: 'var(--pg-graph-warn)',
        danger: 'var(--pg-graph-danger)',
        attention: 'var(--pg-graph-attention)',
        node: {
          task: 'var(--pg-node-task)',
          file: 'var(--pg-node-file)',
          commit: 'var(--pg-node-commit)',
          milestone: 'var(--pg-node-milestone)',
          proof: 'var(--pg-node-proof)',
          default: 'var(--pg-node-default)',
        },
        edge: {
          default: 'var(--pg-edge-default)',
          muted: 'var(--pg-edge-muted)',
          highlighted: 'var(--pg-edge-highlighted)',
          leads_to: 'var(--pg-edge-leads_to)',
          fixes: 'var(--pg-edge-fixes)',
          depends_on: 'var(--pg-edge-depends_on)',
          impacts: 'var(--pg-edge-impacts)',
          suggested_next: 'var(--pg-edge-suggested_next)',
        },
      },
    },
    spacing: {
      'graph-sidebar': 'var(--pg-graph-sidebar-width)',
      'graph-minimap': 'var(--pg-graph-minimap-width)',
      'graph-detail': 'var(--pg-graph-detail-width)',
      'graph-header': 'var(--pg-graph-header-height)',
      'graph-toolbar': 'var(--pg-graph-toolbar-height)',
    },
    borderRadius: {
      'graph-node': 'var(--pg-graph-radius-node)',
      'graph-chip': 'var(--pg-graph-radius-chip)',
      'graph-panel': 'var(--pg-graph-radius-panel)',
      'graph-tooltip': 'var(--pg-graph-radius-tooltip)',
      'graph-button': 'var(--pg-graph-radius-button)',
    },
    boxShadow: {
      'graph-node': 'var(--pg-graph-shadow-node)',
      'graph-node-hover': 'var(--pg-graph-shadow-node-hover)',
      'graph-node-selected': 'var(--pg-graph-shadow-node-selected)',
      'graph-panel': 'var(--pg-graph-shadow-panel)',
      'graph-tooltip': 'var(--pg-graph-shadow-tooltip)',
    },
    transitionDuration: {
      'graph-fast': 'var(--pg-graph-duration-fast)',
      'graph-base': 'var(--pg-graph-duration-base)',
      'graph-slow': 'var(--pg-graph-duration-slow)',
      'graph-layout': 'var(--pg-graph-duration-layout)',
    },
    transitionTimingFunction: {
      'graph-craft': 'var(--pg-graph-easing-craft)',
      'graph-enter': 'var(--pg-graph-easing-enter)',
      'graph-exit': 'var(--pg-graph-easing-exit)',
    },
    zIndex: {
      'graph-canvas': 'var(--pg-z-graph-canvas)',
      'graph-minimap': 'var(--pg-z-minimap)',
      'graph-toolbar': 'var(--pg-z-toolbar)',
      'graph-sidebar': 'var(--pg-z-sidebar)',
      'graph-detail': 'var(--pg-z-detail-panel)',
      'graph-tooltip': 'var(--pg-z-tooltip)',
      'graph-modal': 'var(--pg-z-modal)',
    },
  };
}