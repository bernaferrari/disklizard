import { realpath, readdir } from "node:fs/promises"
import { basename, dirname, isAbsolute, relative, sep } from "node:path"
import { homedir } from "node:os"
import { z } from "zod"
import { scanPathWithBackend } from "./backend"
import { maintenanceCommandsForPaths } from "./cleanup-insights"
import {
  classifyDeveloperArtifact,
  developerProjectMarkers,
  DEVELOPER_ARTIFACT_EVIDENCE_NAMES,
} from "./developer-artifacts"
import { deletionBlockReason, type DiskPlatform } from "./safety"
import type { DeveloperArtifact, DiskNode } from "./types"

import { commands } from "./agent-contract"
export { commands }
export const fields = [
  "path",
  "bytes",
  "isDir",
  "modifiedAt",
  "kind",
  "ecosystem",
  "confidence",
  "cleanup",
  "evidence",
  "restore",
  "blocked",
  "deltaBytes",
  "previousBytes",
] as const
export const filters = z.strictObject({
  limit: z.int().min(1).max(200).default(12),
  minSize: z.int().nonnegative().default(0),
  fields: z.array(z.enum(fields)).min(1).optional(),
})
export type Filters = z.input<typeof filters>
const bytes = z.int().nonnegative()
const row = z
  .strictObject({
    path: z.string(),
    bytes,
    isDir: z.boolean(),
    modifiedAt: z.number(),
    kind: z.string(),
    ecosystem: z.string(),
    confidence: z.enum(["verified", "likely", "ambiguous"]),
    cleanup: z.enum(["eligible", "review"]),
    evidence: z.array(z.string()),
    restore: z.string(),
    blocked: z.string(),
    deltaBytes: z.int(),
    previousBytes: bytes,
  })
  .partial()
type Row = z.infer<typeof row>
const metadata = z.strictObject({
  schemaVersion: z.literal(1),
  root: z.string(),
  timestamp: z.string(),
  accounting: z.enum(["physical", "logical"]),
  backend: z.string(),
  totalBytes: bytes,
  coverage: z.enum(["complete", "partial"]),
  unreadableCount: bytes,
  sharedStorageEvidence: z.enum(["complete", "partial", "unavailable"]),
  truncated: z.boolean(),
})
export const snapshotSchema = metadata.extend({
  command: z.literal("snapshot"),
  items: z.array(row.required({ path: true, bytes: true })).max(10000),
})
export type Snapshot = z.infer<typeof snapshotSchema>
const suggestedCommandSchema = z.strictObject({
  id: z.string(),
  commandLine: z.string(),
  sourcePath: z.string(),
  bytes,
  tool: z.string(),
  impact: z.enum(["prune-cache", "uninstall-version", "compact-database"]),
  target: z.string().optional(),
})
export const reportSchema = metadata.extend({
  command: z.enum(commands),
  items: z.array(row),
  suggestedCommands: z.array(suggestedCommandSchema).optional(),
  requiresReview: z.boolean().optional(),
  inventoryTruncated: z.boolean().optional(),
  skippedLinks: bytes.optional(),
  skippedDirectories: bytes.optional(),
  deltaBytes: z.int().optional(),
  previousTimestamp: z.string().optional(),
  reviewRequested: z.boolean().optional(),
  snapshotId: z.string().optional(),
})
export type Report = z.infer<typeof reportSchema>

export function within(root: string, path: string) {
  const rel = relative(root, path)
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep)
}
function entry(node: DiskNode | DeveloperArtifact): Row {
  return { path: node.path, bytes: node.size, isDir: node.isDir, modifiedAt: node.modifiedAt }
}
function describe(path: string, item: ReturnType<typeof classifyDeveloperArtifact>): Row {
  const blocked = deletionBlockReason(path, process.platform as DiskPlatform, { homePath: homedir() })
  if (!item) return { blocked }
  const { kind, ecosystem, confidence, cleanup, evidence } = item
  const restore =
    cleanup === "review" || blocked
      ? "Verify contents and recovery manually."
      : kind === "dependencies"
        ? "Reinstall dependencies with the project's package manager and lockfile."
        : kind === "build-output"
          ? "Rebuild with the project's build tool."
          : "Check the owning tool's cache regeneration instructions."
  return { kind, ecosystem, confidence, cleanup, evidence, restore, blocked }
}
function select(report: Report, input: Filters, diff = false): Report {
  const { limit, minSize, fields } = filters.parse(input)
  const score = (item: Row) => (diff ? Math.abs(item.deltaBytes!) : item.bytes!)
  const rows = report.items
    .filter((item) => score(item) >= minSize)
    .sort((a, b) => score(b) - score(a) || a.path!.localeCompare(b.path!))
  return {
    ...report,
    truncated: report.truncated || rows.length > limit,
    items: rows
      .slice(0, limit)
      .map((item) =>
        fields ? Object.fromEntries(fields.map((key) => [key, item[key]]).filter(([, v]) => v !== undefined)) : item
      ),
  }
}

export async function query(
  command: Exclude<(typeof commands)[number], "diff">,
  path: string,
  input: Filters = {},
  scope?: string
): Promise<Report> {
  if (scope && !within(scope, path)) throw Error("Outside configured root")
  const target = await realpath(path)
  if (scope && !within(scope, target)) throw Error("Outside configured root")
  const inventory = ["artifacts", "cleanup-plan", "open-review"].includes(command)
  const plan = command === "cleanup-plan" || command === "open-review"
  const result = await scanPathWithBackend(target, {
    maxDepth: 0,
    maxChildren: 10000,
    developerArtifactInventory: inventory,
    useWorker: false,
  })
  const { root, backend, accounting, evidence } = result
  const index = root.developerArtifactInventory
  if (inventory && !index) throw Error("Artifact inventory unavailable for this path")
  const unreadableCount = Math.max(root.scanIssues?.unreadableCount ?? 0, index?.status.unreadableCount ?? 0)
  const report: Report = {
    schemaVersion: 1,
    command,
    root: target,
    timestamp: new Date().toISOString(),
    backend,
    accounting,
    totalBytes: root.size,
    sharedStorageEvidence: evidence,
    unreadableCount,
    coverage: unreadableCount || index?.status.state === "partial" ? "partial" : "complete",
    truncated: root.children.some((n) => n.isOther),
    items: root.children.filter((n) => !n.isOther).map(entry),
  }
  if (command === "snapshot") return snapshotSchema.parse(report)
  if (command === "explain") {
    const parent = dirname(target)
    const markers =
      scope && !within(scope, parent) ? [] : developerProjectMarkers(await readdir(parent).catch(() => []))
    const signatures = root.isDir
      ? (await readdir(target)).map((s) => s.toLowerCase()).filter((s) => DEVELOPER_ARTIFACT_EVIDENCE_NAMES.has(s))
      : []
    report.items = [
      {
        ...entry(root),
        ...describe(
          target,
          root.isDir ? classifyDeveloperArtifact(basename(target), basename(parent), signatures, markers) : undefined
        ),
      },
    ]
    report.truncated = false
  }
  if (index) {
    report.items = []
    report.requiresReview = true
    report.inventoryTruncated = report.truncated = index.status.truncated
    report.skippedLinks = index.status.skippedSymlinkCount
    report.skippedDirectories = index.status.skippedDirectoryCount ?? 0
    const selected = new Set<string>()
    for (const item of [...index.items].sort((a, b) => a.path.length - b.path.length)) {
      const info = describe(item.path, item)
      if (plan) {
        if (info.blocked || item.cleanup !== "eligible" || item.confidence !== "verified" || item.path === target)
          continue
        let parent = dirname(item.path)
        while (!selected.has(parent) && parent !== dirname(parent)) parent = dirname(parent)
        if (selected.has(parent)) continue
        selected.add(item.path)
      }
      report.items.push({ ...entry(item), ...info })
    }
    const suggested = maintenanceCommandsForPaths(index.items)
    if (suggested.length > 0) {
      report.suggestedCommands = suggested.map(({ id, commandLine, sourcePath, bytes: cmdBytes, tool, impact, target }) => ({
        id,
        commandLine,
        sourcePath,
        bytes: cmdBytes,
        tool,
        impact,
        ...(target ? { target } : {}),
      }))
    }
  }
  return select(report, input)
}

export function compare(before: Snapshot, after: Snapshot, input: Filters = {}): Report {
  if (before.root !== after.root || before.accounting !== after.accounting)
    throw Error("Snapshots need the same root and accounting")
  if ([before, after].some((s) => s.truncated || s.coverage !== "complete"))
    throw Error("Cannot compare incomplete snapshots")
  const old = new Map(before.items.map((i) => [i.path, i.bytes]))
  const current = new Map(after.items.map((i) => [i.path, i.bytes]))
  const items: Row[] = []
  for (const path of new Set([...old.keys(), ...current.keys()])) {
    const previousBytes = old.get(path) ?? 0,
      bytes = current.get(path) ?? 0
    if (bytes !== previousBytes) items.push({ path, bytes, previousBytes, deltaBytes: bytes - previousBytes })
  }
  return select(
    {
      ...after,
      command: "diff",
      previousTimestamp: before.timestamp,
      deltaBytes: after.totalBytes - before.totalBytes,
      items,
    },
    input,
    true
  )
}
