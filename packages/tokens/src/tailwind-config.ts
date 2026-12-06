/**
 * Shared Tailwind Config — PulseGraph Design System
 * Imports typeset and graph tokens for consistent styling across packages
 */

import { typesetTailwindConfig, graphTailwindConfig } from './index';

/**
 * Complete Tailwind configuration for PulseGraph
 * Combines typeset (typography) + graph (colors, spacing, shadows, motion) tokens
 */
export const pulseGraphTailwindConfig = {
  ...typesetTailwindConfig(),
  ...graphTailwindConfig(),
  // Additional PulseGraph-specific extensions
  colors: {
    // Keep existing pulse colors for backward compatibility
    pulse: {
      bg: '#070b14',
      surface: '#0e1626',
      raised: '#121c2e',
      border: '#1e2a3f',
      primary: '#38bdf8',
      accent: '#a855f7',
      success: '#22c55e',
      warning: '#f59e0b',
      danger: 'var(--pg-danger)',
      muted: '#94a3b8',
      text: '#e2e8f0',
      canvas: 'var(--pg-canvas)',
      panel: 'var(--pg-panel)',
      'panel-raised': 'var(--pg-panel-raised)',
      inset: 'var(--pg-inset)',
      hairline: 'var(--pg-hairline)',
      'hairline-strong': 'var(--pg-hairline-strong)',
      'accent-soft': 'var(--pg-accent-soft)',
      ok: 'var(--pg-ok)',
      warn: 'var(--pg-warn)',
      attention: 'var(--pg-attention)',
      ink: {
        1: 'var(--pg-ink-1)',
        2: 'var(--pg-ink-2)',
        3: 'var(--pg-ink-3)',
      },
    },
  },
  transitionDuration: {
    fast: 'var(--pg-graph-duration-fast)',
    base: 'var(--pg-graph-duration-base)',
    slow: 'var(--pg-graph-duration-slow)',
    layout: 'var(--pg-graph-duration-layout)',
  },
  transitionTimingFunction: {
    craft: 'var(--pg-graph-easing-craft)',
    enter: 'var(--pg-graph-easing-enter)',
    exit: 'var(--pg-graph-easing-exit)',
  },
  boxShadow: {
    glow: 'var(--pg-graph-shadow-node-selected)',
    'graph-node': 'var(--pg-graph-shadow-node)',
    'graph-node-hover': 'var(--pg-graph-shadow-node-hover)',
    'graph-node-selected': 'var(--pg-graph-shadow-node-selected)',
    'graph-panel': 'var(--pg-graph-shadow-panel)',
    'graph-tooltip': 'var(--pg-graph-shadow-tooltip)',
  },
  maxWidth: {
    content: '1120px',
  },
  animation: {
    'fade-in': 'fadeIn var(--pg-graph-duration-fast) ease-out',
    'slide-in': 'slideIn var(--pg-graph-duration-base) var(--pg-graph-easing-enter)',
  },
  keyframes: {
    fadeIn: {
      '0%': { opacity: '0' },
      '100%': { opacity: '1' },
    },
    slideIn: {
      '0%': { opacity: '0', transform: 'translateX(24px)' },
      '100%': { opacity: '1', transform: 'translateX(0)' },
    },
  },
} as const;

/**
 * Minimal Tailwind config for packages that only need typeset (no graph tokens)
 */
export const typesetOnlyTailwindConfig = typesetTailwindConfig();

/**
 * Minimal Tailwind config for packages that only need graph tokens
 */
export const graphOnlyTailwindConfig = graphTailwindConfig();