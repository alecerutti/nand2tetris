/**
 * Checks every chip in a folder from the command line.
 * Usage: npm run check -- [folder]      (default: ../project-submissions)
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { scanHdl } from '../server/scan'
import { Library } from '../src/hdl/library'
import { runChip } from '../src/hdl/tester'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(process.argv[2] ?? path.join(here, '..', '..', 'project-submissions'))
const lib = new Library(scanHdl(root))

const ICON = { pass: '✔', fail: '✘', error: '!', auto: '◇', none: '·' } as const
let bad = 0
console.log(`Folder: ${root}  (${lib.entries.length} chips)\n`)

for (const entry of lib.entries) {
  const t0 = performance.now()
  const r = runChip(lib, entry)
  const ms = Math.round(performance.now() - t0)
  const tables = r.tables.map((t) => `${t.kind} ${t.passed}/${t.passed + t.failed}`).join(', ')
  const stats = lib.stats(entry)
  console.log(
    `${ICON[r.status]} ${entry.path.padEnd(36)} ${r.status.padEnd(5)} ${tables.padEnd(24)} nand=${stats.nand} dff=${stats.dff} ${ms}ms`,
  )
  if (r.status === 'fail' || r.status === 'error') bad++
  for (const d of r.analysis.diagnostics) console.log(`    ${d.severity === 'error' ? 'ERROR' : 'warning'} line ${d.line ?? '?'}: ${d.message}`)
  for (const w of entry.doc.warnings) console.log(`    comment warning line ${w.line ?? '?'}: ${w.message}`)
  if (r.simError) console.log(`    SIMULATION ERROR: ${r.simError}`)
  for (const [name, why] of r.replaced) console.log(`    (${name} simulated with its built-in: ${why})`)
  for (const t of r.tables) {
    for (const e of t.errors) console.log(`    TABLE ERROR: ${e}`)
    for (const row of t.rows) {
      if (row.ok) continue
      if (row.error) console.log(`    ${row.error}`)
      else {
        const diffs = row.cells
          .map((c, i) => (c.status === 'fail' ? `${t.columns[i].name}: expected ${c.expected}, got ${c.text}` : null))
          .filter(Boolean)
        console.log(`    line ${row.line}: ${diffs.join('; ')}`)
      }
    }
  }
}

console.log(bad ? `\n${bad} chip(s) with problems.` : '\nAll good.')
process.exit(bad ? 1 : 0)
