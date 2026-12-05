import type { TaskProgress } from '../lib/progress';

export function ProgressBar({
  progress,
  className = '',
  height = 4,
}: {
  progress: TaskProgress;
  className?: string;
  height?: number;
}) {
  const fill =
    progress.percent >= 100
      ? 'var(--pg-ok)'
      : progress.percent >= 45
        ? 'var(--pg-accent)'
        : 'var(--pg-attention)';

  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={progress.percent}
      aria-label={
        progress.source === 'milestones'
          ? `${progress.done} of ${progress.total} milestones done`
          : `Stage estimate: ${progress.percent}%`
      }
      className={`w-full overflow-hidden rounded-full bg-white/[0.06] ${className}`}
      style={{ height }}
    >
      <span
        className="block h-full rounded-full transition-[width] duration-slow ease-craft"
        style={{ width: `${progress.percent}%`, background: fill }}
      />
    </div>
  );
}

export function ProgressCaption({ progress }: { progress: TaskProgress }) {
  if (progress.source === 'milestones') {
    return (
      <span className="font-mono text-micro text-pulse-ink-3">
        {progress.done}/{progress.total} milestones
      </span>
    );
  }
  return (
    <span className="text-micro text-pulse-ink-3">
      {progress.percent}% · stage estimate, no milestones declared
    </span>
  );
}
