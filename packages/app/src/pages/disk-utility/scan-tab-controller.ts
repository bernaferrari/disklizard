import type { DiskLizardOS } from "./runtime"
import type { createDiskBrowseHistoryController } from "./browse-history-controller"
import type { createScanHistory } from "./scan-history"
import type { VolumeScanJob } from "./scan-jobs"
import type { ScanWorkspaceEvent } from "./scan-workspace"
import type { ScanMode } from "./use-disk-visualization"
import {
  closeScanTab,
  limitRetainedScanTabs,
  restoreScanTab,
  saveCurrentScanTab,
  type CurrentScanTabState,
  type RestoreScanTabResult,
  type ScanTab,
} from "./scan-tabs"
import type { DiskDriveInfo, DiskScanNode, DiskUtilityAPI } from "./types"

type ScanTabControllerOptions = {
  os?: DiskLizardOS
  disk?: DiskUtilityAPI
  scanning: boolean
  scanSession: { activeID?: string }
  scanLabel: string
  scanSourcePath: string
  treeRoot: DiskScanNode | null
  viewNode: DiskScanNode | null
  scanDrive?: DiskDriveInfo
  browseHistory: ReturnType<typeof createDiskBrowseHistoryController>
  volumeJobs: readonly VolumeScanJob[]
  scanHistory: ReturnType<typeof createScanHistory>
  foregroundScans: { invalidate(): void }
  transitionScan(event: ScanWorkspaceEvent): void
  tabs: ScanTab[]
  setTabs(tabs: ScanTab[]): void
  setSelectedPath(path: string | undefined): void
  setHoveredPath(path: string | null): void
  setQuery(query: string): void
  replaceIndexFilter(filter: { lens: "all"; developerCategory: "all" }): void
  setFocusIdx(index: number): void
  restoreKeyboardViewFocus(mode: ScanMode): void
  scanMode: ScanMode
}

/**
 * Owns the transition between the active scan and its bounded set of parked
 * scan tabs. Watcher session release stays beside tab ownership so an evicted
 * map cannot leave an invisible filesystem subscription behind.
 */
export function createScanTabController(options: ScanTabControllerOptions) {
  const {
    os,
    disk,
    scanning,
    scanSession,
    scanLabel,
    scanSourcePath,
    treeRoot,
    viewNode,
    scanDrive,
    browseHistory,
    volumeJobs,
    scanHistory,
    foregroundScans,
    transitionScan,
    tabs,
    setTabs,
    setSelectedPath,
    setHoveredPath,
    setQuery,
    replaceIndexFilter,
    setFocusIdx,
    restoreKeyboardViewFocus,
    scanMode,
  } = options

  function currentScanTabState(): CurrentScanTabState {
    return {
      sessionID: scanSession.activeID,
      label: scanLabel,
      sourcePath: scanSourcePath,
      tree: treeRoot,
      view: viewNode,
      browseHistory: browseHistory.history(),
      drive: scanDrive,
    }
  }

  function releaseRetainedScanSessions(sessionIDs: readonly string[]) {
    for (const sessionID of sessionIDs) {
      scanHistory.forget(sessionID)
      void disk?.stopWatching(sessionID)
    }
  }

  function volumeJobSessionIDs() {
    return volumeJobs.map((job) => job.id)
  }

  /** Snapshot the current completed scan as a background tab before replacing it. */
  function saveCurrentTab() {
    const current = currentScanTabState()
    const timestamp = Date.now()
    const jobSessionIDs = volumeJobSessionIDs()
    const saved = saveCurrentScanTab(tabs, current, {
      newTabID: `tab-${timestamp}-${tabs.length}`,
      volumeJobSessionIDs: jobSessionIDs,
      os,
    })
    const limited = limitRetainedScanTabs(saved, {
      volumeJobSessionIDs: jobSessionIDs,
    })
    setTabs(limited.tabs)
    releaseRetainedScanSessions(limited.releaseSessionIDs)
  }

  /** Restore a background tab into the live state, saving the current one first. */
  function switchToTab(id: string, target?: DiskScanNode) {
    if (scanning) return
    const current = currentScanTabState()
    const timestamp = Date.now()
    const jobSessionIDs = volumeJobSessionIDs()
    const transition: RestoreScanTabResult = restoreScanTab(tabs, id, current, {
      newTabID: `tab-${timestamp}-${tabs.length}`,
      volumeJobSessionIDs: jobSessionIDs,
      os,
    })
    const limited = limitRetainedScanTabs(transition.tabs, {
      activeSessionID: transition.restored?.sessionID,
      volumeJobSessionIDs: jobSessionIDs,
    })
    setTabs(limited.tabs)
    releaseRetainedScanSessions(limited.releaseSessionIDs)
    const tab = transition.restored
    if (!tab) return
    foregroundScans.invalidate()
    transitionScan({
      type: "open",
      scan: {
        activeID: tab.sessionID,
        root: tab.tree,
        node: target ?? tab.view,
        sourcePath: tab.sourcePath,
        label: tab.label,
        drive: tab.drive,
      },
    })
    if (target) browseHistory.reset(target.path)
    else browseHistory.replace(tab.browseHistory)
    setSelectedPath(undefined)
    setHoveredPath(null)
    setQuery("")
    replaceIndexFilter({ lens: "all", developerCategory: "all" })
    setFocusIdx(0)

    restoreKeyboardViewFocus(scanMode)
  }

  function closeTab(id: string) {
    const transition = closeScanTab(tabs, id, {
      activeSessionID: scanSession.activeID,
      volumeJobSessionIDs: volumeJobSessionIDs(),
    })
    setTabs(transition.tabs)
    if (!transition.releaseSessionID) return
    scanHistory.forget(transition.releaseSessionID)
    void disk?.stopWatching(transition.releaseSessionID)
  }

  return { saveCurrentTab, switchToTab, closeTab }
}
