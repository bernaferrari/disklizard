import { ChevronLeft, ChevronRight, Ellipsis, Folder } from "lucide-react"
import { useLayoutEffect, useRef, useState } from "react"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu"
import { useLanguage } from "./runtime"

type Location = { name: string; key: string }
export function LocationNavigation(props: {
  locations: Location[]
  canBack: boolean
  canForward: boolean
  onBack: () => void
  onForward: () => void
  onHome: () => void
  onLocation: (index: number) => void
}) {
  const language = useLanguage()
  const trail = useRef<HTMLElement>(null)
  const current = props.locations.at(-1)?.key
  // Keep complete path segments visible. Offscreen ancestors retain their
  // intrinsic width so the trail can expand again without guessing text sizes.
  const [hidden, setHidden] = useState(0)
  useLayoutEffect(() => {
    const element = trail.current
    if (!element) return undefined
    const crumbs = Array.from(
      element.querySelectorAll<HTMLElement>("[data-crumb]")
    )
    const fit = () => {
      const widths = crumbs.map((crumb) => crumb.offsetWidth)
      let width = widths.reduce((total, value) => total + value, 0)
      let first = 0
      if (width > element.clientWidth) {
        width += 32 // overflow menu
        while (first < widths.length - 1 && width > element.clientWidth) {
          width -= widths[first++]
        }
      }
      setHidden(first)
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    crumbs.forEach((crumb) => observer.observe(crumb))
    return () => observer.disconnect()
  }, [current, props.locations.length])
  const historyButton =
    "grid size-8 place-items-center rounded-md text-text-weak hover:bg-surface-raised-strong hover:text-text-strong disabled:opacity-30 disabled:pointer-events-none outline-none focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)]"
  return (
    <>
      <div className="dl-history-controls flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          data-disk-history-back
          className={historyButton}
          aria-label={language.t("disk.top.previousLocation")}
          title={language.t("disk.top.previousLocation")}
          disabled={!props.canBack}
          onClick={props.onBack}
        >
          <ChevronLeft aria-hidden className="size-4" />
        </button>
        <button
          type="button"
          data-disk-history-forward
          className={historyButton}
          aria-label={language.t("disk.top.nextLocation")}
          title={language.t("disk.top.nextLocation")}
          disabled={!props.canForward}
          onClick={props.onForward}
        >
          <ChevronRight aria-hidden className="size-4" />
        </button>
      </div>
      <button
        type="button"
        data-disk-navigation-home
        onClick={props.onHome}
        className="ml-1 h-8 shrink-0 rounded-md px-2.5 text-[13px] text-text-weak transition-colors outline-none hover:bg-[var(--dl-well)] hover:text-text-strong focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)]"
      >
        {language.t("disk.common.volumes")}
      </button>
      {/* Volumes is the root of the trail, so it gets the same chevron as
          every other step rather than a divider that reads as a new group. */}
      <ChevronRight
        aria-hidden
        className="mx-0.5 size-3 shrink-0 text-text-weaker"
      />
      <nav
        ref={trail}
        aria-label={language.t("disk.top.currentLocation")}
        className="dl-breadcrumbs relative flex min-w-0 flex-1 items-center overflow-hidden"
      >
        {hidden > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger
              className="grid size-8 shrink-0 place-items-center rounded-lg text-text-weak outline-none hover:bg-[var(--dl-well)] focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)] focus-visible:ring-inset data-[popup-open]:bg-[var(--dl-well)]"
              aria-label={language.t("disk.top.parentFolders")}
              title={language.t("disk.top.parentFolders")}
            >
              <Ellipsis className="size-4" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-auto max-w-[min(360px,80vw)]">
              {props.locations.slice(0, hidden).map((location, index) => (
                <DropdownMenuItem
                  key={location.key}
                  onClick={() => props.onLocation(index)}
                >
                  <Folder className="size-4 text-text-weak" aria-hidden />
                  <span className="truncate" title={location.name}>
                    {location.name}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {props.locations.map((location, index) => (
          <div
            key={location.key}
            data-crumb
            className={
              index < hidden
                ? "invisible absolute flex w-max items-center"
                : "flex shrink-0 items-center"
            }
          >
            {index > 0 && (
              <ChevronRight
                aria-hidden
                className="mx-0.5 size-3 text-text-weaker"
              />
            )}
            <button
              type="button"
              onClick={() => props.onLocation(index)}
              title={location.name}
              aria-current={
                index === props.locations.length - 1 ? "page" : undefined
              }
              className="h-8 max-w-[160px] min-w-8 truncate rounded-md px-2.5 text-[13px] text-text-weak transition-colors outline-none hover:bg-[var(--dl-well)] hover:text-text-strong focus-visible:ring-2 focus-visible:ring-[var(--dl-focus)] focus-visible:ring-inset aria-[current=page]:font-medium aria-[current=page]:text-text-strong"
            >
              {location.name}
            </button>
          </div>
        ))}
      </nav>
    </>
  )
}
