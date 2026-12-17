import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { realpath, stat } from "node:fs/promises"
import { resolve } from "node:path"
import { z } from "zod"
import { compare, filters, query, reportSchema, snapshotSchema, type Snapshot, type Report } from "./queries"
import { requestReview } from "./review"

const tools = {
  disk_overview: ["overview", "Summarize total usage, coverage and largest direct children."],
  largest_items: ["largest", "Rank direct children by bytes. Narrow path to drill down."],
  find_artifacts: ["artifacts", "Find developer artifacts including ambiguous matches. Rows may overlap."],
  cleanup_plan: [
    "cleanup-plan",
    "Propose non-overlapping verified artifacts for review. Bytes are not guaranteed savings.",
  ],
  explain_item: ["explain", "Inspect a path and its recognition and recovery evidence."],
  open_review: ["open-review", "Ask DiskLizard Desktop to rescan and present verified candidates for human review."],
  take_snapshot: ["snapshot", "Remember direct child sizes for this session. Keeps the latest eight snapshots."],
} as const
function output(report: Report) {
  return { content: [{ type: "text" as const, text: JSON.stringify(report) }], structuredContent: report }
}
export async function serve(path: string) {
  const root = await realpath(path)
  if (!(await stat(root)).isDirectory()) throw Error("Expected a directory root")
  const server = new McpServer({ name: "disklizard", version: "1.0.0" })
  const snapshots = new Map<string, Snapshot>()
  const location = z.strictObject({
    path: z.string().default(".").describe("Relative to configured root, or absolute inside it"),
  })
  for (const [name, [command, description]] of Object.entries(tools)) {
    if (command === "open-review" && !process.env.DISKLIZARD_DESKTOP) continue
    const schema =
      command === "snapshot"
        ? location
        : location.extend(command === "open-review" ? filters.omit({ fields: true }).shape : filters.shape)
    server.registerTool(
      name,
      {
        description,
        inputSchema: schema,
        outputSchema: reportSchema,
        annotations: { readOnlyHint: command !== "open-review", destructiveHint: false, openWorldHint: false },
      },
      async ({ path, ...options }) => {
        const report = await query(command, resolve(root, path), options, root)
        if (command === "snapshot") {
          const snapshotId = crypto.randomUUID()
          snapshots.set(snapshotId, snapshotSchema.parse(report))
          if (snapshots.size > 8) snapshots.delete(snapshots.keys().next().value!)
          return output({ ...report, snapshotId, items: [] })
        }
        return output(command === "open-review" ? await requestReview(report) : report)
      }
    )
  }
  server.registerTool(
    "compare_scans",
    {
      description: "Compare two take_snapshot IDs from this session.",
      outputSchema: reportSchema,
      inputSchema: filters.extend({ before: z.string(), after: z.string() }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ before, after, ...options }) => {
      const a = snapshots.get(before),
        b = snapshots.get(after)
      if (!a || !b) throw Error("Unknown or expired snapshot")
      return output(compare(a, b, options))
    }
  )
  await server.connect(new StdioServerTransport())
}
