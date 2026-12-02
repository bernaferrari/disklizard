import { useEffect, useRef, useState } from "react"
import type { AsyncStorage, SyncStorage } from "@/lib/storage"
import {
  baselineStorageKey,
  captureBaseline,
  compareBaselines,
  decodeBaseline,
  type BaselineComparison,
  type ScanBaseline,
} from "./scan-baseline"
import type { DiskScanNode } from "./types"

type ScanComparison = {
  previous: Promise<ScanBaseline | undefined>
  completed: ScanBaseline
}

/** A watcher changes the displayed comparison. Only a completed root scan advances its baseline. */
export function useScanBaseline(
  storage: SyncStorage | AsyncStorage | undefined,
  root: DiskScanNode | null,
  sessionKey: string | undefined,
  scanning: boolean
) {
  const [comparison, setComparison] = useState<BaselineComparison | null>(null)
  const sessions = useRef(new Map<string, ScanComparison>())
  const historyIO = useRef(Promise.resolve())
  const captures = useRef(new WeakMap<DiskScanNode, ScanBaseline>())

  function recordCompletedScan(sessionKey: string, root: DiskScanNode) {
    if (!storage) return
    const key = baselineStorageKey(root.path)
    const id = JSON.stringify([sessionKey, root.path])
    const prior = sessions.current.get(id)?.completed
    const previous = prior
      ? Promise.resolve(prior)
      : historyIO.current
          .then(() => storage.getItem(key))
          .then(decodeBaseline, () => undefined)
    const completed = captureBaseline(root)
    captures.current.set(root, completed)
    sessions.current.delete(id)
    sessions.current.set(id, { previous, completed })
    if (sessions.current.size > 32) {
      const oldest = sessions.current.keys().next()
      if (!oldest.done) sessions.current.delete(oldest.value)
    }
    historyIO.current = Promise.all([historyIO.current, previous])
      .then(() => storage.setItem(key, JSON.stringify(completed)))
      .catch(() => undefined)
  }

  useEffect(() => {
    setComparison(null)
    if (!root || !sessionKey || scanning) return undefined
    const session = sessions.current.get(
      JSON.stringify([sessionKey, root.path])
    )
    if (!session) return undefined
    const previous = session.previous
    let alive = true
    const captured = captures.current.get(root)
    const compare = () => {
      void previous.then((baseline) => {
        if (!alive || !baseline) return
        const current = captured ?? captureBaseline(root)
        setComparison(compareBaselines(baseline, current))
      })
    }
    const timer = captured ? undefined : setTimeout(compare, 250)
    if (captured) compare()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [storage, root, sessionKey, scanning])

  return { comparison, recordCompletedScan }
}
