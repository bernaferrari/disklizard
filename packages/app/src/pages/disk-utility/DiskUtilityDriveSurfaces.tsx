import { Button as ShadcnButton } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { Ellipsis, Eject, Network, FolderOpen, RotateCw, X } from "lucide-react"
import { useEffect, useId, useState } from "react"
import type { DiskDriveInfo } from "./types"
import { formatBytes, formatCount, shortBytes } from "./format"
import {
  formatScanDuration,
  formatScanRate,
  scanPerformance,
  type ScanPerformance,
} from "./scan-metrics"
import { diskLanguageText, useLanguage, usePlatform } from "./runtime"

import type { VolumeScanJob } from "./scan-jobs"
export type { VolumeScanJob } from "./scan-jobs"

export type VolumePressure = "ok" | "tight" | "critical"

export function volumeUsedRatio(used: number, total: number): number {
  if (!total || total <= 0) return 0
  return Math.min(1, Math.max(0, used / total))
}

export function volumePressure(used: number, total: number): VolumePressure {
  const ratio = volumeUsedRatio(used, total)
  if (ratio >= 0.9) return "critical"
  if (ratio >= 0.75) return "tight"
  return "ok"
}

export function volumeActionLabel(
  status?: VolumeScanJob["status"],
  hasRetainedMap = false
): string {
  if (status === "scanning") return diskLanguageText("disk.drive.action.cancel")
  if (status === "complete" || hasRetainedMap)
    return diskLanguageText("disk.drive.action.view")
  if (status === "failed") return diskLanguageText("disk.drive.action.retry")
  return diskLanguageText("disk.common.scan")
}

export function volumeKindLabel(
  type: DiskDriveInfo["type"]
): string | undefined {
  if (type === "removable") return diskLanguageText("disk.drive.kind.removable")
  if (type === "network") return diskLanguageText("disk.drive.kind.network")
  return undefined
}

export function volumePathVisible(path: string, name: string): boolean {
  const trimmed = path.replace(/[/\\]+$/, "")
  return trimmed.length > 0 && trimmed !== name && path !== "/" && path !== "\\"
}

export function isStartupVolume(path: string): boolean {
  return path === "/" || /^[a-zA-Z]:\\?$/.test(path)
}

export function volumeSubtitle(drive: DiskDriveInfo): string {
  const parts: string[] = []
  if (drive.total > 0) parts.push(formatBytes(drive.total))
  if (isStartupVolume(drive.path))
    parts.push(diskLanguageText("disk.drive.startup"))
  else {
    const kind = volumeKindLabel(drive.type)
    if (kind) parts.push(kind)
  }
  if (drive.sharedFree !== undefined) {
    parts.push(
      diskLanguageText("disk.drive.sharedContainerFree", {
        size: formatBytes(drive.sharedFree),
      })
    )
  }
  return parts.join(" ")
}

/** Available capacity is a display estimate; physical free/used remain scan facts. */
export function volumeAvailableBytes(drive: {
  total: number
  free: number
  available?: number
}) {
  const estimate = drive.available
  return Math.min(
    drive.total,
    Math.max(
      drive.free,
      Number.isFinite(estimate) && estimate! >= 0 ? estimate! : drive.free
    )
  )
}

/** A volume remains actionable while other volumes scan in parallel. */
export function VolumeRow(props: {
  drive: DiskDriveInfo
  job?: VolumeScanJob
  canStart: boolean
  primary?: boolean
  onScan: () => void
  onCancel: (id: string) => void
  onOpen: (job: VolumeScanJob) => void
  hasRetainedMap?: boolean
  onOpenRetainedMap?: () => void
}) {
  const language = useLanguage()
  const api = usePlatform().diskUtility
  const [volumeInfo, setVolumeInfo] = useState<{
    icon?: string
    canEject: boolean
  } | null>(null)
  const [ejecting, setEjecting] = useState(false)
  const [ejected, setEjected] = useState(false)
  const [actionError, setActionError] = useState(false)
  useEffect(() => {
    let current = true
    void api
      ?.getVolumeInfo?.(props.drive.path)
      .then((info) => {
        if (current) setVolumeInfo(info)
      })
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [api, props.drive.path])
  const eject = async () => {
    if (!api?.ejectVolume) return
    setEjecting(true)
    setActionError(false)
    try {
      const success = await api.ejectVolume(props.drive.path)
      setEjected(success)
      setActionError(!success)
    } catch {
      setActionError(true)
    } finally {
      setEjecting(false)
    }
  }
  const hasTotal = props.drive.total > 0
  const available = volumeAvailableBytes(props.drive)
  const displayUsed = Math.max(0, props.drive.total - available)
  const used = volumeUsedRatio(displayUsed, props.drive.total)
  const scanning = props.job?.status === "scanning"
  const complete = props.job?.status === "complete"
  const failed = props.job?.status === "failed"
  const canView = complete || (!scanning && !!props.hasRetainedMap)
  // Once a map exists the card goes back to answering "how full is this
  // disk?"; scan timing stays in the tooltip rather than replacing usage.
  const fill = scanning
    ? Math.max(0, Math.min(1, (props.job?.pct ?? 0) / 100))
    : used
  const completedPerformance = (() => {
    const job = props.job
    if (!job?.completedAt || job.source !== "scan") return undefined
    return scanPerformance(job.files, job.bytes, job.startedAt, job.completedAt)
  })()
  const activate = () => {
    if (scanning && props.job) {
      props.onCancel(props.job.id)
      return
    }
    if (complete && props.job) {
      props.onOpen(props.job)
      return
    }
    if (props.hasRetainedMap) {
      props.onOpenRetainedMap?.()
      return
    }
    if (props.canStart) props.onScan()
  }
  const disabled = !scanning && !canView && !failed && !props.canStart
  const subtitle =
    props.job?.status === "failed"
      ? props.job.error || language.t("disk.drive.stopped")
      : props.job?.status === "complete"
        ? volumeCompletionLabel(props.job.source, completedPerformance)
        : canView && !props.job
          ? language.t("disk.drive.mapReady")
          : props.job?.status === "scanning"
            ? language.t("disk.drive.scanningSummary", {
                files: formatCount(props.job.files),
                bytes: shortBytes(props.job.bytes),
              })
            : volumeSubtitle({ ...props.drive, sharedFree: undefined })

  if (ejected) return null
  const pressure = volumePressure(displayUsed, props.drive.total)
  const tint =
    props.drive.type === "removable" ? "var(--dl-external)" : "var(--dl-accent)"
  const barFill = scanning
    ? undefined
    : failed || pressure === "critical"
      ? "var(--dl-danger)"
      : pressure === "tight"
        ? "var(--dl-warning)"
        : tint
  const left =
    scanning || failed || (canView && !hasTotal)
      ? subtitle
      : hasTotal
        ? language.t("disk.ui.home.usedSpace", {
            used: formatBytes(displayUsed),
          })
        : volumeSubtitle({ ...props.drive, sharedFree: undefined })
  const right = scanning
    ? `${Math.floor(props.job?.pct ?? 0)}%`
    : canView && hasTotal
      ? complete && props.job
        ? volumeCompletionLabel(props.job.source)
        : language.t("disk.drive.mapReady")
      : hasTotal && !failed
        ? language.t("disk.ui.home.free", { free: formatBytes(available) })
        : undefined
  return (
    <div
      id={props.job ? `disklizard-volume-${props.job.id}` : undefined}
      data-scan-files={scanning ? props.job?.files : undefined}
      className="grid h-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-5 rounded-2xl border border-[var(--dl-separator)] bg-[var(--dl-panel)] p-6 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_6px_16px_-8px_rgb(0_0_0/0.12)]"
    >
      {volumeInfo?.icon ? (
        <img src={volumeInfo.icon} alt="" className="size-12 object-contain" />
      ) : (
        <VolumeGlyph type={props.drive.type} />
      )}
      <div className="min-w-0">
        <p
          title={props.drive.name}
          className="truncate text-[17px] font-semibold tracking-[-0.02em] text-text-strong"
        >
          {props.drive.name}
        </p>
        <p
          title={volumeSubtitle(props.drive)}
          className="truncate text-[13px] text-text-weak"
        >
          {volumeSubtitle({ ...props.drive, sharedFree: undefined })}
        </p>
      </div>
      <div className="flex items-center gap-1">
        <ShadcnButton
          type="button"
          data-disk-primary-action={props.primary ? "" : undefined}
          variant={
            (props.primary && !scanning) || canView ? "default" : "secondary"
          }
          size="lg"
          className="min-w-18 px-4 text-[14px] font-medium shadow-xs"
          disabled={disabled}
          title={disabled ? language.t("disk.drive.scanLimit") : undefined}
          aria-label={
            scanning
              ? language.t("disk.drive.cancelLabel", { name: props.drive.name })
              : canView
                ? language.t("disk.drive.viewLabel", { name: props.drive.name })
                : hasTotal
                  ? language.t("disk.drive.scanFreeLabel", {
                      name: props.drive.name,
                      free: formatBytes(available),
                    })
                  : language.t("disk.drive.scanLabel", {
                      name: props.drive.name,
                    })
          }
          onClick={activate}
        >
          {volumeActionLabel(props.job?.status, props.hasRetainedMap)}
        </ShadcnButton>
        {(api?.revealVolume || canView || volumeInfo?.canEject) && (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={language.t("disk.volume.actions")}
              className="grid size-9 place-items-center rounded-lg text-text-weak outline-none hover:bg-[var(--dl-well-strong)] hover:text-text-strong focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)]"
            >
              <Ellipsis className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canView && (
                <DropdownMenuItem
                  disabled={!props.canStart}
                  onClick={props.onScan}
                >
                  <RotateCw className="size-4" />
                  {language.t("disk.volume.rescan")}
                </DropdownMenuItem>
              )}
              {api?.revealVolume && (
                <>
                  {canView && <DropdownMenuSeparator />}
                  <DropdownMenuItem
                    onClick={() => {
                      void api.revealVolume!(props.drive.path)
                        .then((ok) => setActionError(!ok))
                        .catch(() => setActionError(true))
                    }}
                  >
                    <FolderOpen className="size-4" />
                    {language.t("disk.volume.finder")}
                  </DropdownMenuItem>
                </>
              )}
              {volumeInfo?.canEject && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    disabled={scanning || ejecting}
                    onClick={() => void eject()}
                  >
                    <Eject className="size-4" />
                    {language.t("disk.volume.eject", {
                      name: props.drive.name,
                    })}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {(hasTotal || scanning || failed || canView) && (
        <div className="col-span-full min-w-0">
          {(hasTotal || scanning) && (
            <div
              className="h-2 overflow-hidden rounded-full bg-[var(--dl-well-strong)]"
              role={scanning ? "progressbar" : undefined}
              aria-label={scanning ? props.drive.name : undefined}
              aria-valuemin={scanning ? 0 : undefined}
              aria-valuemax={scanning ? 100 : undefined}
              aria-valuenow={
                scanning ? Math.floor(props.job?.pct ?? 0) : undefined
              }
            >
              <div
                className="dl-volume-bar-fill h-full rounded-[inherit] transition-transform duration-300 ease-out"
                data-settled={canView ? "" : undefined}
                data-scanning={scanning ? "" : undefined}
                style={{
                  width: `${fill * 100}%`,
                  background: barFill,
                }}
              />
            </div>
          )}
          <div
            className="flex items-center justify-between gap-3 text-[13px] tabular-nums not-first:mt-2"
            title={
              props.job?.status === "complete" && completedPerformance
                ? language.t("disk.drive.completedTitle", {
                    duration: formatScanDuration(
                      completedPerformance.elapsedMs
                    ),
                    rate: formatScanRate(
                      completedPerformance.filesPerSecond,
                      "files"
                    ),
                  })
                : (props.job?.currentPath ?? props.drive.path)
            }
          >
            <span
              className={`min-w-0 break-words ${failed ? "text-[var(--dl-danger)]" : "text-text-weak"}`}
            >
              {left}
            </span>
            {right ? (
              <span className="shrink-0 font-medium text-text-strong">
                {right}
              </span>
            ) : null}
          </div>
        </div>
      )}
      {actionError && (
        <p role="alert" className="col-span-full w-full text-xs text-text-weak">
          {language.t("disk.volume.ejectFailed")}
        </p>
      )}
    </div>
  )
}

function VolumeGlyph({ type }: { type: DiskDriveInfo["type"] }) {
  const id = useId()
  if (type === "network")
    return <Network className="size-12 p-2 text-text-weak" aria-hidden />
  const external = type === "removable"
  return (
    <svg viewBox="0 0 48 48" className="size-12 drop-shadow-sm" aria-hidden>
      <defs>
        <linearGradient id={id} x2=".9" y2="1">
          <stop stopColor={external ? "#a6f4e6" : "#f2f6fc"} />
          <stop offset=".5" stopColor={external ? "#6ddac9" : "#d2dbe6"} />
          <stop offset="1" stopColor={external ? "#36ad9e" : "#a6b3c5"} />
        </linearGradient>
        <linearGradient id={`${id}-edge`}>
          <stop stopColor={external ? "#12615b" : "#596475"} />
          <stop offset=".1" stopColor={external ? "#259389" : "#929ead"} />
          <stop offset=".9" stopColor={external ? "#18756e" : "#64748a"} />
          <stop offset="1" stopColor={external ? "#135851" : "#475364"} />
        </linearGradient>
      </defs>
      <path
        d="M3 29 8 10Q9 6 13 6H35Q39 6 40 10L45 29V37Q45 41 41 41H7Q3 41 3 37Z"
        fill={`url(#${id}-edge)`}
      />
      <path
        d="M3 29 8 10Q9 6 13 6H35Q39 6 40 10L45 29Q45 32 41 32H7Q3 32 3 29Z"
        fill={`url(#${id})`}
        stroke="white"
        strokeOpacity=".4"
      />
      <path
        d="M6 29.5h36"
        stroke="white"
        strokeOpacity=".3"
        strokeLinecap="round"
      />
      <circle cx="39" cy="36" r="2.3" fill="#142334" opacity=".4" />
      <rect
        x="7"
        y="35"
        width="20"
        height="2"
        rx="1"
        fill="#142334"
        opacity=".6"
      />
      <circle cx="39" cy="36" r="1.5" fill="#adffce" />
    </svg>
  )
}

/** Never turn a cached-map restore or a delta refresh into an invented speed claim. */
export function volumeCompletionLabel(
  source: VolumeScanJob["source"],
  performance?: ScanPerformance
): string {
  if (source === "snapshot") return diskLanguageText("disk.drive.restored")
  if (source === "delta") return diskLanguageText("disk.drive.updated")
  if (source === "scan" && performance) {
    return diskLanguageText("disk.drive.performance", {
      duration: formatScanDuration(performance.elapsedMs),
      rate: formatScanRate(performance.filesPerSecond, "files"),
    })
  }
  return diskLanguageText("disk.drive.mapReady")
}

/** Recommendations live with the inspector controls instead of obscuring the map. */

/**
 * A folder scan running (or finished) in the background. It mirrors the
 * volume card's anatomy — identity, live progress, one primary action — so
 * several scans read as one family on the Volumes screen.
 */
export function FolderJobRow(props: {
  job: VolumeScanJob
  onCancel: (id: string) => void
  onOpen: (job: VolumeScanJob) => void
  onClose: (id: string) => void
}) {
  const language = useLanguage()
  const { job } = props
  const scanning = job.status === "scanning"
  const failed = job.status === "failed"
  const summary = failed
    ? job.error || language.t("disk.drive.stopped")
    : language.t("disk.drive.scanningSummary", {
        files: formatCount(job.files),
        bytes: shortBytes(job.bytes),
      })
  return (
    <div
      className="flex items-center gap-5 px-6 py-4"
      data-scan-files={scanning ? job.files : undefined}
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--dl-well-strong)] text-text-weak">
        <FolderOpen className="size-5" strokeWidth={1.75} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-2">
          <p className="truncate text-[14px] font-medium text-text-strong">
            {job.label}
          </p>
          <span
            className="min-w-0 truncate text-[12px] text-text-weaker"
            title={job.sourcePath}
          >
            {job.sourcePath}
          </span>
        </div>
        <div
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--dl-well-strong)]"
          role={scanning ? "progressbar" : undefined}
          aria-label={scanning ? job.label : undefined}
          aria-valuemin={scanning ? 0 : undefined}
          aria-valuemax={scanning ? 100 : undefined}
          aria-valuenow={scanning ? Math.floor(job.pct) : undefined}
        >
          <div
            className="dl-volume-bar-fill h-full rounded-[inherit] transition-transform duration-300 ease-out"
            data-scanning={scanning ? "" : undefined}
            style={{
              // Folders have no known total; a running scan shows a live
              // sheen across the bar instead of a fake percentage.
              width: scanning ? `${Math.max(12, job.pct)}%` : "100%",
              background: failed
                ? "var(--dl-danger)"
                : scanning
                  ? undefined
                  : "var(--dl-positive)",
            }}
          />
        </div>
        <p
          className={`mt-1.5 truncate text-[12px] tabular-nums ${failed ? "text-[var(--dl-danger)]" : "text-text-weak"}`}
        >
          {summary}
        </p>
      </div>
      <div className="flex w-[130px] shrink-0 items-center gap-1.5">
        {!failed ? (
          <ShadcnButton
            type="button"
            variant={scanning ? "secondary" : "default"}
            size="lg"
            className="w-[88px]"
            aria-label={
              scanning
                ? language.t("disk.drive.cancelLabel", { name: job.label })
                : language.t("disk.drive.viewLabel", { name: job.label })
            }
            onClick={() =>
              scanning ? props.onCancel(job.id) : props.onOpen(job)
            }
          >
            {volumeActionLabel(job.status)}
          </ShadcnButton>
        ) : null}
        {!scanning ? (
          <button
            type="button"
            className="ml-auto grid size-9 place-items-center rounded-lg text-text-weak outline-none hover:bg-[var(--dl-well-strong)] hover:text-text-strong focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)]"
            aria-label={language.t("disk.drive.closeMap", { name: job.label })}
            title={language.t("disk.drive.closeMap", { name: job.label })}
            onClick={() => props.onClose(job.id)}
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>
    </div>
  )
}
