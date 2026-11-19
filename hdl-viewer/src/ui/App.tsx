import { useCallback, useEffect, useMemo, useState } from 'react'
import { Library, SourceFile } from '../hdl/library'
import type { ChipReport } from '../hdl/tester'
import { ChipView } from './ChipView'
import { useAllReports } from './reports'
import { Sidebar } from './Sidebar'
import { STATUS_INFO } from './status'

interface FilesResponse {
  root: string
  files: SourceFile[]
}

const readRoute = () => decodeURI(window.location.hash.replace(/^#\/?/, ''))

export function App() {
  const [data, setData] = useState<FilesResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [route, setRoute] = useState(readRoute)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/files', { cache: 'no-store' })
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`)
      setData(await res.json())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    load()
    const onHash = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHash)
    import.meta.hot?.on('hdl-changed', load)
    return () => {
      window.removeEventListener('hashchange', onHash)
      import.meta.hot?.off('hdl-changed', load)
    }
  }, [load])

  const lib = useMemo(() => (data ? new Library(data.files) : null), [data])
  const reports = useAllReports(lib)
  const open = useCallback((path: string) => {
    window.location.hash = '#/' + encodeURI(path)
  }, [])
  const entry = lib && route ? lib.get(route) : undefined

  useEffect(() => {
    document.title = entry ? `${entry.name} · HDL Viewer` : 'HDL Viewer'
  }, [entry])

  return (
    <div className="app">
      <Sidebar root={data?.root} lib={lib} reports={reports} selected={entry?.path} onOpen={open} />
      <main className="main">
        {error && <div className="banner error">Could not read the .hdl files: {error}</div>}
        {!lib ? (
          <div className="empty">Loading…</div>
        ) : entry ? (
          <ChipView key={entry.path} lib={lib} entry={entry} onOpen={open} />
        ) : (
          <Welcome lib={lib} reports={reports} route={route} />
        )}
      </main>
    </div>
  )
}

function Welcome({ lib, reports, route }: { lib: Library; reports: Map<string, ChipReport>; route: string }) {
  const counts = new Map<string, number>()
  for (const r of reports.values()) counts.set(r.status, (counts.get(r.status) ?? 0) + 1)
  return (
    <div className="welcome">
      {route && <div className="banner warning">The chip '{route}' no longer exists.</div>}
      <h1>HDL Viewer</h1>
      <p>{lib.entries.length} chips found. Pick one in the tree on the left to see its truth table and schematic.</p>
      <ul className="legend">
        {(['pass', 'fail', 'error', 'auto', 'none'] as const).map((s) => (
          <li key={s}>
            <span className={`status ${s}`}>{STATUS_INFO[s].icon}</span> {STATUS_INFO[s].label}
            {counts.get(s) ? <strong> · {counts.get(s)}</strong> : null}
          </li>
        ))}
      </ul>
      <p className="muted">
        Truth tables are written in the <code>/** … */</code> comment above <code>CHIP</code>: see <code>HDL-COMMENTS.md</code>. The page
        refreshes by itself whenever you save a .hdl file.
      </p>
    </div>
  )
}
