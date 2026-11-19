import type { DocTable } from './doc'
import { Analysis, ChipEntry, Library } from './library'
import { buildSimulator, Simulator } from './simulator'
import { defaultStyle, formatValue, parseValue } from './values'

export type ColumnRole = 'in' | 'out' | 'time' | 'unknown'
export type ChipStatus = 'pass' | 'fail' | 'error' | 'auto' | 'none'

export interface Column {
  name: string
  role: ColumnRole
  width: number
}

export interface Cell {
  text: string
  /** Expected value, only for checked outputs. */
  expected?: string
  status: 'ok' | 'fail' | 'none'
}

export interface RowResult {
  cells: Cell[]
  ok: boolean
  error?: string
  line?: number
}

export interface TableResult {
  kind: 'truth' | 'sequence' | 'auto'
  columns: Column[]
  rows: RowResult[]
  errors: string[]
  passed: number
  failed: number
}

export interface ChipReport {
  status: ChipStatus
  analysis: Analysis
  /** Tables written in the comment, checked against the simulation. */
  tables: TableResult[]
  /** Full computed table (combinational chips with few input bits only). */
  auto?: TableResult
  simError?: string
  sequential?: boolean
  replaced: ReadonlyMap<string, string>
}

/** Beyond this many input bits the full table would have too many rows. */
export const AUTO_MAX_BITS = 8

export function runChip(lib: Library, entry: ChipEntry): ChipReport {
  const analysis = lib.analyze(entry)
  const base: ChipReport = { status: 'error', analysis, tables: [], replaced: new Map() }
  if (!analysis.ok) return base
  let sim: Simulator
  try {
    sim = buildSimulator(lib, entry)
  } catch (e) {
    return { ...base, simError: e instanceof Error ? e.message : String(e) }
  }

  const tables: TableResult[] = []
  const { truth, sequence } = entry.doc
  if (truth) tables.push(runTable(sim, truth, 'truth'))
  if (sequence) tables.push(runTable(sim, sequence, 'sequence'))

  const inBits = sim.inputPins.reduce((s, p) => s + p.width, 0)
  const auto = !sim.sequential && inBits > 0 && inBits <= AUTO_MAX_BITS ? autoTable(sim) : undefined

  let status: ChipStatus = auto ? 'auto' : 'none'
  if (tables.length) status = tables.some((t) => t.failed > 0 || t.errors.length > 0) ? 'fail' : 'pass'
  return { ...base, status, tables, auto, sequential: sim.sequential, replaced: sim.replaced }
}

function runTable(sim: Simulator, table: DocTable, kind: 'truth' | 'sequence'): TableResult {
  sim.reset()
  const errors: string[] = []
  const columns: Column[] = table.header.map((name) => {
    const i = sim.inputPins.find((p) => p.name === name)
    if (i) return { name, role: 'in', width: i.width }
    const o = sim.outputPins.find((p) => p.name === name)
    if (o) return { name, role: 'out', width: o.width }
    if (name.toLowerCase() === 'time') return { name, role: 'time', width: 0 }
    errors.push(`Column '${name}' is neither an input nor an output of the chip`)
    return { name, role: 'unknown', width: 0 }
  })
  const hasTime = columns.some((c) => c.role === 'time')
  if (kind === 'sequence' && !hasTime) errors.push("@sequence needs a 'time' column (e.g. 0+, 1, 1+, 2, ...)")
  if (!columns.some((c) => c.role === 'out')) errors.push('The table has no output to check')

  // Time is measured in half cycles: "n" = 2n (after tock), "n+" = 2n+1 (after tick).
  let half: number | null = null
  const result: TableResult = { kind, columns, rows: [], errors, passed: 0, failed: 0 }

  for (const row of table.rows) {
    const rr: RowResult = { cells: [], ok: true, line: row.line }
    try {
      columns.forEach((c, i) => {
        if (c.role !== 'in') return
        const pv = parseValue(row.cells[i], c.width)
        if (pv.value === null) throw new Error(`input '${c.name}' cannot be '*'`)
        sim.set(c.name, pv.value)
      })
      sim.eval()
      if (hasTime) {
        const t = row.cells[columns.findIndex((c) => c.role === 'time')]
        const m = /^(\d+)(\+?)$/.exec(t.trim())
        if (!m) throw new Error(`invalid time '${t}' (use 0, 0+, 1, 1+, ...)`)
        const target = 2 * Number(m[1]) + (m[2] ? 1 : 0)
        const start: number = half ?? 2 * Number(m[1])
        for (let h = start + 1; h <= target; h++) {
          if (h % 2 === 1) sim.tick()
          else sim.tock()
        }
        half = Math.max(start, target)
      }
      rr.cells = columns.map((c, i) => {
        const text = row.cells[i]
        if (c.role !== 'out') return { text, status: 'none' }
        const pv = parseValue(text, c.width)
        const actual = sim.get(c.name)
        if (pv.value === null) return { text: formatValue(actual, c.width, defaultStyle(c.width)), status: 'none' }
        const ok = actual === pv.value
        if (!ok) rr.ok = false
        return { text: formatValue(actual, c.width, pv.style), expected: text, status: ok ? 'ok' : 'fail' }
      })
    } catch (e) {
      rr.ok = false
      rr.error = `Line ${row.line}: ${e instanceof Error ? e.message : String(e)}`
      rr.cells = row.cells.map((text) => ({ text, status: 'none' }))
    }
    if (rr.ok) result.passed++
    else result.failed++
    result.rows.push(rr)
  }
  return result
}

function autoTable(sim: Simulator): TableResult {
  sim.reset()
  const columns: Column[] = [
    ...sim.inputPins.map((p): Column => ({ name: p.name, role: 'in', width: p.width })),
    ...sim.outputPins.map((p): Column => ({ name: p.name, role: 'out', width: p.width })),
  ]
  const inBits = sim.inputPins.reduce((s, p) => s + p.width, 0)
  const rows: RowResult[] = []
  for (let n = 0; n < 2 ** inBits; n++) {
    // The first input is the most significant part, as in classic truth tables.
    let rest = n
    const values = new Map<string, number>()
    for (const p of [...sim.inputPins].reverse()) {
      values.set(p.name, rest & ((1 << p.width) - 1))
      rest >>>= p.width
    }
    for (const [k, v] of values) sim.set(k, v)
    sim.eval()
    rows.push({
      ok: true,
      cells: columns.map((c) => {
        const v = c.role === 'in' ? values.get(c.name)! : sim.get(c.name)
        return { text: formatValue(v, c.width, defaultStyle(c.width)), status: 'none' }
      }),
    })
  }
  return { kind: 'auto', columns, rows, errors: [], passed: 0, failed: 0 }
}
