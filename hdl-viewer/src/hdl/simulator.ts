import { BUILTINS, BuiltinDef, BuiltinImpl, Vals } from './builtins'
import { ChipEntry, Library, Resolved } from './library'
import { PinDecl, Range, rangeWidth } from './types'

/**
 * Above this many gates a part is simulated with its built-in version (if there is one).
 * Example: RAM4K inside RAM16K would need ~1 million gates.
 */
export const GATE_BUDGET = 25000

export class SimError extends Error {}

/** For each pin, the list of "nets" (1-bit wires) it is made of, from bit 0 upwards. */
type Pins = Record<string, number[]>

const NAND = 0
const BUF = 1
const BI = 2

interface CombNode {
  k: typeof NAND | typeof BUF | typeof BI
  a: number
  b: number
  out: number
  bi?: BiNode
}

interface DffNode {
  in: number
  out: number
  s: number
  n: number
}

interface BiNode {
  def: BuiltinDef
  impl: BuiltinImpl
  inputs: Pins
  outputs: Pins
  combNets: number[]
}

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k)
const slice = (nets: number[], r?: Range) => (r ? nets.slice(r.from, r.to + 1) : nets)

/** Expands a chip down to Nand, DFF and built-ins, wiring the nets bit by bit. */
class Builder {
  nets = 2 // net 0 = false, net 1 = true
  comb: CombNode[] = []
  dffs: DffNode[] = []
  bis: BiNode[] = []
  /** Parts replaced by their built-in because they are too large: name -> reason. */
  replaced = new Map<string, string>()

  constructor(private lib: Library) {}

  netsFor(width: number) {
    const a = new Array<number>(width)
    for (let i = 0; i < width; i++) a[i] = this.nets++
    return a
  }

  private builtin(def: BuiltinDef, ins: Pins, outs: Pins) {
    const fill = (decls: PinDecl[], given: Pins, make: (w: number) => number[]) => {
      const r: Pins = {}
      for (const p of decls) r[p.name] = has(given, p.name) ? given[p.name] : make(p.width)
      return r
    }
    const inputs = fill(def.inputs, ins, (w) => new Array(w).fill(0))
    const outputs = fill(def.outputs, outs, (w) => this.netsFor(w))
    if (def.name === 'Nand') {
      this.comb.push({ k: NAND, a: inputs.a[0], b: inputs.b[0], out: outputs.out[0] })
    } else if (def.name === 'DFF') {
      this.dffs.push({ in: inputs.in[0], out: outputs.out[0], s: 0, n: 0 })
    } else {
      const node: BiNode = { def, impl: def.create(), inputs, outputs, combNets: def.combDeps.flatMap((p) => inputs[p]) }
      this.bis.push(node)
      this.comb.push({ k: BI, a: 0, b: 0, out: 0, bi: node })
    }
  }

  expand(target: Resolved, ins: Pins, outs: Pins, stack: string[]) {
    if (target.kind === 'builtin') return this.builtin(target.def, ins, outs)
    const entry = target.entry
    const chip = entry.decl
    if (!chip) throw new SimError(`'${entry.name}' (${entry.path}) has syntax errors`)
    if (stack.includes(entry.path)) throw new SimError(`Recursion: ${[...stack, entry.path].join(' → ')}`)
    if (chip.builtin) {
      const def = BUILTINS.get(chip.builtin)
      if (!def) throw new SimError(`Unknown built-in '${chip.builtin}'`)
      return this.builtin(def, ins, outs)
    }
    if (stack.length > 0) {
      const def = BUILTINS.get(chip.name)
      const st = this.lib.stats(entry)
      const size = st.nand + st.dff
      if (def && size > GATE_BUDGET) {
        this.replaced.set(chip.name, `${size.toLocaleString('en-US')} gates`)
        return this.builtin(def, ins, outs)
      }
    }

    const an = this.lib.analyze(entry)
    if (!an.ok) {
      throw new SimError(stack.length ? `Part '${chip.name}' (${entry.path}) has errors` : 'The chip has errors: fix them to simulate it')
    }

    const wireNets = new Map<string, number[]>()
    for (const w of an.wires.values()) wireNets.set(w.name, this.netsFor(w.width))
    const nextStack = [...stack, entry.path]

    for (const part of an.parts) {
      const pIn: Pins = {}
      const pOut: Pins = {}
      for (const p of part.inputs) pIn[p.name] = new Array(p.width).fill(0)
      for (const p of part.outputs) pOut[p.name] = new Array(p.width).fill(-1)

      for (const { pin, wire } of part.decl.connections) {
        const isOut = has(pOut, pin.name)
        const pinNets = isOut ? pOut[pin.name] : pIn[pin.name]
        const from = pin.range?.from ?? 0
        const n = pin.range ? rangeWidth(pin.range) : pinNets.length
        if (isOut) {
          const targetNets = has(outs, wire.name) ? slice(outs[wire.name], wire.range) : wireNets.get(wire.name)!
          for (let k = 0; k < n; k++) {
            const cur = pinNets[from + k]
            // An output connected to several destinations: the first is the "real" net, the others are copies.
            if (cur < 0) pinNets[from + k] = targetNets[k]
            else this.comb.push({ k: BUF, a: cur, b: 0, out: targetNets[k] })
          }
        } else if (wire.name === 'true' || wire.name === 'false') {
          for (let k = 0; k < n; k++) pinNets[from + k] = wire.name === 'true' ? 1 : 0
        } else {
          const src = slice(has(ins, wire.name) ? ins[wire.name] : wireNets.get(wire.name)!, wire.range)
          for (let k = 0; k < n; k++) pinNets[from + k] = src[k]
        }
      }
      for (const nets of Object.values(pOut)) for (let i = 0; i < nets.length; i++) if (nets[i] < 0) nets[i] = this.nets++
      this.expand(part.target!, pIn, pOut, nextStack)
    }
  }
}

function sortCombinational(b: Builder) {
  const nodes = b.comb
  const N = nodes.length
  const driver = new Int32Array(b.nets).fill(-1)
  const outsOf = (n: CombNode) => (n.k === BI ? Object.values(n.bi!.outputs).flat() : [n.out])
  const depsOf = (n: CombNode) => (n.k === NAND ? [n.a, n.b] : n.k === BUF ? [n.a] : n.bi!.combNets)
  nodes.forEach((n, i) => {
    for (const o of outsOf(n)) driver[o] = i
  })
  const indeg = new Int32Array(N)
  const adj: number[][] = Array.from({ length: N }, () => [])
  nodes.forEach((n, i) => {
    for (const d of depsOf(n)) {
      const p = driver[d]
      if (p >= 0) {
        indeg[i]++
        adj[p].push(i)
      }
    }
  })
  const queue: number[] = []
  for (let i = 0; i < N; i++) if (indeg[i] === 0) queue.push(i)
  for (let h = 0; h < queue.length; h++) for (const j of adj[queue[h]]) if (--indeg[j] === 0) queue.push(j)
  if (queue.length < N) {
    throw new SimError('Combinational loop: there is a feedback cycle without a DFF or register in it')
  }
  return queue.map((i) => nodes[i])
}

export class Simulator {
  private v: Uint8Array
  private order: CombNode[]

  constructor(
    private b: Builder,
    readonly inputPins: PinDecl[],
    readonly outputPins: PinDecl[],
    private ins: Pins,
    private outs: Pins,
  ) {
    this.v = new Uint8Array(b.nets)
    this.v[1] = 1
    this.order = sortCombinational(b)
  }

  get sequential() {
    return this.b.dffs.length > 0 || this.b.bis.some((n) => n.def.clocked)
  }
  get replaced(): ReadonlyMap<string, string> {
    return this.b.replaced
  }

  reset() {
    this.v.fill(0)
    this.v[1] = 1
    for (const d of this.b.dffs) d.s = d.n = 0
    for (const n of this.b.bis) n.impl = n.def.create()
  }

  set(pin: string, value: number) {
    const nets = this.ins[pin]
    for (let i = 0; i < nets.length; i++) this.v[nets[i]] = (value >>> i) & 1
  }

  get(pin: string) {
    return this.pack(this.outs[pin])
  }

  private pack(nets: number[]) {
    let x = 0
    for (let i = 0; i < nets.length; i++) if (this.v[nets[i]]) x |= 1 << i
    return x >>> 0
  }

  private read(pins: Pins): Vals {
    const r: Vals = {}
    for (const k in pins) r[k] = this.pack(pins[k])
    return r
  }

  eval() {
    const v = this.v
    for (const d of this.b.dffs) v[d.out] = d.s
    for (const n of this.order) {
      if (n.k === NAND) v[n.out] = (v[n.a] & v[n.b]) ^ 1
      else if (n.k === BUF) v[n.out] = v[n.a]
      else {
        const bi = n.bi!
        const r = bi.impl.eval(this.read(bi.inputs))
        for (const k in bi.outputs) {
          const nets = bi.outputs[k]
          const x = r[k] ?? 0
          for (let i = 0; i < nets.length; i++) v[nets[i]] = (x >>> i) & 1
        }
      }
    }
  }

  /** Rising edge: the DFFs sample their inputs (the outputs do not change yet). */
  tick() {
    this.eval()
    for (const d of this.b.dffs) d.n = this.v[d.in]
    for (const n of this.b.bis) n.impl.tick?.(this.read(n.inputs))
    this.eval()
  }

  /** Falling edge: the sampled value appears on the outputs. */
  tock() {
    for (const d of this.b.dffs) d.s = d.n
    for (const n of this.b.bis) n.impl.tock?.()
    this.eval()
  }
}

export function buildSimulator(lib: Library, entry: ChipEntry): Simulator {
  const chip = entry.decl
  if (!chip) throw new SimError('The chip has syntax errors')
  const b = new Builder(lib)
  const ins: Pins = {}
  const outs: Pins = {}
  for (const p of chip.inputs) ins[p.name] = b.netsFor(p.width)
  for (const p of chip.outputs) outs[p.name] = b.netsFor(p.width)
  b.expand({ kind: 'hdl', entry }, ins, outs, [])
  return new Simulator(b, chip.inputs, chip.outputs, ins, outs)
}
