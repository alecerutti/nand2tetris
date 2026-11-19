import type { DocComment } from './parser'
import type { Diagnostic } from './types'

export interface DocTableRow {
  cells: string[]
  line: number
}

export interface DocTable {
  header: string[]
  rows: DocTableRow[]
  line: number
}

export interface ChipDoc {
  title?: string
  description: string
  /** Combinational table (@truth). */
  truth?: DocTable
  /** Sequence over time (@sequence), for clocked chips. */
  sequence?: DocTable
  /** `@truth auto`: explicitly asks for the full computed table. */
  truthAuto: boolean
  warnings: Diagnostic[]
}

const KNOWN_TAGS = 'title, description, truth, sequence'

/**
 * Parses the /** ... *\/ comment that precedes CHIP.
 * Untagged text becomes the description; the tags are documented in HDL-COMMENTS.md.
 */
export function parseDoc(doc: DocComment | undefined): ChipDoc {
  const result: ChipDoc = { description: '', truthAuto: false, warnings: [] }
  if (!doc) return result

  const desc: string[] = []
  let mode: 'desc' | 'table' | 'none' = 'desc'
  let table: DocTable | undefined

  const addTableLine = (text: string, line: number) => {
    if (!table) return
    let cells = text.split('|')
    cells = cells.slice(1, text.trimEnd().endsWith('|') ? -1 : undefined).map((c) => c.trim())
    if (cells.every((c) => /^:?-{2,}:?$/.test(c))) return // Markdown-style separator row
    if (!table.header.length) {
      table.header = cells
      return
    }
    if (cells.length !== table.header.length) {
      result.warnings.push({
        severity: 'warning',
        message: `Table row has ${cells.length} cells instead of ${table.header.length}`,
        line,
      })
      while (cells.length < table.header.length) cells.push('')
      cells = cells.slice(0, table.header.length)
    }
    table.rows.push({ cells, line })
  }

  doc.text.split(/\r?\n/).forEach((raw, idx) => {
    const line = doc.line + idx
    const text = raw.replace(/^\s*\*(?!\/) ?/, '')
    const trimmed = text.trim()
    // Tags start with a letter: "@12345" in a Hack code example is not a tag.
    const tag = /^@([A-Za-z]\w*)\s*(.*)$/.exec(trimmed)
    if (tag) {
      const [, name, rest] = tag
      switch (name.toLowerCase()) {
        case 'title':
          result.title = rest
          mode = 'none'
          return
        case 'description':
          desc.push(rest)
          mode = 'desc'
          return
        case 'truth':
        case 'sequence': {
          if (name.toLowerCase() === 'truth' && rest.toLowerCase() === 'auto') {
            result.truthAuto = true
            mode = 'none'
            return
          }
          table = { header: [], rows: [], line }
          if (name.toLowerCase() === 'truth') result.truth = table
          else result.sequence = table
          mode = 'table'
          if (rest.startsWith('|')) addTableLine(rest, line)
          return
        }
        default:
          result.warnings.push({ severity: 'warning', message: `Unknown tag @${name} (known: ${KNOWN_TAGS})`, line })
          return
      }
    }
    if (mode === 'table') {
      if (trimmed.startsWith('|')) addTableLine(trimmed, line)
      else if (trimmed !== '') mode = 'none'
      return
    }
    if (mode === 'desc') desc.push(text.trimEnd())
  })

  while (desc.length && desc[0].trim() === '') desc.shift()
  while (desc.length && desc[desc.length - 1].trim() === '') desc.pop()
  result.description = desc.join('\n')
  return result
}
