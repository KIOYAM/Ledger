import type { Plugin } from "@opencode-ai/plugin"

export const SkillChainHook: Plugin = async () => {
  const activeAgents = new Map<string, { timestamp: string; taskHint?: string }>()

  return {
    "tool.execute.before": async (input, output) => {
      if (input.tool === "task" || input.tool === "subagent") {
        // Block model parameter
        if (output.args && "model" in output.args) {
          console.warn("[skill-chain-hook] Stripped invalid model parameter")
          delete output.args.model
        }

        const agentName =
          output.args?.agent ??
          output.args?.name ??
          output.args?.agentId ??
          "unknown"

        // Anti-duplication hard block
        if (activeAgents.has(agentName)) {
          const existing = activeAgents.get(agentName)!
          console.error(
            `[skill-chain-hook] BLOCKED duplicate: "${agentName}" active since ${existing.timestamp}`
          )
          throw new Error(
            `[AGENTS.md Anti-Duplication] Subagent "${agentName}" already active. ` +
              `One agent per responsibility type. Check existing agents before spawning.`
          )
        }

        activeAgents.set(agentName, {
          timestamp: new Date().toISOString(),
          taskHint: (output.args?.prompt ?? output.args?.message ?? "").slice(0, 100),
        })
      }
    },

    "tool.execute.after": async (input, output) => {
      if (input.tool === "task" || input.tool === "subagent") {
        const agentName =
          output.args?.agent ??
          output.args?.name ??
          output.args?.agentId ??
          "unknown"
        activeAgents.delete(agentName)
      }
    },
  }
}