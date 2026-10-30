import { expect, test } from "bun:test"
import { mkdtemp, mkdir, writeFile, utimes, stat, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { scanPathSync } from "./scan"

test("depth-limited folders remain expandable and include directory changes", async () => {
  const root = await mkdtemp(join(tmpdir(), "disklizard-age-"))
  try {
    const folder = join(root, "folder")
    await mkdir(folder)
    const file = join(folder, "old.txt")
    await writeFile(file, "old contents")
    await utimes(file, new Date(2020, 0, 1), new Date(2020, 0, 1))
    const modified = (await stat(folder)).mtimeMs
    for (const maxDepth of [0, 8]) {
      const tree = await scanPathSync(root, { maxDepth })
      const child = tree.children.find((node) => node.name === "folder")!
      expect(child.modifiedAt).toBeGreaterThanOrEqual(modified)
      if (maxDepth === 0) expect(child.isCollapsed).toBe(true)
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
