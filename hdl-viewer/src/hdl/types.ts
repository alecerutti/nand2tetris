/** Inclusive bit range, e.g. a[0..7] -> { from: 0, to: 7 }. */
export interface Range {
  from: number
  to: number
}

export interface PinDecl {
  name: string
  width: number
  line?: number
}

/** A pin reference inside a connection, e.g. `sel[0]` or `out`. */
export interface PinRef {
  name: string
  range?: Range
  line: number
  col: number
}

/** A `pin=wire` connection inside a part. */
export interface Connection {
  pin: PinRef
  wire: PinRef
}

export interface PartDecl {
  name: string
  connections: Connection[]
  line: number
  col: number
}

export interface ChipDecl {
  name: string
  line: number
  /** Character offset of the CHIP keyword in the source. */
  offset: number
  inputs: PinDecl[]
  outputs: PinDecl[]
  parts: PartDecl[]
  builtin?: string
  clocked: string[]
}

export interface Diagnostic {
  severity: 'error' | 'warning'
  message: string
  line?: number
}

export class HdlError extends Error {
  constructor(
    message: string,
    public line: number,
    public col: number,
  ) {
    super(message)
  }
}

export const rangeWidth = (r: Range) => r.to - r.from + 1

export function rangeText(r?: Range): string {
  if (!r) return ''
  return r.from === r.to ? `[${r.from}]` : `[${r.from}..${r.to}]`
}

export const refText = (r: PinRef) => r.name + rangeText(r.range)

export const pinLabel = (p: PinDecl) => (p.width > 1 ? `${p.name}[${p.width}]` : p.name)
