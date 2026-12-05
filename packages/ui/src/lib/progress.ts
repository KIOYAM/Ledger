import type { TaskNode, TaskStatus } from '../types';

/**
 * Same rule as `taskProgress` in @pulsegraph/core (the dashboard bundle cannot
 * import Node packages): declared milestones win; otherwise the percentage is
 * a stage estimate so an unproven completion never reads as finished.
 */
export interface TaskProgress {
  source: 'milestones' | 'stage';
  done: number;
  total: number;
  percent: number;
  pending: number;
  pendingTitles: string[];
  verified: boolean;
}

const STAGE_PERCENT: Record<TaskStatus, number> = {
  pending: 0,
  in_progress: 45,
  awaiting_proof: 70,
  completed: 85,
};

export function taskProgress(node: Pick<TaskNode, 'milestones' | 'status' | 'proof'>): TaskProgress {
  const milestones = node.milestones ?? [];
  const verified = node.status === 'completed' && Boolean(node.proof?.verified);
  const awaitingProof = node.status === 'awaiting_proof';

  if (milestones.length > 0) {
    const done = milestones.filter((milestone) => milestone.done).length;
    const total = milestones.length;
    let percent = Math.round((done / total) * 100);
    // A task awaiting proof is not complete, even when every milestone is done.
    if (awaitingProof && percent === 100) {
      percent = 95;
    }
    return {
      source: 'milestones',
      done,
      total,
      percent,
      pending: total - done,
      pendingTitles: milestones.filter((milestone) => !milestone.done).map((milestone) => milestone.title),
      verified,
    };
  }

  const percent =
    node.status === 'completed' && node.proof?.verified ? 100 : STAGE_PERCENT[node.status];
  return { source: 'stage', done: 0, total: 0, percent, pending: 0, pendingTitles: [], verified };
}

export function progressTone(progress: TaskProgress): 'done' | 'active' | 'attention' {
  if (progress.percent >= 100) return 'done';
  if (progress.percent === 0) return 'attention';
  return 'active';
}
