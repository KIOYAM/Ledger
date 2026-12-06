# Project: ledger

Instruction file for every AI coding tool in this workspace (Freebuff, Codex,
OpenCode, Claude). Claude-specific notes live in `CLAUDE.md`; the rules below
apply to all of them.

## Skills

Skills live in `.claude/skills/<name>/SKILL.md` and are mirrored to
`.opencode/skills/` for OpenCode. Read the relevant `SKILL.md` before doing the
work, not after.

| Skill | Use it for |
| --- | --- |
| `graphify` | Turn any folder/corpus into a knowledge graph. Trigger: `/graphify` |
| `find-skills` | Discover and install additional agent skills |
| `h3-prompt-writing` | MiniMax H3 video generation prompts |
| `refero-design` | Research-first design: real product references, styles, flows |
| `gsap` | Interface motion: GSAP 3, `useGSAP`, ScrollTrigger, performance |
| `lenis` | Smooth scrolling, `ReactLenis`, ScrollTrigger sync, opt-outs |
| `react-bits` | Animated component registry (`@react-bits` shadcn/jsrepo) |

## UI craft workflow (applies to every visual change)

Never design or restyle from memory. For any task that creates, redesigns or
polishes a visual surface (page, section, dashboard, card, empty/error state):

1. **Research first** — use `refero-design`: gather 3–5 real references, then lock
   tokens (type scale, colour ramp, spacing, radius, motion) before writing markup.
2. **Then build** — `react-bits` when a ready-made animated component is the right
   answer, `gsap` for bespoke motion and timelines, `lenis` for scroll feel on long
   marketing surfaces (never on dashboards or nested scrollers).
3. **Restraint** — one signature effect per view, no animation on static content,
   everything reduced-motion safe. Motion must answer a question, not decorate.
4. **Self-review** — run the chosen skill's checklist (contrast, focus, reduced
   motion, no layout shift, no leaked ScrollTriggers/listeners) before reporting done.

Skip step 1 only for pure logic work or when the project's design system already
dictates the answer.

## Custom Subagents (`.opencode/agents/`)

Custom subagents are available for coordinated multi-skill tasks. All run in
`mode: subagent`, inherit the session model (no `model` parameter), and follow
deny-by-default permissions.

| Subagent | Use it for |
|----------|-----------|
| `skill-picker` | Analyze a task and pick relevant skills from the 25 available, ranked with reasons |
| `skill-chainer` | Plan sequential execution order (skill A → skill B → skill C) with dependencies |
| `skill-iterator` | Apply a skill, check quality gates, re-apply or switch until criteria pass |
| `skill-orchestrator` | Top-level coordinator: ties picker → chainer → iterator end-to-end |
| `code-reviewer` | Review code changes for correctness, security, regressions, bugs, maintainability |
| `test-writer` | Write vitest tests following existing patterns in packages/*/test/ |
| `documentation-writer` | Create/update AGENTS.md, CLAUDE.md, SKILL.md, and project documentation |
| `mcp-tool-developer` | Develop/modify MCP tools following Zod validation, withStorage, callTool pattern |
| `performance-auditor` | Audit replay complexity, write path, report generation, workspace freshness |
| `ui-designer` | Design/review UI surfaces using ui-craft anti-slop rules and design tokens |
| `anti-slop-reviewer` | Review AI-generated code/UI for slop — generic, templated, AI-looking output. Deeply equipped with all 14 anti-slop skills. Mandatory before and after every coding task. |

**Usage:** Invoke any subagent by name, e.g. `@skill-orchestrator Build a dashboard`.
All subagents inherit your session model automatically — never pass a `model`
parameter.

## Mandatory Anti-Duplication Rules (applies to every subagent spawn)

**Never spawn the same subagent type twice for the same task.** Before calling any subagent:

1. **Check existing agents** — Look at the agent list in the OpenCode UI. If `skill-picker` (or any other agent type) is already running or has completed for this task, do NOT spawn another one of the same type.
2. **One agent per responsibility** — If you need skill picking done once, call `@skill-picker` exactly once. Do not call it again to "double check" or "verify."
3. **Reuse results** — If a subagent already produced output, use that output. Do not re-invoke the same agent to regenerate the same result.
4. **Sequential, not parallel duplicates** — Different agent types can run in parallel (e.g., `@code-reviewer` + `@anti-slop-reviewer`), but the same agent type must NEVER run in parallel with itself.
5. **If a subagent errored** — Check the error message first. Do not auto-restart the same agent type without understanding why it failed.

**Violation example (DO NOT do this):**
```
❌ Spawn @skill-picker  →  spawns 6 duplicate "Skill-Picker: Analyze task" agents
❌ Spawn @code-reviewer →  spawns 3 duplicate "Code Reviewer" agents
```

**Correct pattern (DO this):**
```
✅ Spawn @skill-picker once → wait for result → use it
✅ Spawn @skill-picker + @code-reviewer in parallel → different agent types, OK
```

## Mandatory Anti-Slop Review (applies to every AI coding task)

**Before every coding task:**
- Invoke `@anti-slop-reviewer` to review the proposed approach for slop risk
- If the task involves UI/UX, also invoke `@ui-designer` and `@refero-design` first
- Verify tokens exist or need to be established

**After every coding task:**
- Invoke `@anti-slop-reviewer` to review all changed files for slop
- The reviewer produces a Before/After/Why findings table and a Craft Report
- **No task is complete until the reviewer issues APPROVED**
- If REJECTED, fix the findings and re-run the review

**Highest priority for UI/UX tasks:**
Dashboard, Kanban, Timeline, Workspace, NodeDrawer, Progress, Header, KanbanCard, TaskNodeCard, and any CSS/Tailwind classes, animation, motion, spacing, or typography changes.

## UI craft workflow (applies to every visual change)

Never design or restyle from memory. For any task that creates, redesigns or
polishes a visual surface (page, section, dashboard, card, empty/error state):

1. **Research first** — use `refero-design`: gather 3–5 real references, then lock
   tokens (type scale, colour ramp, spacing, radius, motion) before writing markup.
2. **Then build** — `react-bits` when a ready-made animated component is the right
   answer, `gsap` for bespoke motion and timelines, `lenis` for scroll feel on long
   marketing surfaces (never on dashboards or nested scrollers).
3. **Restraint** — one signature effect per view, no animation on static content,
   everything reduced-motion safe. Motion must answer a question, not decorate.
4. **Self-review** — run the chosen skill's checklist (contrast, focus, reduced
   motion, no layout shift, no leaked ScrollTriggers/listeners) before reporting done.

Skip step 1 only for pure logic work or when the project's design system already
dictates the answer.

## Tool integrations

This project is connected to Freebuff (primary), Claude (via `.claude/`) and
OpenCode (via `.opencode/`).
