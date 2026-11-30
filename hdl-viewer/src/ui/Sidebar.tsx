import { useMemo, useState } from 'react'
import type { ChipEntry, Library } from '../hdl/library'
import type { ChipReport } from '../hdl/tester'
import type { DocEntry } from './docs'
import { StatusIcon } from './status'
import { useStoredState } from './storage'

interface TreeNode {
  name: string
  path: string
  dirs: Map<string, TreeNode>
  files: ChipEntry[]
  docs: DocEntry[]
}

function buildTree(entries: ChipEntry[], docs: DocEntry[]): TreeNode {
  const root: TreeNode = { name: '', path: '', dirs: new Map(), files: [], docs: [] }
  const folder = (dir: string) => {
    let node = root
    for (const part of dir ? dir.split('/') : []) {
      let child = node.dirs.get(part)
      if (!child) {
        child = { name: part, path: node.path ? `${node.path}/${part}` : part, dirs: new Map(), files: [], docs: [] }
        node.dirs.set(part, child)
      }
      node = child
    }
    return node
  }
  for (const e of entries) folder(e.dir).files.push(e)
  for (const d of docs) folder(d.dir).docs.push(d)
  return root
}

const countFiles = (n: TreeNode): number => n.files.length + n.docs.length + [...n.dirs.values()].reduce((s, d) => s + countFiles(d), 0)

interface Props {
  root?: string
  lib: Library | null
  docs: DocEntry[]
  reports: Map<string, ChipReport>
  selected?: string
  onOpen: (path: string) => void
}

export function Sidebar({ root, lib, docs, reports, selected, onOpen }: Props) {
  const [filter, setFilter] = useState('')
  const [collapsed, setCollapsed] = useStoredState<string[]>('hdlviz:collapsed', [])
  const tree = useMemo(() => {
    const q = filter.trim().toLowerCase()
    const match = (path: string, extra = '') => !q || path.toLowerCase().includes(q) || extra.toLowerCase().includes(q)
    return buildTree(
      (lib?.entries ?? []).filter((e) => match(e.path)),
      docs.filter((d) => match(d.path, d.title)),
    )
  }, [lib, docs, filter])
  const toggle = (path: string) => setCollapsed((c) => (c.includes(path) ? c.filter((p) => p !== path) : [...c, path]))

  const failing = [...reports.values()].filter((r) => r.status === 'fail' || r.status === 'error').length
  const passing = [...reports.values()].filter((r) => r.status === 'pass').length

  const renderDir = (node: TreeNode, depth: number) => (
    <>
      {[...node.dirs.values()]
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
        .map((d) => {
          const closed = !filter && collapsed.includes(d.path)
          return (
            <div key={d.path}>
              <button className="tree-row dir" style={{ paddingLeft: 8 + depth * 14 }} onClick={() => toggle(d.path)}>
                <span className="chev">{closed ? '▸' : '▾'}</span>
                <span className="name">{d.name}</span>
                <span className="count">{countFiles(d)}</span>
              </button>
              {!closed && renderDir(d, depth + 1)}
            </div>
          )
        })}
      {node.docs.map((d) => (
        <button
          key={d.path}
          className={`tree-row file ${selected === d.path ? 'selected' : ''}`}
          style={{ paddingLeft: 22 + depth * 14 }}
          onClick={() => onOpen(d.path)}
          title={d.path}
        >
          <span className="status doc">≡</span>
          <span className="name">{d.title}</span>
        </button>
      ))}
      {node.files.map((e) => (
        <button
          key={e.path}
          className={`tree-row file ${selected === e.path ? 'selected' : ''}`}
          style={{ paddingLeft: 22 + depth * 14 }}
          onClick={() => onOpen(e.path)}
          title={e.path}
        >
          <StatusIcon status={reports.get(e.path)?.status} />
          <span className="name">{e.name}</span>
        </button>
      ))}
    </>
  )

  return (
    <aside className="sidebar">
      <div className="side-head">
        <a className="logo" href="#/">
          HDL Viewer
        </a>
        <div className="root" title={root}>
          {root ?? '…'}
        </div>
        <input className="filter" placeholder="Filter…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        {lib && (
          <div className="summary">
            {lib.entries.length} chips · <span className="ok">{passing} ok</span>
            {failing > 0 && (
              <>
                {' '}
                · <span className="ko">{failing} with problems</span>
              </>
            )}
          </div>
        )}
      </div>
      <nav className="tree">{lib && (countFiles(tree) ? renderDir(tree, 0) : <div className="muted pad">No chips or pages found.</div>)}</nav>
    </aside>
  )
}
