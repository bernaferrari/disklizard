import { useState } from "react"
import { Check, Copy, Play, Terminal } from "lucide-react"
import type {
  MaintenanceCommandRequest,
  MaintenanceCommandSuggestion,
} from "@disklizard/core/browser"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { formatBytes } from "./format"
import { useLanguage, type DiskLanguageKey } from "./runtime"

export type MaintenanceCommandOutcome = {
  ok: boolean
  id: string
  commandLine: string
  exitCode: number | null
  stdout: string
  stderr: string
  durationMs: number
}

export type RunMaintenanceCommand = (
  request: MaintenanceCommandRequest
) => Promise<MaintenanceCommandOutcome>

const DEFAULT_VISIBLE_COMMANDS = 4

const IMPACT_LABEL: Record<
  MaintenanceCommandSuggestion["impact"],
  DiskLanguageKey
> = {
  "prune-cache": "disk.ui.cleanup.commands.impact.prune-cache",
  "uninstall-version": "disk.ui.cleanup.commands.impact.uninstall-version",
  "compact-database": "disk.ui.cleanup.commands.impact.compact-database",
}

function summarizeOutput(outcome: MaintenanceCommandOutcome): string {
  const raw = (outcome.ok ? outcome.stdout : outcome.stderr || outcome.stdout)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  return raw.at(-1) ?? ""
}

function formatDuration(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return ""
  if (durationMs < 1000) return `${Math.round(durationMs)}ms`
  return `${(durationMs / 1000).toFixed(1)}s`
}

export function MaintenanceCommandRow(props: {
  command: MaintenanceCommandSuggestion
  compact?: boolean
  onRun?: RunMaintenanceCommand
}) {
  const language = useLanguage()
  const { command } = props
  const [confirming, setConfirming] = useState(false)
  const [running, setRunning] = useState(false)
  const [copied, setCopied] = useState(false)
  const [outcome, setOutcome] = useState<MaintenanceCommandOutcome>()

  async function handleCopy() {
    try {
      await navigator.clipboard?.writeText(command.commandLine)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard may be unavailable in headless/restricted contexts.
    }
  }

  async function handleRun() {
    if (!props.onRun || running) return
    setConfirming(false)
    setRunning(true)
    try {
      const result = await props.onRun({
        id: command.id,
        target: command.target,
      })
      setOutcome(result)
    } catch (error) {
      setOutcome({
        ok: false,
        id: command.id,
        commandLine: command.commandLine,
        exitCode: null,
        stdout: "",
        stderr: error instanceof Error ? error.message : String(error),
        durationMs: 0,
      })
    } finally {
      setRunning(false)
    }
  }

  const outputLine = outcome ? summarizeOutput(outcome) : ""
  const durationLabel = outcome ? formatDuration(outcome.durationMs) : ""

  return (
    <div
      className={cn(
        "rounded-lg border border-[var(--dl-separator)] bg-[var(--dl-panel)]",
        props.compact ? "p-3" : "px-3.5 py-2.5"
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[12px] leading-5 font-medium break-all text-text-strong select-text">
            {command.commandLine}
          </p>
          <p className="mt-0.5 text-[12px] leading-4 text-text-weak tabular-nums">
            {language.t(IMPACT_LABEL[command.impact])} ·{" "}
            {formatBytes(command.bytes)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {confirming ? (
            <>
              <Button
                type="button"
                size="sm"
                className="h-7 px-2.5 text-[12px]"
                disabled={running}
                onClick={() => void handleRun()}
              >
                {language.t("disk.ui.cleanup.commands.confirm")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[12px]"
                onClick={() => setConfirming(false)}
              >
                {language.t("disk.ui.cleanup.commands.cancel")}
              </Button>
            </>
          ) : (
            <>
              {props.onRun ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-7 gap-1 px-2.5 text-[12px] text-text-strong"
                  disabled={running}
                  onClick={() => setConfirming(true)}
                >
                  <Play className="size-3" aria-hidden />
                  {language.t(
                    running
                      ? "disk.ui.cleanup.commands.running"
                      : "disk.ui.cleanup.commands.run"
                  )}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-[12px]"
                onClick={() => void handleCopy()}
              >
                {copied ? (
                  <Check className="size-3" aria-hidden />
                ) : (
                  <Copy className="size-3" aria-hidden />
                )}
                {language.t(
                  copied
                    ? "disk.ui.cleanup.commands.copied"
                    : "disk.ui.cleanup.commands.copy"
                )}
              </Button>
            </>
          )}
        </div>
      </div>
      {outcome ? (
        <p
          className={cn(
            "mt-2 border-t border-[var(--dl-separator)] pt-1.5 text-[12px] leading-4 tabular-nums",
            outcome.ok ? "text-text-weak" : "text-destructive"
          )}
        >
          <span className="font-medium">
            {language.t(
              outcome.ok
                ? "disk.ui.cleanup.commands.done"
                : "disk.ui.cleanup.commands.failed"
            )}
          </span>
          {durationLabel ? ` (${durationLabel})` : null}
          {outputLine ? ` · ${outputLine}` : null}
        </p>
      ) : null}
    </div>
  )
}

export function CleanupCommandsPanel(props: {
  commands: readonly MaintenanceCommandSuggestion[]
  onRun?: RunMaintenanceCommand
}) {
  const language = useLanguage()
  const [expanded, setExpanded] = useState(false)
  if (props.commands.length === 0) return null
  const visible = expanded
    ? props.commands
    : props.commands.slice(0, DEFAULT_VISIBLE_COMMANDS)
  const totalBytes = props.commands.reduce((sum, cmd) => sum + cmd.bytes, 0)
  return (
    <section
      aria-label={language.t("disk.ui.cleanup.commands.title")}
      className="mb-5 rounded-xl border border-[var(--dl-separator)] bg-[var(--dl-well)]/45 p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[var(--dl-panel)] text-text-strong">
            <Terminal className="size-3.5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="text-[14px] leading-5 font-semibold text-text-strong">
              {language.t("disk.ui.cleanup.commands.title")}
            </h2>
            <p className="mt-0.5 text-[12px] leading-4 text-text-weak">
              {language.t(
                props.onRun
                  ? "disk.ui.cleanup.commands.subtitle"
                  : "disk.ui.cleanup.commands.unavailable"
              )}
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-md bg-[var(--dl-panel)] px-2 py-0.5 text-[12px] font-medium text-text-weak tabular-nums">
          {formatBytes(totalBytes)}
        </span>
      </div>
      <div className="mt-3 space-y-2">
        {visible.map((command) => (
          <MaintenanceCommandRow
            key={command.key}
            command={command}
            onRun={props.onRun}
          />
        ))}
      </div>
      {props.commands.length > DEFAULT_VISIBLE_COMMANDS ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-2 h-7 px-2 text-[12px] text-text-weak"
          onClick={() => setExpanded((current) => !current)}
        >
          {expanded
            ? language.t("disk.ui.cleanup.showFewer")
            : language.t("disk.ui.cleanup.showAll", {
                count: props.commands.length,
              })}
        </Button>
      ) : null}
    </section>
  )
}
