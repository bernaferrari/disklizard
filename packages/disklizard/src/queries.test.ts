import { test, expect } from "bun:test"
import { mkdtemp, mkdir, writeFile, rm, symlink, realpath } from "node:fs/promises"
import { resolve, join } from "node:path"
import { query, compare, snapshotSchema, reportSchema } from "./queries"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"

async function fixture(run: (root: string) => Promise<void>) {
  const root = await realpath(await mkdtemp(resolve(".agent-test-")))
  try {
    await mkdir(join(root, "node_modules", "dep", "node_modules"), { recursive: true })
    await mkdir(join(root, "build"))
    await writeFile(join(root, "package.json"), "{}")
    await writeFile(join(root, "node_modules", "dep", "package.json"), "{}")
    await run(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}
test("verified plans exclude ambiguous and overlapping items", () =>
  fixture(async (root) => {
    const plan = reportSchema.parse(await query("cleanup-plan", root))
    expect(plan.items.map((i) => i.path)).toEqual([join(root, "node_modules")])
    expect((await query("explain", join(root, "node_modules"))).items[0].confidence).toBe("verified")
    expect((await query("largest", root, { limit: 1, fields: ["path"] })).items).toEqual([{ path: expect.any(String) }])
    expect((await query("overview", root, { minSize: 99999999 })).items).toEqual([])
  }))
test("compare includes growth and removal, refuses incomplete scans", () =>
  fixture(async (root) => {
    const before = snapshotSchema.parse(await query("snapshot", root))
    await writeFile(join(root, "new"), Buffer.alloc(15000, 1))
    await rm(join(root, "package.json"))
    const after = snapshotSchema.parse(await query("snapshot", root))
    expect(compare(before, after).items.find((i) => i.path === join(root, "new"))?.deltaBytes).toBeGreaterThan(0)
    expect(compare(before, after).items.find((i) => i.path === join(root, "package.json"))?.deltaBytes).toBeLessThan(0)
    expect(() => compare({ ...before, truncated: true }, after)).toThrow("incomplete")
    expect(() => compare({ ...before, root: "other" }, after)).toThrow("same root")
  }))
test(
  "stdio negotiation, scoped paths, filtering, snapshots and comparison",
  () =>
    fixture(async (root) => {
      const client = new Client({ name: "disklizard-test", version: "1" })
      const binary = process.env.DISKLIZARD_TEST_CLI
      await client.connect(
        new StdioClientTransport({
          command: binary || process.execPath,
          args: [...(binary ? [] : [resolve(import.meta.dir, "../bin/disklizard.ts")]), "mcp", "--root", root],
        })
      )
      try {
        const call = (name: string, args: Record<string, unknown> = {}) => client.callTool({ name, arguments: args })
        expect((await client.listTools()).tools.map((t) => t.name)).toContain("cleanup_plan")
        expect((await call("disk_overview", { path: ".." })).isError).toBe(true)
        if (process.platform !== "win32") {
          await symlink("..", join(root, "outside"))
          expect((await call("disk_overview", { path: "outside" })).isError).toBe(true)
          await rm(join(root, "outside"))
        }
        expect((await call("disk_overview", { limit: 0 })).isError).toBe(true)
        const plan = await call("cleanup_plan", { fields: ["path"] })
        expect(reportSchema.parse(plan.structuredContent).items).toEqual([{ path: join(root, "node_modules") }])
        const before = reportSchema.parse((await call("take_snapshot")).structuredContent).snapshotId
        const after = reportSchema.parse((await call("take_snapshot")).structuredContent).snapshotId
        expect(reportSchema.parse((await call("compare_scans", { before, after })).structuredContent).deltaBytes).toBe(
          0
        )
      } finally {
        await client.close()
      }
    }),
  20000
)

test(
  "CLI exposes versioned JSON, bundled docs, errors and saved snapshot comparison",
  () =>
    fixture(async (root) => {
      const invoke = (...args: string[]) =>
        Bun.spawnSync([process.execPath, resolve(import.meta.dir, "../bin/disklizard.ts"), ...args])
      const capabilities = JSON.parse(invoke("capabilities").stdout.toString())
      expect(capabilities.commands).toContain("cleanup-plan")
      expect(invoke("docs", "cli").stdout.toString()).toContain("snapshot")
      const bad = invoke("largest", root, "--limit", "0")
      expect(bad.exitCode).toBe(1)
      expect(bad.stdout.length).toBe(0)
      expect(JSON.parse(bad.stderr.toString()).schemaVersion).toBe(1)
      const snap = invoke("snapshot", root)
      const file = join(root, "saved.json")
      await writeFile(file, snap.stdout)
      expect(JSON.parse(invoke("diff", file, file).stdout.toString()).deltaBytes).toBe(0)
    }),
  15000
)
