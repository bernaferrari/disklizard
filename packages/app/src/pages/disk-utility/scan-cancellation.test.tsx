import { expect, test } from "bun:test"
import { act, type MouseEvent as ReactMouseEvent } from "react"
import { createRoot } from "react-dom/client"
import { toast } from "sonner"
import { MotionConfig } from "framer-motion"
import DiskUtilityPage from "./index"
import { createDiskLizardMenu, DiskLizardRuntime } from "./runtime"
import { diskUtilityFixture } from "../../fixture"
import type { DiskScanNode } from "./types"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

test("two Escape presses cancel a foreground rescan and ignore its late result", async () => {
  const tree: DiskScanNode = {
    name: "work",
    path: "/work",
    size: 0,
    isDir: true,
    ext: "",
    children: [],
  }
  const pending = Promise.withResolvers<DiskScanNode>()
  const cancelled: (string | undefined)[] = []
  let scans = 0
  const menu = createDiskLizardMenu()
  const host = document.createElement("div")
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => {
      root.render(
        <MotionConfig skipAnimations>
          <DiskLizardRuntime
            platform={{
              platform: "desktop",
              os: "macos",
              menu,
              diskUtility: {
                ...diskUtilityFixture,
                chooseFolder: async () => "/work",
                scanPath: async () => (++scans === 1 ? tree : pending.promise),
                cancelScan: async (id) => {
                  cancelled.push(id)
                },
              },
            }}
          >
            <DiskUtilityPage />
          </DiskLizardRuntime>
        </MotionConfig>
      )
    })
    await act(async () => {
      await menu.run("disk.chooseFolder")
    })
    expect(host.textContent).toContain("Clean up")
    await act(async () => {
      void menu.run("disk.rescan")
    })
    expect(scans).toBe(2)
    const escape = (repeat = false) =>
      document.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
          repeat,
        })
      )
    await act(async () => {
      escape()
      escape(true)
    })
    expect(cancelled).toEqual([])
    await act(async () => {
      escape()
    })
    expect(cancelled).toHaveLength(1)
    expect(cancelled[0]).toStartWith("folder-")
    await act(async () => {
      pending.resolve(tree)
      await pending.promise
    })
    expect(host.textContent).not.toContain("Clean up")
  } finally {
    pending.resolve(tree)
    await act(async () => root.unmount())
    host.remove()
  }
})

test("a stale cancel toast action cannot cancel a rescan that reuses the request id", async () => {
  const tree: DiskScanNode = {
    name: "work",
    path: "/work",
    size: 0,
    isDir: true,
    ext: "",
    children: [],
  }
  const second = Promise.withResolvers<DiskScanNode>()
  const third = Promise.withResolvers<DiskScanNode>()
  const scanIDs: (string | undefined)[] = []
  const cancelled: (string | undefined)[] = []
  const menu = createDiskLizardMenu()
  const host = document.createElement("div")
  document.body.append(host)
  const root = createRoot(host)
  const initialToastCount = toast.getHistory().length
  try {
    await act(async () => {
      root.render(
        <MotionConfig skipAnimations>
          <DiskLizardRuntime
            platform={{
              platform: "desktop",
              os: "macos",
              menu,
              diskUtility: {
                ...diskUtilityFixture,
                chooseFolder: async () => "/work",
                scanPath: async (_path, _options, id) => {
                  scanIDs.push(id)
                  if (scanIDs.length === 2) return second.promise
                  if (scanIDs.length === 3) return third.promise
                  return tree
                },
                cancelScan: async (id) => {
                  cancelled.push(id)
                },
              },
            }}
          >
            <DiskUtilityPage />
          </DiskLizardRuntime>
        </MotionConfig>
      )
    })
    await act(async () => {
      await menu.run("disk.chooseFolder")
    })
    expect(host.textContent).toContain("Clean up")
    await act(async () => {
      void menu.run("disk.rescan")
    })
    expect(scanIDs).toHaveLength(2)
    const escape = () =>
      document.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        })
      )
    await act(async () => {
      escape()
    })
    expect(cancelled).toEqual([])
    const entry = toast
      .getHistory()
      .slice(initialToastCount)
      .findLast((item) => "action" in item && item.action)
    if (!entry || !("action" in entry)) throw new Error("cancel toast missing")
    const action = entry.action
    if (!action || typeof action !== "object" || !("onClick" in action))
      throw new Error("cancel toast action missing")
    const staleConfirm = action.onClick
    // The armed scan finishes and a rescan reuses its IPC id underneath the
    // still-open toast.
    await act(async () => {
      second.resolve(tree)
      await second.promise
    })
    expect(host.textContent).toContain("Clean up")
    await act(async () => {
      void menu.run("disk.rescan")
    })
    expect(scanIDs).toHaveLength(3)
    expect(new Set(scanIDs).size).toBe(1)
    // The toast captured the finished request, so its action is inert now.
    await act(async () => {
      staleConfirm({} as ReactMouseEvent<HTMLButtonElement>)
    })
    expect(cancelled).toEqual([])
    // The first Escape rearms for the live request instead of confirming the
    // stale one; only the second press cancels.
    await act(async () => {
      escape()
    })
    expect(cancelled).toEqual([])
    await act(async () => {
      escape()
    })
    expect(cancelled).toEqual([scanIDs[2]])
    await act(async () => {
      third.resolve(tree)
      await third.promise
    })
    expect(host.textContent).not.toContain("Clean up")
  } finally {
    third.resolve(tree)
    second.resolve(tree)
    for (const item of toast.getHistory().slice(initialToastCount))
      toast.dismiss(item.id)
    await act(async () => root.unmount())
    host.remove()
  }
})
