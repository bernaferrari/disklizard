import {
  configureDiskByteUnits,
  createDiskLizardMenu,
  type DiskLizardPlatform,
  type DiskLizardUpdaterState,
} from "@disklizard/app/runtime"
import pkg from "../../package.json"

export function desktopOS(): DiskLizardPlatform["os"] {
  const ua = navigator.userAgent
  if (ua.includes("Mac")) return "macos"
  if (ua.includes("Windows")) return "windows"
  if (ua.includes("Linux")) return "linux"
  return undefined
}

export function createDesktopStorage() {
  return (name?: string) => ({
    getItem: (key: string) => window.api.storeGet(key, name),
    setItem: (key: string, value: string) => window.api.storeSet(key, value, name),
    removeItem: (key: string) => window.api.storeDelete(key, name),
    clear: () => window.api.storeClear(name),
    key: async (index: number) => (await window.api.storeKeys(name))[index],
    getLength: () => window.api.storeLength(name),
    get length() {
      return window.api.storeLength(name)
    },
  })
}

export function createDiskLizardPlatform(updaterState: () => DiskLizardUpdaterState): DiskLizardPlatform {
  const os = desktopOS()
  configureDiskByteUnits(os)
  return {
    platform: "desktop",
    os,
    version: pkg.version,
    menu: createDiskLizardMenu(),
    diskUtility: {
      getVolumeInfo: window.api.disklizard.getVolumeInfo ? (path) => window.api.disklizard.getVolumeInfo!(path) : undefined,
      revealVolume: window.api.disklizard.revealVolume ? (path) => window.api.disklizard.revealVolume!(path) : undefined,
      ejectVolume: window.api.disklizard.ejectVolume ? (path) => window.api.disklizard.ejectVolume!(path) : undefined,
      onAgentReview: window.api.disklizard.onAgentReview,
      getHomePath: () => window.api.disklizard.getHomePath(),
      getDrives: () => window.api.disklizard.getDrives(),
      onDriveFacts: (cb) => window.api.disklizard.onDriveFacts(cb),
      getStorageDiagnostics: () => window.api.disklizard.getStorageDiagnostics(),
      openDiskAccessSettings: () => window.api.disklizard.openDiskAccessSettings(),
      scanPath: (path, options, scanId) => window.api.disklizard.scanPath(path, options, scanId),
      cancelScan: (scanId) => window.api.disklizard.cancelScan(scanId),
      stopWatching: (scanId, options) => window.api.disklizard.stopWatching(scanId, options),
      authorizeDeletePaths: (paths) => window.api.disklizard.authorizeDeletePaths(paths),
      checkDeleteAccess: (path) => window.api.disklizard.checkDeleteAccess(path),
      deletePath: (path, options) => window.api.disklizard.deletePath(path, options),
      runMaintenanceCommand: window.api.disklizard.runMaintenanceCommand
        ? (request) => window.api.disklizard.runMaintenanceCommand!(request)
        : undefined,
      previewPath: (path) => window.api.disklizard.previewPath(path),
      systemPreviewPath: (path) => window.api.disklizard.systemPreviewPath(path),
      openPath: (path) => window.api.disklizard.openPath(path),
      openTrash: () => window.api.disklizard.openTrash(),
      revealPath: (path) => window.api.disklizard.revealPath(path),
      chooseFolder: () => window.api.disklizard.chooseFolder(),
      onScanProgress: (cb) => window.api.disklizard.onScanProgress(cb),
      onScanUpdate: (cb) => window.api.disklizard.onScanUpdate(cb),
    },
    getPathForFile: (file) => window.api.getPathForFile(file),
    storage: createDesktopStorage(),
    updater: {
      state: updaterState(),
      check: () => window.api.updater.check(),
      install: () => window.api.updater.install(),
    },
    restart: async () => {
      window.api.relaunch()
    },
    exportDiagnostics: () => window.api.exportDebugLogs(),
    openExternal: (url) => window.api.openExternal(url),
    windowFullscreen: false,
  }
}

export function runRendererMenuAction(action: string) {
  return window.api.runDesktopMenuAction(action as never)
}
