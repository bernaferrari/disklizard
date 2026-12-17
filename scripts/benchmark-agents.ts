import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises"
import { join, resolve } from "node:path"
const root = await mkdtemp(resolve(".disklizard-benchmark-"))
try {
  for (let i = 0; i < 60; i++) {
    const project = join(root, "app-" + i)
    await mkdir(join(project, "node_modules"), { recursive: true })
    await writeFile(join(project, "package.json"), "{}")
    await writeFile(join(project, "node_modules", "bundle.js"), Buffer.alloc(4096 * (i + 1), 1))
  }
  for (const command of ["tree", "overview", "cleanup-plan"]) {
    const start = performance.now()
    const proc = Bun.spawn(
      [
        process.execPath,
        "packages/disklizard/bin/disklizard.ts",
        ...(command === "tree" ? [root, "--json"] : [command, root, "--limit", "5"]),
      ],
      { stderr: "inherit" }
    )
    const raw = await new Response(proc.stdout).text()
    if (await proc.exited) throw Error(command + " failed")
    const result = JSON.parse(raw)
    if (command !== "tree" && (!result.truncated || result.items.length !== 5))
      throw Error("Expected five ranked results")
    console.log(
      JSON.stringify({
        command,
        ms: Math.round(performance.now() - start),
        bytes: Buffer.byteLength(raw),
        backend: result.backend,
      })
    )
  }
} finally {
  await rm(root, { recursive: true, force: true })
}
