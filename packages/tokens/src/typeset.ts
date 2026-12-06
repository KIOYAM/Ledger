/**
 * PulseGraph Typeset — Typography System
 * Modular scale, tracking, leading, weight hierarchy, micro-typography
 * Follows typeset skill guidelines: no ALL CAPS on headings, tabular-nums on numbers, etc.
 */

import type { PrimitiveTokens } from './index';

// ============================================================================
// FONT STACKS — One body font, one mono font, no Inter (AI tell)
// ============================================================================

export const fontStacks = {
  /** Primary UI font — Instrument Sans (self-hosted, distinctive, not Inter) */
  sans: [
    'Instrument Sans',
    'ui-sans-serif',
    'system-ui',
    '-apple-system',
    'Segoe UI',
    'sans-serif',
  ].join(', '),

  /** Monospace font — JetBrains Mono (code, IDs, tabular data) */
  mono: [
    'JetBrains Mono',
    'ui-monospace',
    'SFMono-Regular',
    'Menlo',
    'Consolas',
    'monospace',
  ].join(', '),

  /** Display font — same as sans for cohesion (can be swapped for distinct display font at CRAFT ≥ 8) */
  display: [
    'Instrument Sans',
    'ui-sans-serif',
    'system-ui',
    '-apple-system',
    'Segoe UI',
    'sans-serif',
  ].join(', '),
} as const;

// ============================================================================
// MODULAR SCALE — 1.2 ratio (major third), anchored at 16px body
// ============================================================================

/**
 * Modular scale: 16 × 1.2^n
 * -3:  9.26px → 9px (micro labels)
 * -2: 11.11px → 11px (captions, edge labels)
 * -1: 13.33px → 13px (body small, node labels)
 *  0: 16px      → 16px (base body)
 * +1: 19.2px   → 19px (title)
 * +2: 23.04px  → 23px (heading)
 * +3: 27.65px  → 28px (subheadline)
 * +4: 33.18px  → 33px (display small)
 * +5: 39.81px  → 40px (display)
 * +6: 47.77px  → 48px (hero)
 */
export const modularScale = {
  ratio: 1.2,
  base: 16,
  steps: {
    '-3': { size: 11, lineHeight: 14, name: 'micro' },
    '-2': { size: 12, lineHeight: 16, name: 'caption' },
    '-1': { size: 14, lineHeight: 20, name: 'body-sm' },
    '0': { size: 13, lineHeight: 19, name: 'body' },
    '1': { size: 15, lineHeight: 21, name: 'title' },
    '2': { size: 21, lineHeight: 27, name: 'heading' },
    '3': { size: 24, lineHeight: 30, name: 'subheadline' },
    '4': { size: 28, lineHeight: 34, name: 'display-sm' },
    '5': { size: 34, lineHeight: 40, name: 'display' },
    '6': { size: 44, lineHeight: 48, name: 'hero' },
  },
} as const;

// ============================================================================
// TYPE SCALE — Named sizes mapping to modular scale
// ============================================================================

export const typeScale = {
  /** 11px / 14px — Micro labels, timestamps, badges. Tracked very slightly:
     at this size a touch of letter-spacing is legibility, not decoration. */
  micro: { size: 11, lineHeight: 14, weight: 500, tracking: 0.01 },

  /** 12px / 16px — Captions, metadata, secondary UI text */
  caption: { size: 12, lineHeight: 16, weight: 400, tracking: 0 },

  /** 13px / 19px — Body text (default). 12px was too small for a screen
     read all day; 13/19 is the dense-dashboard floor. */
  body: { size: 13, lineHeight: 19, weight: 400, tracking: 0 },

  /** 14px / 20px — Body small, comfortable reading size */
  'body-sm': { size: 14, lineHeight: 20, weight: 400, tracking: 0 },

  /** 15px / 21px — Title, prominent labels */
  title: { size: 15, lineHeight: 21, weight: 500, tracking: -0.005 },

  /** 20px / 24px — Metric, stats, large numbers */
  metric: { size: 20, lineHeight: 24, weight: 600, tracking: -0.02 },

  /** 21px / 27px — Heading, section titles */
  heading: { size: 21, lineHeight: 27, weight: 600, tracking: -0.02 },

  /** 24px / 30px — Subheadline, card titles */
  subheadline: { size: 24, lineHeight: 30, weight: 600, tracking: -0.02 },

  /** 28px / 34px — Display small, page titles */
  'display-sm': { size: 28, lineHeight: 34, weight: 600, tracking: -0.025 },

  /** 34px / 40px — Display. Product surfaces stop here; 40px+ is marketing. */
  display: { size: 34, lineHeight: 40, weight: 600, tracking: -0.03 },

  /** 44px / 48px — Hero, marketing headlines */
  hero: { size: 44, lineHeight: 48, weight: 600, tracking: -0.035 },
} as const;

// ============================================================================
// TRACKING (LETTER-SPACING) RULES
// ============================================================================

export const tracking = {
  /** ≥ 24px — tight tracking for headlines */
  tight: -0.02,
  tighter: -0.03,
  tightest: -0.04,

  /** 14-20px body — default tracking */
  normal: 0,

  /** 11-13px labels — only when the text is uppercase. Sentence-case
     captions keep tracking 0; wide tracking on lowercase reads as broken
     typesetting. */
  wide: 0.06,
  wider: 0.08,
  widest: 0.12,
} as const;

// ============================================================================
// LEADING (LINE-HEIGHT) RULES
// ============================================================================

export const leading = {
  /** Headings: 1.05-1.15 */
  heading: { tight: 1.05, normal: 1.1, relaxed: 1.15 },

  /** Body: 1.5-1.65 */
  body: { tight: 1.5, normal: 1.6, relaxed: 1.65 },

  /** UI (buttons, labels, inputs): 1.2-1.3 */
  ui: { tight: 1.2, normal: 1.25, relaxed: 1.3 },
} as const;

// ============================================================================
// WEIGHT HIERARCHY — Max 3 weights
// ============================================================================

export const weight = {
  /** Body text, paragraphs */
  regular: 400,

  /** UI labels, buttons, captions, node labels */
  medium: 500,

  /** Headings, titles, metric numbers, emphasis */
  semibold: 600,

  /** Display, hero headlines (optional, CRAFT ≥ 8) */
  bold: 700,
} as const;

// ============================================================================
// MICRO-TYPOGRAPHY UTILITIES
// ============================================================================

export const microTypography = {
  /** Apply tabular-nums to all aligned numbers */
  tabularNums: 'tabular-nums' as const,

  /** Text wrap balance for headlines */
  wrapBalance: 'text-wrap: balance' as const,

  /** Text wrap pretty for body */
  wrapPretty: 'text-wrap: pretty' as const,

  /** Font feature settings for Instrument Sans */
  fontFeatures: {
    /** Standard ligatures + contextual alternates */
    default: "'liga' 1, 'calt' 1",

    /** Stylistic set 01 (if available) */
    stylistic: "'ss01' 1",

    /** Tabular figures + fractions */
    tabular: "'tnum' 1, 'frac' 1",

    /** All features */
    all: "'liga' 1, 'calt' 1, 'ss01' 1, 'tnum' 1, 'frac' 1",
  },

  /** CSS custom properties for easy application */
  cssVars: {
    fontSans: 'var(--pg-font-sans)',
    fontMono: 'var(--pg-font-mono)',
    fontDisplay: 'var(--pg-font-display)',
    trackingNormal: '0em',
    trackingWide: '0.06em',
    trackingTight: '-0.02em',
    leadingBody: '1.6',
    leadingUi: '1.25',
    leadingHeading: '1.1',
  },
} as const;

// ============================================================================
// GRAPH-SPECIFIC TYPOGRAPHY
// ============================================================================

export const graphTypography = {
  /** Node labels — 13px, medium, clamp at 120px */
  nodeLabel: {
    size: 13,
    lineHeight: 18,
    weight: 500,
    tracking: 0,
    maxWidth: 120,
    clamp: 'clamp(11px, 0.8125rem, 13px)',
  },

  /** Edge labels — 10px, medium, uppercase, tracking-wide */
  edgeLabel: {
    size: 10,
    lineHeight: 13,
    weight: 500,
    tracking: 0.05,
    transform: 'uppercase',
  },

  /** Tooltip title — 12px, semibold */
  tooltipTitle: {
    size: 12,
    lineHeight: 16,
    weight: 600,
    tracking: 0,
  },

  /** Tooltip body — 11px, regular */
  tooltipBody: {
    size: 11,
    lineHeight: 15,
    weight: 400,
    tracking: 0,
  },

  /** Tooltip meta — 10px, muted */
  tooltipMeta: {
    size: 10,
    lineHeight: 13,
    weight: 400,
    tracking: 0,
  },

  /** Detail panel title — 14px, semibold */
  detailTitle: {
    size: 14,
    lineHeight: 20,
    weight: 600,
    tracking: -0.005,
  },

  /** Detail panel meta — 11px, muted */
  detailMeta: {
    size: 11,
    lineHeight: 15,
    weight: 400,
    tracking: 0,
  },

  /** Filter chips — 11px, medium */
  filterChip: {
    size: 11,
    lineHeight: 14,
    weight: 500,
    tracking: 0.02,
  },

  /** Legend labels — 11px, medium */
  legendLabel: {
    size: 11,
    lineHeight: 14,
    weight: 500,
    tracking: 0,
  },

  /** Minimap labels — 9px, medium */
  minimapLabel: {
    size: 9,
    lineHeight: 12,
    weight: 500,
    tracking: 0.07,
  },
} as const;

// ============================================================================
// TAILWIND CONFIG GENERATOR
// ============================================================================

/**
 * Generate Tailwind config for typography
 * Use in tailwind.config.js: extend: typesetTailwindConfig()
 */
export function typesetTailwindConfig() {
  const fontSize: Record<string, [string, { lineHeight: string; letterSpacing?: string; fontWeight?: number }]> = {};

  for (const [key, value] of Object.entries(typeScale)) {
    fontSize[key] = [
      `${value.size}px`,
      {
        lineHeight: `${value.lineHeight}px`,
        letterSpacing: `${value.tracking}em`,
        fontWeight: value.weight,
      },
    ];
  }

  return {
    fontSize,
    fontFamily: {
      sans: fontStacks.sans.split(', '),
      mono: fontStacks.mono.split(', '),
      display: fontStacks.display.split(', '),
    },
    letterSpacing: {
      tight: `${tracking.tight}em`,
      tighter: `${tracking.tighter}em`,
      tightest: `${tracking.tightest}em`,
      normal: `${tracking.normal}em`,
      wide: `${tracking.wide}em`,
      wider: `${tracking.wider}em`,
      widest: `${tracking.widest}em`,
    },
    lineHeight: {
      'heading-tight': leading.heading.tight,
      heading: leading.heading.normal,
      'heading-relaxed': leading.heading.relaxed,
      'body-tight': leading.body.tight,
      body: leading.body.normal,
      'body-relaxed': leading.body.relaxed,
      'ui-tight': leading.ui.tight,
      ui: leading.ui.normal,
      'ui-relaxed': leading.ui.relaxed,
    },
    fontWeight: {
      regular: weight.regular,
      medium: weight.medium,
      semibold: weight.semibold,
      bold: weight.bold,
    },
  };
}

// ============================================================================
// CSS VARIABLES FOR GLOBAL STYLES
// ============================================================================

export const typesetCssVars = `
/* Typeset CSS Variables — PulseGraph Typography System */
:root {
  /* Font stacks */
  --pg-font-sans: ${fontStacks.sans};
  --pg-font-mono: ${fontStacks.mono};
  --pg-font-display: ${fontStacks.display};

  /* Modular scale base */
  --pg-type-scale-base: 16px;
  --pg-type-scale-ratio: 1.2;

  /* Tracking */
  --pg-tracking-normal: 0em;
  --pg-tracking-wide: 0.06em;
  --pg-tracking-tight: -0.02em;
  --pg-tracking-tighter: -0.03em;
  --pg-tracking-tightest: -0.04em;

  /* Leading */
  --pg-leading-heading-tight: ${leading.heading.tight};
  --pg-leading-heading: ${leading.heading.normal};
  --pg-leading-heading-relaxed: ${leading.heading.relaxed};
  --pg-leading-body-tight: ${leading.body.tight};
  --pg-leading-body: ${leading.body.normal};
  --pg-leading-body-relaxed: ${leading.body.relaxed};
  --pg-leading-ui-tight: ${leading.ui.tight};
  --pg-leading-ui: ${leading.ui.normal};
  --pg-leading-ui-relaxed: ${leading.ui.relaxed};

  /* Weights */
  --pg-weight-regular: ${weight.regular};
  --pg-weight-medium: ${weight.medium};
  --pg-weight-semibold: ${weight.semibold};
  --pg-weight-bold: ${weight.bold};

  /* Micro-typography */
  --pg-font-features-default: ${microTypography.fontFeatures.default};
  --pg-font-features-tabular: ${microTypography.fontFeatures.tabular};
}`.trim();

// ============================================================================
// TYPE EXPORTS
// ============================================================================

export type TypeScaleKey = keyof typeof typeScale;
export type FontStackKey = keyof typeof fontStacks;
export type TrackingKey = keyof typeof tracking;
export type LeadingKey = keyof typeof leading;
export type WeightKey = keyof typeof weight;
export type GraphTypographyKey = keyof typeof graphTypography;

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/** Get type scale value by key */
export function getTypeScale(key: TypeScaleKey) {
  return typeScale[key];
}

/** Get graph typography value by key */
export function getGraphTypography(key: GraphTypographyKey) {
  return graphTypography[key];
}

/** Generate CSS for a type scale step */
export function generateTypeScaleCss(key: TypeScaleKey): string {
  const scale = typeScale[key];
  return `
    font-size: ${scale.size}px;
    line-height: ${scale.lineHeight}px;
    letter-spacing: ${scale.tracking}em;
    font-weight: ${scale.weight};
  `.trim();
}

/** Generate CSS for graph typography */
export function generateGraphTypographyCss(key: GraphTypographyKey): string {
  const typo = graphTypography[key];
  const transform = 'transform' in typo ? typo.transform : undefined;
  const maxWidth = 'maxWidth' in typo ? typo.maxWidth : undefined;
  const clamp = 'clamp' in typo ? typo.clamp : undefined;
  return `
    font-size: ${typo.size}px;
    line-height: ${typo.lineHeight}px;
    letter-spacing: ${typo.tracking}em;
    font-weight: ${typo.weight};
    ${transform ? `text-transform: ${transform};` : ''}
    ${maxWidth ? `max-width: ${maxWidth}px;` : ''}
    ${clamp ? `font-size: ${clamp};` : ''}
  `.trim();
}