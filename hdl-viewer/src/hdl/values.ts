/** How a value was written (and how we display the result). */
export type ValueStyle = 'dec' | 'hex' | 'bin' | 'bin0b'

export interface ParsedValue {
  /** Unsigned value, already reduced to `width` bits. `null` = don't care (`*`). */
  value: number | null
  style: ValueStyle
}

const modulo = (w: number) => 2 ** w

function toUnsigned(n: number, w: number) {
  const m = modulo(w)
  return ((n % m) + m) % m
}

/**
 * Parses a value written in a table:
 *   decimal (negative too)  17, -1
 *   hexadecimal             0x00FF, %X00FF
 *   binary                  0b0101, %B0101, or exactly `width` 0/1 digits (e.g. 0101 for a 4-bit bus)
 *   don't care              *
 */
export function parseValue(token: string, width: number): ParsedValue {
  const t = token.trim()
  if (t === '*') return { value: null, style: defaultStyle(width) }
  if (t === '') throw new Error('missing value')

  let m: RegExpExecArray | null
  let v: number
  let style: ValueStyle
  if ((m = /^(?:0b|%B)([01_]+)$/i.exec(t))) {
    v = parseInt(m[1].replace(/_/g, ''), 2)
    style = t.startsWith('%') ? 'bin' : 'bin0b'
  } else if ((m = /^(?:0x|%X)([0-9a-f_]+)$/i.exec(t))) {
    v = parseInt(m[1].replace(/_/g, ''), 16)
    style = 'hex'
  } else if (width > 1 && t.length === width && /^[01]+$/.test(t)) {
    v = parseInt(t, 2)
    style = 'bin'
  } else if ((m = /^(?:%D)?(-?\d+)$/i.exec(t))) {
    v = parseInt(m[1], 10)
    style = 'dec'
    const min = -(2 ** (width - 1))
    const max = modulo(width) - 1
    if (v < min || v > max) throw new Error(`'${t}' does not fit in ${width} bits (allowed: ${min} to ${max})`)
    return { value: toUnsigned(v, width), style }
  } else {
    throw new Error(`invalid value '${t}'`)
  }
  if (v > modulo(width) - 1) throw new Error(`'${t}' does not fit in ${width} bits`)
  return { value: v, style }
}

/** Default style when there is no expected value to copy it from. */
export const defaultStyle = (width: number): ValueStyle => (width > 1 && width <= 8 ? 'bin' : 'dec')

export function formatValue(v: number, width: number, style: ValueStyle): string {
  switch (style) {
    case 'hex':
      return '0x' + v.toString(16).toUpperCase().padStart(Math.ceil(width / 4), '0')
    case 'bin':
      return v.toString(2).padStart(width, '0')
    case 'bin0b':
      return '0b' + v.toString(2).padStart(width, '0')
    case 'dec':
      // Hack 16-bit words are two's complement.
      return String(width === 16 && v >= 2 ** 15 ? v - modulo(16) : v)
  }
}
