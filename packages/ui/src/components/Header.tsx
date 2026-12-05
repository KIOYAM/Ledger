import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { Download, FolderGit2, Radio, RefreshCw, Search, ServerOff } from 'lucide-react';
import type { GraphPayload } from '../types';
import { trimPath } from '../lib/format';
import Mark from './Mark';
import ThemeMenu from './ThemeMenu';

export interface HeaderProps {
  data: GraphPayload | null;
  connected: boolean;
  staticMode: boolean;
  onRefresh: () => void;
  onOpenPalette: () => void;
}

export default function Header({ data, connected, staticMode, onRefresh, onOpenPalette }: HeaderProps) {
  const counts = data?.counts;
  const open = counts ? counts.pending + counts.inProgress : 0;

  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-pulse-hairline bg-pulse-canvas px-5 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <Mark size={28} />
        <div className="min-w-0 leading-tight">
          <h1 className="text-heading font-semibold tracking-[-0.02em] text-pulse-ink-1">PulseGraph</h1>
          <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
            <p
              className="min-w-0 truncate text-micro text-pulse-ink-3"
              title={data?.project.rootPath ?? 'Connecting to the local server'}
            >
              {data?.project.name ?? 'connecting…'}
            </p>
            {data?.project.bootstrapped && (
              <span className="hidden shrink-0 rounded-[4px] bg-white/[0.06] px-1 text-micro text-pulse-ink-3 sm:inline">
                baseline
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="hidden min-w-0 items-center gap-1.5 xl:flex">
        <FolderGit2 size={11} className="shrink-0 text-pulse-ink-3" aria-hidden="true" />
        <span className="mono truncate text-pulse-ink-3" title={data?.project.rootPath}>
          {data ? trimPath(data.project.rootPath, 44) : '—'}
        </span>
      </div>

      {counts && (
        <div className="order-last flex w-full items-stretch divide-x divide-pulse-hairline overflow-hidden rounded-[8px] border border-pulse-hairline bg-pulse-panel sm:order-none sm:ml-auto sm:w-auto">
          <Metric label="open" value={open} emphasis />
          <Metric
            label="awaiting proof"
            value={counts.awaitingProof}
            tone={counts.awaitingProof > 0 ? 'attention' : undefined}
          />
          <Metric label="done" value={counts.completed} />
        </div>
      )}

      <div className="ml-auto flex items-center gap-2">
        {staticMode ? (
          <span className="chip border-pulse-hairline bg-pulse-panel text-pulse-ink-2">
            <Download size={11} aria-hidden="true" /> snapshot
          </span>
        ) : (
          <span
            className={`chip ${
              connected
                ? 'border-emerald-500/25 bg-emerald-500/[0.08] text-pulse-ok'
                : 'border-amber-500/25 bg-amber-500/[0.08] text-pulse-warn'
            }`}
            title={connected ? 'Live updates via Server-Sent Events' : 'Reconnecting to the local server'}
          >
            {connected ? <Radio size={10} aria-hidden="true" /> : <ServerOff size={10} aria-hidden="true" />}
            {connected ? 'live' : 'offline'}
          </span>
        )}

        <button
          type="button"
          onClick={onOpenPalette}
          className="flex h-7 items-center gap-1.5 rounded-[6px] border border-pulse-hairline bg-pulse-panel pl-1.5 pr-1 text-pulse-ink-3 transition-colors duration-fast ease-craft hover:border-pulse-hairline-strong hover:text-pulse-ink-1"
          title="Search tasks and views"
          aria-label="Search tasks and views"
        >
          <Search size={12} aria-hidden="true" />
          <kbd className="hidden font-mono text-micro sm:block">⌘K</kbd>
        </button>

        <ThemeMenu />

        {!staticMode && (
          <>
            <button
              type="button"
              onClick={onRefresh}
              className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-pulse-hairline bg-pulse-panel text-pulse-ink-3 transition-colors duration-fast ease-craft hover:border-pulse-hairline-strong hover:text-pulse-ink-1"
              title="Refresh from disk"
              aria-label="Refresh from disk"
            >
              <RefreshCw size={12} aria-hidden="true" />
            </button>
            <a
              href="/api/report"
              className="flex items-center gap-1.5 rounded-[6px] border border-pulse-hairline bg-pulse-panel px-2.5 py-1.5 text-micro font-medium text-pulse-ink-2 transition-colors duration-fast ease-craft hover:border-pulse-hairline-strong hover:text-pulse-ink-1"
              title="Download the standalone single-file HTML report"
            >
              <Download size={11} aria-hidden="true" />
              <span className="hidden sm:inline">Report</span>
            </a>
          </>
        )}
      </div>
    </header>
  );
}

function Metric({
  label,
  value,
  emphasis,
  tone,
}: {
  label: string;
  value: number;
  emphasis?: boolean;
  tone?: 'attention';
}) {
  return (
    <div className="flex flex-1 flex-row items-baseline gap-1.5 px-3 py-1.5 leading-none sm:min-w-[64px] sm:flex-none sm:flex-col sm:justify-center">
      <CountUp
        value={value}
        className={`font-mono text-metric font-semibold tabular-nums ${
          tone === 'attention'
            ? 'text-pulse-attention'
            : emphasis
              ? 'text-pulse-ink-1'
              : 'text-pulse-ink-2'
        }`}
      />
      <span className="whitespace-nowrap text-micro text-pulse-ink-3 sm:mt-1">{label}</span>
    </div>
  );
}

/**
 * Motion that answers a question: when a count changes, the number travels to
 * its new value so the eye can see which metric moved. First paint is static.
 */
function CountUp({ value, className }: { value: number; className: string }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const previous = useRef<number | null>(null);

  useGSAP(
    () => {
      const element = ref.current;
      if (!element) return;
      const from = previous.current;
      previous.current = value;
      if (from === null || from === value) {
        element.textContent = String(value);
        return;
      }

      const media = gsap.matchMedia();
      media.add('(prefers-reduced-motion: no-preference)', () => {
        const tween = { value: from };
        gsap.to(tween, {
          value,
          duration: 0.45,
          ease: 'power2.out',
          onUpdate: () => {
            element.textContent = String(Math.round(tween.value));
          },
          onComplete: () => {
            element.textContent = String(value);
          },
        });
      });
      media.add('(prefers-reduced-motion: reduce)', () => {
        element.textContent = String(value);
      });
      return () => media.revert();
    },
    { dependencies: [value], scope: ref }
  );

  return (
    <span ref={ref} className={className}>
      {value}
    </span>
  );
}
