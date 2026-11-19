import { useEffect, useRef } from 'react'
import type { ChipEntry } from '../hdl/library'
import type { Diagnostic } from '../hdl/types'

interface Props {
  entry: ChipEntry
  diagnostics: Diagnostic[]
  focusLine?: number
  onClose: () => void
}

export function SourcePanel({ entry, diagnostics, focusLine, onClose }: Props) {
  const body = useRef<HTMLDivElement>(null)
  const marks = new Map<number, Diagnostic>()
  for (const d of diagnostics) if (d.line !== undefined && !marks.has(d.line)) marks.set(d.line, d)

  useEffect(() => {
    if (focusLine) body.current?.querySelector(`[data-line="${focusLine}"]`)?.scrollIntoView({ block: 'center' })
  }, [focusLine])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="source-panel">
      <div className="source-head">
        <span className="path">{entry.path}</span>
        <button onClick={onClose} title="Close (Esc)">
          ✕
        </button>
      </div>
      <div className="source-body" ref={body}>
        <pre>
          {entry.source.split(/\r?\n/).map((text, i) => {
            const d = marks.get(i + 1)
            return (
              <div
                key={i}
                data-line={i + 1}
                className={`src-line ${d ? d.severity : ''} ${focusLine === i + 1 ? 'focus' : ''}`}
                title={d?.message}
              >
                <span className="ln">{i + 1}</span>
                {text || ' '}
              </div>
            )
          })}
        </pre>
      </div>
    </div>
  )
}
