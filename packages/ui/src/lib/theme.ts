import { useCallback, useEffect, useState } from 'react';

/**
 * Themes are surface + accent + motion on <html data-*>. Surfaces swap five
 * neutral values only, so category and status hues stay meaningful in every
 * variant (they encode data, not brand).
 */
export type SurfaceTheme = 'daylight' | 'sand' | 'midnight' | 'graphite' | 'deepsea' | 'plum';
export type AccentTheme = 'sky' | 'violet' | 'emerald' | 'amber';
export type MotionPreference = 'system' | 'reduced';

export interface ThemeState {
  surface: SurfaceTheme;
  accent: AccentTheme;
  motion: MotionPreference;
}

export const THEME_KEY = 'pulsegraph.theme.v2';

export interface SurfaceOption {
  id: SurfaceTheme;
  label: string;
  hint: string;
  /** Canvas and panel, drawn as one two-tone tile so the variant is readable at a glance. */
  swatch: [string, string];
  tone: 'light' | 'dark';
}

export const SURFACES: SurfaceOption[] = [
  { id: 'daylight', label: 'Daylight', hint: 'White panels, cool grey canvas', swatch: ['#eef1f5', '#ffffff'], tone: 'light' },
  { id: 'sand', label: 'Sand', hint: 'Warm paper, softer on the eyes', swatch: ['#f4efe6', '#fffdf8'], tone: 'light' },
  { id: 'midnight', label: 'Midnight', hint: 'Deep slate, the original', swatch: ['#0b1220', '#101a2b'], tone: 'dark' },
  { id: 'graphite', label: 'Graphite', hint: 'Neutral grey, no colour cast', swatch: ['#0b0c0e', '#121316'], tone: 'dark' },
  { id: 'deepsea', label: 'Deep sea', hint: 'Green-black, low glare', swatch: ['#05100e', '#0a1714'], tone: 'dark' },
  { id: 'plum', label: 'Plum', hint: 'Violet-black', swatch: ['#0b0712', '#120c1c'], tone: 'dark' },
];

export const ACCENTS: Array<{ id: AccentTheme; label: string; swatch: string }> = [
  { id: 'sky', label: 'Sky', swatch: '#38bdf8' },
  { id: 'violet', label: 'Violet', swatch: '#a78bfa' },
  { id: 'emerald', label: 'Emerald', swatch: '#34d399' },
  { id: 'amber', label: 'Amber', swatch: '#fbbf24' },
];

export const DEFAULT_THEME: ThemeState = { surface: 'daylight', accent: 'sky', motion: 'system' };

export function readTheme(): ThemeState {
  if (typeof window === 'undefined') return DEFAULT_THEME;
  try {
    const raw = window.localStorage.getItem(THEME_KEY);
    if (!raw) return DEFAULT_THEME;
    const parsed = JSON.parse(raw) as Partial<ThemeState>;
    return {
      surface: SURFACES.some((entry) => entry.id === parsed.surface)
        ? (parsed.surface as SurfaceTheme)
        : DEFAULT_THEME.surface,
      accent: ACCENTS.some((entry) => entry.id === parsed.accent)
        ? (parsed.accent as AccentTheme)
        : DEFAULT_THEME.accent,
      motion: parsed.motion === 'reduced' ? 'reduced' : 'system',
    };
  } catch {
    return DEFAULT_THEME;
  }
}

export function applyTheme(theme: ThemeState): void {
  const root = document.documentElement;
  root.dataset.surface = theme.surface;
  root.dataset.accent = theme.accent;
  root.dataset.motion = theme.motion;

  // Native widgets (scrollbars, inputs, selects) follow the surface, not the OS.
  const light = SURFACES.find((entry) => entry.id === theme.surface)?.tone === 'light';
  root.style.colorScheme = light ? 'light' : 'dark';
  document
    .querySelector('meta[name="color-scheme"]')
    ?.setAttribute('content', light ? 'light' : 'dark');
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', SURFACES.find((entry) => entry.id === theme.surface)?.swatch[0] ?? '#eef1f5');
}

export function useTheme() {
  const [theme, setTheme] = useState<ThemeState>(readTheme);

  useEffect(() => {
    applyTheme(theme);
    try {
      window.localStorage.setItem(THEME_KEY, JSON.stringify(theme));
    } catch {
      // Storage can be unavailable (private mode); the theme still applies.
    }
  }, [theme]);

  const update = useCallback((patch: Partial<ThemeState>) => {
    setTheme((current) => ({ ...current, ...patch }));
  }, []);

  return { theme, update };
}
