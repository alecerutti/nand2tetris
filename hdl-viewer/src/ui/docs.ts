import type { SourceFile } from '../hdl/library'

/** A Markdown page found in the folder, shown in the tree next to the chips. */
export interface DocEntry {
  path: string
  dir: string
  fileName: string
  /** Text of the first `# heading`, or the file name without extension. */
  title: string
  content: string
}

export function toDocEntry(f: SourceFile): DocEntry {
  const slash = f.path.lastIndexOf('/')
  const fileName = f.path.slice(slash + 1)
  const h1 = /^#[ \t]+(.+?)[ \t#]*$/m.exec(f.content)
  return {
    path: f.path,
    dir: slash < 0 ? '' : f.path.slice(0, slash),
    fileName,
    title: h1 ? h1[1].replace(/[*_`]/g, '') : fileName.replace(/\.md$/i, ''),
    content: f.content,
  }
}

/**
 * Resolves a link written inside the page at `fromDir` ("../project5/README.md#cpu")
 * to a path relative to the root folder. Returns null for links that leave the root.
 */
export function resolveLink(fromDir: string, href: string): string | null {
  const parts = fromDir ? fromDir.split('/') : []
  for (const p of href.split('#')[0].split('/')) {
    if (p === '' || p === '.') continue
    if (p === '..') {
      if (!parts.length) return null
      parts.pop()
    } else parts.push(decodeURIComponent(p))
  }
  return parts.join('/')
}
