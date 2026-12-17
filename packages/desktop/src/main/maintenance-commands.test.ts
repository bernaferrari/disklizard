import { describe, expect, test } from "bun:test"
import { parseMaintenanceCommandRequest, resolveMaintenanceCommand } from "./maintenance-commands"

describe("maintenance commands allowlist", () => {
  test("resolves fixed tool commands with argv arrays", async () => {
    expect(await resolveMaintenanceCommand({ id: "pnpm-store-prune" })).toEqual({
      id: "pnpm-store-prune",
      program: "pnpm",
      args: ["store", "prune"],
      commandLine: "pnpm store prune",
    })
    expect(await resolveMaintenanceCommand({ id: "uv-cache-prune" })).toMatchObject({
      program: "uv",
      args: ["cache", "prune"],
    })
    expect(await resolveMaintenanceCommand({ id: "brew-cleanup" })).toMatchObject({
      program: "brew",
      args: ["cleanup", "-s"],
    })
    expect(await resolveMaintenanceCommand({ id: "go-clean-cache" })).toMatchObject({
      program: "go",
      args: ["clean", "-cache"],
    })
    expect(await resolveMaintenanceCommand({ id: "pip-cache-purge" })).toMatchObject({
      program: "pip",
      args: ["cache", "purge"],
    })
    expect(await resolveMaintenanceCommand({ id: "pod-cache-clean" })).toMatchObject({
      program: "pod",
      args: ["cache", "clean", "--all"],
    })
    expect(await resolveMaintenanceCommand({ id: "xcrun-simctl-delete-unavailable" })).toMatchObject({
      program: "xcrun",
      args: ["simctl", "delete", "unavailable"],
    })
  })

  test("allows only pinned rustup toolchains and refuses active channel names or shell injection", async () => {
    expect(
      await resolveMaintenanceCommand({
        id: "rustup-toolchain-uninstall",
        target: "1.99.1-aarch64-apple-darwin",
      }),
    ).toMatchObject({
      program: "rustup",
      args: ["toolchain", "uninstall", "1.99.1-aarch64-apple-darwin"],
    })
    expect(
      await resolveMaintenanceCommand({
        id: "rustup-toolchain-uninstall",
        target: "nightly-2026-08-25-aarch64-apple-darwin",
      }),
    ).toMatchObject({
      program: "rustup",
      args: ["toolchain", "uninstall", "nightly-2026-08-25-aarch64-apple-darwin"],
    })
    await expect(
      resolveMaintenanceCommand({
        id: "rustup-toolchain-uninstall",
        target: "stable-aarch64-apple-darwin",
      }),
    ).rejects.toThrow()
    await expect(
      resolveMaintenanceCommand({
        id: "rustup-toolchain-uninstall",
        target: "1.99.1; rm -rf /",
      }),
    ).rejects.toThrow()
  })

  test("validates sqlite-vacuum paths strictly", async () => {
    const resolved = await resolveMaintenanceCommand(
      { id: "sqlite-vacuum", target: "/Users/dev/.t3/userdata/statev2.sqlite" },
      async () => ({ isFile: () => true }),
    )
    expect(resolved).toMatchObject({
      program: "sqlite3",
      args: ["/Users/dev/.t3/userdata/statev2.sqlite", "PRAGMA wal_checkpoint(TRUNCATE); VACUUM;"],
    })

    await expect(
      resolveMaintenanceCommand(
        { id: "sqlite-vacuum", target: "relative/state.sqlite" },
        async () => ({ isFile: () => true }),
      ),
    ).rejects.toThrow()
    await expect(
      resolveMaintenanceCommand(
        { id: "sqlite-vacuum", target: "/Users/dev/notes.txt" },
        async () => ({ isFile: () => true }),
      ),
    ).rejects.toThrow()
  })

  test("rejects unknown command ids", () => {
    expect(() => parseMaintenanceCommandRequest({ id: "rm-rf" })).toThrow()
    expect(() => parseMaintenanceCommandRequest(null)).toThrow()
  })
})
