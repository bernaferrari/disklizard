import { expect, test } from "bun:test"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { useDiskVisualization, type ScanMode } from "./use-disk-visualization"
import { createSpectrum } from "./spectrum"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

test.each(["keyboard", "pointer"] as const)(
  "a %s mode switch during a morph settles instantly instead of queueing",
  async (intent) => {
    const previousRaf = globalThis.requestAnimationFrame
    const previousCancel = globalThis.cancelAnimationFrame
    // Frames never fire: the pointer morph stays in flight deterministically
    // instead of completing between acts.
    globalThis.requestAnimationFrame = () => 0
    globalThis.cancelAnimationFrame = () => {}
    const focused: ScanMode[] = []
    const options: Parameters<typeof useDiskVisualization>[0] = {
      treeRoot: null,
      viewNode: null,
      spectrum: createSpectrum(null),
      queuedPaths: [],
      excludedPaths: new Set<string>(),
      canDrag: () => false,
      onHover: () => {},
      onActivate: () => {},
      onUp: () => {},
      onModeChange: () => {},
      onKeyboardFocus: (mode) => focused.push(mode),
    }
    const host = document.createElement("div")
    document.body.append(host)
    const root = createRoot(host)
    let binding!: ReturnType<typeof useDiskVisualization>
    function Harness() {
      binding = useDiskVisualization(options)
      return (
        <div
          ref={(el) => {
            binding.landscapeElRef.current = el
            binding.setLandscapeEl(el)
          }}
        >
          <canvas ref={binding.setCanvasEl} />
        </div>
      )
    }
    try {
      await act(async () => {
        root.render(<Harness />)
      })
      await act(async () => {
        binding.chooseScanMode("grid", "pointer")
      })
      expect(binding.morphing).toBe(true)
      await act(async () => {
        binding.chooseScanMode("map", intent)
      })
      expect(binding.scanMode).toBe("map")
      expect(binding.morphing).toBe(false)
      expect(binding.gridVisible).toBe(false)
      expect(focused).toEqual(intent === "keyboard" ? ["map"] : [])
    } finally {
      await act(async () => root.unmount())
      host.remove()
      globalThis.requestAnimationFrame = previousRaf
      globalThis.cancelAnimationFrame = previousCancel
    }
  }
)
