# Project: ledger

## Skills

- **graphify** (`.claude/skills/graphify/SKILL.md`) - any input to knowledge graph. Trigger: `/graphify`
- **find-skills** (`.claude/skills/find-skills/SKILL.md`) - discover and install agent skills
- **h3-prompt-writing** (`.claude/skills/h3-prompt-writing/SKILL.md`) - MiniMax H3 video generation prompts

When the user types `/graphify`, invoke the Skill tool with `skill: "graphify"` before doing anything else.
When the user asks to find a skill, use find-skills.

## AI Tool Integrations

This project is connected to:
- Freebuff (primary)
- Claude (via .claude/)
- OpenCode (via .opencode/)

## Plugins

Claude plugins available (user-level): superpowers, skill-creator, claude-md-management, hookify, notion
RTK hook: enabled for Bash commands
