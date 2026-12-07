import type { EdgeRelation, TaskCategory, TaskOrigin, TaskStatus } from '../types';

export interface CategoryMeta {
  label: string;
  short: string;
  color: string;
  tint: string;
}

export const CATEGORY_META: Record<TaskCategory, CategoryMeta> = {
  bugfix: { label: 'Bug Fix', short: 'fix', color: '#ef4444', tint: 'rgba(239,68,68,0.12)' },
  enhancement: {
    label: 'Enhancement',
    short: 'feat',
    color: '#3b82f6',
    tint: 'rgba(59,130,246,0.12)',
  },
  refactor: { label: 'Refactor', short: 'refactor', color: '#f59e0b', tint: 'rgba(245,158,11,0.12)' },
  docs: { label: 'Docs', short: 'docs', color: '#06b6d4', tint: 'rgba(6,182,212,0.12)' },
  chore: { label: 'Chore', short: 'chore', color: '#64748b', tint: 'rgba(100,116,139,0.12)' },
};

export const MIXED_META: CategoryMeta = {
  label: 'Bug Fix + Enhancement',
  short: 'mixed',
  color: '#a855f7',
  tint: 'rgba(168,85,247,0.14)',
};

export function isMixed(categories: TaskCategory[]): boolean {
  return categories.includes('bugfix') && categories.includes('enhancement');
}

/** Accent colour for the primary category; mixed work is purple. */
export function accentFor(categories: TaskCategory[]): string {
  if (isMixed(categories)) return MIXED_META.color;
  const first = categories[0];
  return first ? CATEGORY_META[first].color : '#64748b';
}

export function categoryLabel(categories: TaskCategory[]): string {
  if (isMixed(categories)) return MIXED_META.label;
  return categories.map((category) => CATEGORY_META[category].label).join(', ');
}

export interface StatusMeta {
  label: string;
  color: string;
  tint: string;
  dashed: boolean;
}

export const STATUS_META: Record<TaskStatus, StatusMeta> = {
  pending: { label: 'Pending', color: '#fbbf24', tint: 'rgba(251,191,36,0.10)', dashed: true },
  in_progress: { label: 'In Progress', color: '#38bdf8', tint: 'rgba(56,189,248,0.12)', dashed: false },
  awaiting_proof: {
    label: 'Awaiting Proof',
    color: '#f97316',
    tint: 'rgba(249,115,22,0.12)',
    dashed: false,
  },
  completed: { label: 'Completed', color: '#22c55e', tint: 'rgba(34,197,94,0.10)', dashed: false },
};

/** Timestamped activity events, keyed to the hue of the state they record. */
export const RECORD_META = {
  started: { label: 'started', color: STATUS_META.in_progress.color },
  completed: { label: 'completed', color: STATUS_META.completed.color },
} as const;

export const ORIGIN_META: Record<TaskOrigin, { label: string; color: string }> = {
  live_agent: { label: 'Live agent', color: '#38bdf8' },
  bootstrapped_history: { label: 'Bootstrapped', color: '#94a3b8' },
  ai_suggestion: { label: 'AI suggested', color: '#a855f7' },
};

export const RELATION_META: Record<EdgeRelation, { label: string; color: string; dashed: boolean }> = {
  leads_to: { label: 'leads to', color: '#334155', dashed: false },
  fixes: { label: 'fixes', color: '#ef4444', dashed: false },
  depends_on: { label: 'depends on', color: '#f59e0b', dashed: false },
  impacts: { label: 'impacts', color: '#06b6d4', dashed: false },
  suggested_next: { label: 'suggested next', color: '#a855f7', dashed: true },
};

export const PROOF_TYPE_LABEL: Record<string, string> = {
  test_output: 'Test output',
  build_log: 'Build log',
  git_commit: 'Git commit',
  diff_summary: 'Diff summary',
  manual_check: 'Manual check',
};
