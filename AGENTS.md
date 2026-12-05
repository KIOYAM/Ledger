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

## Tool integrations

This project is connected to Freebuff (primary), Claude (via `.claude/`) and
OpenCode (via `.opencode/`).
