import Store from "electron-store"
import electron from "electron"
import { existsSync, renameSync, rmSync } from "node:fs"
import { join } from "node:path"
import { readFile, rm, stat } from "node:fs/promises"

import { SETTINGS_STORE } from "./store-keys"

const cache = new Map<string, Store>()

// We cannot instantiate the electron-store at module load time because
// module import hoisting causes this to run before app.setPath("userData", ...)
// in index.ts has executed, which would result in files being written to the default directory
// (e.g. bad: %APPDATA%\desktop\disklizard.settings vs good: %APPDATA%\io.github.bernaferrari.disklizard.dev\disklizard.settings).
export function getStore(name = SETTINGS_STORE) {
  migrateLegacyStore(name)
  const cached = cache.get(name)
  if (cached) return cached
  const next = new Store({
    name,
    cwd: electron.app.getPath("userData"),
    fileExtension: "",
    accessPropertiesByDotNotation: false,
  })
  cache.set(name, next)
  return next
}

function migrateLegacyStore(name: string) {
  if (name !== SETTINGS_STORE) return
  const directory = electron.app.getPath("userData")
  const legacy = join(directory, "opencode.settings")
  const current = join(directory, name)
  if (!existsSync(legacy) || existsSync(current)) return
  renameSync(legacy, current)
}

export async function removeStoreFileIfEmpty(name: string) {
  if (await deleteStoreFileIfEmpty(electron.app.getPath("userData"), name)) cache.delete(name)
}

async function deleteStoreFileIfEmpty(userDataPath: string, name: string) {
  const file = join(userDataPath, name)
  const stats = await stat(file).catch(() => undefined)
  if (!stats?.isFile() || stats.size > 128) return false
  const raw = await readFile(file, "utf8").catch(() => undefined)
  if (raw === undefined) return false
  const empty = raw.trim() === "" || (() => {
    try {
      const parsed = JSON.parse(raw) as unknown
      return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) && Object.keys(parsed).length === 0
    } catch {
      return false
    }
  })()
  if (!empty) return false
  await rm(file, { force: true })
  return true
}

export function removeStoreFile(name: string) {
  rmSync(join(electron.app.getPath("userData"), name), { force: true })
  cache.delete(name)
}
