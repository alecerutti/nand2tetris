import { BUILTINS, BuiltinDef } from './builtins'
import { ChipDoc, parseDoc } from './doc'
import { parseHdl } from './parser'
import { ChipDecl, Diagnostic, HdlError, PartDecl, PinDecl, Range, rangeText, rangeWidth } from './types'

export interface SourceFile {
  /** Path relative to the root folder, with '/' as separator. */
  path: string
  content: string
}

export interface ChipEntry {
  path: string
  dir: string
  fileName: string
  /** Chip name (or file name, if parsing fails). */
  name: string
  source: string
  decl?: ChipDecl
  parseError?: HdlError
  doc: ChipDoc
}

export type Resolved = { kind: 'hdl'; entry: ChipEntry } | { kind: 'builtin'; def: BuiltinDef }

export interface PartInfo {
  index: number
  decl: PartDecl
  /** null if the part cannot be used (unknown, recursive or with syntax errors). */
  target: Resolved | null
  /** The part's .hdl file, for drill-down (even if it has errors). */
  openPath?: string
  inputs: PinDecl[]
  outputs: PinDecl[]
}

export interface WireInfo {
  name: string
  width: number
  driver: { part: number; pin: string; range?: Range }
  consumers: number
  line: number
}

export interface Analysis {
  entry: ChipEntry
  chip?: ChipDecl
  parts: PartInfo[]
  /** Internal pins (neither chip inputs nor chip outputs). */
  wires: Map<string, WireInfo>
  diagnostics: Diagnostic[]
  ok: boolean
}

export interface Stats {
  nand: number
  dff: number
  /** Built-in chips used directly (other than Nand and DFF), with their instance count. */
  builtins: Map<string, number>
  /** true if some part cannot be resolved: the counts are a lower bound. */
  incomplete: boolean
}

export const isConst = (name: string) => name === 'true' || name === 'false'

export function pinsOf(r: Resolved): { inputs: PinDecl[]; outputs: PinDecl[] } {
  if (r.kind === 'builtin') return r.def
  return r.entry.decl ?? { inputs: [], outputs: [] }
}

export class Library {
  readonly entries: ChipEntry[]
  private byName = new Map<string, ChipEntry[]>()
  private byPath = new Map<string, ChipEntry>()
  private analyses = new Map<string, Analysis>()
  private statsCache = new Map<string, Stats>()

  constructor(files: SourceFile[]) {
    this.entries = files
      .map((f): ChipEntry => {
        const slash = f.path.lastIndexOf('/')
        const fileName = f.path.slice(slash + 1)
        const res = parseHdl(f.content)
        return {
          path: f.path,
          dir: slash < 0 ? '' : f.path.slice(0, slash),
          fileName,
          name: res.chip?.name ?? fileName.replace(/\.hdl$/i, ''),
          source: f.content,
          decl: res.chip,
          parseError: res.error,
          doc: parseDoc(res.doc),
        }
      })
      .sort((a, b) => a.path.localeCompare(b.path))
    for (const e of this.entries) {
      this.byPath.set(e.path, e)
      const list = this.byName.get(e.name) ?? []
      list.push(e)
      this.byName.set(e.name, list)
    }
  }

  get(path: string) {
    return this.byPath.get(path)
  }

  /**
   * Finds a chip by name: first in the same folder, then anywhere in the tree,
   * finally among the built-ins. This is how project5/Memory finds project3/RAM16K.
   */
  resolve(name: string, fromDir: string): Resolved | null {
    const list = this.byName.get(name)
    if (list?.length) {
      const entry = list.find((e) => e.dir === fromDir) ?? list[0]
      const builtinName = entry.decl?.builtin
      if (builtinName && BUILTINS.has(builtinName)) return { kind: 'builtin', def: BUILTINS.get(builtinName)! }
      return { kind: 'hdl', entry }
    }
    const def = BUILTINS.get(name)
    return def ? { kind: 'builtin', def } : null
  }

  analyze(entry: ChipEntry): Analysis {
    let a = this.analyses.get(entry.path)
    if (!a) {
      a = this.doAnalyze(entry)
      this.analyses.set(entry.path, a)
    }
    return a
  }

  /** Counts the Nand gates and DFFs needed, recursing into the parts. */
  stats(entry: ChipEntry, stack: string[] = []): Stats {
    const cached = this.statsCache.get(entry.path)
    if (cached) return cached
    const s: Stats = { nand: 0, dff: 0, builtins: new Map(), incomplete: false }
    if (!entry.decl || stack.includes(entry.path)) {
      s.incomplete = true
      return s
    }
    const addBuiltin = (name: string, n: number) => s.builtins.set(name, (s.builtins.get(name) ?? 0) + n)
    if (entry.decl.builtin) addBuiltin(entry.decl.builtin, 1)
    for (const p of entry.decl.parts) {
      const t = this.resolve(p.name, entry.dir)
      if (!t) s.incomplete = true
      else if (t.kind === 'builtin') {
        if (t.def.name === 'Nand') s.nand++
        else if (t.def.name === 'DFF') s.dff++
        else addBuiltin(t.def.name, 1)
      } else {
        const sub = this.stats(t.entry, [...stack, entry.path])
        s.nand += sub.nand
        s.dff += sub.dff
        for (const [n, c] of sub.builtins) addBuiltin(n, c)
        if (sub.incomplete) s.incomplete = true
      }
    }
    this.statsCache.set(entry.path, s)
    return s
  }

  private doAnalyze(entry: ChipEntry): Analysis {
    const diagnostics: Diagnostic[] = []
    const err = (message: string, line?: number) => diagnostics.push({ severity: 'error', message, line })
    const warn = (message: string, line?: number) => diagnostics.push({ severity: 'warning', message, line })
    const wires = new Map<string, WireInfo>()
    const parts: PartInfo[] = []
    const chip = entry.decl
    const done = (): Analysis => ({
      entry,
      chip,
      parts,
      wires,
      diagnostics,
      ok: !diagnostics.some((d) => d.severity === 'error'),
    })

    if (!chip) {
      err(entry.parseError?.message ?? 'Syntax error', entry.parseError?.line)
      return done()
    }
    if (entry.fileName.replace(/\.hdl$/i, '') !== chip.name)
      warn(`The file is named '${entry.fileName}' but the chip is named '${chip.name}'`, chip.line)
    const twins = (this.byName.get(chip.name) ?? []).filter((e) => e !== entry)
    if (twins.length) warn(`Another chip named '${chip.name}' exists in: ${twins.map((t) => t.path).join(', ')}`, chip.line)

    if (chip.builtin) {
      if (!BUILTINS.has(chip.builtin)) err(`Unknown built-in chip '${chip.builtin}'`, chip.line)
      return done()
    }
    if (!chip.parts.length) warn('The chip has no parts (PARTS is empty)', chip.line)

    const inW = new Map(chip.inputs.map((p) => [p.name, p.width]))
    const outW = new Map(chip.outputs.map((p) => [p.name, p.width]))

    chip.parts.forEach((decl, index) => {
      const r = this.resolve(decl.name, entry.dir)
      const info: PartInfo = { index, decl, target: null, inputs: [], outputs: [] }
      if (r?.kind === 'hdl') info.openPath = r.entry.path
      if (!r) err(`Unknown chip '${decl.name}': no ${decl.name}.hdl file and no built-in with this name`, decl.line)
      else if (r.kind === 'hdl' && r.entry === entry) err(`The chip uses itself as a part`, decl.line)
      else if (r.kind === 'hdl' && !r.entry.decl) err(`Part '${decl.name}' (${r.entry.path}) has syntax errors`, decl.line)
      else {
        info.target = r
        Object.assign(info, pinsOf(r))
      }
      parts.push(info)
    })

    // 1) Part outputs: they define internal pins and drive the chip outputs.
    const outDriven = new Map(chip.outputs.map((p) => [p.name, new Array<boolean>(p.width).fill(false)]))
    for (const part of parts) {
      if (!part.target) continue
      for (const { pin, wire } of part.decl.connections) {
        const outPin = part.outputs.find((p) => p.name === pin.name)
        const inPin = part.inputs.find((p) => p.name === pin.name)
        const decl = outPin ?? inPin
        if (!decl) {
          err(`'${part.decl.name}' has no pin named '${pin.name}'`, pin.line)
          continue
        }
        if (pin.range && pin.range.to >= decl.width) {
          err(`${pin.name}${rangeText(pin.range)} is out of bounds: '${pin.name}' has ${decl.width} bits`, pin.line)
          continue
        }
        if (!outPin) continue
        const w = pin.range ? rangeWidth(pin.range) : decl.width
        if (isConst(wire.name)) {
          err(`Output '${pin.name}' cannot be connected to the constant '${wire.name}'`, wire.line)
        } else if (inW.has(wire.name)) {
          err(`Output '${pin.name}' cannot drive '${wire.name}', which is a chip input`, wire.line)
        } else if (outW.has(wire.name)) {
          const ow = outW.get(wire.name)!
          if (wire.range && wire.range.to >= ow) {
            err(`${wire.name}${rangeText(wire.range)} is out of bounds: '${wire.name}' has ${ow} bits`, wire.line)
            continue
          }
          const ww = wire.range ? rangeWidth(wire.range) : ow
          if (ww !== w) {
            err(widthMsg(pin.name + rangeText(pin.range), w, wire.name + rangeText(wire.range), ww), wire.line)
            continue
          }
          const bits = outDriven.get(wire.name)!
          const from = wire.range?.from ?? 0
          for (let k = 0; k < ww; k++) {
            if (bits[from + k]) {
              err(`Bit ${wire.name}[${from + k}] is driven more than once`, wire.line)
              break
            }
            bits[from + k] = true
          }
        } else if (wire.range) {
          err(`Sub-buses of internal pins are not allowed ('${wire.name}${rangeText(wire.range)}'): use an internal pin of the right width`, wire.line)
        } else if (wires.has(wire.name)) {
          err(`Internal pin '${wire.name}' is driven by more than one part`, wire.line)
        } else {
          wires.set(wire.name, {
            name: wire.name,
            width: w,
            driver: { part: part.index, pin: pin.name, range: pin.range },
            consumers: 0,
            line: wire.line,
          })
        }
      }
    }

    // 2) Part inputs: they must read from chip inputs, internal pins or constants.
    for (const part of parts) {
      if (!part.target) continue
      for (const { pin, wire } of part.decl.connections) {
        const inPin = part.inputs.find((p) => p.name === pin.name)
        if (!inPin || (pin.range && pin.range.to >= inPin.width)) continue
        const w = pin.range ? rangeWidth(pin.range) : inPin.width
        if (isConst(wire.name)) {
          if (wire.range) err(`Constants have no sub-buses ('${wire.name}${rangeText(wire.range)}')`, wire.line)
          continue
        }
        if (outW.has(wire.name)) {
          err(
            `Chip output '${wire.name}' cannot be read inside the chip: also connect the part to an internal pin (e.g. out=${wire.name}, out=${wire.name}Int) and use that`,
            wire.line,
          )
          continue
        }
        let srcW: number
        if (inW.has(wire.name)) srcW = inW.get(wire.name)!
        else {
          const wi = wires.get(wire.name)
          if (!wi) {
            err(`Internal pin '${wire.name}' is not driven by any part`, wire.line)
            continue
          }
          wi.consumers++
          srcW = wi.width
          if (wire.range) warn(`The official simulator does not accept sub-buses of internal pins ('${wire.name}${rangeText(wire.range)}')`, wire.line)
        }
        if (wire.range && wire.range.to >= srcW) {
          err(`${wire.name}${rangeText(wire.range)} is out of bounds: '${wire.name}' has ${srcW} bits`, wire.line)
          continue
        }
        const ww = wire.range ? rangeWidth(wire.range) : srcW
        if (ww !== w) err(widthMsg(pin.name + rangeText(pin.range), w, wire.name + rangeText(wire.range), ww), wire.line)
      }
    }

    // 3) Warnings about missing connections.
    for (const [name, bits] of outDriven) {
      const missing = bits.filter((b) => !b).length
      if (missing === bits.length) warn(`Output '${name}' is not connected (always 0)`, chip.line)
      else if (missing) warn(`${missing} bits of output '${name}' are not connected (they are 0)`, chip.line)
    }
    for (const w of wires.values()) if (!w.consumers) warn(`Internal pin '${w.name}' is not used`, w.line)

    return done()
  }
}

function widthMsg(a: string, aw: number, b: string, bw: number) {
  return `Width mismatch: ${a} has ${aw} bits, ${b} has ${bw}`
}
