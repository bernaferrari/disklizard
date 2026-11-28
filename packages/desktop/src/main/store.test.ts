import { describe, expect, test } from "bun:test"
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { migrateLegacyStoreDirectory } from "./store"
import { SETTINGS_STORE } from "./store-keys"

describe("legacy settings migration", () => {
  test("renames an OpenCode settings file once", () => {
    const directory = mkdtempSync(join(tmpdir(), "disklizard-store-"))
    writeFileSync(join(directory, "opencode.settings"), '{"theme":"dark"}')
    expect(migrateLegacyStoreDirectory(directory, SETTINGS_STORE)).toBe(true)
    expect(readFileSync(join(directory, SETTINGS_STORE), "utf8")).toBe('{"theme":"dark"}')
    expect(existsSync(join(directory, "opencode.settings"))).toBe(false)
    expect(migrateLegacyStoreDirectory(directory, SETTINGS_STORE)).toBe(false)
  })

  test("keeps current settings authoritative and ignores legacy directories", () => {
    const directory = mkdtempSync(join(tmpdir(), "disklizard-store-"))
    writeFileSync(join(directory, SETTINGS_STORE), '{"theme":"light"}')
    writeFileSync(join(directory, "opencode.settings"), '{"theme":"dark"}')
    expect(migrateLegacyStoreDirectory(directory, SETTINGS_STORE)).toBe(false)
    expect(readFileSync(join(directory, SETTINGS_STORE), "utf8")).toBe('{"theme":"light"}')

    const second = mkdtempSync(join(tmpdir(), "disklizard-store-"))
    mkdirSync(join(second, "opencode.settings"))
    expect(migrateLegacyStoreDirectory(second, SETTINGS_STORE)).toBe(false)
    expect(existsSync(join(second, SETTINGS_STORE))).toBe(false)
  })
})
