import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { marked } from 'marked'
import { describe, expect, it } from 'vitest'
import { scanDocs } from '../server/scan'
import { resolveLink, toDocEntry } from '../src/ui/docs'

describe('markdown pages', () => {
  it('takes the title from the first # heading', () => {
    const d = toDocEntry({ path: 'project4/README.md', content: 'intro\n\n# Linguaggio *macchina*\n\n## Altro' })
    expect(d).toMatchObject({ dir: 'project4', fileName: 'README.md', title: 'Linguaggio macchina' })
  })

  it('falls back to the file name', () => {
    expect(toDocEntry({ path: 'notes.md', content: 'no heading' })).toMatchObject({ dir: '', title: 'notes' })
  })

  it('resolves relative links', () => {
    expect(resolveLink('project4', '../project5/CPU.hdl')).toBe('project5/CPU.hdl')
    expect(resolveLink('project4', './Mult.asm#top')).toBe('project4/Mult.asm')
    expect(resolveLink('', 'a%20b.md')).toBe('a b.md')
    expect(resolveLink('', '../outside.md')).toBeNull()
  })

  it('renders the project 4 notes', () => {
    const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'project-submissions')
    const doc = scanDocs(root).find((f) => f.path === 'project4/README.md')
    expect(doc).toBeDefined()
    const html = marked.parse(doc!.content, { async: false, gfm: true })
    expect(html).toContain('<table>')
    expect(html).toContain('<code>D|A</code>') // escaped pipe inside a table cell
    expect(html).not.toContain('\\|')
  })
})
