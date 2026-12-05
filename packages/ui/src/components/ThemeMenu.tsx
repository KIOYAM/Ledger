import { useEffect, useRef, useState } from 'react';
import { Check, Palette, X } from 'lucide-react';
import {
  ACCENTS,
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
          className="absolute right-0 top-9 z-50 w-[268px] rounded-[10px] border border-pulse-hairline bg-pulse-panel p-3"
          style={{ boxShadow: '0 28px 60px -30px rgba(0, 0, 0, 0.95)' }}
        >
          <div className="mb-2 flex items-center justify-between">
            <p className="eyebrow">Appearance</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close appearance"
              className="rounded-[4px] p-0.5 text-pulse-ink-3 hover:text-pulse-ink-1"
            >
              <X size={12} aria-hidden="true" />
            </button>
          </div>

          <p className="mb-1.5 text-micro uppercase text-pulse-ink-3">Surface</p>
          <div className="grid grid-cols-2 gap-1.5">
            {SURFACES.map((surface) => {
              const active = theme.surface === surface.id;
              return (
                <button
                  key={surface.id}
                  type="button"
                  onClick={() => update({ surface: surface.id as SurfaceTheme })}
                  aria-pressed={active}
                  title={surface.hint}
                  className={`flex items-center gap-2 rounded-[6px] border px-2 py-1.5 text-left transition-colors duration-fast ease-craft ${
                    active
                      ? 'border-pulse-primary/50 bg-pulse-accent-soft'
                      : 'border-pulse-hairline hover:border-pulse-hairline-strong'
                  }`}
                >
                  <span
                    className="h-4 w-4 shrink-0 rounded-[3px] border border-white/10"
                    style={{ background: surface.swatch }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 truncate text-micro font-medium text-pulse-ink-1">
                    {surface.label}
                  </span>
                  {active && <Check size={10} className="ml-auto shrink-0 text-pulse-primary" aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          <p className="mb-1.5 mt-3 text-micro uppercase text-pulse-ink-3">Accent</p>
          <div className="flex items-center gap-1.5">
            {ACCENTS.map((accent) => {
              const active = theme.accent === accent.id;
              return (
                <button
                  key={accent.id}
                  type="button"
                  onClick={() => update({ accent: accent.id as AccentTheme })}
                  aria-pressed={active}
                  aria-label={accent.label}
                  title={accent.label}
                  className={`flex h-7 w-7 items-center justify-center rounded-[6px] border transition-colors duration-fast ease-craft ${
                    active ? 'border-white/25' : 'border-pulse-hairline hover:border-pulse-hairline-strong'
                  }`}
                >
                  <span className="h-3 w-3 rounded-full" style={{ background: accent.swatch }} aria-hidden="true" />
                </button>
              );
            })}
          </div>

          <p className="mb-1.5 mt-3 text-micro uppercase text-pulse-ink-3">Motion</p>
          <div className="flex items-center gap-1 rounded-[6px] border border-pulse-hairline p-0.5">
            {(['system', 'reduced'] as MotionPreference[]).map((option) => {
              const active = theme.motion === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => update({ motion: option })}
                  aria-pressed={active}
                  className={`flex-1 rounded-[4px] px-2 py-1 text-micro font-medium transition-colors duration-fast ease-craft ${
                    active
                      ? 'bg-pulse-accent-soft text-pulse-primary'
                      : 'text-pulse-ink-3 hover:text-pulse-ink-1'
                  }`}
                >
                  {option === 'system' ? 'Follow system' : 'Reduced'}
                </button>
              );
            })}
          </div>

          <p className="mt-2.5 text-micro leading-relaxed text-pulse-ink-3">
            Surfaces change only neutrals, so category and status colours keep their meaning.
          </p>
        </div>
      )}
    </div>
  );
}
