import { useState } from 'react';
import { AlertTriangle, ArrowRight, FolderGit2, FolderOpen, PlugZap, Terminal } from 'lucide-react';

/** First run. Two real paths in, described by what they actually write. */
export function EmptyState({
  onGoToConnectors,
  onAttach,
}: {
  onGoToConnectors: () => void;
  onAttach: (path: string) => Promise<void>;
}) {
  const [path, setPath] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const attach = async () => {
    if (!path.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onAttach(path.trim());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-5 py-10">
      <div className="mx-auto max-w-[640px]">
        <p className="eyebrow">Empty graph</p>
        <h2 className="mt-2 text-display font-semibold text-pulse-ink-1">No work recorded yet</h2>
        <p className="mt-2 max-w-[52ch] text-body text-pulse-ink-2">
          PulseGraph only knows what an agent tells it, or what it can prove from git. Point it at a folder
          to start, or let it wire itself into a tool.
        </p>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void attach();
          }}
          className="mt-5"
        >
          <label htmlFor="pg-start-path" className="mb-1.5 flex items-center gap-1.5 eyebrow">
            <FolderOpen size={11} aria-hidden="true" /> Start from a project folder
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="pg-start-path"
              value={path}
              onChange={(event) => setPath(event.target.value)}
              placeholder="D:\work\your-project"
              autoComplete="off"
              spellCheck={false}
              className="min-w-[220px] flex-1 rounded-[6px] border border-pulse-hairline bg-pulse-inset px-2.5 py-2 font-mono text-caption text-pulse-ink-1 placeholder:text-pulse-ink-3 focus:border-pulse-primary"
            />
            <button
              type="submit"
              disabled={busy || path.trim().length === 0}
              className="rounded-[6px] border border-pulse-hairline bg-pulse-panel-raised px-3 py-2 text-micro font-medium text-pulse-ink-1 transition-colors duration-fast ease-craft hover:border-pulse-hairline-strong disabled:opacity-40"
            >
              {busy ? 'Attaching…' : 'Attach folder'}
            </button>
          </div>
          {error && <p className="mt-2 text-caption text-pulse-danger">{error}</p>}
          <p className="mt-1.5 text-micro text-pulse-ink-3">
            Creates <code className="font-mono">.pulsegraph/</code> in that folder if it does not exist.
          </p>
        </form>

        <p className="mt-6 eyebrow">Or start from a tool</p>

        <div className="mt-6 space-y-2">
          <Step
            index="01"
            icon={PlugZap}
            title="Connect an AI tool"
            body="Backs up the tool's config, merges the MCP entry, injects the skill and rules block. Nothing is written until you approve the diff."
            action="Open connectors"
            onAction={onGoToConnectors}
          />
          <Step
            index="02"
            icon={FolderGit2}
            title="Bootstrap from git"
            body="Reads the last 80 commits, manifests, README and TODO/FIXME markers. Historical nodes carry a commit hash as proof. No model involved."
            action="Open connectors"
            onAction={onGoToConnectors}
          />
        </div>

        <p className="mt-6 flex flex-wrap items-center gap-2 text-caption text-pulse-ink-3">
          <Terminal size={12} aria-hidden="true" />
          Or run
          <code className="rounded-[4px] border border-pulse-hairline bg-pulse-inset px-1.5 py-0.5 font-mono text-caption text-pulse-ink-2">
            npx pulsegraph mcp
          </code>
          to expose the tracker to your agent.
        </p>
      </div>
    </div>
  );
}

function Step({
  index,
  icon: Icon,
  title,
  body,
  action,
  onAction,
}: {
  index: string;
  icon: typeof PlugZap;
  title: string;
  body: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <section className="panel flex flex-wrap items-start gap-3 p-4 sm:flex-nowrap">
      <span className="mono mt-0.5 shrink-0 text-pulse-ink-3">{index}</span>
      <Icon size={14} className="mt-0.5 shrink-0 text-pulse-ink-2" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <h3 className="text-body font-semibold text-pulse-ink-1">{title}</h3>
        <p className="mt-1 text-caption text-pulse-ink-2">{body}</p>
      </div>
      <button
        type="button"
        onClick={onAction}
        className="flex shrink-0 items-center gap-1.5 rounded-[6px] border border-pulse-hairline px-2.5 py-1.5 text-micro font-medium text-pulse-ink-1 transition-colors duration-fast ease-craft hover:border-pulse-hairline-strong hover:bg-white/[0.03]"
      >
        {action}
        <ArrowRight size={11} aria-hidden="true" />
      </button>
    </section>
  );
}

/** First paint. Mirrors the real shell so nothing jumps when data lands. */
export function LoadingState({ label = 'Loading project graph…' }: { label?: string }) {
  return (
    <div className="h-full px-5 py-4" aria-busy="true" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="mx-auto max-w-content space-y-3">
        <div className="h-9 w-56 rounded-[8px] border border-pulse-hairline bg-pulse-panel" />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="h-[220px] rounded-[10px] border border-pulse-hairline bg-pulse-panel"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** The whole page failed to reach the server — say what to do about it. */
export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="h-full overflow-y-auto px-5 py-10">
      <div className="mx-auto max-w-[560px]">
        <div className="panel p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-pulse-danger" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-body font-semibold text-pulse-ink-1">Dashboard could not read the graph</h2>
              <p className="mt-1 break-words text-caption text-pulse-ink-2">{message}</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-pulse-hairline pt-4">
            <button
              type="button"
              onClick={onRetry}
              className="rounded-[6px] border border-pulse-hairline bg-pulse-panel-raised px-3 py-1.5 text-micro font-medium text-pulse-ink-1 transition-colors duration-fast ease-craft hover:border-pulse-hairline-strong"
            >
              Retry
            </button>
            <span className="text-caption text-pulse-ink-3">
              Check that <code className="font-mono text-pulse-ink-2">pulsegraph ui</code> is still running on
              this project.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
