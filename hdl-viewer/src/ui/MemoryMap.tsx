/** Address space of the Hack Memory chip (address[15]: 0x0000–0x7FFF). */
interface Region {
  name: string
  part?: string
  symbol?: string
  start: number
  end: number
  /** address[14..13] values that select the region. */
  select: string
  note: string
  kind: 'ram' | 'screen' | 'kbd' | 'unused'
}

const REGIONS: Region[] = [
  {
    name: 'RAM',
    part: 'RAM16K',
    symbol: 'R0–R15, SP, LCL…',
    start: 0x0000,
    end: 0x3fff,
    select: '00, 01',
    note: 'read and write',
    kind: 'ram',
  },
  {
    name: 'Screen',
    part: 'Screen',
    symbol: 'SCREEN',
    start: 0x4000,
    end: 0x5fff,
    select: '10',
    note: '512×256 px, 32 words per row: pixel (r, c) → SCREEN + 32·r + c/16, bit c%16',
    kind: 'screen',
  },
  {
    name: 'Keyboard',
    part: 'Keyboard',
    symbol: 'KBD',
    start: 0x6000,
    end: 0x6000,
    select: '11 (rest 0)',
    note: 'read only: code of the key being pressed, 0 if none',
    kind: 'kbd',
  },
  {
    name: 'Invalid',
    start: 0x6001,
    end: 0x7fff,
    select: '11 (rest ≠ 0)',
    note: 'not used: the behavior is undefined',
    kind: 'unused',
  },
]

const hex = (n: number) => '0x' + n.toString(16).toUpperCase().padStart(4, '0')
const dec = (n: number) => n.toLocaleString('en-US')
const words = (n: number) => (n >= 1024 && n % 1024 === 0 ? `${n / 1024}K words` : n === 1 ? '1 word' : `${dec(n)} words`)

/** Visual map of the Memory chip's address space, with first and last address of each section. */
export function MemoryMap() {
  return (
    <div className="memmap">
      <div className="memmap-bar" role="img" aria-label="Memory map of the Hack computer">
        {REGIONS.map((r) => {
          const size = r.end - r.start + 1
          return (
            <div key={r.name} className={`memmap-seg ${r.kind}`} style={r.kind === 'kbd' ? { flex: '0 0 120px' } : { flexGrow: size }} title={`${r.name}: ${hex(r.start)}–${hex(r.end)} (${words(size)})`}>
              <div className="memmap-name">
                {r.name}
                {r.part && r.part !== r.name && <span className="memmap-part"> · {r.part}</span>}
              </div>
              <div className="memmap-range">
                {hex(r.start)}
                {r.end !== r.start && <> – {hex(r.end)}</>}
              </div>
              <div className="memmap-dec">
                {dec(r.start)}
                {r.end !== r.start && <> – {dec(r.end)}</>}
              </div>
              <div className="memmap-size">{words(size)}</div>
            </div>
          )
        })}
      </div>
      <div className="memmap-scale">
        <span>0x0000</span>
        <span className="muted">widths proportional to size; Keyboard (1 word) enlarged to be readable</span>
        <span>0x7FFF</span>
      </div>
      <table className="memmap-table">
        <thead>
          <tr>
            <th>Section</th>
            <th>First</th>
            <th>Last</th>
            <th>Size</th>
            <th>address[14..13]</th>
            <th>Symbol</th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>
          {REGIONS.map((r) => (
            <tr key={r.name}>
              <td>
                <span className={`memmap-swatch ${r.kind}`} />
                {r.name}
              </td>
              <td>
                <code>{hex(r.start)}</code> <span className="muted">{dec(r.start)}</span>
              </td>
              <td>
                <code>{hex(r.end)}</code> <span className="muted">{dec(r.end)}</span>
              </td>
              <td>{words(r.end - r.start + 1)}</td>
              <td>
                <code>{r.select}</code>
              </td>
              <td>{r.symbol ? <code>{r.symbol}</code> : '—'}</td>
              <td className="muted">{r.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
