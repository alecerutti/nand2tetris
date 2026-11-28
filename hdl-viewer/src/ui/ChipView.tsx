import { useMemo, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { ChipEntry, Library } from '../hdl/library'
import { pinLabel, type Diagnostic, type PinDecl } from '../hdl/types'
import { ChipBlock } from './ChipBlock'
import { MemoryMap } from './MemoryMap'
import { getReport } from './reports'
import { Schematic } from './Schematic'
import { SourcePanel } from './SourcePanel'
import { STATUS_INFO } from './status'
import { useStoredState } from './storage'
import { TruthPanel, truthSummary } from './TruthPanel'

interface Props {
  lib: Library
  entry: ChipEntry
  onOpen: (path: string) => void
}

const fmt = (n: number) => n.toLocaleString('en-US')
/** Description lines shown before "show all". */
const DESC_LINES = 3

export function ChipView({ lib, entry, onOpen }: Props) {
  const report = useMemo(() => getReport(lib, entry), [lib, entry])
  const stats = useMemo(() => lib.stats(entry), [lib, entry])
  const [source, setSource] = useState<{ line?: number } | null>(null)
  const [truthOpen, setTruthOpen] = useStoredState('hdlviz:truthOpen', true)
  const [truthHeight, setTruthHeight] = useStoredState('hdlviz:truthHeight', 260)
  const [blockOpen, setBlockOpen] = useStoredState('hdlviz:blockOpen', true)
  const [memOpen, setMemOpen] = useStoredState('hdlviz:memmapOpen', true)
  const [descOpen, setDescOpen] = useState(false)
  const chip = entry.decl
  const doc = entry.doc
  const diags: Diagnostic[] = [...report.analysis.diagnostics, ...doc.warnings]
  if (report.simError) diags.unshift({ severity: 'error', message: report.simError })

  const builtins = [...stats.builtins].map(([n, c]) => `${n}×${c}`).join(', ')
  const descLines = doc.description ? doc.description.split('\n') : []
  const longDesc = descLines.length > DESC_LINES + 1

  // Draggable divider between the truth table and the schematic.
  const startResize = (e: ReactPointerEvent) => {
    e.preventDefault()
    const startY = e.clientY
    const startH = truthHeight
    const move = (ev: PointerEvent) => setTruthHeight(Math.round(Math.max(60, Math.min(window.innerHeight * 0.8, startH + ev.clientY - startY))))
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <div className="chip-view">
      <div className="chip-scroll">
        <header className="chip-head">
          <div className="title-row">
            <h1>{chip?.name ?? entry.name}</h1>
            <span className={`status-badge ${report.status}`} title={STATUS_INFO[report.status].label}>
              {STATUS_INFO[report.status].short}
            </span>
            <span className="spacer" />
            <span className="path">{entry.path}</span>
            <button onClick={() => setSource(source ? null : {})}>{source ? 'Close source' : 'Source'}</button>
          </div>
          {doc.title && <div className="doc-title">{doc.title}</div>}
          {descLines.length > 0 && (
            <pre className="description">
              {longDesc && !descOpen ? descLines.slice(0, DESC_LINES).join('\n') + ' …' : doc.description}
              {longDesc && (
                <>
                  {'\n'}
                  <button className="linkish" onClick={() => setDescOpen(!descOpen)}>
                    {descOpen ? 'show less' : `show all (${descLines.length} lines)`}
                  </button>
                </>
              )}
            </pre>
          )}
          {chip && (
            <div className="facts">
              <PinList label="IN" pins={chip.inputs} />
              <PinList label="OUT" pins={chip.outputs} />
              <span className="fact" title="Nand gates and DFFs needed, going all the way down through every part">
                {stats.incomplete ? '≥ ' : ''}
                {fmt(stats.nand)} Nand
                {stats.dff ? ` · ${fmt(stats.dff)} DFF` : ''}
                {builtins && ` · built-in: ${builtins}`}
              </span>
            </div>
          )}
          {report.replaced.size > 0 && (
            <div className="note">
              To keep the simulation fast, {[...report.replaced].map(([n, why]) => `${n} (${why})`).join(', ')} {report.replaced.size > 1 ? 'are' : 'is'}{' '}
              simulated with the built-in version: only this chip's own level is checked here.
            </div>
          )}
          {diags.length > 0 && (
            <ul className="diags">
              {diags.map((d, i) => (
                <li key={i} className={d.severity}>
                  <span className="sev">{d.severity === 'error' ? 'Error' : 'Warning'}</span>
                  {d.line !== undefined && (
                    <button className="linkish" onClick={() => setSource({ line: d.line })}>
                      line {d.line}
                    </button>
                  )}
                  {d.message}
                </li>
              ))}
            </ul>
          )}
        </header>

        {chip && (
          <section className="block-section">
            <button className="section-head" onClick={() => setBlockOpen(!blockOpen)}>
              <span className="chev">{blockOpen ? '▾' : '▸'}</span> Chip <span className="section-sub">the block other chips use as a part</span>
            </button>
            {blockOpen && (
              <div className="block-body">
                <ChipBlock chip={chip} />
              </div>
            )}
          </section>
        )}

        {chip?.name === 'Memory' && (
          <section className="block-section">
            <button className="section-head" onClick={() => setMemOpen(!memOpen)}>
              <span className="chev">{memOpen ? '▾' : '▸'}</span> Memory map <span className="section-sub">address[15]: 0x0000 – 0x7FFF</span>
            </button>
            {memOpen && (
              <div className="block-body">
                <MemoryMap />
              </div>
            )}
          </section>
        )}

        <section className={`truth ${truthOpen ? 'open' : ''}`}>
          <button className="section-head" onClick={() => setTruthOpen(!truthOpen)}>
            <span className="chev">{truthOpen ? '▾' : '▸'}</span> Truth table <span className="section-sub">{truthSummary(report)}</span>
          </button>
          {truthOpen && (
            <div className="truth-body" style={{ maxHeight: truthHeight }}>
              <TruthPanel report={report} onLine={(line) => setSource({ line })} />
            </div>
          )}
        </section>
        {truthOpen && <div className="splitter" onPointerDown={startResize} title="Drag to resize" />}

        <section className="schema">
          <Schematic analysis={report.analysis} onOpen={onOpen} />
        </section>
      </div>

      {source && <SourcePanel entry={entry} diagnostics={diags} focusLine={source.line} onClose={() => setSource(null)} />}
    </div>
  )
}

function PinList({ label, pins }: { label: string; pins: PinDecl[] }) {
  if (!pins.length) return null
  return (
    <span className="fact pins">
      <span className="pin-kind">{label}</span>
      {pins.map((p) => (
        <code key={p.name}>{pinLabel(p)}</code>
      ))}
    </span>
  )
}
