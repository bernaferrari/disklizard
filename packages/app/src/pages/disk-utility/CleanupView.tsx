import { flushSync } from "react-dom"
import { Button } from "@/components/ui/button"
import { useId, useMemo, useState, useEffect, type KeyboardEvent } from "react"
import {
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  Database,
  DatabaseZap,
  FileClock,
  Hourglass,
  Folder,
  Hammer,
  Info,
  Layers,
  Lock,
  Minus,
  Package,
  Search,
  Sparkles,
  Wrench,
  type LucideIcon,
} from "lucide-react"
import { maintenanceCommandForPath } from "@disklizard/core/browser"
import { cn } from "@/lib/utils"
import {
  CleanupCommandsPanel,
  type RunMaintenanceCommand,
} from "./CleanupCommandsPanel"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { CleanupFilters, cleanupToolbarControl } from "./CleanupFilters"
import { CleanupInspector } from "./CleanupInspector"
import { CollectionDropTarget } from "./CollectionDropTarget"
import { cleanupGroupColor } from "./cleanup-colors"
import { formatBytes } from "./format"
import { useLanguage, type DiskLanguageKey } from "./runtime"
import type { DiskScanNode, DiskCleanupLock } from "./types"
import type { ArtifactEcosystem, ArtifactEcosystemFilter } from "./recognize"
import {
  itemIdentity,
  cleanupLocationLabels,
  abbreviateHomePath,
} from "./item-identity"
import type { DeveloperCleanupAgePreset } from "./developer-cleanup"
import type { BaselineChange } from "./scan-baseline"
import {
  cleanupCategoryKey,
  organizeCleanupGroups,
  type CleanupGrouping,
  type CleanupSort,
  type CleanupSummary,
  type CleanupItem,
  type CleanupGroup,
} from "./cleanup-summary"

import { ACCESS_LABEL, type AccessAssessment } from "./access-assessments"
import { formatLastChanged } from "./format"
import { diskPathIsWithin, uniqueDeletionRoots } from "./storage"

const PREVIEW_ROWS = 4

/** Categories read as kinds of files, not as folders on disk. */
const CATEGORY_ICON: Partial<Record<DiskLanguageKey, LucideIcon>> = {
  "disk.ui.cleanup.category.superseded": Layers,
  "disk.ui.cleanup.dependencies": Package,
  "disk.ui.cleanup.buildOutput": Hammer,
  "disk.ui.cleanup.category.caches": DatabaseZap,
  "disk.ui.cleanup.category.sqlite": Database,
  "disk.ui.cleanup.category.logs": FileClock,
  "disk.ui.cleanup.category.temporary": Hourglass,
  "disk.ui.cleanup.category.tools": Wrench,
  "disk.ui.cleanup.category.other": Folder,
}

export function CleanupView(props: {
  folder?: DiskScanNode
  summary: CleanupSummary
  homePath?: string
  onInspect?: (node: DiskScanNode) => void
  onObserve?: (node: DiskScanNode) => void
  accessFor?: (node: DiskScanNode) => AccessAssessment
  onCheckAccess?: (node: DiskScanNode) => void
  onRescan?: () => void
  protectionFor?: (node: DiskScanNode) => DiskCleanupLock | undefined
  onUnprotect?: (lock: DiskCleanupLock) => void
  customAgeDays?: string
  onCustomAgeDays?: (days: string) => void
  isCollected: (path: string) => boolean
  coveredBy: (path: string) => string | undefined
  canModify: (node: DiskScanNode) => boolean
  restriction: (node: DiskScanNode) => string | undefined
  collectionCount: number
  collectionBytes: number
  trashName: string
  agePreset: DeveloperCleanupAgePreset
  ecosystems: readonly ArtifactEcosystem[]
  ecosystem: ArtifactEcosystemFilter
  inventoryNote?: string
  onAgePreset: (preset: DeveloperCleanupAgePreset) => void
  onEcosystem: (ecosystem: ArtifactEcosystemFilter) => void
  onToggle: (node: DiskScanNode) => void
  onCollect: (nodes: readonly DiskScanNode[]) => void
  /** Release several items at once (a category checkbox). */
  onRelease?: (nodes: readonly DiskScanNode[]) => void
  onReview: () => void
  onClear: () => void
  onReveal: (node: DiskScanNode) => void
  onPreview?: (node: DiskScanNode) => void
  /** Growth since the previous scan of this root, keyed by path. */
  changeFor?: (path: string) => BaselineChange | undefined
  /** Optional native executor for allowlisted maintenance commands. */
  onRunCommand?: RunMaintenanceCommand
}) {
  const language = useLanguage()
  const inspectorId = useId()
  const listKeysId = useId()
  const [search, setSearch] = useState("")
  const [grouping, setGrouping] = useState<CleanupGrouping>("artifact")
  const [groupLimit, setGroupLimit] = useState(24)
  const [sort, setSort] = useState<CleanupSort>("largest")
  const [scope, setScope] = useState<"scan" | "folder">("scan")
  const folderPath = scope === "folder" ? props.folder?.path : undefined
  const visibleCommands = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return props.summary.commands.filter(
      (cmd) =>
        (!folderPath ||
          diskPathIsWithin(cmd.sourcePath, folderPath, props.summary.os)) &&
        (!query ||
          cmd.commandLine.toLocaleLowerCase().includes(query) ||
          cmd.sourcePath.toLocaleLowerCase().includes(query) ||
          cmd.tool.toLocaleLowerCase().includes(query))
    )
  }, [props.summary.commands, props.summary.os, folderPath, search])
  const { ready, review, locked } = useMemo(
    () =>
      organizeCleanupGroups(props.summary, {
        query: search,
        categoryLabel: (item) => language.t(cleanupCategoryKey(item)),
        grouping,
        sort,
        folderPath,
      }),
    [props.summary, search, grouping, sort, folderPath, language]
  )
  const locations = useMemo(
    () =>
      cleanupLocationLabels(
        [
          ...props.summary.groups.flatMap((group) =>
            group.items.map((item) => item.node.path)
          ),
          ...props.summary.locked.map((item) => item.node.path),
        ],
        props.homePath
      ),
    [props.summary, props.homePath]
  )
  const groups = useMemo(() => [...ready, ...review], [ready, review])
  const [inspectedPath, setInspectedPath] = useState<string>()
  const activeGroup =
    groups.find((group) =>
      group.items.some((item) => item.node.path === inspectedPath)
    ) ??
    (locked.some((item) => item.node.path === inspectedPath)
      ? undefined
      : groups[0])
  const active =
    [...groups.flatMap((group) => group.items), ...locked].find(
      (item) => item.node.path === inspectedPath
    ) ??
    activeGroup?.items[0] ??
    locked[0]
  useEffect(() => {
    if (active) {
      setInspectedPath(active.node.path)
      props.onInspect?.(active.node)
    }
  }, [active?.node, props.onInspect])
  const readyItems = ready.flatMap((group) => group.items)
  const allSafeSelected =
    readyItems.length > 0 &&
    readyItems.every(
      (item) =>
        props.isCollected(item.node.path) || !!props.coveredBy(item.node.path)
    )
  const matchedItems = groups.flatMap((group) => group.items)
  const roots = uniqueDeletionRoots(
    matchedItems.map((item) => item.node),
    props.summary.os
  )
  const matchedBytes = roots.reduce((sum, node) => sum + node.size, 0)
  const rootPaths = new Set(roots.map((node) => node.path))
  const readyBytes = uniqueDeletionRoots(
    readyItems.map((item) => item.node),
    props.summary.os
  ).reduce((sum, node) => sum + node.size, 0)
  // Past the scanner's attribution bound every folder is flagged. Say so once
  // instead of repeating the same caveat on each item.
  const blanketIncomplete =
    matchedItems.length > 1 && matchedItems.every((item) => item.unobserved)
  const filtered =
    props.agePreset !== "all" || props.ecosystem !== "all" || !!search.trim()
  const empty = groups.length === 0 && locked.length === 0
  const groupColors = new Map(
    groups.map((group, index) => [group.key, cleanupGroupColor(group, index)])
  )
  const maxItemBytes = Math.max(
    1,
    ...groups.flatMap((group) => group.items.map((item) => item.bytes)),
    ...locked.map((item) => item.bytes)
  )
  const rows = {
    colorFor: (key: string) => groupColors.get(key) ?? "var(--text-weaker)",
    maxItemBytes,
    locations,
    restriction: props.restriction,
    accessFor: props.accessFor,
    onObserve: props.onObserve,
    isCollected: props.isCollected,
    coveredBy: props.coveredBy,
    canModify: props.canModify,
    onToggle: props.onToggle,
    onCollect: props.onCollect,
    onRelease: props.onRelease,
    activePath: active?.node.path,
    flagIncomplete: !blanketIncomplete,
    inspectorId,
    listKeysId,
    onInspect: (item: CleanupItem) => setInspectedPath(item.node.path),
  }
  const outsideCount =
    props.collectionCount -
    groups.reduce(
      (sum, group) =>
        sum +
        group.items.filter((item) => props.isCollected(item.node.path)).length,
      0
    )
  const overlapping = props.summary.groups
    .flatMap((group) => group.items)
    .some((item) => item.accountingContributionBytes !== item.operationBytes)
  return (
    <div className="flex min-h-0 w-full flex-1 max-[760px]:flex-col">
      <section className="@container relative flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="shrink-0 px-8 pt-5 pb-2 max-[760px]:px-4 max-[760px]:pt-4 @max-[680px]:px-4 @max-[680px]:pt-4">
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-[23px] leading-9 font-semibold tracking-[-0.03em] text-text-strong">
              {language.t("disk.ui.cleanup.title")}
            </h1>
            {props.folder ? (
              <ToolbarSelect
                label={language.t("disk.cleanup.scope")}
                value={scope}
                onValueChange={setScope}
                options={[
                  {
                    value: "scan",
                    label: language.t("disk.cleanup.wholeScan"),
                  },
                  {
                    value: "folder",
                    label: language.t("disk.cleanup.folderScope", {
                      name: props.folder.name,
                    }),
                  },
                ]}
              />
            ) : (
              <span className="text-[13px] text-text-weak">
                {language.t("disk.cleanup.wholeScan")}
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[13px] text-text-weak tabular-nums">
            <span className="font-medium text-text-strong">
              {!groups.length && locked.length
                ? language.plural("disk.ui.cleanup.locked", locked.length, {
                    trash: props.trashName,
                  })
                : language.t("disk.cleanup.total", {
                    size: formatBytes(matchedBytes),
                  })}
            </span>
            {ready.length > 0 && review.length > 0 && (
              <span>
                ·{" "}
                {language.t("disk.ui.cleanup.readySize", {
                  size: formatBytes(readyBytes),
                })}
              </span>
            )}
            {ready.length > 0 && matchedBytes > readyBytes && (
              <span>
                ·{" "}
                {language.t("disk.cleanup.summaryReview", {
                  size: formatBytes(matchedBytes - readyBytes),
                })}
              </span>
            )}
            <Popover>
              <PopoverTrigger
                className="grid size-6 place-items-center rounded-md text-text-weaker outline-none hover:bg-[var(--dl-well)] hover:text-text-strong focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)] data-[popup-open]:bg-[var(--dl-well)]"
                aria-label={language.t("disk.ui.cleanup.coverage")}
              >
                <Info className="size-3.5" aria-hidden />
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80 gap-2 p-4">
                <p className="text-[13px] font-medium">
                  {language.t("disk.ui.cleanup.coverage")}
                </p>
                <p className="text-[13px] leading-5 text-text-weak">
                  {language.t("disk.ui.cleanup.summary", {
                    size: formatBytes(matchedBytes),
                    count: language.plural(
                      "disk.count.item",
                      matchedItems.length
                    ),
                  })}
                </p>
                <p className="text-[13px] leading-5 text-text-weak">
                  {language.t("disk.ui.cleanup.explain", {
                    trash: props.trashName,
                  })}
                </p>
                {/* Caveats live with the explanation instead of floating
                    between the toolbar and the list. */}
                {overlapping ? (
                  <p className="text-[12px] leading-5 text-text-weak">
                    {language.t("disk.ui.cleanup.overlap")}
                  </p>
                ) : null}
                {props.inventoryNote ? (
                  <p className="text-[12px] leading-5 text-text-weak">
                    {props.inventoryNote}
                  </p>
                ) : null}
              </PopoverContent>
            </Popover>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="relative flex h-9 min-w-48 flex-1 items-center @max-[680px]:min-w-32">
              <Search
                className="pointer-events-none absolute left-3 size-3.5 text-text-weaker"
                aria-hidden
              />
              <input
                id="disklizard-cleanup-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                aria-label={language.t("disk.ui.cleanup.search")}
                placeholder={language.t("disk.ui.cleanup.search")}
                className="h-full w-full rounded-lg border border-[var(--dl-separator)] bg-[var(--dl-panel)] pr-3 pl-8.5 text-[13px] text-text-strong transition-[border-color,box-shadow] outline-none placeholder:text-text-weaker hover:border-[var(--dl-well-strong)] focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)] pointer-coarse:text-base"
              />
            </label>
            <DropdownMenu>
              <DropdownMenuTrigger className={cleanupToolbarControl}>
                {language.t("disk.cleanup.options")}
                <ChevronDown className="size-3.5" aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>
                  {language.t("disk.ui.cleanup.groupBy")}
                </DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={grouping}
                  onValueChange={(value) =>
                    setGrouping(value === "project" ? "project" : "artifact")
                  }
                >
                  <DropdownMenuRadioItem value="artifact">
                    {language.t("disk.ui.cleanup.groupArtifact")}
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="project">
                    {language.t("disk.ui.cleanup.groupProject")}
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                <DropdownMenuLabel>
                  {language.t("disk.ui.cleanup.sortBy")}
                </DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={sort}
                  onValueChange={(value) =>
                    setSort(value === "oldest" ? "oldest" : "largest")
                  }
                >
                  <DropdownMenuRadioItem value="largest">
                    {language.t("disk.ui.cleanup.sortLargest")}
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="oldest">
                    {language.t("disk.ui.cleanup.sortOldest")}
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <CleanupFilters
              age={props.agePreset}
              ecosystem={props.ecosystem}
              ecosystems={props.ecosystems}
              customDays={props.customAgeDays}
              onCustomDays={props.onCustomAgeDays}
              onAge={props.onAgePreset}
              onEcosystem={props.onEcosystem}
            />
          </div>
          {!empty && grouping === "artifact" ? (
            <CleanupOverview
              groups={groups.map((group) => {
                // Assign each nested scope to its outermost candidate once.
                const items = group.items.filter((item) =>
                  rootPaths.has(item.node.path)
                )
                return {
                  ...group,
                  items,
                  bytes: items.reduce((sum, item) => sum + item.bytes, 0),
                }
              })}
              onJump={(key) => {
                const index = Math.max(
                  ready.findIndex((group) => group.key === key),
                  review.findIndex((group) => group.key === key)
                )
                if (index >= groupLimit)
                  flushSync(() => setGroupLimit(index + 1))
                const anchor = document.getElementById(cleanupGroupAnchor(key))
                const toggle = anchor?.querySelector<HTMLButtonElement>(
                  "[data-cleanup-group-toggle]"
                )
                if (toggle?.getAttribute("aria-expanded") === "false")
                  flushSync(() => toggle.click())
                const first = anchor?.querySelector<HTMLButtonElement>(
                  "[data-cleanup-item]"
                )
                const item = groups.find((group) => group.key === key)?.items[0]
                if (item) setInspectedPath(item.node.path)
                first?.focus({ preventScroll: true })
                anchor?.scrollIntoView({ block: "start" })
              }}
              colorFor={rows.colorFor}
              selectedBytes={(group) =>
                group.items.reduce(
                  (sum, item) =>
                    props.isCollected(item.node.path) ||
                    props.coveredBy(item.node.path)
                      ? sum + item.bytes
                      : sum,
                  0
                )
              }
            />
          ) : null}
          {/* Unverified sizes change how far the list can be trusted, so this
              caveat stays visible — once, quietly, not on every row. */}
          {blanketIncomplete ? (
            <p className="mt-2 flex max-w-[640px] items-start gap-1.5 text-[12.5px] leading-5 text-text-weak">
              <Info
                className="mt-[3px] size-3.5 shrink-0 text-[var(--dl-warning)]"
                aria-hidden
              />
              {language.t("disk.ui.cleanup.partialScan")}
            </p>
          ) : null}
        </header>
        <div
          data-cleanup-list
          role="region"
          aria-label={language.t("disk.ui.cleanup.list")}
          className="min-h-0 min-w-0 flex-1 [scrollbar-width:thin] overflow-y-auto px-5 pt-1 pb-3 @max-[680px]:px-1"
        >
          <p id={listKeysId} className="sr-only">
            {language.t("disk.ui.cleanup.listKeys")}
          </p>
          {visibleCommands.length > 0 ? (
            <CleanupCommandsPanel
              commands={visibleCommands}
              onRun={props.onRunCommand}
            />
          ) : null}
          {empty ? (
            <div className="grid min-h-[300px] place-content-center px-4 text-center">
              <span className="mx-auto grid size-11 place-items-center rounded-full bg-[var(--dl-well)] text-text-weak">
                <Sparkles className="size-5" aria-hidden />
              </span>
              <p className="mt-4 text-[15px] font-medium text-text-strong">
                {language.t(
                  filtered
                    ? "disk.ui.cleanup.filteredTitle"
                    : folderPath
                      ? "disk.cleanup.folderEmpty"
                      : "disk.ui.cleanup.emptyTitle"
                )}
              </p>
              {filtered ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="mx-auto mt-4"
                  onClick={() => {
                    setSearch("")
                    props.onAgePreset("all")
                    props.onEcosystem("all")
                  }}
                >
                  {language.t("disk.cleanup.clearFilters")}
                </Button>
              ) : folderPath ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="mx-auto mt-4"
                  onClick={() => setScope("scan")}
                >
                  {language.t("disk.cleanup.showWholeScan")}
                </Button>
              ) : (
                <p className="mx-auto mt-1.5 max-w-sm text-[13px] leading-5 text-text-weak">
                  {language.t("disk.ui.cleanup.emptyBody")}
                </p>
              )}
            </div>
          ) : null}
          {ready.length > 0 ? (
            <Section
              title={language.t("disk.ui.cleanup.ready")}
              action={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={allSafeSelected}
                  onClick={() =>
                    props.onCollect(
                      ready.flatMap((group) =>
                        group.items.map((item) => item.node)
                      )
                    )
                  }
                >
                  {allSafeSelected ? (
                    <Check className="size-3.5" aria-hidden />
                  ) : null}
                  {language.t(
                    allSafeSelected
                      ? "disk.ui.cleanup.selectedAll"
                      : "disk.ui.cleanup.selectAll"
                  )}
                </Button>
              }
            >
              {ready.slice(0, groupLimit).map((group) => (
                <GroupRow key={group.key} group={group} bulk {...rows} />
              ))}
            </Section>
          ) : null}
          {review.length > 0 ? (
            <Section
              title={language.t("disk.ui.cleanup.individual")}
              description={language.t("disk.ui.cleanup.individualDescription")}
            >
              {review.slice(0, groupLimit).map((group) => (
                <GroupRow key={group.key} group={group} {...rows} />
              ))}
            </Section>
          ) : null}
          {Math.max(ready.length, review.length) > groupLimit ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setGroupLimit((value) => value + 24)}
            >
              {language.plural(
                "disk.ui.cleanup.moreGroups",
                Math.min(24, Math.max(ready.length, review.length) - groupLimit)
              )}
            </Button>
          ) : null}
          {locked.length > 0 ? (
            <ProtectedItems items={locked} {...rows} />
          ) : null}
        </div>
        {props.collectionCount > 0 ? (
          <div className="flex shrink-0 items-center border-t border-[var(--dl-separator)] px-4 py-2">
            <div className="w-full min-w-0">
              <CollectionDropTarget
                node={null}
                active={false}
                acceptsNode
                count={props.collectionCount}
                outsideCount={Math.max(0, outsideCount)}
                bytes={props.collectionBytes}
                hasSharedPhysicalStorage={false}
                hasUnverifiedPhysicalStorage={false}
                requiresDeepInventoryRefresh={false}
                trashName={props.trashName}
                onReview={props.onReview}
                onClear={props.onClear}
              />
            </div>
          </div>
        ) : null}
      </section>
      {active ? (
        <CleanupInspector
          id={inspectorId}
          item={active}
          icon={
            CATEGORY_ICON[
              activeGroup?.labelKey ?? cleanupCategoryKey(active)
            ] ?? Box
          }
          color={
            activeGroup
              ? rows.colorFor(activeGroup.key)
              : cleanupGroupColor({ labelKey: cleanupCategoryKey(active) }, 0)
          }
          category={
            activeGroup?.label
              ? abbreviateHomePath(activeGroup.label, props.homePath)
              : language.t(activeGroup?.labelKey ?? cleanupCategoryKey(active))
          }
          collected={props.isCollected(active.node.path)}
          coveredBy={props.coveredBy(active.node.path)}
          restriction={
            props.canModify(active.node)
              ? undefined
              : props.restriction(active.node)
          }
          change={props.changeFor?.(active.node.path)}
          flagIncomplete={!blanketIncomplete}
          access={props.accessFor?.(active.node)}
          onCheckAccess={props.onCheckAccess}
          onRescan={props.onRescan}
          protection={props.protectionFor?.(active.node)}
          onUnprotect={props.onUnprotect}
          onToggle={props.onToggle}
          onReveal={props.onReveal}
          onPreview={props.onPreview}
          recommendedCommand={maintenanceCommandForPath(
            props.summary.commands,
            active.node.path
          )}
          onRunCommand={props.onRunCommand}
        />
      ) : (
        <div className="grid w-[clamp(300px,26vw,360px)] shrink-0 place-content-center border-l border-[var(--dl-separator)] bg-[var(--dl-sidebar)] px-8 text-center text-[13px] leading-5 text-text-weak max-[760px]:hidden">
          {language.t("disk.cleanup.inspectPrompt")}
        </div>
      )}
      <span
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {active
          ? language.t("disk.ui.cleanup.inspecting", {
              name: itemIdentity(active.node).reviewTitle,
            })
          : ""}
      </span>
    </div>
  )
}

function ToolbarSelect<T extends string>(props: {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onValueChange: (value: T) => void
}) {
  const current = props.options.find((option) => option.value === props.value)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cleanupToolbarControl}>
        <span className="text-text-weak @max-[680px]:sr-only">
          {props.label}
        </span>
        <span
          className="max-w-52 truncate font-medium text-text-strong"
          title={current?.label}
        >
          {current?.label}
        </span>
        <ChevronDown className="size-3.5 text-text-weaker" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className="w-auto">
        <DropdownMenuRadioGroup
          value={props.value}
          onValueChange={(value) => {
            const option = props.options.find(
              (candidate) => candidate.value === value
            )
            if (option) props.onValueChange(option.value)
          }}
        >
          {props.options.map((option) => (
            <DropdownMenuRadioItem
              closeOnClick
              className="max-w-[50vw] [overflow-wrap:anywhere]"
              key={option.value}
              value={option.value}
            >
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function cleanupGroupAnchor(key: string) {
  return `cleanup-group-${key.replace(/[^a-zA-Z0-9_-]/g, "-")}`
}

/** A category's icon in its color, so the list visibly matches the bar. */
function GroupBadge(props: { icon: LucideIcon; color: string }) {
  const Icon = props.icon
  return (
    <span
      className="grid size-8 shrink-0 place-items-center rounded-[10px]"
      style={{
        background: `color-mix(in oklab, ${props.color} 18%, transparent)`,
        color: props.color,
      }}
      aria-hidden
    >
      <Icon className="size-4" strokeWidth={2} />
    </span>
  )
}

/**
 * The picture before the list: everything that could be freed as one bar,
 * split by kind. Each segment fills in as its items are selected, so the
 * selection is visible as progress rather than only as a number.
 */
function CleanupOverview(props: {
  groups: readonly CleanupGroup[]
  onJump: (key: string) => void
  colorFor: (key: string) => string
  selectedBytes: (group: CleanupGroup) => number
}) {
  const language = useLanguage()
  // A kind can appear in both sections (caches that are safe and caches to
  // check); the picture counts each kind once.
  const kinds = new Map<
    string,
    { key: string; group: CleanupGroup; bytes: number; selected: number }
  >()
  for (const group of props.groups) {
    if (group.bytes <= 0) continue
    const kind = group.label ?? group.labelKey
    const entry = kinds.get(kind)
    if (entry) {
      entry.bytes += group.bytes
      entry.selected += props.selectedBytes(group)
    } else
      kinds.set(kind, {
        key: group.key,
        group,
        bytes: group.bytes,
        selected: props.selectedBytes(group),
      })
  }
  const groups = [...kinds.values()].toSorted((a, b) => b.bytes - a.bytes)
  if (groups.length < 2) return null
  return (
    <div className="mt-4 min-w-0">
      <div
        className="flex h-2 w-full gap-[3px] overflow-hidden @max-[680px]:hidden"
        aria-hidden
      >
        {groups.map((group) => {
          const color = props.colorFor(group.key)
          const selected = Math.min(1, group.selected / group.bytes)
          return (
            <div
              key={group.key}
              className="relative h-full min-w-0 overflow-hidden rounded-[3px]"
              style={{
                flexGrow: group.bytes,
                flexBasis: 0,
                background: `color-mix(in oklab, ${color} 42%, var(--background-base))`,
              }}
            >
              <div
                className="h-full origin-left transition-transform duration-200 ease-out"
                style={{ transform: `scaleX(${selected})`, background: color }}
              />
            </div>
          )
        })}
      </div>
      <ul className="-mx-1.5 mt-1.5 flex flex-wrap gap-x-1">
        {groups.map((group) => {
          const color = props.colorFor(group.key)
          return (
            <li key={group.key} className="shrink-0">
              <button
                type="button"
                title={`${group.group.label ?? language.t(group.group.labelKey)} · ${formatBytes(group.bytes)}`}
                className="flex h-8 max-w-56 items-center gap-1.5 rounded-lg px-1.5 text-[13px] transition-colors outline-none hover:bg-[var(--dl-well)] focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)]"
                onClick={() => props.onJump(group.key)}
              >
                <span
                  className="size-2 shrink-0 rounded-sm"
                  style={{ backgroundColor: color }}
                  aria-hidden
                />
                <span className="truncate font-medium text-text-strong">
                  {group.group.label ?? language.t(group.group.labelKey)}
                </span>
                <span
                  className={cn(
                    "shrink-0 text-text-weak tabular-nums @max-[860px]:sr-only",
                    groups.length > 5 && "@max-[1020px]:sr-only"
                  )}
                >
                  {formatBytes(group.bytes)}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Section(props: {
  title: string
  description?: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section aria-label={props.title} className="mt-1 mb-5 px-3">
      <div className="flex min-h-9 items-center gap-3 pb-2">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-baseline gap-2 text-[15px] font-semibold tracking-[-0.01em] text-text-strong">
            {props.title}
          </h2>
          {props.description ? (
            <p className="mt-0.5 text-[13px] text-text-weak">
              {props.description}
            </p>
          ) : null}
        </div>
        {props.action}
      </div>
      <div className="divide-y divide-[var(--dl-separator)] rounded-2xl border border-[var(--dl-separator)] bg-[var(--dl-panel)] px-1.5 py-1 shadow-[0_2px_6px_rgb(0_0_0/0.035)]">
        {props.children}
      </div>
    </section>
  )
}

type RowProps = {
  locations: Map<string, string>
  restriction: (node: DiskScanNode) => string | undefined
  accessFor?: (node: DiskScanNode) => AccessAssessment
  onObserve?: (node: DiskScanNode) => void
  activePath?: string
  /** Mark folders the scan could not fully read. */
  flagIncomplete: boolean
  inspectorId: string
  listKeysId: string
  isCollected: (path: string) => boolean
  coveredBy: (path: string) => string | undefined
  canModify: (node: DiskScanNode) => boolean
  onToggle: (node: DiskScanNode) => void
  onCollect: (nodes: readonly DiskScanNode[]) => void
  onRelease?: (nodes: readonly DiskScanNode[]) => void
  onInspect: (item: CleanupItem) => void
  /** The color a group carries from the summary bar into the list. */
  colorFor: (groupKey: string) => string
  /** Largest item in view, so row size bars share one scale. */
  maxItemBytes: number
}

/** Shared 16px box so items, categories, and the select-all action align. */
function CheckBox(props: {
  state: "on" | "off" | "mixed"
  disabled?: boolean
  label: string
  describedBy?: string
  onClick: () => void
}) {
  const filled = props.state !== "off"
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={props.state === "mixed" ? "mixed" : props.state === "on"}
      aria-describedby={props.describedBy}
      aria-label={props.label}
      disabled={props.disabled}
      onClick={(event) => {
        event.stopPropagation()
        props.onClick()
      }}
      className={cn(
        "relative grid size-4 shrink-0 place-items-center rounded-[4px] transition-[background-color,box-shadow] outline-none before:absolute before:-inset-2 focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background-base)] disabled:opacity-35",
        filled
          ? "bg-[var(--dl-accent)] text-white"
          : "shadow-[inset_0_0_0_1.5px_var(--text-weaker)] hover:shadow-[inset_0_0_0_1.5px_var(--text-weak)]"
      )}
    >
      {props.state === "on" ? (
        <Check className="size-3" strokeWidth={3} aria-hidden />
      ) : props.state === "mixed" ? (
        <Minus className="size-3" strokeWidth={3} aria-hidden />
      ) : null}
    </button>
  )
}

function GroupRow(props: RowProps & { group: CleanupGroup; bulk?: boolean }) {
  const language = useLanguage()
  const { group } = props
  const id = useId()
  const [open, setOpen] = useState(() =>
    group.items.some((item) => item.node.path === props.activePath)
  )
  const [limit, setLimit] = useState(PREVIEW_ROWS)
  if (group.items.length === 1)
    return (
      <ul id={cleanupGroupAnchor(group.key)}>
        <ItemRow
          {...props}
          item={group.items[0]}
          color={props.colorFor(group.key)}
          badge={CATEGORY_ICON[group.labelKey] ?? Box}
          category={group.label ?? language.t(group.labelKey)}
        />
      </ul>
    )
  const selected = group.items.filter((item) =>
    props.isCollected(item.node.path)
  ).length
  const selectable = group.items.filter(
    (item) => props.canModify(item.node) && !props.coveredBy(item.node.path)
  )
  const groupState =
    selected === 0
      ? "off"
      : selectable.every((item) => props.isCollected(item.node.path))
        ? "on"
        : "mixed"
  const containsInspection = group.items.some(
    (item) => item.node.path === props.activePath
  )
  const CategoryIcon = CATEGORY_ICON[group.labelKey] ?? Box
  const count = language.plural("disk.count.item", group.items.length)
  const label = group.label ?? language.t(group.labelKey)
  const color = props.colorFor(group.key)
  return (
    <div data-cleanup-group id={cleanupGroupAnchor(group.key)}>
      <div
        className={cn(
          "flex h-14 items-center gap-3 rounded-xl pl-3",
          !open && containsInspection
            ? "bg-[var(--dl-well-strong)]"
            : "hover:bg-[var(--dl-row-hover)]"
        )}
      >
        {props.bulk ? (
          <CheckBox
            state={groupState}
            disabled={selectable.length === 0}
            label={language.t("disk.ui.cleanup.selectGroup", { name: label })}
            onClick={() =>
              groupState === "on"
                ? props.onRelease?.(selectable.map((item) => item.node))
                : props.onCollect(selectable.map((item) => item.node))
            }
          />
        ) : (
          // Keeps badges in one column whether or not the group can be
          // selected as a whole.
          <span className="size-4 shrink-0" aria-hidden />
        )}
        <GroupBadge icon={CategoryIcon} color={color} />
        <button
          type="button"
          data-cleanup-navigation
          data-cleanup-group-toggle
          aria-expanded={open}
          aria-controls={id}
          aria-current={!open && containsInspection ? "true" : undefined}
          aria-describedby={props.listKeysId}
          onClick={() => setOpen((value) => !value)}
          onKeyDown={(event) => {
            if (event.altKey || event.metaKey || event.ctrlKey) return
            if (event.key === "ArrowRight") {
              event.preventDefault()
              if (!open) setOpen(true)
              else {
                const first = document
                  .getElementById(id)
                  ?.querySelector<HTMLButtonElement>("[data-cleanup-item]")
                first?.focus()
                first?.click()
              }
            } else if (event.key === "ArrowLeft") {
              event.preventDefault()
              setOpen(false)
            } else moveInspection(event)
          }}
          className="flex h-full min-w-0 flex-1 items-center gap-3 rounded-md pr-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)] focus-visible:ring-inset"
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] leading-5 font-medium text-text-strong">
              {label}
            </span>
            <span className="block truncate text-[12.5px] leading-4 text-text-weak tabular-nums">
              {selected
                ? language.t("disk.ui.cleanup.groupCount", { count, selected })
                : count}
            </span>
          </span>
          <span className="w-20 shrink-0 text-right text-[13px] font-medium text-text-base tabular-nums">
            {formatBytes(group.bytes)}
          </span>
          <ChevronRight
            className={cn(
              "size-3.5 shrink-0 text-text-weaker transition-transform duration-150",
              open && "rotate-90"
            )}
            aria-hidden
          />
        </button>
      </div>
      <div id={id} hidden={!open}>
        {open ? (
          <>
            <ul className="mb-1 ml-7 border-l border-[var(--dl-separator)] pl-2">
              {group.items.slice(0, limit).map((item) => (
                <ItemRow
                  key={item.node.path}
                  item={item}
                  color={color}
                  {...props}
                />
              ))}
            </ul>
            {group.items.length > limit ||
            Math.min(limit, group.items.length) > PREVIEW_ROWS ? (
              <div className="mt-0.5 mb-1 ml-[44px] flex items-center gap-1">
                {group.items.length > limit ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-text-weak"
                    onClick={() => setLimit((value) => value + 24)}
                  >
                    {language.t("disk.ui.cleanup.moreItems", {
                      count: Math.min(24, group.items.length - limit),
                    })}
                  </Button>
                ) : null}
                {Math.min(limit, group.items.length) > PREVIEW_ROWS ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-text-weak"
                    onClick={() => setLimit(PREVIEW_ROWS)}
                  >
                    {language.t("disk.ui.cleanup.showFewer")}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  )
}

function moveInspection(event: KeyboardEvent<HTMLButtonElement>) {
  if (event.altKey || event.metaKey || event.ctrlKey) return
  if (
    event.key === "ArrowLeft" &&
    event.currentTarget.hasAttribute("data-cleanup-item")
  ) {
    const group = event.currentTarget
      .closest("[data-cleanup-group]")
      ?.querySelector<HTMLButtonElement>("[data-cleanup-group-toggle]")
    if (group) {
      event.preventDefault()
      group.focus()
    }
    return
  }
  if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return
  const buttons = [
    ...event.currentTarget
      .closest("[data-cleanup-list]")!
      .querySelectorAll<HTMLButtonElement>("[data-cleanup-navigation]"),
  ]
  const index = buttons.indexOf(event.currentTarget)
  const next =
    event.key === "Home"
      ? buttons[0]
      : event.key === "End"
        ? buttons.at(-1)
        : buttons[index + (event.key === "ArrowDown" ? 1 : -1)]
  event.preventDefault()
  if (!next) return
  next.focus()
  if (next.hasAttribute("data-cleanup-item")) next.click()
}

function ItemRow(
  props: RowProps & {
    item: CleanupItem
    /** Lone items sit at category level, so they name their category. */
    category?: string
    color?: string
    /** A lone item standing in for its group shows the group's badge. */
    badge?: LucideIcon
  }
) {
  const language = useLanguage()
  const id = useId()
  const { item } = props
  const identity = itemIdentity(item.node)
  const collected = props.isCollected(item.node.path)
  const included = props.coveredBy(item.node.path)
  const active = props.activePath === item.node.path
  const location = props.locations.get(item.node.path) ?? item.node.path
  const restriction = props.restriction(item.node)
  const access = props.accessFor?.(item.node)
  const accessProblem =
    access?.state === "denied" ||
    access?.state === "read-only" ||
    access?.state === "unknown"
  useEffect(() => {
    props.onObserve?.(item.node)
  }, [item.node, props.onObserve])
  return (
    <li
      className={cn(
        "flex min-h-14 items-center gap-3 rounded-xl py-1.5 pl-3",
        collected || included
          ? "bg-[var(--dl-well)]"
          : "hover:bg-[var(--dl-row-hover)]",
        active &&
          "bg-[color-mix(in_oklab,var(--dl-accent)_10%,transparent)] ring-1 ring-[color-mix(in_oklab,var(--dl-accent)_28%,transparent)] ring-inset"
      )}
    >
      <CheckBox
        state={collected || included ? "on" : "off"}
        describedBy={id}
        label={language.t(
          collected ? "disk.explore.removeReview" : "disk.explore.selectReview",
          { name: identity.reviewTitle }
        )}
        disabled={(!props.canModify(item.node) && !collected) || !!included}
        onClick={() => {
          props.onInspect(item)
          props.onToggle(item.node)
        }}
      />
      {props.badge && props.color ? (
        <GroupBadge icon={props.badge} color={props.color} />
      ) : null}
      <button
        type="button"
        data-cleanup-item
        data-cleanup-navigation
        aria-current={active ? "true" : undefined}
        aria-controls={props.inspectorId}
        aria-label={language.t("disk.ui.cleanup.inspect", {
          name: identity.reviewTitle,
        })}
        aria-describedby={`${id} ${props.listKeysId}`}
        onKeyDown={(event) => {
          // Space selects, as in Mail or Finder lists; Enter inspects.
          if (event.key === " " && !event.metaKey && !event.ctrlKey) {
            event.preventDefault()
            if ((collected || props.canModify(item.node)) && !included) {
              props.onInspect(item)
              props.onToggle(item.node)
            }
            return
          }
          moveInspection(event)
        }}
        onClick={() => props.onInspect(item)}
        className="flex h-full min-w-0 flex-1 items-center gap-3 rounded-md pr-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)] focus-visible:ring-inset"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] leading-5 text-text-strong">
            {identity.reviewTitle}
          </span>
          <span
            id={id}
            className="block truncate text-[12.5px] leading-4 text-text-weak"
            title={item.node.path}
          >
            {included
              ? language.t("disk.review.includedWith", { name: included })
              : props.category && props.category !== identity.title
                ? `${props.category} · ${location}`
                : location}
            {/* Age reads as part of the item's description, not a column of
                its own competing with the size. */}
            {!included && item.node.modifiedAt ? (
              <span className="text-text-weak">
                {" · "}
                {formatLastChanged(item.node.modifiedAt)}
              </span>
            ) : null}
          </span>
          {/* Only problems earn a line; "not checked yet" on every row is
              noise. The inspector still shows the full access state. */}
          {restriction || accessProblem ? (
            <span className="block truncate text-[12px] leading-4 text-[var(--dl-warning)]">
              {restriction ?? language.t(ACCESS_LABEL[access!.state])}
            </span>
          ) : null}
        </span>
        {props.flagIncomplete && item.unobserved ? (
          <span
            className="shrink-0 rounded-full bg-[var(--dl-well)] px-2 py-0.5 text-[11px] text-text-weak"
            title={language.t("disk.ui.cleanup.reason.incomplete")}
          >
            {language.t("disk.ui.cleanup.partlyRead")}
          </span>
        ) : null}
        {/* Size reads as a length first and a number second. */}
        <span className="flex w-24 shrink-0 flex-col items-end gap-1.5 @max-[580px]:w-16">
          <span className="text-[13px] leading-4 text-text-strong tabular-nums">
            {formatBytes(item.bytes)}
          </span>
          <span
            className="h-[3px] w-full overflow-hidden rounded-full bg-[var(--dl-well)]"
            aria-hidden
          >
            <span
              className="block h-full rounded-full"
              style={{
                width: `${Math.min(100, Math.max(2, (item.bytes / props.maxItemBytes) * 100))}%`,
                background: props.color ?? "var(--text-weaker)",
              }}
            />
          </span>
        </span>
        <span className="w-3.5 shrink-0 @max-[580px]:hidden" aria-hidden />
      </button>
    </li>
  )
}

function ProtectedItems(props: RowProps & { items: CleanupItem[] }) {
  const language = useLanguage()
  const containsInspection = props.items.some(
    (item) => item.node.path === props.activePath
  )
  const [open, setOpen] = useState(containsInspection)
  const [limit, setLimit] = useState(PREVIEW_ROWS)
  useEffect(() => {
    if (containsInspection) setOpen(true)
  }, [containsInspection])
  return (
    <details
      className="group mx-3 mt-1"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="mb-1 flex h-10 cursor-pointer list-none items-center gap-3 rounded-lg px-2 text-[13px] text-text-weak outline-none hover:bg-[var(--dl-row-hover)] focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)] [&::-webkit-details-marker]:hidden">
        <Lock
          className="size-4 text-text-weaker"
          strokeWidth={1.75}
          aria-hidden
        />
        <span className="flex-1">
          {language.t("disk.ui.cleanup.unavailable")}
        </span>
        <span className="text-[12px] text-text-weaker tabular-nums">
          {props.items.length}
        </span>
        <ChevronRight
          className="size-3.5 text-text-weaker transition-transform duration-150 group-open:rotate-90"
          aria-hidden
        />
      </summary>
      <ul className="rounded-2xl border border-[var(--dl-separator)] bg-[var(--dl-panel)] p-1.5 empty:hidden">
        {open
          ? props.items
              .slice(0, limit)
              .map((item) => (
                <ItemRow
                  key={item.node.path}
                  {...props}
                  item={item}
                  badge={CATEGORY_ICON[cleanupCategoryKey(item)] ?? Box}
                  color={cleanupGroupColor(
                    { labelKey: cleanupCategoryKey(item) },
                    0
                  )}
                  category={language.t(cleanupCategoryKey(item))}
                />
              ))
          : null}
      </ul>
      {open && props.items.length > limit ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setLimit((value) => value + 24)}
        >
          {language.t("disk.ui.cleanup.moreItems", {
            count: Math.min(24, props.items.length - limit),
          })}
        </Button>
      ) : null}
    </details>
  )
}
