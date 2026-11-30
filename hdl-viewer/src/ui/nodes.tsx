import { BaseEdge, EdgeLabelRenderer, EdgeProps, getSmoothStepPath, Handle, NodeProps, Position } from '@xyflow/react'
import type { ConstData, GraphEdge, PartData, PinData, Point } from './layout'
import type { Node } from '@xyflow/react'

export function PartNode({ data }: NodeProps<Node<PartData>>) {
  const cls = ['part', data.missing && 'missing', data.openPath && 'openable', data.builtin && 'builtin'].filter(Boolean).join(' ')
  const title = data.openPath
    ? `Double-click to open ${data.openPath}`
    : data.builtin
      ? 'Built-in chip (no .hdl file)'
      : data.missing
        ? 'Chip not found'
        : undefined
  return (
    <div className={cls} style={{ width: data.width, height: data.height }} title={title}>
      <div className="part-title">
        <span>{data.name}</span>
        {data.builtin && <span className="badge">built-in</span>}
      </div>
      {data.inputs.map((p) => (
        <div key={`i:${p.name}`}>
          <Handle type="target" position={Position.Left} id={`i:${p.name}`} style={{ top: p.y }} isConnectable={false} />
          <div className={`port in ${p.connected ? '' : 'unconnected'}`} style={{ top: p.y }}>
            {p.label}
          </div>
        </div>
      ))}
      {data.outputs.map((p) => (
        <div key={`o:${p.name}`}>
          <Handle type="source" position={Position.Right} id={`o:${p.name}`} style={{ top: p.y }} isConnectable={false} />
          <div className={`port out ${p.connected ? '' : 'unconnected'}`} style={{ top: p.y }}>
            {p.label}
          </div>
        </div>
      ))}
    </div>
  )
}

export function PinNode({ data }: NodeProps<Node<PinData>>) {
  return (
    <div className={`pin-node ${data.dir}`} style={{ width: data.width, height: data.height }} title={data.dir === 'in' ? 'Chip input' : 'Chip output'}>
      {data.dir === 'out' && <Handle type="target" position={Position.Left} id="p" isConnectable={false} />}
      <span>{data.label}</span>
      {data.dir === 'in' && <Handle type="source" position={Position.Right} id="p" isConnectable={false} />}
    </div>
  )
}

export function ConstNode({ data }: NodeProps<Node<ConstData>>) {
  return (
    <div
      className={`const-node ${data.undriven ? 'undriven' : ''}`}
      style={{ width: data.width, height: data.height }}
      title={data.undriven ? 'Internal pin not driven by any part' : 'Constant'}
    >
      {data.label}
      <Handle type="source" position={Position.Right} id="p" isConnectable={false} />
    </div>
  )
}

function polylineMidpoint(pts: Point[]): Point {
  let total = 0
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
  let half = total / 2
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
    if (half <= seg && seg > 0) {
      const t = half / seg
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t }
    }
    half -= seg
  }
  return pts[0]
}

/**
 * Wire: follows the route computed by ELK while both blocks are where "Auto" placed them;
 * if an endpoint was dragged, it uses a step route computed on the fly.
 */
export function WireEdge(props: EdgeProps<GraphEdge>) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected } = props
  let path: string
  let label: Point
  const route = data?.useElk ? data.route : undefined
  if (route && route.length >= 2) {
    const pts = [{ x: sourceX, y: sourceY }, ...route, { x: targetX, y: targetY }]
    path = 'M ' + pts.map((p) => `${p.x},${p.y}`).join(' L ')
    label = data?.labelPos ?? polylineMidpoint(pts)
  } else {
    const [p, lx, ly] = getSmoothStepPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, borderRadius: 4, offset: 16 })
    path = p
    label = { x: lx, y: ly }
  }
  return (
    <>
      <BaseEdge id={id} path={path} className={`wire ${data?.bus ? 'bus' : ''}`} interactionWidth={12} />
      {data?.label && (
        <EdgeLabelRenderer>
          <div className={`wire-label ${selected || data.highlight === 'on' ? 'selected' : ''} ${data.highlight === 'off' ? 'dim' : ''}`} style={{ transform: `translate(-50%, -50%) translate(${label.x}px, ${label.y}px)` }}>
            {data.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}
