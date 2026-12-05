import { useEffect, useRef, useState } from 'react';
import { Check, Palette, RotateCcw, X } from 'lucide-react';
import {
  ACCENTS,
  DEFAULT_THEME,
  SURFACES,
  useTheme,
  type AccentTheme,
  type MotionPreference,
  type SurfaceTheme,
} from '../lib/theme';

export default function ThemeMenu() {
  const { theme, update } = useTheme();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onClick = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  return (
    <div className="relative" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-pulse-hairline bg-pulse-panel text-pulse-ink-3 transition-colors duration-fast ease-craft hover:border-pulse-hairline-strong hover:text-pulse-ink-1"
        title="Appearance"
        aria-label="Appearance settings"
      >
        <Palette size={12} aria-hidden="true" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Appearance"
          className="absolute right-0 top-9 z-50 w-[292px] overflow-hidden rounded-[12px] border border-pulse-hairline bg-pulse-panel"
          style={{ boxShadow: '0 1px 0 0 color-mix(in srgb, var(--pg-panel) 92%, transparent), 0 30px 64px -34px rgba(0,0,0,0.6)' }}
        >
          <div className="flex items-center justify-between border-b border-pulse-hairline px-3 py-2.5">
            <p className="text-caption font-semibold text-pulse-ink-1">Appearance</p>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => update(DEFAULT_THEME)}
                title="Reset appearance"
                aria-label="Reset appearance"
                className="rounded-[4px] p-1 text-pulse-ink-3 transition-colors duration-fast ease-craft hover:text-pulse-ink-1"
              >
                <RotateCcw size={11} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close appearance"
                className="rounded-[4px] p-1 text-pulse-ink-3 transition-colors duration-fast ease-craft hover:text-pulse-ink-1"
              >
                <X size={12} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="p-3">
            <div className="mb-2 flex items-baseline justify-between">
              <p className="eyebrow">Surface</p>
              <span className="text-micro text-pulse-ink-3">
                {SURFACES.find((entry) => entry.id === theme.surface)?.hint}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {SURFACES.map((surface) => {
                const active = theme.surface === surface.id;
                return (
                  <button
                    key={surface.id}
                    type="button"
                    onClick={() => update({ surface: surface.id as SurfaceTheme })}
                    aria-pressed={active}
                    title={surface.label}
                    className={`group flex flex-col items-stretch gap-1 rounded-[8px] border p-1.5 transition-colors duration-fast ease-craft ${
                      active
                        ? 'border-pulse-primary/60 bg-pulse-accent-soft'
                        : 'border-pulse-hairline hover:border-pulse-hairline-strong'
                    }`}
                  >
                    <span className="relative flex h-8 w-full flex-col overflow-hidden rounded-[4px] border border-black/10">
                      <span className="h-2.5 w-full" style={{ background: surface.swatch[0] }} aria-hidden="true" />
                      <span className="flex-1 w-full" style={{ background: surface.swatch[1] }} aria-hidden="true" />
                      {active && (
                        <Check
                          size={9}
                          className="absolute right-1 top-1 text-pulse-primary"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    <span
                      className={`truncate text-micro font-medium ${
                        active ? 'text-pulse-primary' : 'text-pulse-ink-2'
                      }`}
                    >
                      {surface.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="mb-2 mt-3.5 eyebrow">Accent</p>
            <div className="grid grid-cols-4 gap-1">
              {ACCENTS.map((accent) => {
                const active = theme.accent === accent.id;
                return (
                  <button
                    key={accent.id}
                    type="button"
                    onClick={() => update({ accent: accent.id as AccentTheme })}
                    aria-pressed={active}
                    aria-label={accent.label}
                    className={`flex flex-col items-center gap-1 rounded-[6px] border px-1 py-1.5 transition-colors duration-fast ease-craft ${
                      active
                        ? 'border-pulse-hairline-strong bg-pulse-inset'
                        : 'border-transparent hover:border-pulse-hairline'
                    }`}
                  >
                    <span
                      className="h-4 w-4 rounded-full"
                      style={{
                        background: accent.swatch,
                        boxShadow: active ? '0 0 0 2px var(--pg-panel), 0 0 0 3px currentColor' : undefined,
                        color: accent.swatch,
                      }}
                      aria-hidden="true"
                    />
                    <span
                      className={`text-micro ${active ? 'text-pulse-ink-1' : 'text-pulse-ink-3'}`}
                    >
                      {accent.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="mb-2 mt-3.5 eyebrow">Motion</p>
            <div className="flex items-center gap-0.5 rounded-[7px] border border-pulse-hairline bg-pulse-inset p-0.5">
              {(['system', 'reduced'] as MotionPreference[]).map((option) => {
                const active = theme.motion === option;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => update({ motion: option })}
                    aria-pressed={active}
                    className={`flex-1 rounded-[5px] px-2 py-1.5 text-micro font-medium transition-colors duration-fast ease-craft ${
                      active
                        ? 'bg-pulse-panel text-pulse-ink-1 shadow-[0_1px_2px_rgba(0,0,0,0.16)]'
                        : 'text-pulse-ink-3 hover:text-pulse-ink-1'
                    }`}
                  >
                    {option === 'system' ? 'Follow system' : 'Reduced'}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
