import { describe, expect, test } from "bun:test"
import { analyzeCleanupInsights, maintenanceCommandForPath } from "./cleanup-insights"
import type { DiskNode } from "./types"

function dir(name: string, path: string, size: number, children: DiskNode[] = [], modifiedAt?: number): DiskNode {
  return { name, path, size, isDir: true, children, ext: "", modifiedAt }
}

function file(name: string, path: string, size: number, ext = "", modifiedAt?: number): DiskNode {
  return { name, path, size, isDir: false, children: [], ext, modifiedAt }
}

describe("cleanup insights analyzer", () => {
  test("detects superseded CLI tool versions in .t3/tools, claude/versions, and cursor-agent/versions", () => {
    const home = dir("dev", "/Users/dev", 5_000, [
      dir(".t3", "/Users/dev/.t3", 2_000, [
        dir("tools", "/Users/dev/.t3/tools", 2_000, [
          dir("github-copilot-cli", "/Users/dev/.t3/tools/github-copilot-cli", 1_000, [
            dir("1.0.117", "/Users/dev/.t3/tools/github-copilot-cli/1.0.117", 300),
            dir("1.0.126", "/Users/dev/.t3/tools/github-copilot-cli/1.0.126", 350),
            dir("1.0.127", "/Users/dev/.t3/tools/github-copilot-cli/1.0.127", 350),
          ]),
          dir("devin", "/Users/dev/.t3/tools/devin", 1_000, [
            dir("3000.14.30821", "/Users/dev/.t3/tools/devin/3000.14.30821", 400),
            dir("3000.17.20", "/Users/dev/.t3/tools/devin/3000.17.20", 600),
          ]),
        ]),
      ]),
      dir(".local", "/Users/dev/.local", 2_000, [
        dir("share", "/Users/dev/.local/share", 2_000, [
          dir("claude", "/Users/dev/.local/share/claude", 1_000, [
            dir("versions", "/Users/dev/.local/share/claude/versions", 1_000, [
              file("2.1.337", "/Users/dev/.local/share/claude/versions/2.1.337", 400),
              file("2.1.348", "/Users/dev/.local/share/claude/versions/2.1.348", 600),
            ]),
          ]),
          dir("cursor-agent", "/Users/dev/.local/share/cursor-agent", 1_000, [
            dir("versions", "/Users/dev/.local/share/cursor-agent/versions", 1_000, [
              dir(".2026.06.11-03-15-00-241fc09", "/Users/dev/.local/share/cursor-agent/versions/.2026.06.11-03-15-00-241fc09", 400),
              dir("2026.12.04-3564be9", "/Users/dev/.local/share/cursor-agent/versions/2026.12.04-3564be9", 600),
            ]),
          ]),
        ]),
      ]),
    ])

    const report = analyzeCleanupInsights(home)
    const paths = report.items.map((item) => [item.node.path, item.kind, item.supersededBy])
    expect(paths).toContainEqual(["/Users/dev/.t3/tools/github-copilot-cli/1.0.117", "superseded-version", "1.0.127"])
    expect(paths).toContainEqual(["/Users/dev/.t3/tools/github-copilot-cli/1.0.126", "superseded-version", "1.0.127"])
    expect(paths).toContainEqual(["/Users/dev/.t3/tools/devin/3000.14.30821", "superseded-version", "3000.17.20"])
    expect(paths).toContainEqual(["/Users/dev/.local/share/claude/versions/2.1.337", "superseded-version", "2.1.348"])
    expect(paths).toContainEqual([
      "/Users/dev/.local/share/cursor-agent/versions/.2026.06.11-03-15-00-241fc09",
      "superseded-version",
      "2026.12.04-3564be9",
    ])
    // Newest versions are never flagged
    expect(report.items.some((i) => i.node.name === "1.0.127")).toBe(false)
    expect(report.items.some((i) => i.node.name === "2.1.348")).toBe(false)
  })

  test("detects Kotlin/Native, Playwright, Gradle wrapper, and VS Code extension duplicates while preserving Python minors", () => {
    const home = dir("dev", "/Users/dev", 10_000, [
      dir(".konan", "/Users/dev/.konan", 3_000, [
        dir("kotlin-native-prebuilt-macos-aarch64-2.4.20", "/Users/dev/.konan/kotlin-native-prebuilt-macos-aarch64-2.4.20", 1_000),
        dir("kotlin-native-prebuilt-macos-aarch64-2.5.0-Beta1", "/Users/dev/.konan/kotlin-native-prebuilt-macos-aarch64-2.5.0-Beta1", 1_000),
        dir("kotlin-native-prebuilt-macos-aarch64-2.5.0", "/Users/dev/.konan/kotlin-native-prebuilt-macos-aarch64-2.5.0", 1_000),
      ]),
      dir("Library", "/Users/dev/Library", 3_000, [
        dir("Caches", "/Users/dev/Library/Caches", 3_000, [
          dir("ms-playwright", "/Users/dev/Library/Caches/ms-playwright", 2_000, [
            dir("chromium-1248", "/Users/dev/Library/Caches/ms-playwright/chromium-1248", 500),
            dir("chromium-1255", "/Users/dev/Library/Caches/ms-playwright/chromium-1255", 500),
            dir("webkit-2370", "/Users/dev/Library/Caches/ms-playwright/webkit-2370", 500),
            dir("webkit-2405", "/Users/dev/Library/Caches/ms-playwright/webkit-2405", 500),
          ]),
          dir("bitwarden-updater", "/Users/dev/Library/Caches/bitwarden-updater", 500),
          dir("com.figma.Desktop.ShipIt", "/Users/dev/Library/Caches/com.figma.Desktop.ShipIt", 500),
        ]),
      ]),
      dir(".vscode", "/Users/dev/.vscode", 1_000, [
        dir("extensions", "/Users/dev/.vscode/extensions", 1_000, [
          dir(".3e1a31ac-be10-4fb9-aa5c-0d341ef31c06", "/Users/dev/.vscode/extensions/.3e1a31ac-be10-4fb9-aa5c-0d341ef31c06", 200),
          dir("github.vscode-pull-request-github-0.184.0", "/Users/dev/.vscode/extensions/github.vscode-pull-request-github-0.184.0", 400),
          dir("github.vscode-pull-request-github-0.188.0", "/Users/dev/.vscode/extensions/github.vscode-pull-request-github-0.188.0", 400),
        ]),
      ]),
      dir(".local", "/Users/dev/.local", 1_000, [
        dir("share", "/Users/dev/.local/share", 1_000, [
          dir("uv", "/Users/dev/.local/share/uv", 1_000, [
            dir("python", "/Users/dev/.local/share/uv/python", 1_000, [
              dir("cpython-3.11.15-macos-aarch64-none", "/Users/dev/.local/share/uv/python/cpython-3.11.15-macos-aarch64-none", 500),
              dir("cpython-3.12.13-macos-aarch64-none", "/Users/dev/.local/share/uv/python/cpython-3.12.13-macos-aarch64-none", 500),
            ]),
          ]),
        ]),
      ]),
    ])

    const report = analyzeCleanupInsights(home)
    const byPath = new Map(report.items.map((item) => [item.node.path, item]))

    // 2.5.0-Beta1 and 2.4.20 are both superseded by stable 2.5.0
    expect(byPath.get("/Users/dev/.konan/kotlin-native-prebuilt-macos-aarch64-2.5.0-Beta1")?.supersededBy).toBe(
      "kotlin-native-prebuilt-macos-aarch64-2.5.0",
    )
    expect(byPath.get("/Users/dev/.konan/kotlin-native-prebuilt-macos-aarch64-2.4.20")?.supersededBy).toBe(
      "kotlin-native-prebuilt-macos-aarch64-2.5.0",
    )
    expect(byPath.has("/Users/dev/.konan/kotlin-native-prebuilt-macos-aarch64-2.5.0")).toBe(false)

    // Playwright old builds + Library/Caches updaters
    expect(byPath.get("/Users/dev/Library/Caches/ms-playwright/chromium-1248")?.kind).toBe("superseded-version")
    expect(byPath.get("/Users/dev/Library/Caches/ms-playwright/webkit-2370")?.kind).toBe("superseded-version")
    expect(byPath.get("/Users/dev/Library/Caches/bitwarden-updater")?.kind).toBe("updater-cache")
    expect(byPath.get("/Users/dev/Library/Caches/com.figma.Desktop.ShipIt")?.kind).toBe("updater-cache")

    // VS Code orphaned UUID dir + older extension version
    expect(byPath.get("/Users/dev/.vscode/extensions/.3e1a31ac-be10-4fb9-aa5c-0d341ef31c06")?.kind).toBe(
      "orphaned-staging",
    )
    expect(byPath.get("/Users/dev/.vscode/extensions/github.vscode-pull-request-github-0.184.0")?.supersededBy).toBe(
      "github.vscode-pull-request-github-0.188.0",
    )

    // Distinct Python minor versions (3.11 vs 3.12) must NOT be treated as duplicates
    expect(byPath.has("/Users/dev/.local/share/uv/python/cpython-3.11.15-macos-aarch64-none")).toBe(false)
    expect(byPath.has("/Users/dev/.local/share/uv/python/cpython-3.12.13-macos-aarch64-none")).toBe(false)
  })

  test("detects duplicate Gradle JDK vendors, leftover tar.gz archives, .bak binaries, SQLite DBs, and tool commands", () => {
    const home = dir("dev", "/Users/dev", 500_000_000, [
      dir(".gradle", "/Users/dev/.gradle", 1_000, [
        dir("jdks", "/Users/dev/.gradle/jdks", 1_000, [
          dir("jetbrains_s_r_o_-21-aarch64-os_x.2", "/Users/dev/.gradle/jdks/jetbrains_s_r_o_-21-aarch64-os_x.2", 620),
          dir("eclipse_adoptium-21-aarch64-os_x.2", "/Users/dev/.gradle/jdks/eclipse_adoptium-21-aarch64-os_x.2", 335),
          file("jbrsdk-21.tar.gz", "/Users/dev/.gradle/jdks/jbrsdk-21.tar.gz", 358, ".gz"),
        ]),
      ]),
      dir(".rustup", "/Users/dev/.rustup", 1_000, [
        dir("toolchains", "/Users/dev/.rustup/toolchains", 1_000, [
          dir("stable-aarch64-apple-darwin", "/Users/dev/.rustup/toolchains/stable-aarch64-apple-darwin", 500),
          dir("1.99.1-aarch64-apple-darwin", "/Users/dev/.rustup/toolchains/1.99.1-aarch64-apple-darwin", 300),
          dir("nightly-aarch64-apple-darwin", "/Users/dev/.rustup/toolchains/nightly-aarch64-apple-darwin", 400),
          dir("nightly-2026-08-25-aarch64-apple-darwin", "/Users/dev/.rustup/toolchains/nightly-2026-08-25-aarch64-apple-darwin", 250),
        ]),
      ]),
      dir(".superconductor", "/Users/dev/.superconductor", 1_000, [
        dir("bin", "/Users/dev/.superconductor/bin", 1_000, [
          file("omp", "/Users/dev/.superconductor/bin/omp", 305),
          file("omp.1797128510280.19290.0.bak", "/Users/dev/.superconductor/bin/omp.1797128510280.19290.0.bak", 301, ".bak"),
        ]),
      ]),
      dir(".t3", "/Users/dev/.t3", 100_000_000, [
        dir("userdata", "/Users/dev/.t3/userdata", 100_000_000, [
          file("statev2.sqlite", "/Users/dev/.t3/userdata/statev2.sqlite", 80_000_000, ".sqlite"),
        ]),
      ]),
      dir("Library", "/Users/dev/Library", 20_000, [
        dir("pnpm", "/Users/dev/Library/pnpm", 10_000, [
          dir("store", "/Users/dev/Library/pnpm/store", 10_000),
        ]),
        dir("Caches", "/Users/dev/Library/Caches", 10_000, [
          dir("Homebrew", "/Users/dev/Library/Caches/Homebrew", 10_000),
        ]),
      ]),
      dir(".cache", "/Users/dev/.cache", 5_000, [
        dir("uv", "/Users/dev/.cache/uv", 5_000),
      ]),
      dir(".npm", "/Users/dev/.npm", 8_000),
    ])

    const report = analyzeCleanupInsights(home)
    const byPath = new Map(report.items.map((item) => [item.node.path, item]))

    expect(byPath.get("/Users/dev/.gradle/jdks/jbrsdk-21.tar.gz")?.kind).toBe("leftover-archive")
    expect(byPath.get("/Users/dev/.gradle/jdks/eclipse_adoptium-21-aarch64-os_x.2")?.kind).toBe("duplicate-jdk-vendor")
    expect(byPath.get("/Users/dev/.superconductor/bin/omp.1797128510280.19290.0.bak")).toMatchObject({
      kind: "leftover-backup",
      cleanup: "eligible",
      supersededBy: "omp",
    })
    expect(byPath.get("/Users/dev/.t3/userdata/statev2.sqlite")).toMatchObject({
      kind: "sqlite-database",
      cleanup: "review",
    })

    const cmdIds = report.commands.map((c) => c.commandLine)
    expect(cmdIds).toContain("pnpm store prune")
    expect(cmdIds).toContain("npm cache clean --force")
    expect(cmdIds).toContain("uv cache prune")
    expect(cmdIds).toContain("brew cleanup -s")
    expect(cmdIds).toContain("rustup toolchain uninstall 1.99.1-aarch64-apple-darwin")
    expect(cmdIds).toContain("rustup toolchain uninstall nightly-2026-08-25-aarch64-apple-darwin")
    expect(cmdIds).toContain('sqlite3 "/Users/dev/.t3/userdata/statev2.sqlite" "PRAGMA wal_checkpoint(TRUNCATE); VACUUM;"')

    expect(maintenanceCommandForPath(report.commands, "/Users/dev/Library/pnpm/store")?.id).toBe("pnpm-store-prune")
    expect(maintenanceCommandForPath(report.commands, "/Users/dev/.t3/userdata/statev2.sqlite")?.id).toBe("sqlite-vacuum")
  })

  test("protects latest stable beside a newer prerelease, detects Android SDK & JetBrains Toolbox DMGs, and suggests Go/pip/CocoaPods/CoreSimulator commands", () => {
    const home = dir("dev", "/Users/dev", 20_000_000, [
      dir("Library", "/Users/dev/Library", 20_000_000, [
        dir("Android", "/Users/dev/Library/Android", 8_000_000, [
          dir("sdk", "/Users/dev/Library/Android/sdk", 8_000_000, [
            dir("ndk", "/Users/dev/Library/Android/sdk/ndk", 5_000_000, [
              dir("28.2.13676358", "/Users/dev/Library/Android/sdk/ndk/28.2.13676358", 2_500_000),
              dir("30.0.16248370", "/Users/dev/Library/Android/sdk/ndk/30.0.16248370", 2_500_000),
              dir("29.0.14206865.incomplete-20260809", "/Users/dev/Library/Android/sdk/ndk/29.0.14206865.incomplete-20260809", 4_000),
            ]),
            dir("build-tools", "/Users/dev/Library/Android/sdk/build-tools", 2_000_000, [
              dir("34.0.0", "/Users/dev/Library/Android/sdk/build-tools/34.0.0", 500_000),
              dir("36.1.0", "/Users/dev/Library/Android/sdk/build-tools/36.1.0", 500_000),
              dir("37.0.0-rc1", "/Users/dev/Library/Android/sdk/build-tools/37.0.0-rc1", 500_000),
            ]),
            dir("platforms", "/Users/dev/Library/Android/sdk/platforms", 1_000_000, [
              dir("android-35", "/Users/dev/Library/Android/sdk/platforms/android-35", 500_000),
              dir("android-37.2", "/Users/dev/Library/Android/sdk/platforms/android-37.2", 500_000),
            ]),
          ]),
        ]),
        dir("Caches", "/Users/dev/Library/Caches", 5_000_000, [
          dir("JetBrains", "/Users/dev/Library/Caches/JetBrains", 3_000_000, [
            dir("Toolbox", "/Users/dev/Library/Caches/JetBrains/Toolbox", 3_000_000, [
              dir("download", "/Users/dev/Library/Caches/JetBrains/Toolbox/download", 3_000_000, [
                file("idea-263.dmg", "/Users/dev/Library/Caches/JetBrains/Toolbox/download/idea-263.dmg", 1_500_000, ".dmg"),
              ]),
            ]),
          ]),
          dir("go-build", "/Users/dev/Library/Caches/go-build", 80_000),
          dir("pip", "/Users/dev/Library/Caches/pip", 70_000),
          dir("CocoaPods", "/Users/dev/Library/Caches/CocoaPods", 90_000),
        ]),
        dir("Developer", "/Users/dev/Library/Developer", 7_000_000, [
          dir("CoreSimulator", "/Users/dev/Library/Developer/CoreSimulator", 7_000_000, [
            dir("Devices", "/Users/dev/Library/Developer/CoreSimulator/Devices", 7_000_000),
          ]),
        ]),
      ]),
    ])

    const report = analyzeCleanupInsights(home)
    const byPath = new Map(report.items.map((item) => [item.node.path, item]))

    // Android SDK: older NDK and platform are review-gated; .incomplete-* is eligible
    expect(byPath.get("/Users/dev/Library/Android/sdk/ndk/28.2.13676358")).toMatchObject({
      kind: "superseded-version",
      cleanup: "review",
      supersededBy: "30.0.16248370",
    })
    expect(byPath.get("/Users/dev/Library/Android/sdk/ndk/29.0.14206865.incomplete-20260809")).toMatchObject({
      kind: "orphaned-staging",
      cleanup: "eligible",
    })
    expect(byPath.get("/Users/dev/Library/Android/sdk/platforms/android-35")).toMatchObject({
      kind: "superseded-version",
      cleanup: "review",
      supersededBy: "android-37.2",
    })

    // Prerelease protection: 37.0.0-rc1 does NOT cause latest stable 36.1.0 to be flagged, only 34.0.0
    expect(byPath.has("/Users/dev/Library/Android/sdk/build-tools/37.0.0-rc1")).toBe(false)
    expect(byPath.has("/Users/dev/Library/Android/sdk/build-tools/36.1.0")).toBe(false)
    expect(byPath.get("/Users/dev/Library/Android/sdk/build-tools/34.0.0")).toMatchObject({
      kind: "superseded-version",
      cleanup: "review",
      supersededBy: "36.1.0",
    })

    // JetBrains Toolbox downloaded DMG
    expect(byPath.get("/Users/dev/Library/Caches/JetBrains/Toolbox/download/idea-263.dmg")).toMatchObject({
      kind: "updater-cache",
      cleanup: "eligible",
    })

    // Orphaned pnpm tool staging dir
    const pnpmHome = dir("dev", "/Users/dev", 500_000, [
      dir("Library", "/Users/dev/Library", 500_000, [
        dir("pnpm", "/Users/dev/Library/pnpm", 500_000, [
          dir(".tools", "/Users/dev/Library/pnpm/.tools", 500_000, [
            dir("@pnpm+exe", "/Users/dev/Library/pnpm/.tools/@pnpm+exe", 500_000, [
              dir("11.3.0_tmp_35865_0", "/Users/dev/Library/pnpm/.tools/@pnpm+exe/11.3.0_tmp_35865_0", 160_000),
            ]),
          ]),
        ]),
      ]),
    ])
    const pnpmReport = analyzeCleanupInsights(pnpmHome)
    expect(pnpmReport.items[0]).toMatchObject({
      kind: "orphaned-staging",
      cleanup: "eligible",
      family: "pnpm-tool-staging",
    })

    const cmdLines = report.commands.map((c) => c.commandLine)
    expect(cmdLines).toContain("go clean -cache")
    expect(cmdLines).toContain("pip cache purge")
    expect(cmdLines).toContain("pod cache clean --all")
    expect(cmdLines).toContain("xcrun simctl delete unavailable")
  })
})
