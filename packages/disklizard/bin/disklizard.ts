#!/usr/bin/env bun
/**
 * DiskLizard TUI entry — shared core with Desktop.
 *
 *   bun packages/disklizard/bin/disklizard.ts
 *   bun packages/disklizard/bin/disklizard.ts ~/Downloads
 *   bun packages/disklizard/bin/disklizard.ts C:\
 */

import { isAgentCommand } from "../src/agent-contract"
import { runDiskLizardCli } from "../src/cli"

try {
  await runDiskLizardCli(process.argv.slice(2))
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  const code = (error as NodeJS.ErrnoException)?.code ?? "QUERY_FAILED"
  console.error(
    process.argv.includes("--json") || isAgentCommand(process.argv[2])
      ? JSON.stringify({ schemaVersion: 1, error: { code, message } })
      : "disklizard: " + message
  )
  process.exitCode = 1
}
