import { describe, expect, it } from 'vitest'
import { Library } from '../src/hdl/library'
import { runChip } from '../src/hdl/tester'
import { formatValue, parseValue } from '../src/hdl/values'

const library = (files: Record<string, string>) =>
  new Library(Object.entries(files).map(([path, content]) => ({ path, content })))

const report = (files: Record<string, string>, path: string) => {
  const lib = library(files)
  return runChip(lib, lib.get(path)!)
}

const NOT = `
/**
 * Not gate
 * @truth
 * | in | out |
 * | 0  | 1   |
 * | 1  | 0   |
 */
CHIP Not { IN in; OUT out; PARTS: Nand(a=in, b=in, out=out); }`

describe('values', () => {
  it('parses decimal, hexadecimal and binary', () => {
    expect(parseValue('-1', 16)).toEqual({ value: 0xffff, style: 'dec' })
    expect(parseValue('0x00FF', 16).value).toBe(255)
    expect(parseValue('%B0101', 4).value).toBe(5)
    expect(parseValue('0101', 4)).toEqual({ value: 5, style: 'bin' })
    expect(parseValue('10', 16).value).toBe(10) // not binary: it does not have 16 digits
    expect(parseValue('*', 16).value).toBeNull()
    expect(() => parseValue('8', 3)).toThrow()
  })
  it("formats only 16-bit words as two's complement", () => {
    expect(formatValue(0xffff, 16, 'dec')).toBe('-1')
    expect(formatValue(0x7fff, 15, 'dec')).toBe('32767')
    expect(formatValue(10, 16, 'hex')).toBe('0x000A')
  })
})

describe('simulation and truth tables', () => {
  it('checks a correct truth table', () => {
    const r = report({ 'p/Not.hdl': NOT }, 'p/Not.hdl')
    expect(r.status).toBe('pass')
    expect(r.tables[0].passed).toBe(2)
    expect(r.auto?.rows.length).toBe(2)
  })

  it('reports wrong rows', () => {
    const wrong = NOT.replace('| 1  | 0   |', '| 1  | 1   |')
    const r = report({ 'p/Not.hdl': wrong }, 'p/Not.hdl')
    expect(r.status).toBe('fail')
    expect(r.tables[0].rows[1].cells[1]).toMatchObject({ status: 'fail', text: '0', expected: '1' })
  })

  it('simulates a register with a DFF and a sequence over time', () => {
    const bit = `
/**
 * @sequence
 * | time | in | load | out |
 * | 0+   | 1  | 1    | 0   |
 * | 1    | 1  | 1    | 1   |
 * | 1+   | 0  | 0    | 1   |
 * | 2    | 0  | 0    | 1   |
 * | 2+   | 0  | 1    | 1   |
 * | 3    | 0  | 1    | 0   |
 */
CHIP Bit { IN in, load; OUT out;
  PARTS: Mux(a=old, b=in, sel=load, out=d); DFF(in=d, out=old, out=out); }`
    const r = report({ 'p/Bit.hdl': bit }, 'p/Bit.hdl')
    expect(r.sequential).toBe(true)
    expect(r.status).toBe('pass')
  })

  it('resolves parts in other folders and falls back to built-ins', () => {
    const files = {
      'a/Not.hdl': NOT,
      'b/Use.hdl': `/** @truth
 * | x | y |
 * | 0 | 1 |
 */
CHIP Use { IN x; OUT y; PARTS: Not(in=x, out=t); Or(a=t, b=false, out=y); }`,
    }
    const lib = library(files)
    const an = lib.analyze(lib.get('b/Use.hdl')!)
    expect(an.parts[0].openPath).toBe('a/Not.hdl')
    expect(an.parts[1].target?.kind).toBe('builtin')
    expect(runChip(lib, lib.get('b/Use.hdl')!).status).toBe('pass')
  })

  it('wires sub-buses and constants', () => {
    const inc = `/** @truth
 * | in | out |
 * | 0  | 1   |
 * | -1 | 0   |
 */
CHIP Inc16 { IN in[16]; OUT out[16]; PARTS: Add16(a=in, b[0]=true, out=out); }`
    expect(report({ 'p/Inc16.hdl': inc }, 'p/Inc16.hdl').status).toBe('pass')
  })

  it('does not treat "@12345" in a Hack example as a tag', () => {
    const lib = library({ 'p/N.hdl': NOT.replace('Not gate', 'Not gate\n *   @12345') })
    expect(lib.get('p/N.hdl')!.doc.warnings).toEqual([])
  })
})

describe('errors', () => {
  it('width mismatch', () => {
    const r = report({ 'p/X.hdl': 'CHIP X { IN a[16]; OUT out; PARTS: Not(in=a, out=out); }' }, 'p/X.hdl')
    expect(r.status).toBe('error')
    expect(r.analysis.diagnostics.some((d) => d.message.includes('Width mismatch'))).toBe(true)
  })
  it('combinational loop', () => {
    const r = report({ 'p/L.hdl': 'CHIP L { IN a; OUT out; PARTS: Nand(a=a, b=x, out=x, out=out); }' }, 'p/L.hdl')
    expect(r.simError).toMatch(/Combinational loop/)
  })
  it('syntax error with line number', () => {
    const lib = library({ 'p/S.hdl': 'CHIP S {\n IN a;\n OUT out\n PARTS: }' })
    const an = lib.analyze(lib.get('p/S.hdl')!)
    expect(an.ok).toBe(false)
    expect(an.diagnostics[0].line).toBe(4)
  })
  it('reading a chip output', () => {
    const r = report({ 'p/O.hdl': 'CHIP O { IN a; OUT out; PARTS: Not(in=a, out=out); Not(in=out, out=z); }' }, 'p/O.hdl')
    expect(r.status).toBe('error')
  })
})
