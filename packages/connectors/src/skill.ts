import { relative } from 'node:path';

export const RULES_BEGIN = '<!-- pulsegraph:begin -->';
export const RULES_END = '<!-- pulsegraph:end -->';

export interface SkillInput {
  projectPath: string;
  projectName: string;
  toolName: string;
  launcherDisplay: string;
  mcpConfigPath: string;
  /**
   * A global skill is shared by every project on the machine, so it must not
   * name one project's path or data folder.
   */
  scope?: 'project' | 'global';
}

/**
 * The injected skill is the behavioural contract: an agent that follows it
 * cannot silently do work without recording it, and cannot claim completion
 * without evidence.
 */
export function renderSkillMarkdown(input: SkillInput): string {
  const project = relative(input.projectPath, input.projectPath) === '' ? input.projectPath : input.projectPath;
  const isGlobal = input.scope === 'global';
  const projectLine = isGlobal
    ? 'Every project on this machine is tracked by **PulseGraph**. The project you are working in keeps its own `.pulsegraph/` folder at its root.'
    : `This repository is tracked by **PulseGraph** at \`${project}\`.`;
  const dataLine = isGlobal
    ? 'Data: the working directory\'s `.pulsegraph/` (append-only `events.jsonl` + `graph.json`, git-friendly).'
    : `Data: \`${input.projectPath.replace(/\\/g, '/')}/.pulsegraph/\` (append-only \`events.jsonl\` + \`graph.json\`, git-friendly).`;
  return `---
name: pulsegraph
description: Proof-gated project tracking and project memory via the PulseGraph MCP server. Use for every task in this repository — before touching code call get_project_context, record work with start_task, then finish with complete_task and real evidence.
---

# PulseGraph — Project Memory & Proof-Gated Tracking

${projectLine}
MCP server: \`${input.launcherDisplay}\`
Config: \`${input.mcpConfigPath}\`
${dataLine}

You are **required** to use these MCP tools for all work in this project.

## Mandatory workflow

1. **Before any code change — \`get_project_context\`**
   Call it with \`focusFiles\` set to the files you expect to touch.
   Read: open tasks, recently completed milestones, impact warnings.
   Never start work that duplicates an open task; extend it instead.

2. **When you begin work — \`start_task\`**
   \`\`\`json
   {
     "title": "Short imperative summary",
     "reason": "Why this task exists (the user goal or the defect)",
     "categories": ["bugfix"],
     "agentTool": "${input.toolName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}",
     "affectedModules": ["src/billing"],
     "parentNodeId": "optional-existing-node-uuid"
   }
   \`\`\`
   \`categories\` may contain several values: a fix that also adds capability is
   \`["bugfix", "enhancement"]\`. Keep the returned \`id\` — it is your \`taskId\`.

3. **Verify, then \`complete_task\` with real proof**
   Run the verification yourself (tests, build, \`git diff --stat\`, \`git rev-parse HEAD\`)
   and paste the **actual output** into \`proof.rawEvidence\`.
   The server refuses completion when evidence is missing, shorter than 15
   characters, filler ("ok", "done"), or when \`proof.verified\` is false — the
   task then reverts to \`awaiting_proof\`.
   \`\`\`json
   {
     "taskId": "<uuid from start_task>",
     "workDone": "What actually changed, in concrete terms",
     "categories": ["bugfix", "enhancement"],
     "filesTouched": ["src/billing/invoice.ts"],
     "impactAreas": ["billing", "invoice generation"],
     "suggestedNextTasks": [
       {
         "title": "Add regression test for negative totals",
         "reason": "The fix is untested at the edges",
         "categories": ["bugfix"],
         "expectedImpact": ["src/billing"]
       }
     ],
     "proof": {
       "verified": true,
       "proofType": "test_output",
       "summary": "Unit suite green after the fix",
       "commandOrHash": "npm test",
       "rawEvidence": "Test Files 12 passed (12)\\nTests 84 passed (84)\\nDuration 3.1s"
     }
   }
   \`\`\`

4. **Always supply \`suggestedNextTasks\` and \`impactAreas\`.**
   Each suggestion becomes a connected pending node in the graph — this is how
   the project memory grows. \`impactAreas\` are the modules/features your change
   can affect; they power \`query_impact\` warnings for future work.

## Before editing an unfamiliar area — \`query_impact\`

\`\`\`json
{ "filesOrModules": ["src/payments", "checkout"] }
\`\`\`
Returns every completed and open node touching that area, plus graph neighbours.
Read it before changing shared code.

## Mid-project adoption

If the project has no baseline yet:

1. \`scan_existing_project\` — deterministic git/filesystem digest (no guessing).
2. Interpret that digest and call \`seed_baseline_graph\` **once** with
   \`scopeSummary\`, \`techStack\`, \`historicalNodes\` (completed, each with
   \`proof\` containing the commit hash/log), \`initialPendingNodes\` (real open
   work from TODOs/tech debt) and \`edges\`.
   Do not invent history — only what the digest supports.

## If the PulseGraph tools are missing

If \`get_project_context\` / \`start_task\` / \`complete_task\` are not in your tool
list, this project is **not** connected. Do not silently continue as if it were:
tell the user to open the dashboard (\`npx pulsegraph ui\`) → Connectors and connect
this tool, then retry. Never invent a task id, and never report work as tracked
when no tool call succeeded.

## Rules

- Never mark work complete without command output or a commit hash as evidence.
- Never fabricate \`filesTouched\`; list the files you actually edited.
- One \`start_task\` per coherent unit of work; do not reuse a \`taskId\`.
- If \`complete_task\` is rejected, fix the evidence and resubmit — do not switch
  to claiming success in prose.
- Do not edit \`.pulsegraph/events.jsonl\` by hand; it is the append-only audit log.
`;
}

export function renderRulesBlock(): string {
  return `${RULES_BEGIN}
## PulseGraph MCP — mandatory task tracking

This project uses the PulseGraph MCP server (\`pulsegraph\`) for project memory.

- **Start:** call \`get_project_context\` (with \`focusFiles\`) before editing code, then \`start_task\` before you begin.
- **Finish:** call \`complete_task\` with \`workDone\`, \`filesTouched\`, \`impactAreas\`, \`suggestedNextTasks\`, and \`proof.rawEvidence\` containing real test/build/git output. Completion is rejected without it.
- **Before touching shared code:** call \`query_impact\` for the affected files or modules.
- **If the PulseGraph tools are not available**, the project is not connected: say so and point the user at \`npx pulsegraph ui\` → Connectors instead of pretending the work was recorded.
- Full instructions: \`.pulsegraph/SKILL\` guidance injected by PulseGraph (see the tool's skill file). Data lives in \`.pulsegraph/\` and is commit-friendly.
${RULES_END}`;
}

export interface RulesMergeResult {
  after: string;
  action: 'create' | 'update' | 'unchanged';
}

/** Idempotent rules injection: markers are replaced in place, never duplicated. */
export function mergeRulesFile(existing: string | null, block: string): RulesMergeResult {
  if (existing === null || existing.trim().length === 0) {
    return { after: `${block}\n`, action: 'create' };
  }

  const begin = existing.indexOf(RULES_BEGIN);
  const end = existing.indexOf(RULES_END);
  if (begin !== -1 && end > begin) {
    const after = `${existing.slice(0, begin)}${block}${existing.slice(end + RULES_END.length)}`;
    return { after, action: after === existing ? 'unchanged' : 'update' };
  }

  const separator = existing.endsWith('\n') ? '\n' : '\n\n';
  return { after: `${existing}${separator}${block}\n`, action: 'update' };
}
