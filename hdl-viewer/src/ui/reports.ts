import { useEffect, useState } from 'react'
import type { ChipEntry, Library } from '../hdl/library'
import { ChipReport, runChip } from '../hdl/tester'

const cache = new WeakMap<Library, Map<string, ChipReport>>()

/** Test results for a chip, computed once per version of the files. */
export function getReport(lib: Library, entry: ChipEntry): ChipReport {
  let m = cache.get(lib)
  if (!m) cache.set(lib, (m = new Map()))
  let r = m.get(entry.path)
  if (!r) {
    r = runChip(lib, entry)
    m.set(entry.path, r)
  }
  return r
}

/** Computes the status of every chip in the background (for the tree icons). */
export function useAllReports(lib: Library | null) {
  const [reports, setReports] = useState<Map<string, ChipReport>>(new Map())
  useEffect(() => {
    if (!lib) return
    let cancelled = false
    let i = 0
    const fresh = new Map<string, ChipReport>()
    const step = () => {
      if (cancelled) return
      const t0 = performance.now()
      while (i < lib.entries.length && performance.now() - t0 < 25) {
        const e = lib.entries[i++]
        fresh.set(e.path, getReport(lib, e))
      }
      // Keep the previous status until recomputed, so the icons do not flicker.
      setReports((prev) => {
        const next = new Map(prev)
        for (const [k, v] of fresh) next.set(k, v)
        if (i >= lib.entries.length) for (const k of next.keys()) if (!lib.get(k)) next.delete(k)
        return next
      })
      if (i < lib.entries.length) setTimeout(step, 0)
    }
    const t = setTimeout(step, 0)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [lib])
  return reports
}
