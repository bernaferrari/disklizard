import { Button } from "@/components/ui/button"
import { Fragment, useLayoutEffect, useRef } from "react"
import {
  type LucideIcon,
  Check,
  Eye,
  FolderSearch,
  Info,
  Minus,
  Plus,
} from "lucide-react"
import type { MaintenanceCommandSuggestion } from "@disklizard/core/browser"
import { cn } from "@/lib/utils"
import {
  MaintenanceCommandRow,
  type RunMaintenanceCommand,
} from "./CleanupCommandsPanel"
import { useLanguage, usePlatform } from "./runtime"
import { type CleanupItem, cleanupItemExplanation } from "./cleanup-summary"
import { formatBytes, formatLastChanged } from "./format"
import { nativeRevealLabel } from "./navigation"
import { itemIdentity } from "./item-identity"
import type { DiskScanNode, DiskCleanupLock } from "./types"
import type { BaselineChange } from "./scan-baseline"

import { ACCESS_LABEL, type AccessAssessment } from "./access-assessments"

/** Inspection never stages or removes files. Its explicit action shares the list's policy. */
export function CleanupInspector(props: {
  id: string
  category: string
  icon: LucideIcon
  color: string
  item: CleanupItem
  collected: boolean
  coveredBy?: string
  restriction?: string
  access?: AccessAssessment
  onCheckAccess?: (node: DiskScanNode) => void
  onRescan?: () => void
  protection?: DiskCleanupLock
  onUnprotect?: (lock: DiskCleanupLock) => void
  change?: BaselineChange
  /** False when the page already explains that the whole scan is partial. */
  flagIncomplete?: boolean
  onToggle: (node: DiskScanNode) => void
  onReveal: (node: DiskScanNode) => void
  onPreview?: (node: DiskScanNode) => void
  recommendedCommand?: MaintenanceCommandSuggestion
  onRunCommand?: RunMaintenanceCommand
}) {
  const language = useLanguage()
  const platform = usePlatform()
  const { item, icon: Icon } = props
  const identity = itemIdentity(item.node)
  const disabled =
    (!props.collected && !!props.restriction) || !!props.coveredBy
  const scrollArea = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (scrollArea.current) scrollArea.current.scrollTop = 0
  }, [item.node.path])
  // The incomplete-scan caveat applies to almost every folder on a real disk,
  // so it is a footnote; the item-specific reason leads.
  const reason = cleanupItemExplanation({ ...item, unobserved: false })
  const meta = [
    formatLastChanged(item.node.modifiedAt),
    props.change && props.change.deltaBytes > 0
      ? language.t("disk.ui.sinceChip", {
          delta: `+${formatBytes(props.change.deltaBytes)}`,
        })
      : undefined,
  ].filter(Boolean)
  return (
    <aside
      id={props.id}
      aria-labelledby={`${props.id}-title`}
      className="flex min-h-0 w-[clamp(300px,26vw,360px)] shrink-0 flex-col border-l border-[var(--dl-separator)] bg-[var(--dl-sidebar)] max-[760px]:max-h-[36dvh] max-[760px]:w-full max-[760px]:border-t max-[760px]:border-l-0"
    >
      <div
        ref={scrollArea}
        className="min-h-0 flex-1 [scrollbar-width:thin] overflow-y-auto px-5 pt-5 pb-6"
      >
        <div className="flex items-center gap-2.5">
          <span
            className="grid size-10 shrink-0 place-items-center rounded-xl"
            style={{
              background: `color-mix(in oklab, ${props.color} 16%, transparent)`,
              color: props.color,
            }}
          >
            <Icon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <p
              className="truncate text-[13px] text-text-weak"
              title={props.category}
            >
              {props.category}
            </p>
            <h2
              id={`${props.id}-title`}
              className="mt-0.5 text-[19px] leading-6 font-semibold tracking-[-0.02em] break-words text-text-strong"
            >
              {identity.reviewTitle}
            </h2>
          </div>
        </div>
        <p className="mt-4 text-[28px] leading-8 font-semibold tracking-[-0.035em] whitespace-nowrap text-text-strong tabular-nums">
          {formatBytes(item.bytes)}
        </p>
        {item.accountingContributionBytes !== undefined &&
        item.accountingContributionBytes !== item.bytes ? (
          <p className="mt-1 text-[13px] leading-5 text-text-weak">
            {language.t("disk.ui.cleanup.wholeFolder")}
          </p>
        ) : null}
        <p className="mt-1 text-[13px] leading-5 text-text-weak">
          {meta.map((line) => (
            <span className="block" key={line}>
              {line}
            </span>
          ))}
        </p>
        {/* A selected item states its status, and turns into the removal
            action on hover or focus so the toggle never reads ambiguously. */}
        <Button
          type="button"
          disabled={disabled}
          onClick={() => props.onToggle(item.node)}
          variant={props.collected ? "outline" : "default"}
          size="lg"
          aria-pressed={props.collected}
          aria-label={language.t(
            props.collected
              ? "disk.cleanup.removeReview"
              : "disk.detail.selectReview"
          )}
          className={cn(
            "group/toggle mt-4 h-10 w-full text-[14px]",
            props.collected && "text-text-strong"
          )}
        >
          {props.collected ? (
            <span className="grid">
              <span className="col-start-1 row-start-1 inline-flex items-center justify-center gap-1.5 group-hover/toggle:invisible group-focus-visible/toggle:invisible">
                <Check
                  className="size-3.5 text-[var(--dl-accent)]"
                  strokeWidth={2.5}
                  aria-hidden
                />
                {language.t("disk.detail.selectedReview")}
              </span>
              <span className="invisible col-start-1 row-start-1 inline-flex items-center justify-center gap-1.5 group-hover/toggle:visible group-focus-visible/toggle:visible">
                <Minus className="size-3.5" strokeWidth={2.5} aria-hidden />
                {language.t("disk.cleanup.removeReview")}
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center justify-center gap-1.5">
              <Plus className="size-3.5" strokeWidth={2.5} aria-hidden />
              {language.t("disk.detail.selectReview")}
            </span>
          )}
        </Button>
        {props.restriction || props.coveredBy ? (
          <p className="mt-2 text-[13px] leading-5 text-text-weak">
            {props.restriction ??
              language.t("disk.review.includedWith", {
                name: props.coveredBy!,
              })}
          </p>
        ) : null}

        {/* Status and its follow-up share one line; secondary actions sit
            flush with the text edge instead of floating on ghost padding. */}
        {props.access && props.access.state !== "not-checked" ? (
          <p className="mt-2 flex flex-wrap items-baseline gap-x-2 text-[13px] leading-5 text-text-weak">
            <span>{language.t(ACCESS_LABEL[props.access.state])}</span>
            {props.onCheckAccess ? (
              <button
                type="button"
                className="rounded-sm font-medium text-text-strong underline decoration-text-weaker underline-offset-4 outline-none hover:decoration-text-strong focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)] disabled:opacity-50"
                disabled={props.access.state === "checking"}
                onClick={() => props.onCheckAccess?.(item.node)}
              >
                {language.t("disk.cleanup.checkAgain")}
              </button>
            ) : null}
          </p>
        ) : null}
        {(props.protection && props.onUnprotect) ||
        (props.restriction && props.onRescan) ? (
          <div className="mt-1 -ml-2 flex flex-wrap gap-1">
            {props.protection && props.onUnprotect ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => props.onUnprotect?.(props.protection!)}
              >
                {language.t("disk.ui.cleanup.unprotect", {
                  name: props.protection.label,
                })}
              </Button>
            ) : null}
            {props.restriction && props.onRescan ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={props.onRescan}
              >
                {language.t("disk.common.rescan")}
              </Button>
            ) : null}
          </div>
        ) : null}

        <div className="mt-5 border-t border-[var(--dl-separator)] pt-5">
          <h3 className="text-[14px] font-semibold text-text-strong">
            {language.t(
              item.safe
                ? "disk.ui.cleanup.restore"
                : "disk.ui.cleanup.beforeRemoving"
            )}
          </h3>
          <p className="mt-1.5 text-[13px] leading-[1.6] text-text-weak">
            {language.t(reason)}
          </p>
          {item.insight?.supersededBy ? (
            <p className="mt-2 font-mono text-[12px] leading-5 text-text-strong">
              {language.t("disk.ui.cleanup.supersededBy", {
                name: item.insight.supersededBy,
              })}
            </p>
          ) : null}
          {item.unobserved && props.flagIncomplete !== false ? (
            <p className="mt-3 flex gap-2 text-[13px] leading-[1.55] text-text-weaker">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {language.t("disk.ui.cleanup.reason.incomplete")}
            </p>
          ) : null}
        </div>

        {props.recommendedCommand ? (
          <div className="mt-5 border-t border-[var(--dl-separator)] pt-5">
            <h3 className="text-[14px] font-semibold text-text-strong">
              {language.t("disk.ui.cleanup.commands.inspectorTitle")}
            </h3>
            <div className="mt-2.5">
              <MaintenanceCommandRow
                compact
                command={props.recommendedCommand}
                onRun={props.onRunCommand}
              />
            </div>
          </div>
        ) : null}

        <div className="mt-5 border-t border-[var(--dl-separator)] pt-5">
          <h3 className="text-[14px] font-semibold text-text-strong">
            {language.t("disk.ui.cleanup.location")}
          </h3>
          <p className="mt-1.5 text-[13px] leading-5 [overflow-wrap:anywhere] text-text-weak select-text">
            {item.node.path.split(/(?<=[/\\])/).map((part, index) => (
              <Fragment key={index}>
                {part}
                <wbr />
              </Fragment>
            ))}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="h-9 flex-1 rounded-lg text-text-strong"
              onClick={() => props.onReveal(item.node)}
            >
              <FolderSearch className="size-3.5" aria-hidden />
              {nativeRevealLabel(platform.os)}
            </Button>
            {props.onPreview ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-9 flex-1 rounded-lg text-text-strong"
                onClick={() => props.onPreview?.(item.node)}
              >
                <Eye className="size-3.5" aria-hidden />
                {language.t(
                  platform.os === "macos"
                    ? "disk.common.quickLook"
                    : "disk.common.preview"
                )}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </aside>
  )
}
