import { execFile } from "node:child_process"
import { stat } from "node:fs/promises"
import { homedir } from "node:os"
import { delimiter, isAbsolute, join } from "node:path"
import type { MaintenanceCommandId, MaintenanceCommandRequest } from "@disklizard/core"

export type MaintenanceCommandResult = {
  ok: boolean
  id: MaintenanceCommandId
  commandLine: string
  exitCode: number | null
  stdout: string
  stderr: string
  durationMs: number
}

const VALID_IDS = new Set<MaintenanceCommandId>([
  "pnpm-store-prune",
  "npm-cache-clean",
  "uv-cache-prune",
  "brew-cleanup",
  "yarn-cache-clean",
  "bun-pm-cache-rm",
  "go-clean-cache",
  "pip-cache-purge",
  "pod-cache-clean",
  "xcrun-simctl-delete-unavailable",
  "rustup-toolchain-uninstall",
  "sqlite-vacuum",
])

const SAFE_TOOLCHAIN_RE = /^(?:\d+\.\d+(?:\.\d+)?|nightly-\d{4}-\d{2}-\d{2})-[A-Za-z0-9._-]+$/
const SQLITE_FILE_RE = /\.(?:sqlite|sqlite3|db)$/i
const MAX_OUTPUT_CHARS = 16_000
const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000

export type ResolvedMaintenanceCommand = {
  id: MaintenanceCommandId
  program: string
  args: string[]
  commandLine: string
}

export function parseMaintenanceCommandRequest(value: unknown): MaintenanceCommandRequest {
  if (!value || typeof value !== "object") throw new Error("Invalid maintenance command request")
  const raw = value as Record<string, unknown>
  if (typeof raw.id !== "string" || !VALID_IDS.has(raw.id as MaintenanceCommandId)) {
    throw new Error("Unsupported maintenance command")
  }
  const id = raw.id as MaintenanceCommandId
  const target = raw.target === undefined ? undefined : typeof raw.target === "string" ? raw.target : undefined
  if (raw.target !== undefined && typeof raw.target !== "string") {
    throw new Error("Invalid maintenance command target")
  }
  return { id, target }
}

export async function resolveMaintenanceCommand(
  request: MaintenanceCommandRequest,
  checkFile: (path: string) => Promise<{ isFile(): boolean }> = (path) => stat(path),
): Promise<ResolvedMaintenanceCommand> {
  switch (request.id) {
    case "pnpm-store-prune":
      return { id: request.id, program: "pnpm", args: ["store", "prune"], commandLine: "pnpm store prune" }
    case "npm-cache-clean":
      return {
        id: request.id,
        program: "npm",
        args: ["cache", "clean", "--force"],
        commandLine: "npm cache clean --force",
      }
    case "uv-cache-prune":
      return { id: request.id, program: "uv", args: ["cache", "prune"], commandLine: "uv cache prune" }
    case "brew-cleanup":
      return { id: request.id, program: "brew", args: ["cleanup", "-s"], commandLine: "brew cleanup -s" }
    case "yarn-cache-clean":
      return { id: request.id, program: "yarn", args: ["cache", "clean"], commandLine: "yarn cache clean" }
    case "bun-pm-cache-rm":
      return { id: request.id, program: "bun", args: ["pm", "cache", "rm"], commandLine: "bun pm cache rm" }
    case "go-clean-cache":
      return { id: request.id, program: "go", args: ["clean", "-cache"], commandLine: "go clean -cache" }
    case "pip-cache-purge":
      return { id: request.id, program: "pip", args: ["cache", "purge"], commandLine: "pip cache purge" }
    case "pod-cache-clean":
      return { id: request.id, program: "pod", args: ["cache", "clean", "--all"], commandLine: "pod cache clean --all" }
    case "xcrun-simctl-delete-unavailable":
      return {
        id: request.id,
        program: "xcrun",
        args: ["simctl", "delete", "unavailable"],
        commandLine: "xcrun simctl delete unavailable",
      }
    case "rustup-toolchain-uninstall": {
      const target = request.target?.trim() ?? ""
      if (!SAFE_TOOLCHAIN_RE.test(target)) {
        throw new Error("Invalid Rust toolchain name; only pinned semver or dated nightly toolchains may be removed")
      }
      return {
        id: request.id,
        program: "rustup",
        args: ["toolchain", "uninstall", target],
        commandLine: `rustup toolchain uninstall ${target}`,
      }
    }
    case "sqlite-vacuum": {
      const target = request.target?.trim() ?? ""
      if (!target || target.includes("\0") || !isAbsolute(target) || !SQLITE_FILE_RE.test(target)) {
        throw new Error("Invalid SQLite database path")
      }
      const info = await checkFile(target)
      if (!info.isFile()) throw new Error("SQLite target must be a regular file")
      return {
        id: request.id,
        program: "sqlite3",
        args: [target, "PRAGMA wal_checkpoint(TRUNCATE); VACUUM;"],
        commandLine: `sqlite3 "${target}" "PRAGMA wal_checkpoint(TRUNCATE); VACUUM;"`,
      }
    }
  }
}

export function augmentedToolPath(currentPath = process.env.PATH ?? "", home = homedir()): string {
  const extras =
    process.platform === "win32"
      ? [join(home, ".cargo", "bin"), join(home, ".bun", "bin"), join(home, ".local", "bin")]
      : [
          "/opt/homebrew/bin",
          "/opt/homebrew/sbin",
          "/usr/local/bin",
          join(home, ".cargo", "bin"),
          join(home, ".local", "bin"),
          join(home, ".bun", "bin"),
          join(home, "Library", "pnpm"),
        ]
  const parts = currentPath.split(delimiter).filter(Boolean)
  for (const extra of extras) {
    if (!parts.includes(extra)) parts.push(extra)
  }
  return parts.join(delimiter)
}

function truncateOutput(text: string): string {
  if (text.length <= MAX_OUTPUT_CHARS) return text
  return `${text.slice(0, MAX_OUTPUT_CHARS)}\n… (truncated)`
}

export async function runMaintenanceCommand(
  input: unknown,
  options: { timeoutMs?: number } = {},
): Promise<MaintenanceCommandResult> {
  const request = parseMaintenanceCommandRequest(input)
  const resolved = await resolveMaintenanceCommand(request)
  const started = Date.now()
  return await new Promise<MaintenanceCommandResult>((resolve) => {
    execFile(
      resolved.program,
      resolved.args,
      {
        shell: false,
        timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        maxBuffer: 4 * 1024 * 1024,
        env: { ...process.env, PATH: augmentedToolPath() },
      },
      (error, stdout, stderr) => {
        const durationMs = Date.now() - started
        const code =
          error && typeof (error as NodeJS.ErrnoException & { code?: unknown }).code === "number"
            ? ((error as unknown as { code: number }).code)
            : error
              ? null
              : 0
        const errText = stderr || (error && !stdout ? error.message : "")
        resolve({
          ok: !error,
          id: resolved.id,
          commandLine: resolved.commandLine,
          exitCode: code,
          stdout: truncateOutput(String(stdout ?? "").trim()),
          stderr: truncateOutput(String(errText ?? "").trim()),
          durationMs,
        })
      },
    )
  })
}
