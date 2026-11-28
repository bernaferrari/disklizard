import { useRef, useState, type DragEvent as ReactDragEvent } from "react"
import { showToast } from "@/components/dl/toast"
import type { DiskLanguage, DiskLizardPlatform } from "./runtime"
import { driveForPath } from "./storage"
import type { DiskDriveInfo } from "./types"

export function useScanDrop({
  activeDialog,
  platform,
  language,
  drives,
  startFolderScan,
}: {
  activeDialog: string | null
  platform: DiskLizardPlatform
  language: DiskLanguage
  drives: readonly DiskDriveInfo[]
  startFolderScan: (path: string, label: string, drive?: DiskDriveInfo) => void
}) {
  const [dropActive, setDropActive] = useState(false)
  const dragDepthRef = useRef(0)

  function onDragEnter(event: ReactDragEvent) {
    if (activeDialog || !event.dataTransfer?.types.includes("Files")) return
    event.preventDefault()
    dragDepthRef.current++
    setDropActive(true)
  }

  function onDragOver(event: ReactDragEvent) {
    if (!event.dataTransfer?.types.includes("Files")) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "copy"
  }

  function onDragLeave(event: ReactDragEvent) {
    if (!event.dataTransfer?.types.includes("Files")) return
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) setDropActive(false)
  }

  async function onDrop(event: ReactDragEvent) {
    event.preventDefault()
    dragDepthRef.current = 0
    setDropActive(false)
    if (activeDialog) return
    const file = event.dataTransfer?.files.item(0)
    const path = file && platform.getPathForFile?.(file)
    if (!file || !path) {
      showToast({
        variant: "error",
        title: language.t("disk.toast.readDroppedFailed"),
      })
      return
    }
    // Scans run in parallel now, so every dropped folder gets its own job
    // (the shared limit explains itself if there are too many).
    for (const dropped of Array.from(event.dataTransfer?.files ?? [])) {
      const droppedPath = platform.getPathForFile?.(dropped)
      if (!droppedPath) continue
      startFolderScan(
        droppedPath,
        dropped.name || droppedPath.split(/[/\\]/).pop() || droppedPath,
        driveForPath(droppedPath, drives, platform.os)
      )
    }
  }

  return { dropActive, onDragEnter, onDragOver, onDragLeave, onDrop }
}
