import { marked } from 'marked'
import { useMemo, useState, type MouseEvent } from 'react'
import { resolveLink, type DocEntry } from './docs'

interface Props {
  doc: DocEntry
  onOpen: (path: string) => void
}

/** Shows a Markdown file of the folder (e.g. a project's notes) as a page. */
export function DocView({ doc, onOpen }: Props) {
  const [raw, setRaw] = useState(false)
  const html = useMemo(() => marked.parse(doc.content, { async: false, gfm: true }), [doc.content])

  // Relative links (other .md pages or .hdl chips) open inside the viewer; the others in a new tab.
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const a = (e.target as HTMLElement).closest('a')
    const href = a?.getAttribute('href')
    if (!a || !href || href.startsWith('#')) return
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
      a.target = '_blank'
      a.rel = 'noreferrer'
      return
    }
    const target = resolveLink(doc.dir, href)
    if (target !== null) {
      e.preventDefault()
      onOpen(target)
    }
  }

  return (
    <div className="doc-view">
      <header className="chip-head">
        <div className="title-row">
          <span className="path">{doc.path}</span>
          <span className="spacer" />
          <button onClick={() => setRaw(!raw)}>{raw ? 'Formatted' : 'Markdown'}</button>
        </div>
      </header>
      <div className="doc-scroll">
        {raw ? (
          <pre className="markdown-raw">{doc.content}</pre>
        ) : (
          <article className="markdown" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
        )}
      </div>
    </div>
  )
}
