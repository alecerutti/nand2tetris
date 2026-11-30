import {
  applyNodeChanges,
  Background,
  ControlButton,
  Controls,
  MiniMap,
  NodeChange,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react'
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { Analysis } from '../hdl/library'
import { buildGraph, GraphEdge, GraphNode, LayoutResult, Point, runLayout } from './layout'
import { ConstNode, PartNode, PinNode, WireEdge } from './nodes'
import { loadJSON, saveJSON } from './storage'

const nodeTypes = { part: PartNode, pin: PinNode, const: ConstNode }
const edgeTypes = { wire: WireEdge }
const FIT_OPTIONS = { padding: 0.06, maxZoom: 1.4 }

interface Saved {
  signature: string
  positions: Record<string, Point>
}
const storageKey = (path: string) => `hdlviz:layout:${path}`

interface Props {
  analysis: Analysis
  onOpen: (path: string) => void
}

export function Schematic(props: Props) {
  return (
    <ReactFlowProvider>
      <SchematicInner {...props} />
    </ReactFlowProvider>
  )
}

function SchematicInner({ analysis, onOpen }: Props) {
  const path = analysis.entry.path
  const graph = useMemo(() => buildGraph(analysis), [analysis])
  const [layout, setLayout] = useState<LayoutResult | null>(null)
  const [layoutError, setLayoutError] = useState<string | null>(null)
  const [nodes, setNodes] = useState<GraphNode[]>([])
  /** Blocks moved by hand away from the automatic layout. */
  const [moved, setMoved] = useState<ReadonlySet<string>>(new Set())
  const rf = useReactFlow()
  const frame = useRef<HTMLDivElement>(null)
  const fullscreen = useFullscreen(frame, () => rf.fitView(FIT_OPTIONS))
  /** Changes on every new layout: React Flow is remounted and frames everything with its fitView. */
  const [layoutVersion, setLayoutVersion] = useState(0)
  /** Wire under the mouse: drawn blue and on top, the others fade. */
  const [hovered, setHovered] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    setLayoutError(null)
    runLayout(graph)
      .then((r) => alive && setLayout(r))
      .catch((e) => alive && setLayoutError(String(e)))
    return () => {
      alive = false
    }
  }, [graph])

  // New layout: ELK positions, except for blocks previously moved by hand.
  useEffect(() => {
    if (!layout) return
    const saved = loadJSON<Saved | null>(storageKey(path), null)
    const custom = saved?.signature === graph.signature ? saved.positions : {}
    const ids = new Set<string>()
    setNodes(
      graph.nodes.map((n) => {
        const p = custom[n.id]
        if (p) ids.add(n.id)
        return { ...n, position: p ?? layout.positions[n.id] ?? { x: 0, y: 0 } }
      }),
    )
    setMoved(ids)
    setLayoutVersion((v) => v + 1)
  }, [layout, graph, path])

  const edges = useMemo<GraphEdge[]>(
    () =>
      graph.edges.map((e) => {
        const highlight = hovered === null ? undefined : e.id === hovered ? 'on' : 'off'
        return {
          ...e,
          zIndex: highlight === 'on' ? 1 : 0,
          className: highlight,
          data: {
            ...e.data!,
            route: layout?.routes[e.id],
            labelPos: layout?.labels[e.id],
            useElk: !!layout && !moved.has(e.source) && !moved.has(e.target),
            highlight,
          },
        }
      }),
    [graph, layout, moved, hovered],
  )

  const onNodesChange = useCallback((changes: NodeChange<GraphNode>[]) => {
    setNodes((ns) => applyNodeChanges(changes, ns))
    const dragged = changes.flatMap((c) => (c.type === 'position' && c.dragging ? [c.id] : []))
    if (dragged.length) setMoved((m) => (dragged.every((id) => m.has(id)) ? m : new Set([...m, ...dragged])))
  }, [])

  const onNodeDragStop = useCallback(
    (_: unknown, __: GraphNode, dragged: GraphNode[]) => {
      const saved = loadJSON<Saved | null>(storageKey(path), null)
      const positions = saved?.signature === graph.signature ? { ...saved.positions } : {}
      for (const n of dragged) positions[n.id] = n.position
      saveJSON(storageKey(path), { signature: graph.signature, positions } satisfies Saved)
    },
    [path, graph.signature],
  )

  const auto = useCallback(() => {
    if (!layout) return
    saveJSON(storageKey(path), undefined)
    setMoved(new Set())
    setNodes((ns) => ns.map((n) => ({ ...n, position: layout.positions[n.id] ?? n.position })))
    // Blocks are already measured: just wait for the new positions to be applied.
    setTimeout(() => rf.fitView(FIT_OPTIONS), 0)
  }, [layout, path, rf])

  const onNodeDoubleClick = useCallback(
    (_: unknown, node: GraphNode) => {
      if (node.data.kind === 'part' && node.data.openPath) onOpen(node.data.openPath)
    },
    [onOpen],
  )

  if (!analysis.chip) return <div className="schema-empty">The schematic is not available while the file has syntax errors.</div>
  if (layoutError) return <div className="schema-empty">Layout failed: {layoutError}</div>
  if (!layoutVersion) return <div className="schema-empty">Computing the schematic…</div>

  return (
    <ReactFlow<GraphNode, GraphEdge>
      ref={frame}
      key={layoutVersion}
      fitView
      fitViewOptions={FIT_OPTIONS}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodesChange={onNodesChange}
      onNodeDragStop={onNodeDragStop}
      onNodeDoubleClick={onNodeDoubleClick}
      onEdgeMouseEnter={(_, e) => setHovered(e.id)}
      onEdgeMouseLeave={() => setHovered(null)}
      nodesConnectable={false}
      zoomOnDoubleClick={false}
      minZoom={0.05}
      maxZoom={3}
      colorMode="system"
      proOptions={{ hideAttribution: true }}
    >
      <Background gap={20} size={1} />
      <Controls showInteractive={false}>
        {fullscreen.supported && (
          <ControlButton
            onClick={fullscreen.toggle}
            title={fullscreen.active ? 'Exit full screen (Esc)' : 'Full screen'}
            aria-label={fullscreen.active ? 'Exit full screen' : 'Full screen'}
          >
            <FullscreenIcon exit={fullscreen.active} />
          </ControlButton>
        )}
      </Controls>
      <MiniMap pannable zoomable nodeStrokeWidth={2} />
      <Panel position="top-left" className="schema-toolbar">
        <button className={`auto-btn ${moved.size ? 'dirty' : ''}`} onClick={auto} title="Automatically reposition all blocks">
          Auto
        </button>
        <span className="hint">
          {moved.size
            ? `${moved.size} ${moved.size === 1 ? 'block' : 'blocks'} moved by hand · Auto restores the layout`
            : 'Drag blocks around · double-click a block to open it'}
        </span>
      </Panel>
    </ReactFlow>
  )
}

/** Shows the schematic alone on the whole screen (browser Fullscreen API); Esc or the button again exits. */
function useFullscreen(target: RefObject<HTMLElement | null>, onChange: () => void) {
  const [active, setActive] = useState(false)
  const changed = useRef(onChange)
  changed.current = onChange

  useEffect(() => {
    const update = () => {
      setActive(!!target.current && document.fullscreenElement === target.current)
      // The canvas changed size: frame the whole schematic again once the browser has resized it.
      requestAnimationFrame(() => changed.current())
    }
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [target])

  const toggle = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    else target.current?.requestFullscreen().catch(() => {})
  }, [target])

  return { active, toggle, supported: document.fullscreenEnabled }
}

function FullscreenIcon({ exit }: { exit: boolean }) {
  // Two diagonal arrows, pointing outwards (enter) or inwards (exit): unlike "fit view", which shows four corners.
  const d = exit
    ? 'M14 7H9V2 M9 7l5-5 M2 9h5v5 M7 9l-5 5'
    : 'M9 2h5v5 M14 2L9 7 M7 14H2V9 M2 14l5-5'
  return (
    <svg className="fs-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  )
}
