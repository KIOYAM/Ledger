# Project: ledger

## Skills

- **graphify** (`.claude/skills/graphify/SKILL.md`) - any input to knowledge graph. Trigger: `/graphify`
- **find-skills** (`.claude/skills/find-skills/SKILL.md`) - discover and install agent skills
- **h3-prompt-writing** (`.claude/skills/h3-prompt-writing/SKILL.md`) - MiniMax H3 video generation prompts
- **refero-design** (`.claude/skills/refero-design/SKILL.md`) - research-first design references (Refero styles/screens/flows, official MCP)
- **gsap** (`.claude/skills/gsap/SKILL.md`) - interface motion: GSAP 3, `useGSAP`, ScrollTrigger, performance and reduced motion
- **lenis** (`.claude/skills/lenis/SKILL.md`) - smooth scrolling, `ReactLenis`, ScrollTrigger sync, opt-outs
- **react-bits** (`.claude/skills/react-bits/SKILL.md`) - animated component registry (`@react-bits` shadcn/jsrepo installs)

When the user types `/graphify`, invoke the Skill tool with `skill: "graphify"` before doing anything else.
When the user asks to find a skill, use find-skills.

## UI craft workflow (applies to every visual change)

Do not design or restyle from memory. For any task that creates, redesigns or
polishes a visual surface (page, section, dashboard, card, empty/error state):

1. **Research first** — invoke `refero-design`, gather 3–5 real references and lock
   tokens (type scale, colour ramp, spacing, radius, motion) before writing markup.
2. **Then build** — `react-bits` when a ready-made animated component is the right
   answer, `gsap` for bespoke motion and timelines, `lenis` for scroll feel on
   long marketing surfaces (never on dashboards or nested scrollers).
3. **Restraint** — one signature effect per view, no animation on static content,
   every animation reduced-motion safe. Motion must answer a question, not decorate.
4. **Self-review** — run the chosen skill's checklist (contrast, focus, reduced
   motion, no layout shift, no leaked ScrollTriggers/listeners) before reporting done.

Do not skip step 1 because the change "looks small"; small surfaces are where
generic AI defaults show most. Skip it only for pure logic work or when the
project's existing design system already dictates the answer.

## AI Tool Integrations

This project is connected to:
- Freebuff (primary)
- Claude (via .claude/)
- OpenCode (via .opencode/)

## Plugins

Claude plugins available (user-level): superpowers, skill-creator, claude-md-management, hookify, notion
RTK hook: enabled for Bash commands
