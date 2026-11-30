import type { Edge, Node } from '@xyflow/react'
import type { ElkExtendedEdge, ElkNode, ElkPort, LayoutOptions } from 'elkjs/lib/elk-api'
import ELK from 'elkjs/lib/elk.bundled.js'
import { Analysis, isConst } from '../hdl/library'
import { PinDecl, pinLabel, rangeText, refText } from '../hdl/types'

/** Sizes in pixels: they must match styles.css (12px monospace font). */
const CHAR_W = 7.3
const LABEL_CHAR_W = 6.2
const ROW_H = 20
const HEAD_H = 30
const PIN_H = 26
const textW = (s: string) => s.length * CHAR_W

export interface Point {
  x: number
  y: number
}

export interface PortView {
  name: string
  label: string
  y: number
  connected: boolean
}

export interface PartData extends Record<string, unknown> {
  kind: 'part'
  name: string
  inputs: PortView[]
  outputs: PortView[]
  width: number
  height: number
  openPath?: string
  builtin: boolean
  missing: boolean
}

export interface PinData extends Record<string, unknown> {
  kind: 'pin'
  label: string
  dir: 'in' | 'out'
  width: number
  height: number
}

export interface ConstData extends Record<string, unknown> {
  kind: 'const'
  label: string
  width: number
  height: number
  undriven: boolean
}

export type NodeData = PartData | PinData | ConstData

export interface WireData extends Record<string, unknown> {
  label?: string
  bus: boolean
  route?: Point[]
  labelPos?: Point
  /** false when an endpoint was moved by hand: a simple route is used instead. */
  useElk?: boolean
  /** While the mouse is over a wire: 'on' for that wire, 'off' for the others. */
  highlight?: 'on' | 'off'
}

export type GraphNode = Node<NodeData>
export type GraphEdge = Edge<WireData>

export interface GraphModel {
  nodes: GraphNode[]
  edges: GraphEdge[]
  elk: ElkNode
  /** Changes when the parts change: invalidates the saved positions. */
  signature: string
}

export interface LayoutResult {
  positions: Record<string, Point>
  routes: Record<string, Point[]>
  labels: Record<string, Point>
}

const ROOT_OPTIONS: LayoutOptions = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.layered.spacing.nodeNodeBetweenLayers': '64',
  'elk.layered.spacing.edgeNodeBetweenLayers': '20',
  'elk.layered.spacing.edgeEdgeBetweenLayers': '12',
  'elk.spacing.nodeNode': '28',
  'elk.spacing.edgeEdge': '12',
  'elk.spacing.edgeNode': '16',
  'elk.spacing.edgeLabel': '3',
  'elk.edgeLabels.placement': 'CENTER',
  'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.padding': '[top=24,left=24,bottom=24,right=24]',
}

/** Size of a chip block and position of its ports: shared by the parts in the schematic and the chip's own block. */
export function blockGeometry(name: string, ins: PinDecl[], outs: PinDecl[], builtin: boolean, connected?: ReadonlySet<string>) {
  const rows = Math.max(ins.length, outs.length, 1)
  const height = HEAD_H + rows * ROW_H + 6
  const longest = (list: PinDecl[]) => Math.max(0, ...list.map((p) => textW(pinLabel(p))))
  const width = Math.round(Math.max(textW(name) + (builtin ? 74 : 28), longest(ins) + longest(outs) + 40, 72))
  const views = (list: PinDecl[]): PortView[] => {
    const offset = ((rows - list.length) * ROW_H) / 2
    return list.map((p, i) => ({
      name: p.name,
      label: pinLabel(p),
      y: HEAD_H + offset + i * ROW_H + ROW_H / 2,
      connected: connected ? connected.has(p.name) : true,
    }))
  }
  return { width, height, inputs: views(ins), outputs: views(outs) }
}

/** Size of a chip pin capsule (IN/OUT), as in the schematic. */
export function pinGeometry(p: PinDecl) {
  const label = pinLabel(p)
  return { label, width: Math.max(44, Math.round(textW(label) + 28)), height: PIN_H }
}

const port = (node: string, handle: string) => `${node}::${handle}`
const sidePort = (id: string, x: number, y: number, side: 'WEST' | 'EAST'): ElkPort => ({
  id,
  x,
  y,
  width: 0,
  height: 0,
  layoutOptions: { 'elk.port.side': side },
})

/** Builds the graph (blocks + wires) of a chip from its analysis. */
export function buildGraph(an: Analysis): GraphModel {
  const nodes: GraphNode[] = []
  const edges: GraphEdge[] = []
  const elkNodes: ElkNode[] = []
  const elkEdges: ElkExtendedEdge[] = []
  const chip = an.chip
  if (!chip) return { nodes, edges, elk: { id: 'root', children: [], edges: [] }, signature: '' }

  const inputs = new Map(chip.inputs.map((p) => [p.name, p.width]))
  const outputs = new Map(chip.outputs.map((p) => [p.name, p.width]))

  const addNode = (id: string, data: NodeData, ports: ElkPort[], options: LayoutOptions = {}) => {
    nodes.push({ id, type: data.kind, position: { x: 0, y: 0 }, data, width: data.width, height: data.height })
    elkNodes.push({
      id,
      width: data.width,
      height: data.height,
      ports,
      layoutOptions: { 'elk.portConstraints': 'FIXED_POS', ...options },
    })
  }

  for (const [list, dir] of [
    [chip.inputs, 'in'],
    [chip.outputs, 'out'],
  ] as const) {
    for (const p of list) {
      const id = `${dir}:${p.name}`
      const { label, width } = pinGeometry(p)
      addNode(
        id,
        { kind: 'pin', label, dir, width, height: PIN_H },
        [dir === 'in' ? sidePort(port(id, 'p'), width, PIN_H / 2, 'EAST') : sidePort(port(id, 'p'), 0, PIN_H / 2, 'WEST')],
        { 'elk.layered.layering.layerConstraint': dir === 'in' ? 'FIRST' : 'LAST' },
      )
    }
  }

  for (const part of an.parts) {
    const id = `p${part.index}`
    let ins: PinDecl[] = part.inputs
    let outs: PinDecl[] = part.outputs
    const missing = !part.target
    if (missing) {
      // Unresolved part: show the pins as they appear in the connections.
      ins = [...new Set(part.decl.connections.map((c) => c.pin.name))].map((name) => ({ name, width: 1 }))
      outs = []
    }
    const connected = new Set(part.decl.connections.map((c) => c.pin.name))
    const builtin = part.target?.kind === 'builtin'
    const { width, height, inputs: inViews, outputs: outViews } = blockGeometry(part.decl.name, ins, outs, builtin, connected)
    addNode(
      id,
      { kind: 'part', name: part.decl.name, inputs: inViews, outputs: outViews, width, height, openPath: part.openPath, builtin, missing },
      [
        ...inViews.map((v) => sidePort(port(id, `i:${v.name}`), 0, v.y, 'WEST')),
        ...outViews.map((v) => sidePort(port(id, `o:${v.name}`), width, v.y, 'EAST')),
      ],
    )
  }

  let edgeCount = 0
  let constCount = 0
  const addEdge = (source: string, sourceHandle: string, target: string, targetHandle: string, bits: number, label?: string) => {
    const id = `e${edgeCount++}`
    edges.push({ id, source, sourceHandle, target, targetHandle, type: 'wire', data: { label, bus: bits > 1 } })
    elkEdges.push({
      id,
      sources: [port(source, sourceHandle)],
      targets: [port(target, targetHandle)],
      labels: label ? [{ text: label, width: Math.round(label.length * LABEL_CHAR_W + 10), height: 16 }] : [],
    })
  }
  const constNode = (label: string, undriven: boolean) => {
    const id = `c${constCount++}`
    const width = Math.max(26, Math.round(label.length * CHAR_W + 16))
    addNode(id, { kind: 'const', label, width, height: 20, undriven }, [sidePort(port(id, 'p'), width, 10, 'EAST')])
    return id
  }
  const undriven = new Map<string, string>()

  for (const part of an.parts) {
    const id = `p${part.index}`
    for (const c of part.decl.connections) {
      const outPin = part.outputs.find((p) => p.name === c.pin.name)
      const inPin = part.inputs.find((p) => p.name === c.pin.name)
      const pinTxt = c.pin.range ? refText(c.pin) : undefined
      const wireTxt = refText(c.wire)
      if (outPin) {
        // Wires to internal pins are drawn from the reader side.
        if (outputs.has(c.wire.name)) {
          const bits = c.pin.range ? c.pin.range.to - c.pin.range.from + 1 : outPin.width
          const label = pinTxt && c.wire.range ? `${pinTxt} → ${wireTxt}` : (pinTxt ?? (c.wire.range ? wireTxt : undefined))
          addEdge(id, `o:${c.pin.name}`, `out:${c.wire.name}`, 'p', bits, label)
        }
        continue
      }
      if (!inPin && part.target) continue // unknown pin: already reported as an error
      const bits = c.pin.range ? c.pin.range.to - c.pin.range.from + 1 : (inPin?.width ?? 1)
      const target = `i:${c.pin.name}`
      const w = c.wire.name
      if (isConst(w)) {
        addEdge(constNode(w === 'true' ? '1' : '0', false), 'p', id, target, bits, pinTxt)
      } else if (inputs.has(w)) {
        const label = pinTxt ? `${wireTxt} → ${pinTxt}` : c.wire.range ? wireTxt : undefined
        addEdge(`in:${w}`, 'p', id, target, bits, label)
      } else if (!outputs.has(w)) {
        const wi = an.wires.get(w)
        let label = wireTxt
        if (wi?.driver.range) label = `${wi.driver.pin}${rangeText(wi.driver.range)} → ${label}`
        if (pinTxt) label = `${label} → ${pinTxt}`
        if (wi) addEdge(`p${wi.driver.part}`, `o:${wi.driver.pin}`, id, target, bits, label)
        else {
          let u = undriven.get(w)
          if (!u) undriven.set(w, (u = constNode('?', true)))
          addEdge(u, 'p', id, target, bits, label)
        }
      }
    }
  }

  const signature = [
    chip.inputs.map((p) => p.name).join(','),
    chip.outputs.map((p) => p.name).join(','),
    an.parts.map((p) => p.decl.name).join(','),
  ].join('|')
  return { nodes, edges, elk: { id: 'root', layoutOptions: ROOT_OPTIONS, children: elkNodes, edges: elkEdges }, signature }
}

const elk = new ELK()

/** Computes block positions, wire routes and label positions. */
export async function runLayout(graph: GraphModel): Promise<LayoutResult> {
  const res = await elk.layout(structuredClone(graph.elk))
  const positions: Record<string, Point> = {}
  const routes: Record<string, Point[]> = {}
  const labels: Record<string, Point> = {}
  for (const n of res.children ?? []) positions[n.id] = { x: n.x ?? 0, y: n.y ?? 0 }
  for (const e of (res.edges ?? []) as ElkExtendedEdge[]) {
    const pts: Point[] = []
    for (const s of e.sections ?? []) pts.push(s.startPoint, ...(s.bendPoints ?? []), s.endPoint)
    routes[e.id] = pts
    const l = e.labels?.[0]
    if (l?.x !== undefined && l.y !== undefined) labels[e.id] = { x: l.x + (l.width ?? 0) / 2, y: l.y + (l.height ?? 0) / 2 }
  }
  return { positions, routes, labels }
}
