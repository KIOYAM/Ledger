import { useCallback, useEffect, useState } from 'react';
import { PlugZap, ScanSearch } from 'lucide-react';
import type { SkillDiscovery, SkillInjectionResult } from '../types';
import { apiGet, apiPost } from '../lib/api';
import { trimPath } from '../lib/format';

/**
 * Skill discovery and injection.
 *
 * Discovery is a scan, not a declaration: a folder only counts when it is on
 * disk. Injection is explicit, per scope, and every overwritten file is backed
 * up — global folders are shared by every project on the machine.
 */
export default function SkillsPanel({ refreshKey }: { refreshKey?: string }) {
  const [skills, setSkills] = useState<SkillDiscovery | null>(null);
  const [scope, setScope] = useState<'project' | 'global'>('project');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SkillInjectionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setSkills(await apiGet<SkillDiscovery>('/api/skills'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const inject = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(
        await apiPost<SkillInjectionResult>('/api/skills/inject', { scope, approved: true })
      );
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const present = skills ? skills.roots.filter((root) => root.exists).length : 0;

  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="eyebrow">Skills</h2>
        <span className="h-px flex-1 bg-pulse-hairline" aria-hidden="true" />
        <span className="text-micro text-pulse-ink-3">
          {skills ? `${present}/${skills.roots.length} skill folders found` : 'scanning…'}
        </span>
      </div>

      <div className="panel p-4">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="flex items-center gap-1.5 text-body font-semibold text-pulse-ink-1">
              <ScanSearch size={13} className="text-pulse-ink-2" aria-hidden="true" />
              PulseGraph skill
            </h3>
            <p className="mt-1 max-w-[76ch] text-caption leading-relaxed text-pulse-ink-2">
              The skill is the behavioural contract an agent reads on its own: call{' '}
              <code className="font-mono text-pulse-ink-1">get_project_context</code> before editing,
              record work with <code className="font-mono text-pulse-ink-1">start_task</code>, finish with
              proof. Injecting writes the same file the connector plan would write.
            </p>
          </div>

          <div
            role="group"
            aria-label="Skill scope"
            className="flex shrink-0 overflow-hidden rounded-[8px] border border-pulse-hairline"
          >
            {(['project', 'global'] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={scope === option}
                onClick={() => setScope(option)}
                className={`px-2.5 py-1.5 text-micro font-medium transition-colors duration-fast ease-craft ${
                  scope === option
                    ? 'bg-pulse-accent-soft text-pulse-primary'
                    : 'text-pulse-ink-3 hover:text-pulse-ink-1'
                }`}
              >
                {option === 'project' ? 'This project' : 'All projects'}
              </button>
            ))}
          </div>
        </div>

        {scope === 'global' && (
          <p className="mt-2 rounded-[6px] border border-amber-500/25 bg-amber-500/[0.06] px-2.5 py-1.5 text-micro text-pulse-warn">
            Global scope writes into shared folders every project on this machine reads. Each overwritten
            file gets a timestamped backup first.
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void inject()}
            disabled={busy}
            className="flex items-center gap-1.5 rounded-[6px] border border-pulse-hairline bg-pulse-panel-raised px-3 py-1.5 text-micro font-medium text-pulse-ink-1 transition-colors duration-fast ease-craft hover:border-pulse-hairline-strong disabled:opacity-40"
          >
            <PlugZap size={11} aria-hidden="true" />
            {busy ? 'Writing…' : `Inject into ${scope === 'global' ? 'global' : 'project'} folders`}
          </button>
          <span className="text-micro text-pulse-ink-3">
            {skills
              ? `${skills.skills.filter((skill) => skill.injected).length} PulseGraph skill file(s) already present`
              : '—'}
          </span>
        </div>

        {error && <p className="mt-2 text-micro text-pulse-danger">{error}</p>}

        {skills && (
          <ul className="panel-inset mt-3 divide-y divide-pulse-hairline">
            {skills.roots.map((root) => {
              const injected = (skills.injectedTools[root.scope] ?? []).includes(root.tool);
              const count = skills.skills.filter((skill) => skill.path.startsWith(root.path)).length;
              return (
                <li key={root.path} className="flex items-center gap-2 px-2.5 py-1.5 text-micro">
                  <span
                    className={`h-[6px] w-[6px] shrink-0 rounded-full ${
                      root.exists ? 'bg-pulse-ok' : 'bg-pulse-hairline-strong'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 truncate text-pulse-ink-2">{root.label}</span>
                  <span className="ml-auto shrink-0 font-mono text-pulse-ink-3">
                    {count} skill{count === 1 ? '' : 's'}
                  </span>
                  {injected && (
                    <span className="shrink-0 rounded-[4px] bg-emerald-500/[0.08] px-1 text-pulse-ok">
                      injected
                    </span>
                  )}
                  <span
                    className="hidden w-[150px] shrink-0 truncate text-right font-mono text-pulse-ink-3 lg:inline"
                    title={root.path}
                  >
                    {trimPath(root.path, 30)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {result && (
          <div className="panel-inset mt-3 divide-y divide-pulse-hairline text-micro">
            {result.written.map((item) => (
              <p key={item.path} className="truncate px-3 py-1.5 font-mono text-pulse-ink-2">
                {item.action} · {item.path}
              </p>
            ))}
            {result.backups.map((backup) => (
              <p key={backup} className="truncate px-3 py-1.5 font-mono text-pulse-ink-3">
                backup · {backup}
              </p>
            ))}
            {result.skipped.map((item) => (
              <p key={item.tool} className="px-3 py-1.5 text-pulse-danger">
                {item.tool}: {item.reason}
              </p>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
