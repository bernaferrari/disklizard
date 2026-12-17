export const commands = [
  "overview",
  "largest",
  "artifacts",
  "cleanup-plan",
  "explain",
  "snapshot",
  "diff",
  "open-review",
] as const
export function isAgentCommand(name: string) {
  return [...commands, "capabilities", "mcp", "docs"].includes(name)
}
