import type {
  DeveloperArtifact,
  DeveloperArtifactDirectoryIdentity,
  DeveloperArtifactInventoryOptions,
  DriveFacts,
  DiskNode,
  DriveInfo,
} from "@disklizard/core/browser"

/** Desktop disk utility (DiskLizard) — IPC from Electron main */
export type DiskDriveInfo = DriveInfo

/** Fresh-delete proof used only by bounded deep developer-artifact records. */
export type DiskDeveloperArtifactDeletePrecondition = {
  kind: "developer-artifact"
  /** Required by desktop cleanup; absence means rescan, never shape-only Trash. */
  directoryIdentity?: DeveloperArtifactDirectoryIdentity
  artifact: Pick<
    DeveloperArtifact,
    "name" | "kind" | "ecosystem" | "confidence" | "cleanup"
  >
}

export type DiskDeleteOptions = {
  authorization: string
  historyMetadata?: { estimatedBytes?: number; kind?: "file" | "directory" }
  precondition?: DiskDeveloperArtifactDeletePrecondition
}

export type DiskDeleteAuthorizationOutcome = {
  path: string
  authorization?: string
  error?: string
}

/** Best-effort filesystem check; the final Trash operation still revalidates. */
export type DiskPathAccess = {
  state: "likely" | "denied" | "read-only" | "unknown"
}

/** Already-mounted storage roots discovered locally; no account or remote service is queried. */
export type DiskStorageLocation = {
  path: string
  name: string
  kind: "cloud" | "network"
  provider:
    | "box"
    | "dropbox"
    | "google-drive"
    | "icloud"
    | "network"
    | "onedrive"
    | "other"
}

/** Evidence from conservative local probes, never a claim that an OS permission has been granted. */
export type DiskAccessDiagnostic = {
  status: "inconclusive" | "limited" | "not-applicable" | "unavailable"
  probes: Array<{
    name: "Contacts" | "Mail" | "Safari"
    status: "denied" | "missing" | "readable" | "unavailable"
  }>
  wholeVolume: {
    capability:
      | "macos-full-disk-access"
      | "windows-elevated-token"
      | "not-applicable"
    status: "granted" | "limited" | "inconclusive" | "not-applicable"
    mapCoverage:
      | "not-known-to-be-permission-limited"
      | "may-be-incomplete"
      | "unknown"
      | "not-applicable"
    evidence:
      | {
          source: "protected-directory-probes"
          probes: Array<{
            name: "Contacts" | "Mail" | "Safari"
            status: "denied" | "missing" | "readable" | "unavailable"
          }>
        }
      | {
          source: "windows-token-groups"
          integrityLevel:
            | "low"
            | "medium"
            | "high"
            | "system"
            | "protected"
            | "unknown"
          administratorsGroup: "present" | "absent" | "unknown"
        }
      | { source: "none" }
  }
}

export type DiskStorageDiagnostics = {
  access: DiskAccessDiagnostic
  locations: DiskStorageLocation[]
}

export type DiskScanNode = DiskNode

export type DiskScanProgress = {
  /** Estimated completed work, independent of allocated bytes. */
  percent?: number
  phase?: "scan" | "reconcile" | "save" | "complete"
  scanId: string
  filesScanned: number
  dirsScanned?: number
  currentPath: string
  size: number
  discovery?: Pick<
    DiskScanNode,
    "name" | "path" | "size" | "modifiedAt" | "isDir"
  >
  done?: boolean
  /** Completion provenance; only `scan` represents a new full traversal. */
  source?: "scan" | "snapshot" | "delta"
}

export type DiskScanUpdate = {
  scanId: string
  rootPath: string
  root: DiskScanNode
  changedPaths: string[]
  watchError?: string
}

/** Optional local filesystem facts that arrive after the first drive list. */
export type DiskDriveFactsUpdate = {
  path: string
  facts: DriveFacts
}

export type DiskFilePreview =
  | { kind: "image"; mime: string; dataUrl: string; bytes: number }
  | { kind: "pdf"; dataUrl: string; bytes: number }
  | { kind: "text"; text: string; bytes: number; truncated: boolean }
  | {
      kind: "unsupported"
      bytes: number
      reason: "binary" | "directory" | "format" | "too-large"
    }

export type DiskUtilityAPI = {
  getVolumeInfo?(
    path: string
  ): Promise<{ icon?: string; canEject: boolean } | null>
  revealVolume?(path: string): Promise<boolean>
  ejectVolume?(path: string): Promise<boolean>
  onAgentReview?(
    cb: (request: { root: string; paths: string[] }) => void
  ): () => void
  getHomePath?(): Promise<string>
  getDrives(): Promise<DiskDriveInfo[]>
  onDriveFacts(cb: (update: DiskDriveFactsUpdate) => void): () => void
  getStorageDiagnostics(): Promise<DiskStorageDiagnostics>
  /** Opens the OS privacy page when that platform exposes one. */
  openDiskAccessSettings(): Promise<boolean>
  scanPath(
    path: string,
    options?: {
      maxDepth?: number
      /** Maximum direct children retained per directory before they are grouped into `Other`. */
      maxChildren?: number
      sizeMode?: "physical" | "logical"
      /** Recompute instead of restoring an otherwise unchanged local map. */
      forceFresh?: boolean
      preserveNames?: string[]
      collapseNames?: string[]
      signatureNames?: string[]
      developerArtifactInventory?: boolean | DeveloperArtifactInventoryOptions
    },
    scanId?: string
  ): Promise<DiskScanNode | null>
  cancelScan(scanId?: string): Promise<void>
  stopWatching(
    scanId?: string,
    options?: { retainTrustedSubtree: true }
  ): Promise<void>
  authorizeDeletePaths(
    paths: readonly string[]
  ): Promise<DiskDeleteAuthorizationOutcome[]>
  checkDeleteAccess?(path: string): Promise<DiskPathAccess>
  deletePath(path: string, options: DiskDeleteOptions): Promise<{ ok: true }>
  runMaintenanceCommand?(request: {
    id:
      | "pnpm-store-prune"
      | "npm-cache-clean"
      | "uv-cache-prune"
      | "brew-cleanup"
      | "yarn-cache-clean"
      | "bun-pm-cache-rm"
      | "go-clean-cache"
      | "pip-cache-purge"
      | "pod-cache-clean"
      | "xcrun-simctl-delete-unavailable"
      | "rustup-toolchain-uninstall"
      | "sqlite-vacuum"
    target?: string
  }): Promise<{
    ok: boolean
    id: string
    commandLine: string
    exitCode: number | null
    stdout: string
    stderr: string
    durationMs: number
  }>
  previewPath(path: string): Promise<DiskFilePreview>
  systemPreviewPath(path: string): Promise<void>
  openPath(path: string): Promise<void>
  openTrash(): Promise<void>
  revealPath(path: string): Promise<void>
  chooseFolder(): Promise<string | null>
  onScanProgress(cb: (progress: DiskScanProgress) => void): () => void
  onScanUpdate(cb: (update: DiskScanUpdate) => void): () => void
}

export type DiskPinnedLocation = {
  path: string
  label: string
}

export const diskPinnedLocationsDefault: DiskPinnedLocation[] = []

/** User lock: the tree stays visible on the map but cannot enter review or Trash. */
export type DiskCleanupLock = {
  path: string
  label: string
}

export const diskCleanupLocksDefault: DiskCleanupLock[] = []

export type DiskAccessGuidanceKey =
  | "disk.accessGuidance.macos"
  | "disk.accessGuidance.windows"
  | "disk.accessGuidance.linux"
  | "disk.accessGuidance.default"
  | "disk.accessGuidance.rescan"
