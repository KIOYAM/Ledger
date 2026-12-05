import { useCallback, useEffect, useState } from 'react';

/**
 * Themes are surface + accent + motion on <html data-*>. Surfaces swap five
 * neutral values only, so category and status hues stay meaningful in every
 * variant (they encode data, not brand).
 */
export type SurfaceTheme = 'midnight' | 'graphite' | 'deepsea' | 'plum';
export type AccentTheme = 'sky' | 'violet' | 'emerald' | 'amber';
export type MotionPreference = 'system' | 'reduced';

export interface ThemeState {
  surface: SurfaceTheme;
  accent: AccentTheme;
  motion: MotionPreference;
}

export const THEME_KEY = 'pulsegraph.theme.v1';

export const SURFACES: Array<{ id: SurfaceTheme; label: string; hint: string; swatch: string }> = [
  { id: 'midnight', label: 'Midnight', hint: 'Blue-black, the default', swatch: '#0b1320' },
  { id: 'graphite', label: 'Graphite', hint: 'Neutral grey, no colour cast', swatch: '#121316' },
  { id: 'deepsea', label: 'Deep sea', hint: 'Green-black', swatch: '#0a1714' },
  { id: 'plum', label: 'Plum', hint: 'Violet-black', swatch: '#120c1c' },
];

export const ACCENTS: Array<{ id: AccentTheme; label: string; swatch: string }> = [
  { id: 'sky', label: 'Sky', swatch: '#38bdf8' },
  { id: 'violet', label: 'Violet', swatch: '#a78bfa' },
  { id: 'emerald', label: 'Emerald', swatch: '#34d399' },
  { id: 'amber', label: 'Amber', swatch: '#fbbf24' },
];

export const DEFAULT_THEME: ThemeState = { surface: 'midnight', accent: 'sky', motion: 'system' };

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
