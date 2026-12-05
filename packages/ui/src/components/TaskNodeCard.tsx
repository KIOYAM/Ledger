import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import {
  BookOpen,
  Boxes,
  Bug,
  Clock,
  Sparkles,
  Wrench,
  ShieldAlert,
  ShieldCheck,
  Bot,
} from 'lucide-react';
import type { TaskCategory, TaskNode } from '../types';
import { CATEGORY_META, STATUS_META, accentFor, isMixed } from '../lib/meta';
import { formatTime } from '../lib/format';

export interface TaskNodeData {
  node: TaskNode;
}

const CATEGORY_ICON: Record<TaskCategory, typeof Bug> = {
  bugfix: Bug,
  enhancement: Sparkles,
  refactor: Wrench,
  docs: BookOpen,
  chore: Boxes,
};

function TaskNodeCard({ data, selected }: NodeProps) {
  const node = (data as unknown as TaskNodeData)?.node;
  if (!node) return null;

  const accent = accentFor(node.categories);
  const status = STATUS_META[node.status];
  const mixed = isMixed(node.categories);
  const historical = node.origin === 'bootstrapped_history';
  const Icon = CATEGORY_ICON[node.categories[0] ?? 'chore'];
  const hasProof = Boolean(node.proof?.verified);

  return (
    <div
      className="w-[272px] rounded-xl border bg-[#0d1524]/95 text-left transition-shadow"
      style={{
        borderColor: node.status === 'pending' ? `${status.color}88` : `${accent}70`,
        borderStyle: node.status === 'pending' ? 'dashed' : 'solid',
        boxShadow: selected
          ? `0 0 0 2px ${accent}aa, 0 18px 45px -20px ${accent}88`
          : '0 14px 34px -22px rgba(0,0,0,0.9)',
      }}
    >
      <Handle type="target" position={Position.Left} />
      <Handle type="source" position={Position.Right} />

      <div className="flex items-center gap-2 border-b border-white/5 px-3 py-2">
        <span
          className="flex h-5 w-5 items-center justify-center rounded-md"
          style={{ background: `${accent}22`, color: accent }}
        >
          <Icon size={12} />
        </span>
        <span className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: accent }}>
          {mixed ? 'Mixed' : CATEGORY_META[node.categories[0] ?? 'chore'].label}
        </span>
        <span
          className="ml-auto inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide"
          style={{ background: status.tint, color: status.color }}
        >
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: status.color }} />
          {status.label}
        </span>
      </div>

      <div className="px-3 py-2.5">
        <p className="line-clamp-2 text-[12.5px] font-semibold leading-snug text-slate-100">
          {node.title}
        </p>
        <p className="mt-1 line-clamp-1 text-[10.5px] text-slate-500">{node.reason}</p>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-t border-white/5 px-3 py-2 text-[9.5px] text-slate-500">
        <span className="inline-flex items-center gap-1 rounded bg-white/5 px-1.5 py-0.5">
          <Bot size={9} />
          {node.agentTool}
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock size={9} />
          {formatTime(node.timestamps.completedAt ?? node.timestamps.startedAt ?? node.timestamps.createdAt)}
        </span>
        {historical && (
          <span className="rounded bg-slate-500/15 px-1.5 py-0.5 text-slate-400">historical</span>
        )}
        {hasProof ? (
          <span className="ml-auto inline-flex items-center gap-1 text-emerald-400">
            <ShieldCheck size={10} />
            proof
          </span>
        ) : node.status === 'completed' ? (
          <span className="ml-auto inline-flex items-center gap-1 text-amber-400">
            <ShieldAlert size={10} />
            unproven
          </span>
        ) : null}
      </div>
    </div>
  );
}

export default memo(TaskNodeCard);
