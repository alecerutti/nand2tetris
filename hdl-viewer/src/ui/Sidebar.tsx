import { useMemo, useState } from 'react'
import type { ChipEntry, Library } from '../hdl/library'
import type { ChipReport } from '../hdl/tester'
import { StatusIcon } from './status'
import { useStoredState } from './storage'

interface TreeNode {
  name: string
  path: string
  dirs: Map<string, TreeNode>
  files: ChipEntry[]
}

function buildTree(entries: ChipEntry[]): TreeNode {
  const root: TreeNode = { name: '', path: '', dirs: new Map(), files: [] }
  for (const e of entries) {
    let node = root
    for (const part of e.dir ? e.dir.split('/') : []) {
      let child = node.dirs.get(part)
      if (!child) {
        child = { name: part, path: node.path ? `${node.path}/${part}` : part, dirs: new Map(), files: [] }
        node.dirs.set(part, child)
      }
      node = child
    }
    node.files.push(e)
  }
  return root
}

const countFiles = (n: TreeNode): number => n.files.length + [...n.dirs.values()].reduce((s, d) => s + countFiles(d), 0)

interface Props {
  root?: string
  lib: Library | null
  reports: Map<string, ChipReport>
  selected?: string
  onOpen: (path: string) => void
}

export function Sidebar({ root, lib, reports, selected, onOpen }: Props) {
  const [filter, setFilter] = useState('')
  const [collapsed, setCollapsed] = useStoredState<string[]>('hdlviz:collapsed', [])
  const tree = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return buildTree((lib?.entries ?? []).filter((e) => !q || e.path.toLowerCase().includes(q)))
  }, [lib, filter])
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
        <input className="filter" placeholder="Filter chips…" value={filter} onChange={(e) => setFilter(e.target.value)} />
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
      <nav className="tree">{lib && (countFiles(tree) ? renderDir(tree, 0) : <div className="muted pad">No chips found.</div>)}</nav>
    </aside>
  )
}
