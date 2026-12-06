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
    <div className="h-full overflow-y-auto px-5 py-12">
      <div className="mx-auto max-w-[600px]">
        <h2 className="text-display font-semibold text-pulse-ink-1">No work recorded yet</h2>
        <p className="mt-2 max-w-[54ch] text-body-sm leading-relaxed text-pulse-ink-2">
          PulseGraph only knows what an agent tells it, or what it can prove from git. Start from a
          folder, or connect the tool you already work in.
        </p>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void attach();
          }}
          className="mt-6 rounded-[12px] border border-pulse-hairline bg-pulse-panel p-4 shadow-[var(--pg-elevate)]"
        >
          <label htmlFor="pg-start-path" className="mb-2 flex items-center gap-1.5 text-caption font-medium text-pulse-ink-2">
            <FolderOpen size={12} aria-hidden="true" /> Project folder
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="pg-start-path"
              value={path}
              onChange={(event) => setPath(event.target.value)}
              placeholder="D:\work\your-project"
              autoComplete="off"
              spellCheck={false}
              className="field min-w-[220px] flex-1 px-2.5 py-2 font-mono"
            />
            <button type="submit" disabled={busy || path.trim().length === 0} className="btn-primary">
              {busy ? 'Attaching…' : 'Attach folder'}
            </button>
          </div>
          {error && <p className="mt-2 text-caption text-pulse-danger">{error}</p>}
          <p className="mt-2 text-caption text-pulse-ink-3">
            Creates <code className="font-mono text-pulse-ink-2">.pulsegraph/</code> in that folder if it
            does not exist. Nothing outside it is written.
          </p>
        </form>

        <div className="mt-6 space-y-px overflow-hidden rounded-[12px] border border-pulse-hairline bg-pulse-panel">
          <Row
            icon={PlugZap}
            title="Connect an AI tool"
            body="Backs up the tool's config, merges the MCP entry, injects the skill and rules block. Previewed as a diff first."
            action="Open connectors"
            onAction={onGoToConnectors}
          />
          <Row
            icon={FolderGit2}
            title="Bootstrap from git"
            body="Reads the last 80 commits, manifests, README and TODO/FIXME markers. Historical nodes carry a commit hash as proof."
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

function Row({
  icon: Icon,
  title,
  body,
  action,
  onAction,
}: {
  icon: typeof PlugZap;
  title: string;
  body: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <div className="flex flex-wrap items-start gap-3 border-b border-pulse-hairline p-4 last:border-b-0">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-pulse-hairline bg-pulse-panel-raised">
        <Icon size={13} className="text-pulse-ink-2" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-body font-semibold text-pulse-ink-1">{title}</h3>
        <p className="mt-1 max-w-[62ch] text-caption leading-relaxed text-pulse-ink-2">{body}</p>
      </div>
      <button type="button" onClick={onAction} className="btn">
        {action}
        <ArrowRight size={11} aria-hidden="true" />
      </button>
    </div>
  );
}

/** First paint. Mirrors the real shell so nothing jumps when data lands. */
export function LoadingState({ label = 'Loading project graph…' }: { label?: string }) {
  return (
    <div className="h-full px-4 py-4" aria-busy="true" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="mx-auto max-w-content space-y-3">
        <div className="h-10 w-56 rounded-[10px] border border-pulse-hairline bg-pulse-panel" />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-[220px] rounded-[12px] border border-pulse-hairline bg-pulse-panel" />
          ))}
        </div>
      </div>
    </div>
  );
}

/** The whole page failed to reach the server — say what to do about it. */
export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="h-full overflow-y-auto px-5 py-12">
      <div className="mx-auto max-w-[560px] rounded-[12px] border border-pulse-hairline bg-pulse-panel p-5 shadow-[var(--pg-elevate)]">
        <div className="flex items-start gap-3">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-pulse-danger" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="text-body font-semibold text-pulse-ink-1">Dashboard could not read the graph</h2>
            <p className="mt-1 break-words text-caption leading-relaxed text-pulse-ink-2">{message}</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-pulse-hairline pt-4">
          <button type="button" onClick={onRetry} className="btn">
            Retry
          </button>
          <span className="text-caption text-pulse-ink-3">
            Check that <code className="font-mono text-pulse-ink-2">pulsegraph ui</code> is still running on
            this project.
          </span>
        </div>
      </div>
    </div>
  );
}
