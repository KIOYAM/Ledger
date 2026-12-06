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

/** The palette is ⌘K on Apple hardware and Ctrl K everywhere else. */
function shortcutLabel(): string {
  if (typeof navigator === 'undefined') return 'Ctrl K';
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform) ? '⌘K' : 'Ctrl K';
}

export default function Header({ data, connected, staticMode, onRefresh, onOpenPalette }: HeaderProps) {
  const counts = data?.counts;
  const open = counts ? counts.pending + counts.inProgress : 0;
  const rootPath = data?.project.rootPath;

  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-pulse-hairline bg-pulse-canvas px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <Mark size={26} />
        <div className="min-w-0 leading-tight">
          <h1 className="flex items-baseline gap-2 text-title font-semibold text-pulse-ink-1">
            PulseGraph
            {data?.project.bootstrapped && (
              <span className="rounded-[4px] bg-pulse-inset px-1 py-px text-micro font-medium text-pulse-ink-3">
                baseline
              </span>
            )}
          </h1>
          <p
            className="mt-0.5 flex min-w-0 items-center gap-1.5 text-caption text-pulse-ink-3"
            title={rootPath ?? 'Connecting to the local server'}
          >
            <FolderGit2 size={10} className="shrink-0" aria-hidden="true" />
            <span className="truncate font-medium text-pulse-ink-2">
              {data?.project.name ?? 'connecting…'}
            </span>
            {rootPath && (
              <>
                <span className="shrink-0 text-pulse-hairline-strong" aria-hidden="true">
                  /
                </span>
                <span className="mono hidden truncate text-pulse-ink-3 md:inline">
                  {trimPath(rootPath, 46)}
                </span>
              </>
            )}
          </p>
        </div>
      </div>

      <div className="ml-auto flex min-w-0 items-center gap-2">
        {counts && (
          <div
            className="flex items-stretch divide-x divide-pulse-hairline overflow-hidden rounded-[8px] border border-pulse-hairline bg-pulse-panel"
            role="group"
            aria-label="Task totals"
          >
            <Metric label="open" value={open} emphasis />
            <Metric
              label="awaiting proof"
              value={counts.awaitingProof}
              tone={counts.awaitingProof > 0 ? 'attention' : undefined}
              hint={counts.awaitingProof > 0 ? 'Completions waiting on evidence' : 'Nothing waiting on evidence'}
            />
            <Metric label="done" value={counts.completed} hint={`${counts.total} tasks recorded`} />
          </div>
        )}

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
          className="hidden h-[30px] items-center gap-2 rounded-[8px] border border-pulse-hairline bg-pulse-panel pl-2 pr-1 text-pulse-ink-3 transition-colors duration-fast ease-craft hover:border-pulse-hairline-strong hover:text-pulse-ink-1 sm:flex md:w-48"
          title="Search tasks and views"
          aria-label="Search tasks and views"
        >
          <Search size={12} aria-hidden="true" />
          <span className="text-caption">Search</span>
          <kbd className="ml-auto rounded-[4px] border border-pulse-hairline bg-pulse-inset px-1 py-px font-mono text-micro">
            {shortcutLabel()}
          </kbd>
        </button>

        <ThemeMenu />

        {!staticMode && (
          <>
            <button
              type="button"
              onClick={onRefresh}
              className="btn-icon"
              title="Refresh from disk"
              aria-label="Refresh from disk"
            >
              <RefreshCw size={12} aria-hidden="true" />
            </button>
            <a
              href="/api/report"
              className="btn"
              title="Download the standalone single-file HTML report"
            >
              <Download size={11} aria-hidden="true" />
              <span className="hidden sm:inline">Report</span>
              <span className="sr-only sm:hidden">Download report</span>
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
  hint,
}: {
  label: string;
  value: number;
  emphasis?: boolean;
  tone?: 'attention';
  hint?: string;
}) {
  return (
    <div
      className="flex min-w-[62px] flex-col items-start justify-center px-2.5 py-1 leading-none"
      title={hint}
    >
      <CountUp
        value={value}
        className={`font-mono text-[15px] font-semibold tabular-nums ${
          tone === 'attention'
            ? 'text-pulse-attention'
            : emphasis
              ? 'text-pulse-ink-1'
              : 'text-pulse-ink-2'
        }`}
      />
      <span className="mt-1 whitespace-nowrap text-micro font-normal text-pulse-ink-3">{label}</span>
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
