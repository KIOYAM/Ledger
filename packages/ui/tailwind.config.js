/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        pulse: {
          bg: '#070b14',
          surface: '#0e1626',
          raised: '#121c2e',
          border: '#1e2a3f',
          primary: '#38bdf8',
          accent: '#a855f7',
          success: '#22c55e',
          warning: '#f59e0b',
          danger: '#ef4444',
          muted: '#94a3b8',
          text: '#e2e8f0',

          // Graph surface tokens (CSS variables live in index.css).
          canvas: 'var(--pg-canvas)',
          panel: 'var(--pg-panel)',
          'panel-raised': 'var(--pg-panel-raised)',
          inset: 'var(--pg-inset)',
          hairline: 'var(--pg-hairline)',
          'hairline-strong': 'var(--pg-hairline-strong)',
          'accent-soft': 'var(--pg-accent-soft)',
          ok: 'var(--pg-ok)',
          warn: 'var(--pg-warn)',
          danger: 'var(--pg-danger)',
          attention: 'var(--pg-attention)',
          ink: {
            1: 'var(--pg-ink-1)',
            2: 'var(--pg-ink-2)',
            3: 'var(--pg-ink-3)',
          },
        },
      },
      // Locked type scale: five steps, no arbitrary sizes on the graph surface.
      fontSize: {
        display: ['19px', { lineHeight: '24px', letterSpacing: '-0.015em' }],
        metric: ['17px', { lineHeight: '20px', letterSpacing: '-0.01em' }],
        micro: ['10px', { lineHeight: '14px', letterSpacing: '0.07em' }],
        caption: ['11px', { lineHeight: '15px' }],
        body: ['12px', { lineHeight: '17px' }],
        title: ['13.5px', { lineHeight: '18px', letterSpacing: '-0.005em' }],
        heading: ['15px', { lineHeight: '20px' }],
      },
      transitionDuration: {
        fast: '120ms',
        base: '200ms',
        slow: '320ms',
      },
      maxWidth: {
        content: '1120px',
      },
      transitionTimingFunction: {
        craft: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      },
      fontFamily: {
        sans: [
          'Instrument Sans',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'sans-serif',
        ],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(56,189,248,0.25), 0 12px 40px -12px rgba(56,189,248,0.35)',
      },
      animation: {
        'fade-in': 'fadeIn 0.18s ease-out',
        'slide-in': 'slideIn 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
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
    },
  },
  plugins: [],
};
