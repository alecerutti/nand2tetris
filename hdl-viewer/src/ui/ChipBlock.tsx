import type { ChipDecl, PinDecl } from '../hdl/types'
import { blockGeometry, pinGeometry, type PortView } from './layout'

/** Vertical distance between two pin capsules. */
const PIN_STEP = 34
/** Room around the drawing so that the shadows are not cut. */
const PAD = 6
/** Distance between the capsules and the block, without the room for the bends. */
const GAP = 28
/** Horizontal distance between the bends of two wires. */
const BEND_STEP = 7

interface Side {
  pins: PinDecl[]
  ports: PortView[]
  width: number
}

/**
 * The chip as other chips see it: the same block drawn for each part in the schematic,
 * with its IN and OUT pins wired to it.
 */
export function ChipBlock({ chip }: { chip: ChipDecl }) {
  const block = blockGeometry(chip.name, chip.inputs, chip.outputs, false)
  const ins: Side = { pins: chip.inputs, ports: block.inputs, width: Math.max(0, ...chip.inputs.map((p) => pinGeometry(p).width)) }
  const outs: Side = { pins: chip.outputs, ports: block.outputs, width: Math.max(0, ...chip.outputs.map((p) => pinGeometry(p).width)) }
  const gapIn = ins.pins.length ? GAP + ins.pins.length * BEND_STEP : 0
  const gapOut = outs.pins.length ? GAP + outs.pins.length * BEND_STEP : 0
  const colH = (n: number) => (n ? (n - 1) * PIN_STEP + pinGeometry({ name: '', width: 1 }).height : 0)
  const height = Math.max(block.height, colH(ins.pins.length), colH(outs.pins.length)) + 2 * PAD
  const blockX = PAD + ins.width + gapIn
  const blockY = (height - block.height) / 2
  const outX = blockX + block.width + gapOut
  const width = outX + outs.width + PAD

  // Capsule centers, column centered on the block.
  const centers = (n: number) => {
    const top = (height - colH(n)) / 2 + pinGeometry({ name: '', width: 1 }).height / 2
    return Array.from({ length: n }, (_, i) => top + i * PIN_STEP)
  }
  const inY = centers(ins.pins.length)
  const outY = centers(outs.pins.length)

  /**
   * Bend positions (0 = closest to the capsules) that keep the wires from crossing:
   * the wires that go down turn later the higher they start, those that go up the lower they start.
   */
  const bends = (from: number[], to: number[]) => {
    const order = from.map((_, i) => i)
    const down = order.filter((i) => to[i] > from[i]).sort((a, b) => from[b] - from[a])
    const up = order.filter((i) => to[i] <= from[i]).sort((a, b) => from[a] - from[b])
    const rank: number[] = []
    down.forEach((i, k) => (rank[i] = k))
    up.forEach((i, k) => (rank[i] = k))
    return rank
  }

  const wires: { d: string; bus: boolean; key: string }[] = []
  const inBend = bends(inY, ins.ports.map((p) => blockY + p.y))
  ins.pins.forEach((p, i) => {
    const x0 = PAD + ins.width
    const y0 = inY[i]
    const y1 = blockY + ins.ports[i].y
    const mx = x0 + GAP / 2 + inBend[i] * BEND_STEP
    wires.push({ key: `i:${p.name}`, bus: p.width > 1, d: `M ${x0},${y0} L ${mx},${y0} L ${mx},${y1} L ${blockX},${y1}` })
  })
  // On the right the wires go from the block to the capsules: same rule, seen from the capsules.
  const outBend = bends(outY, outs.ports.map((p) => blockY + p.y))
  outs.pins.forEach((p, i) => {
    const x1 = outX
    const y0 = blockY + outs.ports[i].y
    const y1 = outY[i]
    const mx = x1 - GAP / 2 - outBend[i] * BEND_STEP
    wires.push({ key: `o:${p.name}`, bus: p.width > 1, d: `M ${blockX + block.width},${y0} L ${mx},${y0} L ${mx},${y1} L ${x1},${y1}` })
  })

  return (
    <div className="chip-block" style={{ width, height }}>
      <svg className="chip-block-wires" width={width} height={height}>
        {wires.map((w) => (
          <path key={w.key} d={w.d} className={`wire ${w.bus ? 'bus' : ''}`} />
        ))}
      </svg>
      {ins.pins.map((p, i) => (
        <Capsule key={`in:${p.name}`} pin={p} dir="in" x={PAD + ins.width - pinGeometry(p).width} y={inY[i]} />
      ))}
      {outs.pins.map((p, i) => (
        <Capsule key={`out:${p.name}`} pin={p} dir="out" x={outX} y={outY[i]} />
      ))}
      <div className="part" style={{ position: 'absolute', left: blockX, top: blockY, width: block.width, height: block.height }}>
        <div className="part-title">
          <span>{chip.name}</span>
        </div>
        {block.inputs.map((p) => (
          <div key={`i:${p.name}`}>
            <span className="block-handle in" style={{ top: p.y }} />
            <div className="port in" style={{ top: p.y }}>
              {p.label}
            </div>
          </div>
        ))}
        {block.outputs.map((p) => (
          <div key={`o:${p.name}`}>
            <span className="block-handle out" style={{ top: p.y }} />
            <div className="port out" style={{ top: p.y }}>
              {p.label}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function Capsule({ pin, dir, x, y }: { pin: PinDecl; dir: 'in' | 'out'; x: number; y: number }) {
  const g = pinGeometry(pin)
  return (
    <div
      className={`pin-node ${dir}`}
      style={{ position: 'absolute', left: x, top: y - g.height / 2, width: g.width, height: g.height }}
      title={dir === 'in' ? 'Chip input' : 'Chip output'}
    >
      <span>{g.label}</span>
    </div>
  )
}
