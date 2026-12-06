import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import {
  BookOpen,
  Boxes,
  Bug,
  Sparkles,
  Wrench,
  ShieldAlert,
  ShieldCheck,
  Bot,
} from 'lucide-react';
import type { TaskCategory, TaskNode, TaskStatus } from '../types';
import { CATEGORY_META, STATUS_META, accentFor, isMixed } from '../lib/meta';
import { formatTime } from '../lib/format';
import type { LayoutDirection } from '../lib/layout';
import { taskProgress } from '../lib/progress';

export interface TaskNodeData {
  node: TaskNode;
  direction?: LayoutDirection;
}

const CATEGORY_ICON: Record<TaskCategory, typeof Bug> = {
  bugfix: Bug,
  enhancement: Sparkles,
  refactor: Wrench,
  docs: BookOpen,
  chore: Boxes,
};

/**
 * Status is carried by form + a single 6px hue mark; category owns the hue.
 * Two colour systems on one 288px card is what made the old cards unreadable.
 */
export function StatusGlyph({ status, title }: { status: TaskStatus; title?: string }) {
  const color = STATUS_META[status].color;

  if (status === 'pending') {
    return (
      <span
        title={title}
        aria-hidden="true"
        className="h-[7px] w-[7px] shrink-0 rounded-[1px] border border-dashed"
        style={{ borderColor: color }}
      />
    );
  }

  if (status === 'completed') {
    return (
      <span
        title={title}
        aria-hidden="true"
        className="h-[7px] w-[7px] shrink-0 rounded-[1px]"
        style={{ background: color }}
      />
    );
  }

  return (
    <span
      title={title}
      aria-hidden="true"
      className="h-[7px] w-[7px] shrink-0 rounded-full"
      style={{
        background: color,
        boxShadow: status === 'awaiting_proof' ? '0 0 0 2px rgba(249, 115, 22, 0.28)' : undefined,
      }}
    />
  );
}

function TaskNodeCard({ data, selected }: NodeProps) {
  const { node, direction = 'LR' } = (data ?? {}) as unknown as TaskNodeData;
  if (!node) return null;

  const accent = accentFor(node.categories);
  const status = STATUS_META[node.status];
  const mixed = isMixed(node.categories);
  const historical = node.origin === 'bootstrapped_history';
  const Icon = CATEGORY_ICON[node.categories[0] ?? 'chore'];
  const hasProof = Boolean(node.proof?.verified);
  const isTopDown = direction === 'TB';
  const needsAttention = node.status === 'awaiting_proof';
  const progress = taskProgress(node);

  return (
    <div
      data-pg-node
      className={`relative flex h-[118px] w-[288px] flex-col overflow-hidden rounded-[10px] border bg-pulse-panel text-left transition-[border-color,box-shadow,background-color] duration-fast ease-craft ${
        node.status === 'pending' ? 'border-dashed' : ''
      } ${selected ? '' : 'hover:border-pulse-hairline-strong hover:bg-pulse-panel-raised'}`}
      style={{
        borderColor: selected ? 'var(--pg-accent)' : undefined,
        boxShadow: selected
          ? `0 0 0 1.5px ${'var(--pg-accent)'}, 0 20px 44px -28px rgba(0, 0, 0, 0.95)`
          : '0 14px 30px -24px rgba(0, 0, 0, 0.9)',
      }}
    >
      <Handle type="target" position={isTopDown ? Position.Top : Position.Left} />
      <Handle type="source" position={isTopDown ? Position.Bottom : Position.Right} />

      <div className="flex items-center gap-1.5 px-3 pt-2.5">
        <Icon size={11} className="shrink-0" style={{ color: accent }} aria-hidden="true" />
        <span
          className="truncate text-micro font-semibold"
          style={{ color: accent }}
          title={mixed ? 'Bug fix + enhancement' : CATEGORY_META[node.categories[0] ?? 'chore'].label}
        >
          {mixed ? 'Mixed' : CATEGORY_META[node.categories[0] ?? 'chore'].label}
        </span>
                <span className="ml-auto flex shrink-0 items-center gap-1.5">
          <StatusGlyph status={node.status} title={status.label} />
          <span
            className={`text-micro font-medium ${needsAttention ? 'text-pulse-attention' : 'text-pulse-ink-3'}`}
          >
            {status.label}
          </span>
        </span>
      </div>

      <div className="min-h-0 px-3 pt-1.5">
        <p className="line-clamp-2 min-h-[36px] text-[13px] font-semibold leading-[18px] text-pulse-ink-1">
          {node.title}
        </p>
        <p className="mt-1 line-clamp-1 text-caption text-pulse-ink-2" title={node.reason}>
          {node.reason}
        </p>
      </div>

      <div className="mt-auto flex items-center gap-1.5 border-t border-pulse-hairline px-3 py-1.5 text-micro text-pulse-ink-3">
        <Bot size={10} className="shrink-0" aria-hidden="true" />
        <span className="truncate">{node.agentTool}</span>
        <span className="h-2.5 w-px shrink-0 bg-pulse-hairline" aria-hidden="true" />
        <span className="shrink-0 font-mono tabular-nums">
          {formatTime(node.timestamps.completedAt ?? node.timestamps.startedAt ?? node.timestamps.createdAt)}
        </span>
        {progress.source === 'milestones' ? (
          <span
            className="shrink-0 rounded-sm bg-pulse-inset px-1 font-mono text-pulse-ink-2"
            title={`${progress.pending} milestone${progress.pending === 1 ? '' : 's'} left`}
          >
            {progress.done}/{progress.total}
          </span>
        ) : (
          historical && (
            <span className="shrink-0 rounded-sm bg-pulse-inset px-1 text-pulse-ink-3">history</span>
          )
        )}
        {/* Keeps the proof badge flush right whether or not it is present. */}
        <span className="ml-auto" />
        {hasProof && (
          <span className="inline-flex shrink-0 items-center gap-1 text-pulse-ok">
            <ShieldCheck size={10} aria-hidden="true" />
            proof
          </span>
        )}
        {!hasProof && node.status === 'completed' && (
          <span className="inline-flex shrink-0 items-center gap-1 text-pulse-warn">
            <ShieldAlert size={10} aria-hidden="true" />
            unproven
          </span>
        )}
      </div>

      {progress.source === 'milestones' && (
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-pulse-inset">
          <span
            className="block h-full"
            style={{ width: `${progress.percent}%`, background: progress.percent >= 100 ? 'var(--pg-ok)' : accent }}
          />
        </span>
      )}
    </div>
  );
}

export default memo(TaskNodeCard);
