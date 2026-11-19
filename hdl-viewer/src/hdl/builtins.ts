import type { PinDecl } from './types'

/** Pin values packed into numbers (bit 0 = least significant bit). */
export type Vals = Record<string, number>

export interface BuiltinImpl {
  /** Computes the outputs from the inputs and the current state. */
  eval(inp: Vals): Vals
  /** Rising clock edge: samples the inputs. */
  tick?(inp: Vals): void
  /** Falling clock edge: the sampled state becomes visible on the outputs. */
  tock?(): void
}

export interface BuiltinDef {
  name: string
  inputs: PinDecl[]
  outputs: PinDecl[]
  clocked: boolean
  /** Inputs the outputs depend on combinationally (used for evaluation ordering). */
  combDeps: string[]
  create(): BuiltinImpl
}

const W16 = 0xffff

function pins(spec: string): PinDecl[] {
  if (!spec) return []
  return spec.split(',').map((s) => {
    const m = /^\s*(\w+)(?:\[(\d+)\])?\s*$/.exec(s)
    if (!m) throw new Error(`invalid pin spec: ${s}`)
    return { name: m[1], width: m[2] ? Number(m[2]) : 1 }
  })
}

function comb(name: string, ins: string, outs: string, f: (i: Vals) => Vals): BuiltinDef {
  const inputs = pins(ins)
  return { name, inputs, outputs: pins(outs), clocked: false, combDeps: inputs.map((p) => p.name), create: () => ({ eval: f }) }
}

function register(name: string, width: number): BuiltinDef {
  const bus = width > 1 ? `[${width}]` : ''
  return {
    name,
    inputs: pins(`in${bus},load`),
    outputs: pins(`out${bus}`),
    clocked: true,
    combDeps: [],
    create() {
      let state = 0
      let next = 0
      return {
        eval: () => ({ out: state }),
        tick: (i) => {
          next = i.load ? i.in : state
        },
        tock: () => {
          state = next
        },
      }
    },
  }
}

function ram(name: string, size: number, addressBits: number): BuiltinDef {
  return {
    name,
    inputs: pins(`in[16],load,address[${addressBits}]`),
    outputs: pins('out[16]'),
    clocked: true,
    combDeps: ['address'],
    create() {
      const mem = new Uint16Array(size)
      let pending: [number, number] | null = null
      return {
        eval: (i) => ({ out: mem[i.address] }),
        tick: (i) => {
          pending = i.load ? [i.address, i.in] : null
        },
        tock: () => {
          if (pending) mem[pending[0]] = pending[1]
          pending = null
        },
      }
    },
  }
}

export function alu(x: number, y: number, zx: number, nx: number, zy: number, ny: number, f: number, no: number) {
  if (zx) x = 0
  if (nx) x = ~x & W16
  if (zy) y = 0
  if (ny) y = ~y & W16
  let out = f ? (x + y) & W16 : x & y
  if (no) out = ~out & W16
  return { out, zr: out === 0 ? 1 : 0, ng: (out >> 15) & 1 }
}

const bit = (v: number, i: number) => (v >> i) & 1
const pick = (sel: number, values: number[]) => values[sel]
const oneHot = (names: string[], sel: number, v: number): Vals =>
  Object.fromEntries(names.map((n, k) => [n, k === sel ? v : 0]))

const cpu: BuiltinDef = {
  name: 'CPU',
  inputs: pins('inM[16],instruction[16],reset'),
  outputs: pins('outM[16],writeM,addressM[15],pc[15]'),
  clocked: true,
  combDeps: ['inM', 'instruction'],
  create() {
    let A = 0, D = 0, PC = 0
    let nA = 0, nD = 0, nPC = 0
    const exec = (i: Vals) => {
      const ins = i.instruction
      const y = bit(ins, 12) ? i.inM : A
      const r = alu(D, y, bit(ins, 11), bit(ins, 10), bit(ins, 9), bit(ins, 8), bit(ins, 7), bit(ins, 6))
      return { r, isC: bit(ins, 15) }
    }
    return {
      eval(i) {
        const { r, isC } = exec(i)
        return { outM: r.out, writeM: isC & bit(i.instruction, 3), addressM: A & 0x7fff, pc: PC & 0x7fff }
      },
      tick(i) {
        const { r, isC } = exec(i)
        const ins = i.instruction
        nA = !isC ? ins : bit(ins, 5) ? r.out : A
        nD = isC && bit(ins, 4) ? r.out : D
        const jump = isC && ((bit(ins, 2) && r.ng) || (bit(ins, 1) && r.zr) || (bit(ins, 0) && !r.ng && !r.zr))
        nPC = i.reset ? 0 : jump ? A : (PC + 1) & W16
      },
      tock() {
        A = nA
        D = nD
        PC = nPC
      },
    }
  },
}

const memory: BuiltinDef = {
  name: 'Memory',
  inputs: pins('in[16],load,address[15]'),
  outputs: pins('out[16]'),
  clocked: true,
  combDeps: ['address'],
  create() {
    const ram16k = new Uint16Array(16384)
    const screen = new Uint16Array(8192)
    let pending: [number, number] | null = null
    return {
      eval: (i) => ({ out: i.address < 16384 ? ram16k[i.address] : i.address < 24576 ? screen[i.address - 16384] : 0 }),
      tick: (i) => {
        pending = i.load && i.address < 24576 ? [i.address, i.in] : null
      },
      tock: () => {
        if (pending) {
          const [a, v] = pending
          if (a < 16384) ram16k[a] = v
          else screen[a - 16384] = v
        }
        pending = null
      },
    }
  },
}

const defs: BuiltinDef[] = [
  comb('Nand', 'a,b', 'out', (i) => ({ out: (i.a & i.b) ^ 1 })),
  comb('Not', 'in', 'out', (i) => ({ out: i.in ^ 1 })),
  comb('And', 'a,b', 'out', (i) => ({ out: i.a & i.b })),
  comb('Or', 'a,b', 'out', (i) => ({ out: i.a | i.b })),
  comb('Xor', 'a,b', 'out', (i) => ({ out: i.a ^ i.b })),
  comb('Mux', 'a,b,sel', 'out', (i) => ({ out: i.sel ? i.b : i.a })),
  comb('DMux', 'in,sel', 'a,b', (i) => oneHot(['a', 'b'], i.sel, i.in)),
  comb('Not16', 'in[16]', 'out[16]', (i) => ({ out: ~i.in & W16 })),
  comb('And16', 'a[16],b[16]', 'out[16]', (i) => ({ out: i.a & i.b })),
  comb('Or16', 'a[16],b[16]', 'out[16]', (i) => ({ out: i.a | i.b })),
  comb('Mux16', 'a[16],b[16],sel', 'out[16]', (i) => ({ out: i.sel ? i.b : i.a })),
  comb('Or8Way', 'in[8]', 'out', (i) => ({ out: i.in ? 1 : 0 })),
  comb('Mux4Way16', 'a[16],b[16],c[16],d[16],sel[2]', 'out[16]', (i) => ({ out: pick(i.sel, [i.a, i.b, i.c, i.d]) })),
  comb('Mux8Way16', 'a[16],b[16],c[16],d[16],e[16],f[16],g[16],h[16],sel[3]', 'out[16]', (i) => ({
    out: pick(i.sel, [i.a, i.b, i.c, i.d, i.e, i.f, i.g, i.h]),
  })),
  comb('DMux4Way', 'in,sel[2]', 'a,b,c,d', (i) => oneHot(['a', 'b', 'c', 'd'], i.sel, i.in)),
  comb('DMux8Way', 'in,sel[3]', 'a,b,c,d,e,f,g,h', (i) => oneHot(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], i.sel, i.in)),
  comb('HalfAdder', 'a,b', 'sum,carry', (i) => ({ sum: i.a ^ i.b, carry: i.a & i.b })),
  comb('FullAdder', 'a,b,c', 'sum,carry', (i) => {
    const s = i.a + i.b + i.c
    return { sum: s & 1, carry: s >> 1 }
  }),
  comb('Add16', 'a[16],b[16]', 'out[16]', (i) => ({ out: (i.a + i.b) & W16 })),
  comb('Inc16', 'in[16]', 'out[16]', (i) => ({ out: (i.in + 1) & W16 })),
  comb('ALU', 'x[16],y[16],zx,nx,zy,ny,f,no', 'out[16],zr,ng', (i) => alu(i.x, i.y, i.zx, i.nx, i.zy, i.ny, i.f, i.no)),
  {
    name: 'DFF',
    inputs: pins('in'),
    outputs: pins('out'),
    clocked: true,
    combDeps: [],
    create() {
      let state = 0
      let next = 0
      return {
        eval: () => ({ out: state }),
        tick: (i) => {
          next = i.in
        },
        tock: () => {
          state = next
        },
      }
    },
  },
  register('Bit', 1),
  register('Register', 16),
  register('ARegister', 16),
  register('DRegister', 16),
  {
    name: 'PC',
    inputs: pins('in[16],load,inc,reset'),
    outputs: pins('out[16]'),
    clocked: true,
    combDeps: [],
    create() {
      let state = 0
      let next = 0
      return {
        eval: () => ({ out: state }),
        tick: (i) => {
          next = i.reset ? 0 : i.load ? i.in : i.inc ? (state + 1) & W16 : state
        },
        tock: () => {
          state = next
        },
      }
    },
  },
  ram('RAM8', 8, 3),
  ram('RAM64', 64, 6),
  ram('RAM512', 512, 9),
  ram('RAM4K', 4096, 12),
  ram('RAM16K', 16384, 14),
  ram('Screen', 8192, 13),
  {
    name: 'ROM32K',
    inputs: pins('address[15]'),
    outputs: pins('out[16]'),
    clocked: false,
    combDeps: ['address'],
    create() {
      const rom = new Uint16Array(32768)
      return { eval: (i) => ({ out: rom[i.address] }) }
    },
  },
  comb('Keyboard', '', 'out[16]', () => ({ out: 0 })),
  cpu,
  memory,
]

export const BUILTINS = new Map(defs.map((d) => [d.name, d]))
