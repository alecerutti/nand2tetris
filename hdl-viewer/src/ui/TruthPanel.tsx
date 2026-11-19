import { useState } from 'react'
import type { ChipReport, TableResult } from '../hdl/tester'
import { AUTO_MAX_BITS } from '../hdl/tester'

const KIND_LABEL: Record<TableResult['kind'], string> = {
  truth: 'Truth table',
  sequence: 'Sequence over time',
  auto: 'Full table (computed)',
}

export function truthSummary(r: ChipReport): string {
  const checked = r.tables.reduce((s, t) => s + t.passed + t.failed, 0)
  const failed = r.tables.reduce((s, t) => s + t.failed, 0)
  if (r.tables.length) return failed ? `${failed} of ${checked} rows do not match` : `${checked}/${checked} rows correct`
  if (r.auto) return 'computed by simulation'
  return ''
}

export function TruthPanel({ report, onLine }: { report: ChipReport; onLine: (line: number) => void }) {
  const tabs = [...report.tables, ...(report.auto ? [report.auto] : [])]
  const [index, setIndex] = useState(() => Math.max(0, tabs.findIndex((t) => t.failed > 0 || t.errors.length > 0)))

  if (!tabs.length) {
    let msg: string
    if (report.status === 'error') msg = 'Fix the errors to be able to simulate the chip.'
    else if (report.sequential) msg = 'This is a clocked chip: add a @sequence block to the /** */ comment to describe its behavior over time.'
    else if (!report.analysis.chip?.outputs.length) msg = 'The chip has no outputs to show.'
    else msg = `It has more than ${AUTO_MAX_BITS} input bits, so the full table would be too long: add a few example rows with @truth.`
    return (
      <div className="muted pad">
        {msg} See <code>HDL-COMMENTS.md</code>.
      </div>
    )
  }

  const t = tabs[Math.min(index, tabs.length - 1)]
  return (
    <>
      {tabs.length > 1 && (
        <div className="tabs">
          {tabs.map((tb, i) => (
            <button key={i} className={i === index ? 'active' : ''} onClick={() => setIndex(i)}>
              {KIND_LABEL[tb.kind]}
              {tb.kind !== 'auto' && (
                <span className={tb.failed || tb.errors.length ? 'ko' : 'ok'}>
                  {' '}
                  {tb.passed}/{tb.passed + tb.failed}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {t.kind === 'auto' && report.tables.length === 0 && (
        <div className="muted small">Values computed by simulating your implementation: there are no expected values to compare against.</div>
      )}
      {t.errors.map((e, i) => (
        <div key={i} className="table-error">
          {e}
        </div>
      ))}
      <div className="table-wrap">
        <table className="tt">
          <thead>
            <tr>
              {t.columns.map((c, i) => (
                <th key={i} className={c.role}>
                  {c.name}
                  {c.width > 1 && <span className="w">[{c.width}]</span>}
                </th>
              ))}
              {t.kind !== 'auto' && <th className="st" />}
            </tr>
          </thead>
          <tbody>
            {t.rows.map((r, i) => (
              <tr key={i} className={r.ok ? '' : 'bad'}>
                {r.error ? (
                  <td colSpan={t.columns.length} className="row-error">
                    {r.error}
                  </td>
                ) : (
                  r.cells.map((c, j) => (
                    <td key={j} className={`${t.columns[j].role} ${c.status}`}>
                      {c.text}
                      {c.status === 'fail' && <span className="exp">expected {c.expected}</span>}
                    </td>
                  ))
                )}
                {t.kind !== 'auto' && (
                  <td className="st">
                    {r.line !== undefined ? (
                      <button className="linkish" title={`Line ${r.line} of the file`} onClick={() => onLine(r.line!)}>
                        {r.ok ? '✓' : '✗'}
                      </button>
                    ) : null}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
