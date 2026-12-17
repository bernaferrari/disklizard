/// <reference path="./markdown.d.ts" />
import agents from "../../../docs/agents.md" with { type: "text" }
import cli from "../../../docs/cli.md" with { type: "text" }
import mcp from "../../../docs/mcp.md" with { type: "text" }
import { parseArgs } from "node:util"
import { readFile } from "node:fs/promises"
import { z } from "zod"
import { commands, compare, fields, filters, query, snapshotSchema } from "./queries"
import { requestReview } from "./review"

export async function agentCli(args: string[], write: (s: string) => void) {
  const [name, ...rest] = args
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      json: { type: "boolean" },
      limit: { type: "string" },
      "min-size": { type: "string" },
      fields: { type: "string" },
      root: { type: "string" },
    },
  })
  if (name === "docs") {
    if (positionals.length > 1 || Object.keys(values).length) throw Error("Usage: disklizard docs [agents|cli|mcp]")
    return write({ agents, cli, mcp }[z.enum(["agents", "cli", "mcp"]).parse(positionals[0] ?? "agents")])
  }
  if (name === "mcp") {
    if (!values.root || positionals.length || Object.keys(values).length !== 1)
      throw Error("Usage: disklizard mcp --root DIRECTORY")
    return (await import("./mcp")).serve(values.root)
  }
  if (values.root !== undefined) throw Error("--root is only for mcp")
  const print = (data: unknown) => write(JSON.stringify(data))
  if (name === "capabilities") {
    if (positionals.length || Object.keys(values).some((k) => k !== "json"))
      throw Error("Usage: disklizard capabilities")
    return print({
      schemaVersion: 1,
      commands,
      fields,
      defaultLimit: 12,
      maxLimit: 200,
      readOnly: true,
      mcp: true,
      desktopConfigured: !!process.env.DISKLIZARD_DESKTOP,
    })
  }
  const command = z.enum(commands).parse(name)
  if (positionals.length !== (command === "diff" ? 2 : 1))
    throw Error(command === "diff" ? "Expected two snapshot files" : "Expected one explicit scan path")
  if (command === "snapshot" && Object.keys(values).some((k) => k !== "json"))
    throw Error("Snapshots cannot be filtered")
  if (command === "open-review" && values.fields !== undefined) throw Error("Review requires full rows")
  const options = filters.parse({
    limit: values.limit === undefined ? undefined : Number(values.limit),
    minSize: values["min-size"] === undefined ? undefined : Number(values["min-size"]),
    fields: values.fields?.split(","),
  })
  if (command === "diff") {
    const [before, after] = await Promise.all(
      positionals.map(async (file) => snapshotSchema.parse(JSON.parse(await readFile(file, "utf8"))))
    )
    return print(compare(before, after, options))
  }
  const report = await query(command, positionals[0], options)
  print(command === "open-review" ? await requestReview(report) : report)
}
