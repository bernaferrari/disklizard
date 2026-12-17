import { Button } from "@/components/dl/button"
import { ChevronRight, FolderOpen, ShieldAlert } from "lucide-react"
import { Icon } from "@/components/dl/icon"
import { ScrollView } from "@/components/dl/scroll-view"
import type {
  DiskDriveInfo,
  DiskStorageDiagnostics as StorageDiagnosticsValue,
  DiskStorageLocation,
} from "./types"
import type { DiskCleanupLock, DiskPinnedLocation } from "./types"
import { DriveFallback } from "./DiskUtilityEmptyStates"
import {
  FolderJobRow,
  VolumeRow,
  type VolumeScanJob,
} from "./DiskUtilityDriveSurfaces"
import { PinnedLocationCard } from "./PinnedLocationCard"
import { StorageDiagnostics, storageAccessGuidance } from "./StorageDiagnostics"
import { useLanguage, usePlatform } from "./runtime"
import { diskPathEquals } from "./storage"

export type OpenMapSummary = {
  id: string
  label: string
  sourcePath: string
}

/** The volume landing surface is presentation-only; scan/session ownership stays in the page controller. */
export function DriveOverview(props: {
  drives: readonly DiskDriveInfo[]
  loading: boolean
  error?: string
  runningScans: number
  maxParallelScans: number
  diagnostics?: StorageDiagnosticsValue
  diagnosticsError?: boolean
  openMaps: readonly OpenMapSummary[]
  pinnedLocations: readonly DiskPinnedLocation[]
  jobForDrive: (drive: DiskDriveInfo) => VolumeScanJob | undefined
  onChooseFolder: () => void
  onScanDrive: (drive: DiskDriveInfo) => void
  onCancelDrive: (id: string) => void
  onOpenDrive: (job: VolumeScanJob) => void
  /** Folder scans running or finished in the background. */
  folderJobs: readonly VolumeScanJob[]
  onCloseJob: (id: string) => void
  canViewLocation: (path: string) => boolean
  onActivateStorageLocation: (location: DiskStorageLocation) => void
  onOpenAccessSettings: () => void
  onRetryDiagnostics: () => void
  onOpenMap: (map: OpenMapSummary) => void
  onCloseMap: (map: OpenMapSummary) => void
  onActivatePinnedLocation: (location: DiskPinnedLocation) => void
  onRemovePinnedLocation: (location: DiskPinnedLocation) => void
  cleanupLocks?: readonly DiskCleanupLock[]
  onUnlockCleanupLock?: (location: DiskCleanupLock) => void
}) {
  const language = useLanguage()
  const platform = usePlatform()
  const accessGuidance = props.diagnostics
    ? storageAccessGuidance(props.diagnostics)
    : undefined
  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Reserve the scrollbar on both edges so centered content stays
          centered when the home screen overflows (native macOS scrollbars). */}
      <ScrollView className="min-h-0 flex-1 [scrollbar-gutter:stable_both-edges]">
        {!props.loading && props.drives.length > 0 ? (
          <div
            className={`mx-auto flex min-h-full w-full flex-col justify-center px-6 pt-8 pb-[clamp(32px,10vh,112px)] ${props.drives.length === 1 ? "max-w-[624px]" : "max-w-[864px]"}`}
          >
            <header className="mb-8 text-center">
              <h1 className="text-[30px] leading-tight font-semibold tracking-[-0.03em] text-text-strong">
                {language.t("disk.ui.home.title")}
              </h1>
              <p className="mt-2 text-[15px] text-text-weak">
                {language.t("disk.ui.home.subtitle")}
              </p>
            </header>
            <section
              aria-label={language.t("disk.drive.volumes")}
              className="grid gap-4"
            >
              <div className="flex flex-wrap gap-4">
                {props.drives.map((drive, index) => {
                  const retainedMap = props.openMaps.find((map) =>
                    diskPathEquals(map.sourcePath, drive.path, platform.os)
                  )
                  return (
                    <div
                      key={drive.path}
                      className="min-w-0 grow basis-[370px] animate-in duration-200 fill-mode-both fade-in empty:hidden"
                      style={{
                        animationDelay: `${Math.min(90, index * 30)}ms`,
                      }}
                    >
                      <VolumeRow
                        drive={drive}
                        job={props.jobForDrive(drive)}
                        primary={index === 0}
                        canStart={props.runningScans < props.maxParallelScans}
                        onScan={() => props.onScanDrive(drive)}
                        onCancel={props.onCancelDrive}
                        onOpen={props.onOpenDrive}
                        hasRetainedMap={!!retainedMap}
                        onOpenRetainedMap={() => {
                          if (retainedMap) props.onOpenMap(retainedMap)
                        }}
                      />
                    </div>
                  )
                })}
              </div>
              <button
                type="button"
                className="mt-2 inline-flex min-h-11 items-center gap-2.5 justify-self-center rounded-xl border border-[var(--dl-separator)] bg-[var(--dl-panel)] px-4 text-[14px] font-medium text-text-strong shadow-[0_1px_3px_rgb(0_0_0/0.05)] transition-[background-color,box-shadow,transform] outline-none hover:bg-[var(--dl-well)] focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)] active:scale-[0.98]"
                onClick={props.onChooseFolder}
              >
                <FolderOpen
                  className="size-[18px] text-[var(--dl-accent)]"
                  aria-hidden
                />
                {language.t("disk.ui.home.folder")}
                {platform.os && platform.os !== "linux" && (
                  <kbd
                    aria-hidden
                    className="ml-1 rounded-md bg-[var(--dl-well)] px-1.5 py-0.5 font-sans text-[12px] font-medium tracking-wide text-text-weak"
                  >
                    {platform.os === "macos" ? "⌘O" : "Ctrl O"}
                  </kbd>
                )}
              </button>
              <div className="divide-y divide-[var(--dl-separator)] rounded-2xl border border-[var(--dl-separator)] bg-[var(--dl-panel)] empty:hidden">
                {props.folderJobs.map((job) => (
                  <div
                    key={job.id}
                    className="animate-in duration-[240ms] fade-in slide-in-from-bottom-2"
                  >
                    <FolderJobRow
                      job={job}
                      onCancel={props.onCancelDrive}
                      onOpen={props.onOpenDrive}
                      onClose={props.onCloseJob}
                    />
                  </div>
                ))}
              </div>
            </section>
            {accessGuidance?.attention ? (
              <div className="mt-6 flex items-center gap-4 rounded-2xl bg-[color-mix(in_oklch,var(--dl-warning)_9%,transparent)] px-5 py-4 shadow-[inset_0_0_0_0.5px_color-mix(in_oklch,var(--dl-warning)_35%,transparent)]">
                <ShieldAlert
                  className="size-5 shrink-0 text-[var(--dl-warning)]"
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-medium text-text-strong">
                    {accessGuidance.title}
                  </p>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-text-weak">
                    {accessGuidance.body}
                  </p>
                </div>
                <button
                  type="button"
                  className="inline-flex h-8 shrink-0 items-center rounded-full bg-[var(--dl-well-strong)] px-4 text-[12.5px] font-semibold text-text-strong hover:brightness-125"
                  onClick={props.onOpenAccessSettings}
                >
                  {language.t("disk.explore.openPrivacy")}
                </button>
              </div>
            ) : null}
            {/* Cloud folders are an occasional target; keep them one quiet
                click away instead of a permanent second list. */}
            {props.diagnostics?.locations.length ? (
              <details className="group mt-6">
                <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md px-1 py-1 text-[13px] text-text-weak outline-none select-none hover:text-text-strong focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)] [&::-webkit-details-marker]:hidden">
                  <ChevronRight
                    className="size-3.5 transition-transform duration-150 group-open:rotate-90"
                    aria-hidden
                  />
                  {language.t("disk.storage.connected")}
                </summary>
                <div className="mt-3">
                  <StorageDiagnostics
                    diagnostics={props.diagnostics}
                    onActivate={props.onActivateStorageLocation}
                    canView={(location) => props.canViewLocation(location.path)}
                  />
                </div>
              </details>
            ) : null}

            <div className="mt-6 grid gap-6 empty:hidden">
              {props.openMaps.length > 0 ? (
                <section aria-labelledby="disk-open-maps-heading">
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                    <h3
                      id="disk-open-maps-heading"
                      className="text-[15px] font-semibold tracking-[-0.012em] text-text-strong"
                    >
                      {language.t("disk.drive.openMaps")}
                    </h3>
                    <span className="text-13-regular text-text-weaker">
                      {language.t("disk.drive.openMapsHint")}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {props.openMaps.map((map) => (
                      <article
                        key={map.id}
                        className="flex min-h-14 min-w-0 items-center gap-3 rounded-xl border border-[var(--dl-separator)] bg-[var(--dl-panel)] px-3.5 py-2"
                      >
                        <span
                          className="grid size-9 shrink-0 place-items-center rounded-lg bg-[var(--dl-well)] text-text-weak"
                          aria-hidden="true"
                        >
                          <Icon name="folder" className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="text-13-semibold block truncate text-text-strong">
                            {map.label}
                          </span>
                          <span
                            className="text-12-regular mt-0.5 block truncate text-text-weaker"
                            title={map.sourcePath}
                          >
                            {map.sourcePath}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          <Button
                            className="min-h-11 min-w-11"
                            variant="secondary"
                            size="small"
                            onClick={() => props.onOpenMap(map)}
                          >
                            {language.t("disk.drive.action.view")}
                          </Button>
                          <Button
                            className="min-h-11 min-w-11"
                            variant="ghost"
                            size="small"
                            icon="close-small"
                            aria-label={language.t("disk.drive.closeMap", {
                              name: map.label,
                            })}
                            title={language.t("disk.drive.closeMap", {
                              name: map.label,
                            })}
                            onClick={() => props.onCloseMap(map)}
                          />
                        </span>
                      </article>
                    ))}
                  </div>
                </section>
              ) : null}

              {props.pinnedLocations.length > 0 ? (
                <section>
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-[15px] font-semibold tracking-[-0.012em] text-text-strong">
                      {language.t("disk.drive.saved")}
                    </h3>
                    <span className="text-13-regular text-text-weaker">
                      {language.t("disk.drive.deviceOnly")}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {props.pinnedLocations.map((location) => (
                      <PinnedLocationCard
                        key={location.path}
                        location={location}
                        canView={props.canViewLocation(location.path)}
                        onActivate={() =>
                          props.onActivatePinnedLocation(location)
                        }
                        onRemove={() => props.onRemovePinnedLocation(location)}
                      />
                    ))}
                  </div>
                </section>
              ) : null}
            </div>
          </div>
        ) : (
          <DriveFallback
            loading={props.loading}
            error={props.error}
            onChoose={props.onChooseFolder}
          />
        )}
      </ScrollView>
    </div>
  )
}
