import { describe, expect, it } from "bun:test"
import { captureBaseline, compareBaselines } from "./scan-baseline"
import type { DiskScanNode } from "./types"

const GB = 1024 ** 3
function dir(path: string, children: DiskScanNode[], own = 0): DiskScanNode {
  return {
    name: path.split("/").pop() || "/",
    path,
    size: own + children.reduce((sum, child) => sum + child.size, 0),
    isDir: true,
    ext: "",
    children,
  }
}
function file(path: string, size: number): DiskScanNode {
  return {
    name: path.split("/").pop()!,
    path,
    size,
    isDir: false,
    ext: "",
    children: [],
  }
}

describe("scan baseline", () => {
  const before = dir("/", [
    dir("/Users", [
      dir("/Users/a", [
        dir("/Users/a/app", [file("/Users/a/app/src.bin", 2 * GB)]),
        file("/Users/a/old.iso", 6 * GB),
      ]),
    ]),
    file("/big.bin", 40 * GB),
  ])
  const after = dir("/", [
    dir("/Users", [
      dir("/Users/a", [
        dir("/Users/a/app", [
          file("/Users/a/app/src.bin", 2 * GB),
          dir("/Users/a/app/node_modules", [
            file("/Users/a/app/node_modules/x", 3 * GB),
          ]),
        ]),
      ]),
    ]),
    file("/big.bin", 40 * GB),
  ])

  it("reports additions and removals directly under a Windows volume root", () => {
    const root = "C:\\"
    const oldFile = file(root + "old.bin", GB)
    const newFile = file(root + "new.bin", GB)
    const { changes } = compareBaselines(
      captureBaseline(dir(root, [oldFile])),
      captureBaseline(dir(root, [newFile]))
    )
    expect(changes).toContainEqual(
      expect.objectContaining({ path: oldFile.path, kind: "removed" })
    )
    expect(changes).toContainEqual(
      expect.objectContaining({ path: newFile.path, kind: "added" })
    )
  })

  it("reports the deepest explaining change, not every ancestor", () => {
    const result = compareBaselines(
      captureBaseline(before, 1),
      captureBaseline(after, 2)
    )
    const paths = result.changes.map(
      (change) => `${change.kind} ${change.path}`
    )
    expect(paths).toContain("added /Users/a/app/node_modules")
    expect(paths).toContain("removed /Users/a/old.iso")
    expect(paths).not.toContain("grew /Users/a/app")
    expect(result.netBytes).toBe(-3 * GB)
    expect(result.previousAt).toBe(1)
  })

  it("stays quiet when nothing meaningful changed", () => {
    expect(
      compareBaselines(captureBaseline(before, 1), captureBaseline(before, 2))
        .changes
    ).toEqual([])
  })
})

it("does not report budget-omitted files as removed", () => {
  const before = dir("/root", [file("/root/a", GB), file("/root/b", GB)])
  const after = dir("/root", [file("/root/c", 2 * GB), ...before.children])
  const result = compareBaselines(
    captureBaseline(before, 1, { maxEntries: 3 }),
    captureBaseline(after, 2, { maxEntries: 3 })
  )
  expect(result.changes.some((change) => change.kind === "removed")).toBe(false)
})

it("keeps fingerprints with long paths within the desktop persistence budget", () => {
  const parent = "/" + "界".repeat(150)
  const children = Array.from({ length: 2000 }, (_, index) =>
    dir(parent + "/" + index, [file(parent + "/" + index + "/payload", GB)])
  )
  const baseline = captureBaseline(dir(parent, children))
  expect(Object.keys(baseline.entries).length).toBeGreaterThan(1)
  expect(
    new TextEncoder().encode(JSON.stringify(baseline)).length
  ).toBeLessThanOrEqual(1024 * 1024)
})
