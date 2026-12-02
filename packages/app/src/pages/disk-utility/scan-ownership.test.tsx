import { expect, test } from "bun:test"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { DiskLizardRuntime } from "./runtime"
import { diskUtilityFixture } from "../../fixture"
import { useDiskUtilityWorkspace } from "./use-disk-utility-workspace"
import { baselineStorageKey, captureBaseline } from "./scan-baseline"
import type { DiskScanNode } from "./types"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

test("leaving and reopening a map retires every effect of an abandoned folder expansion", async () => {
  const cache: DiskScanNode = {
    name: "cache",
    path: "/work/cache",
    size: 10,
    isDir: true,
    isCollapsed: true,
    ext: "",
    children: [],
  }
  const tree: DiskScanNode = {
    name: "work",
    path: "/work",
    size: 10,
    isDir: true,
    ext: "",
    children: [cache],
  }
  const expanded = {
    ...cache,
    isCollapsed: false,
    children: [
      {
        name: "file",
        path: "/work/cache/file",
        size: 10,
        isDir: false,
        ext: "",
        children: [],
      },
    ],
  }
  const pending = Promise.withResolvers<DiskScanNode>()
  const cancelled: (string | undefined)[] = []
  let scans = 0
  let current!: ReturnType<typeof useDiskUtilityWorkspace>
  function Workspace() {
    current = useDiskUtilityWorkspace()
    return null
  }
  const host = document.createElement("div")
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () =>
      root.render(
        <DiskLizardRuntime
          platform={{
            platform: "desktop",
            os: "macos",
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
          <Workspace />
        </DiskLizardRuntime>
      )
    )
    await act(async () => {
      await current.overview.chooseAndScan()
    })
    expect(current.view).toBe("scan")
    await act(async () => {
      current.indexPanel.drill(cache)
    })
    expect(scans).toBe(2)
    await act(async () => current.header.backToDrives())
    await act(async () =>
      current.overview.openVolumeScan(current.overview.volumeJobs[0]!)
    )
    await act(async () => {
      pending.resolve(expanded)
      await pending.promise
    })
    expect(current.landscape.viewNode?.path).toBe("/work")
    expect(current.header.browseHistory.history().current).toBe("/work")
    expect(current.overview.volumeJobs[0]?.tree?.children[0]?.children).toEqual(
      []
    )
    expect(cancelled.some((id) => id?.startsWith("expand-"))).toBe(true)
  } finally {
    pending.resolve(expanded)
    await act(async () => root.unmount())
    host.remove()
  }
})

test("a rescan advances the comparison and applies capacity arriving after the map", async () => {
  const unit = 1024 ** 3
  const tree: DiskScanNode = {
    path: "/work",
    name: "work",
    isDir: true,
    size: 2 * unit,
    ext: "",
    children: [
      {
        path: "/work/data",
        name: "data",
        isDir: false,
        size: 2 * unit,
        ext: "",
        children: [],
      },
    ],
  }
  const drive = {
    path: "/work",
    name: "work",
    label: "work",
    total: 8 * unit,
    used: 3 * unit,
    free: 5 * unit,
    type: "local" as const,
  }
  const refreshed = Promise.withResolvers<(typeof drive)[]>()
  const first = {
    ...tree,
    size: unit,
    children: [{ ...tree.children[0], size: unit }],
  }
  let diskValue = JSON.stringify(captureBaseline(first, 1))
  let saved = Promise.withResolvers<void>()
  const storage = {
    getItem: () => diskValue,
    setItem: (_key: string, value: string) => {
      diskValue = value
      saved.resolve()
    },
    removeItem: () => {},
  }
  let listings = 0
  let current!: ReturnType<typeof useDiskUtilityWorkspace>
  function Workspace() {
    current = useDiskUtilityWorkspace()
    return null
  }
  const root = createRoot(document.createElement("div"))
  try {
    await act(async () =>
      root.render(
        <DiskLizardRuntime
          platform={{
            platform: "desktop",
            os: "macos",
            storage: (name) =>
              name === "disklizard-baselines.dat"
                ? storage
                : { ...storage, getItem: () => null },
            diskUtility: {
              ...diskUtilityFixture,
              getDrives: async () =>
                ++listings === 1 ? [drive] : refreshed.promise,
              chooseFolder: async () => tree.path,
              scanPath: async () => structuredClone(tree),
            },
          }}
        >
          <Workspace />
        </DiskLizardRuntime>
      )
    )
    await act(async () => current.overview.chooseAndScan())
    await act(async () => saved.promise)
    expect(current.header.sinceLastScan?.previousAt).toBe(1)
    expect(current.header.sinceLastScan?.changes[0]?.path).toBe("/work/data")
    saved = Promise.withResolvers<void>()
    await act(async () => current.cleanup.rescanCurrent())
    await act(async () => saved.promise)
    expect(current.header.sinceLastScan?.changes).toEqual([])
    expect(current.header.sinceLastScan?.previousAt).toBeGreaterThan(1)
    await act(async () =>
      refreshed.resolve([{ ...drive, used: 2 * unit, free: 6 * unit }])
    )
    expect(current.indexPanel.scanDrive?.free).toBe(6 * unit)
    expect(current.landscape.viewNode?.size).toBe(2 * unit)
    expect(
      current.landscape.viewNode?.children.some((child) => child.isHidden)
    ).toBe(false)
  } finally {
    refreshed.resolve([drive])
    await act(async () => root.unmount())
  }
})

test("a background volume saves its completed baseline while a different map stays open", async () => {
  let current!: ReturnType<typeof useDiskUtilityWorkspace>
  function Workspace() {
    current = useDiskUtilityWorkspace()
    return null
  }
  const values = new Map<string, string>()
  const root = createRoot(document.createElement("div"))
  const drive = {
    name: "Backup",
    label: "Backup",
    path: "/backup",
    total: 40,
    used: 20,
    free: 20,
    type: "local" as const,
  }
  try {
    await act(async () =>
      root.render(
        <DiskLizardRuntime
          platform={{
            platform: "desktop",
            os: "macos",
            storage: (name) => ({
              getItem: (key) => values.get(name + key) ?? null,
              setItem: (key, value) => {
                values.set(name + key, value)
              },
              removeItem: (key) => {
                values.delete(name + key)
              },
            }),
            diskUtility: {
              ...diskUtilityFixture,
              chooseFolder: async () => "/work",
              scanPath: async (path) => ({
                path,
                name: path,
                size: 20,
                isDir: true,
                ext: "",
                children: [],
              }),
            },
          }}
        >
          <Workspace />
        </DiskLizardRuntime>
      )
    )
    await act(async () => current.overview.chooseAndScan())
    await act(async () => current.overview.startVolumeScan(drive))
    expect(current.landscape.viewNode?.path).toBe("/work")
    const key = "disklizard-baselines.dat" + baselineStorageKey(drive.path)
    expect(JSON.parse(values.get(key)!)).toMatchObject({
      rootPath: "/backup",
      totalBytes: 20,
    })
  } finally {
    await act(async () => root.unmount())
  }
})

test("saving and removing the current scan updates both the toolbar and the locations list", async () => {
  const tree: DiskScanNode = {
    path: "/work",
    name: "work",
    isDir: true,
    size: 0,
    ext: "",
    children: [],
  }
  let current!: ReturnType<typeof useDiskUtilityWorkspace>
  function Workspace() {
    current = useDiskUtilityWorkspace()
    return null
  }
  const root = createRoot(document.createElement("div"))
  try {
    await act(async () =>
      root.render(
        <DiskLizardRuntime
          platform={{
            platform: "desktop",
            os: "macos",
            diskUtility: {
              ...diskUtilityFixture,
              chooseFolder: async () => tree.path,
              scanPath: async () => tree,
            },
          }}
        >
          <Workspace />
        </DiskLizardRuntime>
      )
    )
    await act(async () => current.overview.chooseAndScan())
    expect(current.header.currentScanPinned).toBe(false)
    await act(async () =>
      current.header.togglePinnedLocation(tree.path, tree.name)
    )
    expect(current.header.currentScanPinned).toBe(true)
    expect(
      current.overview.pinnedLocations.map((location) => location.path)
    ).toContain(tree.path)
    await act(async () =>
      current.header.togglePinnedLocation(tree.path, tree.name)
    )
    expect(current.header.currentScanPinned).toBe(false)
    expect(current.overview.pinnedLocations).toEqual([])
  } finally {
    await act(async () => root.unmount())
  }
})
