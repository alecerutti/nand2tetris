import { ChipDecl, Connection, HdlError, PartDecl, PinRef } from './types'

interface Token {
  type: 'ident' | 'num' | 'sym' | 'eof'
  value: string
  line: number
  col: number
  offset: number
}

/** A documentation comment `/** ... *\/`. */
export interface DocComment {
  text: string
  line: number
  /** Offset right after the end of the comment. */
  end: number
}

const SYMBOLS = '{}()[],;=:'
const MAX_WIDTH = 31

function lex(src: string): { tokens: Token[]; docs: DocComment[] } {
  const tokens: Token[] = []
  const docs: DocComment[] = []
  let i = 0
  let line = 1
  let col = 1
  const advanceTo = (target: number) => {
    while (i < target) {
      if (src.charCodeAt(i) === 10) {
        line++
        col = 1
      } else col++
      i++
    }
  }

  while (i < src.length) {
    const c = src[i]
    if (c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '﻿') {
      advanceTo(i + 1)
      continue
    }
    if (c === '/' && src[i + 1] === '/') {
      const nl = src.indexOf('\n', i)
      advanceTo(nl < 0 ? src.length : nl)
      continue
    }
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2)
      if (end < 0) throw new HdlError('Unterminated /* ... */ comment', line, col)
      if (src[i + 2] === '*' && end > i + 2) docs.push({ text: src.slice(i + 3, end), line, end: end + 2 })
      advanceTo(end + 2)
      continue
    }
    const start = i
    const tok = (type: Token['type'], value: string): Token => ({ type, value, line, col, offset: start })
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++
      tokens.push(tok('ident', src.slice(i, j)))
      advanceTo(j)
      continue
    }
    if (/[0-9]/.test(c)) {
      let j = i + 1
      while (j < src.length && /[0-9]/.test(src[j])) j++
      tokens.push(tok('num', src.slice(i, j)))
      advanceTo(j)
      continue
    }
    if (c === '.' && src[i + 1] === '.') {
      tokens.push(tok('sym', '..'))
      advanceTo(i + 2)
      continue
    }
    if (SYMBOLS.includes(c)) {
      tokens.push(tok('sym', c))
      advanceTo(i + 1)
      continue
    }
    throw new HdlError(`Unexpected character '${c}'`, line, col)
  }
  tokens.push({ type: 'eof', value: '', line, col, offset: src.length })
  return { tokens, docs }
}

class Parser {
  private pos = 0
  constructor(private t: Token[]) {}

  private peek() {
    return this.t[this.pos]
  }
  private next() {
    return this.t[this.pos++]
  }
  private fail(msg: string, tk: Token = this.peek()): never {
    throw new HdlError(msg, tk.line, tk.col)
  }
  private describe(tk: Token) {
    return tk.type === 'eof' ? 'end of file' : `'${tk.value}'`
  }
  private isSym(s: string) {
    const tk = this.peek()
    return tk.type === 'sym' && tk.value === s
  }
  private isWord(w: string) {
    const tk = this.peek()
    return tk.type === 'ident' && tk.value === w
  }
  /** Consumes a comma if there is one. */
  private comma() {
    if (!this.isSym(',')) return false
    this.next()
    return true
  }
  private sym(s: string) {
    const tk = this.next()
    if (tk.type !== 'sym' || tk.value !== s) this.fail(`Expected '${s}', found ${this.describe(tk)}`, tk)
    return tk
  }
  private ident(what: string) {
    const tk = this.next()
    if (tk.type !== 'ident') this.fail(`Expected ${what}, found ${this.describe(tk)}`, tk)
    return tk
  }
  private num() {
    const tk = this.next()
    if (tk.type !== 'num') this.fail(`Expected a number, found ${this.describe(tk)}`, tk)
    return parseInt(tk.value, 10)
  }

  chip(): ChipDecl {
    const kw = this.ident("the keyword 'CHIP'")
    if (kw.value !== 'CHIP') this.fail(`Expected 'CHIP', found '${kw.value}'`, kw)
    const name = this.ident('the chip name')
    this.sym('{')
    const chip: ChipDecl = {
      name: name.value,
      line: kw.line,
      offset: kw.offset,
      inputs: [],
      outputs: [],
      parts: [],
      clocked: [],
    }
    const seen = new Set<string>()

    while (!this.isSym('}')) {
      const tk = this.peek()
      if (tk.type === 'eof') this.fail("Missing the closing '}' of the chip")
      if (this.isWord('IN') || this.isWord('OUT')) {
        this.next()
        const list = tk.value === 'IN' ? chip.inputs : chip.outputs
        if (!this.isSym(';')) {
          do {
            const n = this.ident('a pin name')
            let width = 1
            if (this.isSym('[')) {
              this.next()
              width = this.num()
              this.sym(']')
              if (width < 1 || width > MAX_WIDTH) this.fail(`Invalid width for '${n.value}': ${width}`, n)
            }
            if (seen.has(n.value)) this.fail(`Pin '${n.value}' is declared twice`, n)
            if (n.value === 'true' || n.value === 'false') this.fail(`'${n.value}' is reserved`, n)
            seen.add(n.value)
            list.push({ name: n.value, width, line: n.line })
          } while (this.comma())
        }
        this.sym(';')
      } else if (this.isWord('PARTS')) {
        this.next()
        this.sym(':')
        while (this.peek().type === 'ident' && !this.isWord('BUILTIN') && !this.isWord('CLOCKED')) {
          chip.parts.push(this.part())
        }
      } else if (this.isWord('BUILTIN')) {
        this.next()
        chip.builtin = this.ident('the built-in chip name').value
        this.sym(';')
      } else if (this.isWord('CLOCKED')) {
        this.next()
        do chip.clocked.push(this.ident('a pin name').value)
        while (this.comma())
        this.sym(';')
      } else {
        this.fail(`Expected IN, OUT, PARTS, BUILTIN or CLOCKED, found ${this.describe(tk)}`)
      }
    }
    this.next()
    return chip
  }

  private part(): PartDecl {
    const n = this.ident('a part name')
    this.sym('(')
    const connections: Connection[] = []
    if (!this.isSym(')')) {
      do {
        const pin = this.ref()
        this.sym('=')
        const wire = this.ref()
        connections.push({ pin, wire })
      } while (this.comma())
    }
    this.sym(')')
    this.sym(';')
    return { name: n.value, connections, line: n.line, col: n.col }
  }

  private ref(): PinRef {
    const n = this.ident('a pin name')
    const r: PinRef = { name: n.value, line: n.line, col: n.col }
    if (this.isSym('[')) {
      this.next()
      const from = this.num()
      let to = from
      if (this.isSym('..')) {
        this.next()
        to = this.num()
      }
      this.sym(']')
      if (to < from) this.fail(`Invalid range [${from}..${to}]`, n)
      r.range = { from, to }
    }
    return r
  }
}

export interface ParseResult {
  chip?: ChipDecl
  error?: HdlError
  /** The last /** *\/ comment before CHIP. */
  doc?: DocComment
}

export function parseHdl(src: string): ParseResult {
  let docs: DocComment[] = []
  try {
    const lexed = lex(src)
    docs = lexed.docs
    const chip = new Parser(lexed.tokens).chip()
    const doc = [...docs].reverse().find((d) => d.end <= chip.offset)
    return { chip, doc }
  } catch (e) {
    if (!(e instanceof HdlError)) throw e
    // Even with syntax errors, still try to show the documentation.
    const chipAt = src.search(/\bCHIP\b/)
    const doc = chipAt < 0 ? undefined : [...docs].reverse().find((d) => d.end <= chipAt)
    return { error: e, doc }
  }
}
