import type { KeyboardEvent, MouseEvent } from "react"
import { Check, ChevronRight, File, Folder, Layers, Plus } from "lucide-react"
import type { PointerDragSource } from "./pointer-drag"
import { cn } from "@/lib/utils"
import { SearchHighlight } from "./SearchHighlight"
import { formatBytes } from "./format"
import { diskNodeDisplayName } from "./node-display"
import { itemIdentity } from "./item-identity"
import { useLanguage } from "./runtime"
import type { DiskScanNode } from "./types"

/**
 * One line of the storage ledger: item icon, name, size. Everything else —
 * the location line, the collect toggle, the drill chevron — appears only
 * when it carries information for this row.
 */
export function StorageRow(props: {
  node: DiskScanNode
  index: number
  size: number
  color: string
  query: string
  location?: string
  active: boolean
  hovered: boolean
  collected: boolean
  includedBy?: string
  canCollect: boolean
  draggable: boolean
  onActivate: (event: MouseEvent<HTMLButtonElement>) => void
  onFocus: () => void
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void
  onHover: (hovered: boolean) => void
  onToggleCollect: () => void
  onDragStart: (event: PointerDragSource) => void
}) {
  const language = useLanguage()
  const name = diskNodeDisplayName(props.node)
  const aggregate = !!props.node.isOther
  const Glyph = aggregate ? Layers : props.node.isDir ? Folder : File
  const reviewName = itemIdentity(props.node).reviewTitle
  return (
    <div
      className={cn(
        "group relative flex h-full items-center rounded-[10px] transition-colors duration-100",
        !props.active &&
          (props.hovered
            ? "bg-[var(--dl-row-hover)]"
            : "hover:bg-[var(--dl-row-hover)]")
      )}
      style={
        props.active
          ? {
              backgroundColor: `color-mix(in oklab, ${props.color} 18%, var(--background-base))`,
            }
          : undefined
      }
      onMouseEnter={() => props.onHover(true)}
      onMouseLeave={() => props.onHover(false)}
    >
      <button
        type="button"
        data-disk-index={props.index}
        aria-current={props.active ? "true" : undefined}
        onPointerDown={(event) => {
          if (props.draggable) props.onDragStart(event)
        }}
        className="flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-[10px] pr-2 pl-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)] focus-visible:ring-inset"
        title={props.node.path}
        onClick={props.onActivate}
        onFocus={props.onFocus}
        onKeyDown={props.onKeyDown}
      >
        <Glyph
          className="size-[18px] shrink-0"
          style={{
            color: props.color,
            fill: `color-mix(in oklab, currentColor ${props.node.isDir ? 32 : 14}%, transparent)`,
          }}
          strokeWidth={1.8}
          aria-hidden
        />
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block truncate text-[14px] leading-5",
              aggregate || props.collected || props.includedBy
                ? "text-text-weak"
                : "text-text-strong"
            )}
          >
            <SearchHighlight text={name} query={props.query} />
          </span>
          {props.location ? (
            <ResultPath path={props.location} query={props.query} />
          ) : null}
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <span
            className={cn(
              "text-[13px] leading-5 tabular-nums",
              aggregate ? "text-text-weak" : "text-text-base"
            )}
          >
            {formatBytes(props.size)}
          </span>
          {props.includedBy ? (
            <span className="max-w-32 truncate text-[11px] leading-4 text-text-weak">
              {language.t("disk.review.includedWith", {
                name: props.includedBy,
              })}
            </span>
          ) : null}
        </span>

        <ChevronRight
          className={cn(
            "size-3.5 shrink-0 text-text-weaker",
            props.node.isDir && !aggregate ? "opacity-70" : "opacity-0"
          )}
          aria-hidden
        />
      </button>
      {props.canCollect && !props.includedBy ? (
        <button
          type="button"
          className={cn(
            "absolute top-1/2 left-px grid size-8 -translate-y-1/2 place-items-center rounded-full transition-opacity duration-150 outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)]",
            !props.collected &&
              "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
          )}
          aria-pressed={props.collected}
          aria-label={language.t(
            props.collected
              ? "disk.explore.removeReview"
              : "disk.explore.selectReview",
            { name: reviewName }
          )}
          title={language.t(
            props.collected
              ? "disk.explore.removeReview"
              : "disk.explore.selectReview",
            { name: reviewName }
          )}
          onClick={props.onToggleCollect}
        >
          <span
            className={cn(
              "pointer-events-none grid size-6 place-items-center rounded-full",
              props.collected
                ? "bg-[var(--dl-accent)] text-white"
                : "bg-[var(--dl-raised)] text-text-strong"
            )}
            style={
              props.collected
                ? undefined
                : { boxShadow: `inset 0 0 0 1.5px ${props.color}` }
            }
          >
            {props.collected ? (
              <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
            ) : (
              <Plus className="size-3.5" strokeWidth={2.25} aria-hidden />
            )}
          </span>
        </button>
      ) : null}
    </div>
  )
}

// Let the prefix give up space first so the match stays visible in a narrow sidebar.
function ResultPath({ path, query }: { path: string; query: string }) {
  const needle = query.trim().toLocaleLowerCase()
  const match = needle ? path.toLocaleLowerCase().lastIndexOf(needle) : -1
  const end = match < 0 ? path.length : match
  const split = Math.max(
    path.lastIndexOf("/", end),
    path.lastIndexOf("\\", end),
    0
  )
  return (
    <span className="flex text-[12px] leading-[17px] text-text-weak">
      <span className="sr-only">{path}</span>
      {split > 0 && (
        <span aria-hidden className="min-w-[1em] truncate">
          <SearchHighlight text={path.slice(0, split)} query={query} />
        </span>
      )}
      <span
        aria-hidden
        className="min-w-0 shrink-0 truncate"
        style={{ maxWidth: split ? "calc(100% - 1em)" : "100%" }}
      >
        <SearchHighlight text={path.slice(split)} query={query} />
      </span>
    </span>
  )
}
