import type { DiskNode } from "./types"

export type CleanupInsightKind =
  | "superseded-version"
  | "duplicate-jdk-vendor"
  | "leftover-archive"
  | "leftover-backup"
  | "orphaned-staging"
  | "updater-cache"
  | "sqlite-database"

export type CleanupInsight = {
  kind: CleanupInsightKind
  node: DiskNode
  bytes: number
  /** Safe to propose in Ready-to-clean vs requires manual review. */
  cleanup: "eligible" | "review"
  /** Tool, runtime, browser, or extension family name when grouped. */
  family?: string
  /** Newer sibling name or companion artifact that supersedes this entry. */
  supersededBy?: string
  /** Short machine-readable detail for CLI/MCP and debugging. */
  evidence: string[]
}

export type MaintenanceCommandId =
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

export type MaintenanceCommandRequest = {
  id: MaintenanceCommandId
  /** Validated target (Rust toolchain name for rustup, database path for sqlite-vacuum). */
  target?: string
}

export type MaintenanceCommandSuggestion = {
  key: string
  id: MaintenanceCommandId
  /** Human-readable shell command preview (execution always uses argv, never a shell). */
  commandLine: string
  /** Validated argument for parameterized commands (rustup toolchain or sqlite file path). */
  target?: string
  /** Path in the scan tree that triggered this suggestion. */
  sourcePath: string
  /** Observed size of the backing cache, toolchain, or database. */
  bytes: number
  /** Short machine-readable tool/ecosystem identifier. */
  tool:
    | "pnpm"
    | "npm"
    | "uv"
    | "homebrew"
    | "yarn"
    | "bun"
    | "go"
    | "pip"
    | "cocoapods"
    | "xcode"
    | "rustup"
    | "sqlite"
  /** Whether the command modifies files in-place conservatively vs drops cached data. */
  impact: "prune-cache" | "uninstall-version" | "compact-database"
}

export type CleanupInsightsOptions = {
  /** Minimum byte size for reporting a SQLite database file. Default: 10 MiB. */
  sqliteMinBytes?: number
  /** Minimum byte size for suggesting sqlite3 VACUUM. Default: 50 MiB. */
  sqliteVacuumMinBytes?: number
}

export type CleanupInsightsReport = {
  items: CleanupInsight[]
  commands: MaintenanceCommandSuggestion[]
}

export const DEFAULT_SQLITE_MIN_BYTES = 10 * 1024 * 1024
export const DEFAULT_SQLITE_VACUUM_MIN_BYTES = 50 * 1024 * 1024

const ARCHIVE_RE = /\.(?:tar\.gz|tgz|tar\.xz|tar\.bz2|zip)$/i
const INSTALLER_ARCHIVE_RE = /\.(?:dmg|pkg|exe|msi|zip|tar\.gz|tgz|tar\.xz)$/i
const BACKUP_RE = /(?:\.\d{10,}\.[^/]+\.bak|\.pre-update-[^/]+\.bak)$/i
const INCOMPLETE_DIR_RE = /\.incomplete(?:[-_.][A-Za-z0-9._-]+)?$/i
const PNPM_TMP_STAGING_RE = /_tmp_\d+_\d+$/i
const HIDDEN_UUID_RE = /^\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SQLITE_EXT_RE = /\.(?:sqlite|sqlite3|db)$/i
const PURE_VERSION_RE = /^(\.)?v?(\d+(?:\.\d+)+)(?:-([A-Za-z0-9._-]+))?$/
const RUST_PINNED_SEMVER_RE = /^(\d+\.\d+(?:\.\d+)?)-([a-z0-9_-]+)$/i
const RUST_PINNED_NIGHTLY_RE = /^nightly-(\d{4}-\d{2}-\d{2})-([a-z0-9_-]+)$/i
const GRADLE_JDK_DIR_RE = /^([a-z0-9_]+)-(\d+)-(aarch64|x86_64|amd64)-([a-z0-9_]+)(?:\.\d+)?$/i

/**
 * Directories whose children are known to be date-named user records rather
 * than versioned software installs.
 */
const NON_VERSION_PARENT_NAMES = new Set([
  "sessions",
  "transcripts",
  "logs",
  "backups",
  "snapshots",
  "projects",
  "documents",
  "photos",
  "pictures",
  "downloads",
  "desktop",
  "codex",
])

type ParsedVersion = {
  nums: number[]
  prerelease?: string
  hidden?: boolean
  raw: string
}

function normalizedPath(path: string): string {
  return path.replaceAll("\\", "/").replace(/\/+$/, "") || "/"
}

function pathSegments(path: string): string[] {
  return normalizedPath(path).split("/").filter(Boolean)
}

function parseVersionNumbers(text: string): number[] {
  return text.split(".").map((part) => Number.parseInt(part, 10))
}

function compareVersions(a: ParsedVersion, b: ParsedVersion): number {
  const len = Math.max(a.nums.length, b.nums.length)
  for (let i = 0; i < len; i++) {
    const left = a.nums[i] ?? 0
    const right = b.nums[i] ?? 0
    if (left !== right) return left - right
  }
  // Stable release outranks prerelease for the same numeric version (2.5.0 > 2.5.0-Beta1).
  if (a.prerelease && !b.prerelease) return -1
  if (!a.prerelease && b.prerelease) return 1
  if (a.prerelease && b.prerelease && a.prerelease !== b.prerelease) {
    return a.prerelease.localeCompare(b.prerelease, undefined, { numeric: true })
  }
  // Non-hidden install outranks hidden staging directory of the same version.
  if (a.hidden && !b.hidden) return -1
  if (!a.hidden && b.hidden) return 1
  return a.raw.localeCompare(b.raw, undefined, { numeric: true })
}

/**
 * Pick which entries in a sorted version group are genuinely superseded.
 * Always protects the newest version AND, when the newest version is a
 * prerelease (e.g. `37.0.0-rc1`), also protects the newest stable release
 * (e.g. `36.1.0`) so a preview/RC never tricks users into removing their
 * latest stable install.
 */
function selectSupersededVersions<T extends { node: DiskNode; version: ParsedVersion }>(
  entries: readonly T[],
): Array<{ entry: T; supersededBy: string }> {
  if (entries.length < 2) return []
  const sorted = [...entries].sort((a, b) => compareVersions(a.version, b.version))
  const newest = sorted.at(-1)!
  const newestStable = [...sorted].reverse().find((item) => !item.version.prerelease && !item.version.hidden)
  const keepPaths = new Set<string>([newest.node.path])
  if (newest.version.prerelease && newestStable) {
    keepPaths.add(newestStable.node.path)
  }

  const superseded: Array<{ entry: T; supersededBy: string }> = []
  for (const item of sorted) {
    if (keepPaths.has(item.node.path)) continue
    const replacement =
      !item.version.prerelease && newestStable && keepPaths.has(newestStable.node.path)
        ? newestStable.node.name
        : newest.node.name
    superseded.push({ entry: item, supersededBy: replacement })
  }
  return superseded
}

function parsePureVersion(name: string): ParsedVersion | undefined {
  const match = PURE_VERSION_RE.exec(name)
  if (!match) return undefined
  const [, dot, numeric, prerelease] = match
  const nums = parseVersionNumbers(numeric)
  if (nums.some((n) => !Number.isFinite(n))) return undefined
  return { nums, prerelease: prerelease || undefined, hidden: Boolean(dot), raw: name }
}

type FamilyVersionMatch = {
  family: string
  version: ParsedVersion
  reviewOnly?: boolean
}

/**
 * Extract `(family, version)` from prefixed directory names observed across
 * real developer toolchains, browsers, SDKs, wrappers, and IDE extensions.
 */
function parsePrefixedVersion(name: string, parentPathLower: string): FamilyVersionMatch | undefined {
  // 1. Gradle wrapper dists: gradle-9.9.4-bin / gradle-9.9.4-all
  const gradleWrapper = /^(gradle)-(\d+\.\d+(?:\.\d+)*)-(bin|all)$/i.exec(name)
  if (gradleWrapper) {
    return {
      family: `${gradleWrapper[1].toLowerCase()}-${gradleWrapper[3].toLowerCase()}`,
      version: { nums: parseVersionNumbers(gradleWrapper[2]), raw: name },
    }
  }

  // 2. Node downloads: node-v26.15.0-darwin-arm64
  const nodeDist = /^(node)-v(\d+\.\d+\.\d+)-([a-z0-9_-]+)$/i.exec(name)
  if (nodeDist) {
    return {
      family: `${nodeDist[1].toLowerCase()}-${nodeDist[3].toLowerCase()}`,
      version: { nums: parseVersionNumbers(nodeDist[2]), raw: name },
    }
  }

  // 3. Binaryen: binaryen-version_133
  const binaryen = /^(binaryen-version)_(\d+)$/i.exec(name)
  if (binaryen) {
    return {
      family: binaryen[1].toLowerCase(),
      version: { nums: [Number.parseInt(binaryen[2], 10)], raw: name },
    }
  }

  // 4. Python runtimes (uv/pyenv): group by major.minor so 3.11 and 3.12 can coexist
  const cpython = /^(cpython)-(\d+)\.(\d+)\.(\d+)(-.+)?$/i.exec(name)
  if (cpython) {
    return {
      family: `${cpython[1].toLowerCase()}-${cpython[2]}.${cpython[3]}${(cpython[5] ?? "").toLowerCase()}`,
      version: { nums: [Number.parseInt(cpython[4], 10)], raw: name },
    }
  }

  // 5. Playwright / Puppeteer browser builds: chromium-1255, chromium_headless_shell-1259, webkit-2405, ffmpeg-1013
  if (parentPathLower.includes("playwright") || parentPathLower.includes("puppeteer")) {
    const browserBuild =
      /^(chromium(?:_headless_shell)?|firefox|webkit|ffmpeg|mac_arm|mac|linux|win64)-(\d+(?:\.\d+)*)$/i.exec(name)
    if (browserBuild) {
      return {
        family: browserBuild[1].toLowerCase(),
        version: { nums: parseVersionNumbers(browserBuild[2]), raw: name },
      }
    }
  }

  // 6. Kotlin/Native prebuilt: kotlin-native-prebuilt-macos-aarch64-2.5.0(-Beta1)?
  const konan = /^(kotlin-native-prebuilt-[a-z0-9_-]+)-(\d+\.\d+\.\d+)(?:-([A-Za-z0-9._-]+))?$/i.exec(name)
  if (konan) {
    return {
      family: konan[1].toLowerCase(),
      version: {
        nums: parseVersionNumbers(konan[2]),
        prerelease: konan[3] || undefined,
        raw: name,
      },
    }
  }

  // 7. Android SDK platforms: android-34, android-36.1, android-37.2 (review-gated: projects may pin compileSdk)
  if (parentPathLower.endsWith("/android/sdk/platforms")) {
    const androidPlatform = /^android-(\d+(?:\.\d+)*)(?:-([A-Za-z0-9._-]+))?$/i.exec(name)
    if (androidPlatform) {
      return {
        family: "android-platform",
        version: {
          nums: parseVersionNumbers(androidPlatform[1]),
          prerelease: androidPlatform[2] || undefined,
          raw: name,
        },
        reviewOnly: true,
      }
    }
  }

  // 8. VS Code / Cursor extensions: publisher.name-1.2.3(-darwin-arm64)?
  if (parentPathLower.endsWith("/extensions")) {
    const ext = /^([a-z0-9_-]+\.[a-z0-9._-]+)-(\d+\.\d+\.\d+)(?:-(darwin|linux|win32)[a-z0-9_-]*)?$/i.exec(name)
    if (ext) {
      return {
        family: ext[1].toLowerCase(),
        version: { nums: parseVersionNumbers(ext[2]), raw: name },
      }
    }
  }

  return undefined
}

function isAndroidSdkVersionContainer(lowerPath: string): boolean {
  return (
    lowerPath.endsWith("/android/sdk/ndk") ||
    lowerPath.endsWith("/android/sdk/build-tools") ||
    lowerPath.endsWith("/android/sdk/platforms") ||
    lowerPath.endsWith("/android/sdk/cmake")
  )
}

function isVersionContainerAllowed(parent: DiskNode): boolean {
  const lowerName = parent.name.toLowerCase()
  if (NON_VERSION_PARENT_NAMES.has(lowerName)) return false
  const lowerPath = normalizedPath(parent.path).toLowerCase()
  if (isAndroidSdkVersionContainer(lowerPath)) return true
  if (
    lowerName === "versions" ||
    lowerName === "dists" ||
    lowerName === "toolchains" ||
    lowerName === "extensions" ||
    lowerName === "vite-plus" ||
    lowerName === "nodejs" ||
    lowerName === "binaryen" ||
    lowerPath.includes("/.t3/tools/") ||
    lowerPath.includes("/caches/copilot/") ||
    lowerPath.includes("/.local/share/") ||
    lowerPath.includes("/.cache/") ||
    lowerPath.includes("/library/caches/") ||
    lowerPath.includes("/.konan") ||
    lowerPath.includes("/.gradle") ||
    lowerPath.includes("/.rustup/") ||
    lowerPath.includes("/.nvm/") ||
    lowerPath.includes("/.fnm/") ||
    lowerPath.includes("/.volta/") ||
    lowerPath.includes("/.mise/") ||
    lowerPath.includes("/.asdf/")
  ) {
    return true
  }
  return false
}

function analyzeRustupToolchains(parent: DiskNode, out: CleanupInsight[], commands: MaintenanceCommandSuggestion[]) {
  const dirs = parent.children.filter((c) => c.isDir && !c.isOther && c.size > 0)
  const channels = new Map<string, string>()
  for (const dir of dirs) {
    const channelMatch = /^(stable|nightly|beta)-([a-z0-9_-]+)$/i.exec(dir.name)
    if (channelMatch) {
      channels.set(`${channelMatch[1].toLowerCase()}:${channelMatch[2].toLowerCase()}`, dir.name)
    }
  }

  const semverByTriple = new Map<string, Array<{ node: DiskNode; version: ParsedVersion }>>()
  const nightlyByTriple = new Map<string, Array<{ node: DiskNode; date: string }>>()

  for (const dir of dirs) {
    const semver = RUST_PINNED_SEMVER_RE.exec(dir.name)
    if (semver) {
      const triple = semver[2].toLowerCase()
      const list = semverByTriple.get(triple) ?? []
      list.push({ node: dir, version: { nums: parseVersionNumbers(semver[1]), raw: dir.name } })
      semverByTriple.set(triple, list)
      continue
    }
    const nightly = RUST_PINNED_NIGHTLY_RE.exec(dir.name)
    if (nightly) {
      const triple = nightly[2].toLowerCase()
      const list = nightlyByTriple.get(triple) ?? []
      list.push({ node: dir, date: nightly[1] })
      nightlyByTriple.set(triple, list)
    }
  }

  for (const [triple, list] of semverByTriple) {
    list.sort((a, b) => compareVersions(a.version, b.version))
    const stableChannel = channels.get(`stable:${triple}`)
    const superseded = stableChannel ? list : list.slice(0, -1)
    const keeper = stableChannel ?? list.at(-1)?.node.name
    for (const entry of superseded) {
      out.push({
        kind: "superseded-version",
        node: entry.node,
        bytes: entry.node.size,
        cleanup: "review",
        family: "rust-toolchain",
        supersededBy: keeper,
        evidence: ["rustup-toolchain", keeper ? `superseded-by:${keeper}` : "old-pinned-version"],
      })
      commands.push({
        key: `rustup-toolchain-uninstall:${entry.node.name}`,
        id: "rustup-toolchain-uninstall",
        commandLine: `rustup toolchain uninstall ${entry.node.name}`,
        target: entry.node.name,
        sourcePath: entry.node.path,
        bytes: entry.node.size,
        tool: "rustup",
        impact: "uninstall-version",
      })
    }
  }

  for (const [triple, list] of nightlyByTriple) {
    list.sort((a, b) => a.date.localeCompare(b.date))
    const nightlyChannel = channels.get(`nightly:${triple}`)
    const superseded = nightlyChannel ? list : list.slice(0, -1)
    const keeper = nightlyChannel ?? list.at(-1)?.node.name
    for (const entry of superseded) {
      out.push({
        kind: "superseded-version",
        node: entry.node,
        bytes: entry.node.size,
        cleanup: "review",
        family: "rust-nightly",
        supersededBy: keeper,
        evidence: ["rustup-toolchain", keeper ? `superseded-by:${keeper}` : "old-pinned-nightly"],
      })
      commands.push({
        key: `rustup-toolchain-uninstall:${entry.node.name}`,
        id: "rustup-toolchain-uninstall",
        commandLine: `rustup toolchain uninstall ${entry.node.name}`,
        target: entry.node.name,
        sourcePath: entry.node.path,
        bytes: entry.node.size,
        tool: "rustup",
        impact: "uninstall-version",
      })
    }
  }
}

function analyzeGradleJdks(parent: DiskNode, out: CleanupInsight[]) {
  const children = parent.children.filter((c) => !c.isOther && c.size > 0)
  const extractedDirs = children.filter((c) => c.isDir)

  if (extractedDirs.length > 0) {
    for (const child of children) {
      if (!child.isDir && ARCHIVE_RE.test(child.name)) {
        out.push({
          kind: "leftover-archive",
          node: child,
          bytes: child.size,
          cleanup: "eligible",
          family: "gradle-jdk-archive",
          evidence: ["gradle-jdks", "archive-already-extracted"],
        })
      }
    }
  }

  const byMajor = new Map<string, DiskNode[]>()
  for (const dir of extractedDirs) {
    const match = GRADLE_JDK_DIR_RE.exec(dir.name)
    if (!match) continue
    const key = `java-${match[2]}-${match[3].toLowerCase()}`
    const list = byMajor.get(key) ?? []
    list.push(dir)
    byMajor.set(key, list)
  }

  for (const [majorKey, list] of byMajor) {
    if (list.length < 2) continue
    const sorted = [...list].sort(
      (a, b) =>
        Number(b.name.toLowerCase().includes("jetbrains")) - Number(a.name.toLowerCase().includes("jetbrains")) ||
        (b.modifiedAt ?? 0) - (a.modifiedAt ?? 0) ||
        a.name.localeCompare(b.name),
    )
    const primary = sorted[0]
    for (const duplicate of sorted.slice(1)) {
      out.push({
        kind: "duplicate-jdk-vendor",
        node: duplicate,
        bytes: duplicate.size,
        cleanup: "review",
        family: majorKey,
        supersededBy: primary.name,
        evidence: ["gradle-jdks", `duplicate-major:${majorKey}`, `peer:${primary.name}`],
      })
    }
  }
}

function analyzeDirectoryChildren(
  parent: DiskNode,
  out: CleanupInsight[],
  commands: MaintenanceCommandSuggestion[],
  options: Required<CleanupInsightsOptions>,
) {
  const lowerPath = normalizedPath(parent.path).toLowerCase()
  const lowerName = parent.name.toLowerCase()
  const children = parent.children.filter((c) => !c.isOther && c.size > 0)
  if (children.length === 0) return

  if (lowerPath.endsWith("/.rustup/toolchains")) {
    analyzeRustupToolchains(parent, out, commands)
    return
  }
  if (lowerPath.endsWith("/.gradle/jdks")) {
    analyzeGradleJdks(parent, out)
    return
  }

  // JetBrains Toolbox downloaded installer DMGs/archives (e.g. Library/Caches/JetBrains/Toolbox/download)
  if (lowerPath.endsWith("/jetbrains/toolbox/download")) {
    for (const child of children) {
      if (!child.isDir && INSTALLER_ARCHIVE_RE.test(child.name)) {
        out.push({
          kind: "updater-cache",
          node: child,
          bytes: child.size,
          cleanup: "eligible",
          family: "jetbrains-toolbox-installer",
          evidence: ["jetbrains-toolbox", "downloaded-installer"],
        })
      }
    }
    return
  }

  // App updater & ShipIt caches inside macOS Library/Caches
  if (lowerPath.endsWith("/library/caches")) {
    for (const child of children) {
      if (child.isDir && (/-updater$/i.test(child.name) || /\.shipit$/i.test(child.name))) {
        out.push({
          kind: "updater-cache",
          node: child,
          bytes: child.size,
          cleanup: "eligible",
          family: "app-updater",
          evidence: ["library-caches", "updater-leftover"],
        })
      }
    }
  }

  // Aborted Android SDK downloads (*.incomplete-YYYYMMDD)
  if (isAndroidSdkVersionContainer(lowerPath)) {
    for (const child of children) {
      if (child.isDir && INCOMPLETE_DIR_RE.test(child.name)) {
        out.push({
          kind: "orphaned-staging",
          node: child,
          bytes: child.size,
          cleanup: "eligible",
          family: "android-sdk-incomplete",
          evidence: ["android-sdk", "incomplete-download"],
        })
      }
    }
  }

  // Orphaned pnpm tool staging folders (e.g. Library/pnpm/.tools/@pnpm+exe/11.3.0_tmp_35865_0)
  if (lowerPath.includes("/pnpm/.tools/")) {
    for (const child of children) {
      if (child.isDir && PNPM_TMP_STAGING_RE.test(child.name)) {
        out.push({
          kind: "orphaned-staging",
          node: child,
          bytes: child.size,
          cleanup: "eligible",
          family: "pnpm-tool-staging",
          evidence: ["pnpm-tools", "orphaned-tmp-staging"],
        })
      }
    }
  }

  // Orphaned VS Code / Cursor hidden UUID extension staging dirs
  if (lowerName === "extensions" && (lowerPath.includes("/.vscode/") || lowerPath.includes("/.cursor/"))) {
    for (const child of children) {
      if (child.isDir && HIDDEN_UUID_RE.test(child.name)) {
        out.push({
          kind: "orphaned-staging",
          node: child,
          bytes: child.size,
          cleanup: "eligible",
          family: "extension-staging",
          evidence: ["extensions", "orphaned-uuid-dir"],
        })
      }
    }
  }

  // Leftover timestamped .bak binaries/emergency backups (e.g. omp.1797128510280.19290.0.bak)
  const siblingNames = new Set(children.map((c) => c.name.toLowerCase()))
  for (const child of children) {
    if (!child.isDir && BACKUP_RE.test(child.name)) {
      const baseName = child.name.replace(BACKUP_RE, "")
      const hasPrimary = siblingNames.has(baseName.toLowerCase())
      out.push({
        kind: "leftover-backup",
        node: child,
        bytes: child.size,
        cleanup: hasPrimary ? "eligible" : "review",
        family: baseName || "backup",
        supersededBy: hasPrimary ? baseName : undefined,
        evidence: ["backup-file", ...(hasPrimary ? [`primary:${baseName}`] : [])],
      })
    }
  }

  // Large SQLite databases
  for (const child of children) {
    if (!child.isDir && SQLITE_EXT_RE.test(child.name) && child.size >= options.sqliteMinBytes) {
      out.push({
        kind: "sqlite-database",
        node: child,
        bytes: child.size,
        cleanup: "review",
        family: "sqlite",
        evidence: ["sqlite-file", `bytes:${child.size}`],
      })
      if (child.size >= options.sqliteVacuumMinBytes) {
        commands.push({
          key: `sqlite-vacuum:${child.path}`,
          id: "sqlite-vacuum",
          commandLine: `sqlite3 "${child.path}" "PRAGMA wal_checkpoint(TRUNCATE); VACUUM;"`,
          target: child.path,
          sourcePath: child.path,
          bytes: child.size,
          tool: "sqlite",
          impact: "compact-database",
        })
      }
    }
  }

  if (!isVersionContainerAllowed(parent)) return

  const reviewOnlyContainer = isAndroidSdkVersionContainer(lowerPath)

  // Pure-versioned sibling groups (e.g. 1.0.117..1.0.127, 3000.14..3000.17, 2.1.337..2.1.348, Android NDK/build-tools)
  const pureVersioned: Array<{ node: DiskNode; version: ParsedVersion }> = []
  for (const child of children) {
    const parsed = parsePureVersion(child.name)
    if (parsed) pureVersioned.push({ node: child, version: parsed })
  }
  for (const { entry, supersededBy } of selectSupersededVersions(pureVersioned)) {
    out.push({
      kind: "superseded-version",
      node: entry.node,
      bytes: entry.node.size,
      cleanup: reviewOnlyContainer ? "review" : "eligible",
      family: parent.name,
      supersededBy,
      evidence: ["version-siblings", `superseded-by:${supersededBy}`],
    })
  }

  // Prefixed versioned sibling groups (Playwright, Kotlin/Native, Gradle wrapper, Node, Binaryen, Android platforms, Extensions)
  const byFamily = new Map<string, { reviewOnly: boolean; entries: Array<{ node: DiskNode; version: ParsedVersion }> }>()
  for (const child of children) {
    if (!child.isDir) continue
    const match = parsePrefixedVersion(child.name, lowerPath)
    if (!match) continue
    const group = byFamily.get(match.family) ?? { reviewOnly: Boolean(match.reviewOnly), entries: [] }
    group.reviewOnly = group.reviewOnly || Boolean(match.reviewOnly)
    group.entries.push({ node: child, version: match.version })
    byFamily.set(match.family, group)
  }
  for (const [family, group] of byFamily) {
    for (const { entry, supersededBy } of selectSupersededVersions(group.entries)) {
      out.push({
        kind: "superseded-version",
        node: entry.node,
        bytes: entry.node.size,
        cleanup: group.reviewOnly || reviewOnlyContainer ? "review" : "eligible",
        family,
        supersededBy,
        evidence: ["version-siblings", `family:${family}`, `superseded-by:${supersededBy}`],
      })
    }
  }
}

function detectPathMaintenanceCommand(
  path: string,
  bytes: number,
  seen: Map<string, MaintenanceCommandSuggestion>,
) {
  if (bytes <= 0) return
  const lower = normalizedPath(path).toLowerCase()
  const record = (cmd: MaintenanceCommandSuggestion) => {
    const existing = seen.get(cmd.key)
    if (!existing || cmd.bytes > existing.bytes) seen.set(cmd.key, cmd)
  }

  if (/(?:\/library\/pnpm\/store|\/\.local\/share\/pnpm\/store|\/appdata\/local\/pnpm\/store|\/\.pnpm-store)$/.test(lower)) {
    record({
      key: "pnpm-store-prune",
      id: "pnpm-store-prune",
      commandLine: "pnpm store prune",
      sourcePath: path,
      bytes,
      tool: "pnpm",
      impact: "prune-cache",
    })
  } else if (/(?:\/\.npm|\/appdata\/(?:local|roaming)\/npm-cache)$/.test(lower)) {
    record({
      key: "npm-cache-clean",
      id: "npm-cache-clean",
      commandLine: "npm cache clean --force",
      sourcePath: path,
      bytes,
      tool: "npm",
      impact: "prune-cache",
    })
  } else if (/(?:\/\.cache\/uv|\/library\/caches\/uv|\/appdata\/local\/uv\/cache)$/.test(lower)) {
    record({
      key: "uv-cache-prune",
      id: "uv-cache-prune",
      commandLine: "uv cache prune",
      sourcePath: path,
      bytes,
      tool: "uv",
      impact: "prune-cache",
    })
  } else if (/\/library\/caches\/homebrew$/.test(lower)) {
    record({
      key: "brew-cleanup",
      id: "brew-cleanup",
      commandLine: "brew cleanup -s",
      sourcePath: path,
      bytes,
      tool: "homebrew",
      impact: "prune-cache",
    })
  } else if (/(?:\/library\/caches\/yarn|\/appdata\/local\/yarn\/cache|\/\.cache\/yarn)$/.test(lower)) {
    record({
      key: "yarn-cache-clean",
      id: "yarn-cache-clean",
      commandLine: "yarn cache clean",
      sourcePath: path,
      bytes,
      tool: "yarn",
      impact: "prune-cache",
    })
  } else if (/\/\.bun\/install\/cache$/.test(lower)) {
    record({
      key: "bun-pm-cache-rm",
      id: "bun-pm-cache-rm",
      commandLine: "bun pm cache rm",
      sourcePath: path,
      bytes,
      tool: "bun",
      impact: "prune-cache",
    })
  } else if (/(?:\/library\/caches\/go-build|\/\.cache\/go-build|\/appdata\/local\/go-build)$/.test(lower)) {
    record({
      key: "go-clean-cache",
      id: "go-clean-cache",
      commandLine: "go clean -cache",
      sourcePath: path,
      bytes,
      tool: "go",
      impact: "prune-cache",
    })
  } else if (/(?:\/library\/caches\/pip|\/\.cache\/pip|\/appdata\/local\/pip\/cache)$/.test(lower)) {
    record({
      key: "pip-cache-purge",
      id: "pip-cache-purge",
      commandLine: "pip cache purge",
      sourcePath: path,
      bytes,
      tool: "pip",
      impact: "prune-cache",
    })
  } else if (/\/library\/caches\/cocoapods$/.test(lower)) {
    record({
      key: "pod-cache-clean",
      id: "pod-cache-clean",
      commandLine: "pod cache clean --all",
      sourcePath: path,
      bytes,
      tool: "cocoapods",
      impact: "prune-cache",
    })
  } else if (/\/library\/developer\/coresimulator\/devices$/.test(lower)) {
    record({
      key: "xcrun-simctl-delete-unavailable",
      id: "xcrun-simctl-delete-unavailable",
      commandLine: "xcrun simctl delete unavailable",
      sourcePath: path,
      bytes,
      tool: "xcode",
      impact: "prune-cache",
    })
  }
}

function detectNodeMaintenanceCommand(node: DiskNode, seen: Map<string, MaintenanceCommandSuggestion>) {
  if (!node.isDir || node.size <= 0) return
  detectPathMaintenanceCommand(node.path, node.size, seen)
}

/** Suggest safe tool maintenance commands from flat inventory records (used by CLI & MCP). */
export function maintenanceCommandsForPaths(
  entries: ReadonlyArray<{ path: string; size: number }>,
): MaintenanceCommandSuggestion[] {
  const seen = new Map<string, MaintenanceCommandSuggestion>()
  for (const entry of entries) detectPathMaintenanceCommand(entry.path, entry.size, seen)
  return [...seen.values()].sort((a, b) => b.bytes - a.bytes || a.commandLine.localeCompare(b.commandLine))
}

/**
 * Walk a scanned tree and detect superseded versions, duplicate JDK vendors,
 * leftover archives/backups, orphaned staging dirs, app updater caches, large
 * SQLite databases, and actionable tool maintenance commands.
 */
export function analyzeCleanupInsights(
  root: DiskNode | null | undefined,
  options: CleanupInsightsOptions = {},
): CleanupInsightsReport {
  if (!root) return { items: [], commands: [] }
  const resolved: Required<CleanupInsightsOptions> = {
    sqliteMinBytes: options.sqliteMinBytes ?? DEFAULT_SQLITE_MIN_BYTES,
    sqliteVacuumMinBytes: options.sqliteVacuumMinBytes ?? DEFAULT_SQLITE_VACUUM_MIN_BYTES,
  }
  const items: CleanupInsight[] = []
  const commands: MaintenanceCommandSuggestion[] = []
  const toolCommands = new Map<string, MaintenanceCommandSuggestion>()

  function walk(node: DiskNode) {
    if (node.isOther) return
    detectNodeMaintenanceCommand(node, toolCommands)
    if (node.isDir && node.children.length > 0) {
      analyzeDirectoryChildren(node, items, commands, resolved)
      for (const child of node.children) walk(child)
    }
  }

  walk(root)

  const allCommands = new Map<string, MaintenanceCommandSuggestion>(toolCommands)
  for (const cmd of commands) {
    const existing = allCommands.get(cmd.key)
    if (!existing || cmd.bytes > existing.bytes) allCommands.set(cmd.key, cmd)
  }

  const byPath = new Map<string, CleanupInsight>()
  for (const item of items) {
    const key = normalizedPath(item.node.path)
    if (!byPath.has(key)) byPath.set(key, item)
  }

  return {
    items: [...byPath.values()].sort((a, b) => b.bytes - a.bytes || a.node.path.localeCompare(b.node.path)),
    commands: [...allCommands.values()].sort((a, b) => b.bytes - a.bytes || a.commandLine.localeCompare(b.commandLine)),
  }
}

/**
 * Look up the most relevant maintenance command for a specific path (for the
 * Cleanup Inspector contextual action).
 */
export function maintenanceCommandForPath(
  commands: readonly MaintenanceCommandSuggestion[],
  path: string,
): MaintenanceCommandSuggestion | undefined {
  const target = normalizedPath(path).toLowerCase()
  const targetSegs = pathSegments(target)
  return commands.find((cmd) => {
    const source = normalizedPath(cmd.sourcePath).toLowerCase()
    if (source === target) return true
    const sourceSegs = pathSegments(source)
    if (sourceSegs.length > targetSegs.length && targetSegs.every((seg, i) => sourceSegs[i] === seg)) {
      return cmd.impact === "prune-cache"
    }
    return false
  })
}
