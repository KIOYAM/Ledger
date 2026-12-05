import { Activity, Download, FolderGit2, Radio, RefreshCw, ServerOff } from 'lucide-react';
import type { GraphPayload } from '../types';
import { trimPath } from '../lib/format';

export interface HeaderProps {
  data: GraphPayload | null;
  connected: boolean;
  staticMode: boolean;
  onRefresh: () => void;
}

export default function Header({ data, connected, staticMode, onRefresh }: HeaderProps) {
  const counts = data?.counts;

  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-pulse-border/70 bg-[#070b14]/80 px-5 py-3 backdrop-blur">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500/25 to-purple-500/25 ring-1 ring-inset ring-white/10">
          <Activity size={16} className="text-sky-300" />
        </span>
        <div className="leading-tight">
          <div className="flex items-baseline gap-2">
            <h1 className="text-[13px] font-semibold tracking-tight text-slate-100">PulseGraph</h1>
            <span className="mono text-[9px] uppercase tracking-widest text-slate-500">
              agent memory
            </span>
          </div>
          <p className="mono max-w-[34ch] truncate text-[10px] text-slate-500" title={data?.project.rootPath}>
            {data?.project.name ?? 'loading…'}
          </p>
        </div>
      </div>

      {data && (
        <div className="hidden items-center gap-1.5 lg:flex">
          <span className="chip border-white/10 bg-white/5 text-slate-400" title={data.project.rootPath}>
            <FolderGit2 size={11} />
            {trimPath(data.project.rootPath, 34)}
          </span>
          {data.project.bootstrapped && (
            <span className="chip border-slate-500/30 bg-slate-500/10 text-slate-400">baseline</span>
          )}
        </div>
      )}

      <div className="ml-auto flex flex-wrap items-center gap-2">
        {counts && (
          <div className="flex items-center gap-1.5">
            <Stat label="total" value={counts.total} color="#94a3b8" />
            <Stat label="active" value={counts.inProgress} color="#38bdf8" />
            <Stat label="proof" value={counts.awaitingProof} color="#f97316" />
            <Stat label="done" value={counts.completed} color="#22c55e" />
          </div>
        )}

        {staticMode ? (
          <span className="chip border-purple-500/30 bg-purple-500/10 text-purple-300">
            <Download size={11} /> standalone report
          </span>
        ) : (
          <span
            className={`chip ${
              connected
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
            }`}
            title={connected ? 'Live updates via Server-Sent Events' : 'Reconnecting to the local server'}
          >
            {connected ? <Radio size={11} /> : <ServerOff size={11} />}
            {connected ? 'live' : 'offline'}
          </span>
        )}

        {!staticMode && (
          <>
            <button
              type="button"
              onClick={onRefresh}
              className="rounded-lg border border-pulse-border bg-pulse-surface/70 p-1.5 text-slate-400 transition-colors hover:border-sky-500/40 hover:text-sky-300"
              title="Refresh from disk"
            >
              <RefreshCw size={13} />
            </button>
            <a
              href="/api/report"
              className="flex items-center gap-1.5 rounded-lg border border-pulse-border bg-pulse-surface/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-sky-500/40 hover:text-sky-200"
              title="Download the standalone single-file HTML report"
            >
              <Download size={12} />
              Report
            </a>
          </>
        )}
      </div>
    </header>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-pulse-border/70 bg-pulse-surface/60 px-2 py-1">
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
      <span className="mono text-[11px] font-semibold text-slate-200">{value}</span>
      <span className="text-[9.5px] uppercase tracking-wide text-slate-500">{label}</span>
    </span>
  );
}
