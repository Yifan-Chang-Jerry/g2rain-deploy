import { useMemo, useRef, useState, type PointerEvent } from 'react'
import {
  Banknote,
  Building2,
  BriefcaseMedical,
  ContactRound,
  FileText,
  FileCheck2,
  Focus,
  Hospital,
  Landmark,
  Minus,
  Plus,
  RotateCcw,
  ScrollText,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { IconButton } from '../ui'
import { groups, type Entity, type Relation, type Model } from './model'

const icons: Record<string, LucideIcon> = {
  claim: BriefcaseMedical,
  insured: UserRound,
  policy: FileCheck2,
  materials: FileText,
  hospital: Hospital,
  admission: ContactRound,
  payment: Banknote,
  account: Landmark,
  bank: Building2,
}
const byGroup: Record<string, LucideIcon> = {
  case: BriefcaseMedical,
  person: UserRound,
  document: FileText,
  payment: Banknote,
  rule: ScrollText,
}
export function EntityIcon({ entity }: { entity: Entity }) {
  const Icon = icons[entity.id] ?? byGroup[entity.group]
  return <Icon />
}
type Point = { x: number; y: number }
type Selection = { entity?: Entity; relation?: Relation }
type Drag = Selection & { id: number; from: Point; start: Point; moved: boolean }

function layout({ entities, relations }: Model) {
  const [root, ...others] = entities
  // Keep related suggestions adjacent on the outer ring.
  const pending = others.slice(6)
  const ordered = others.slice(0, 6)
  for (const item of pending) {
    const link = relations.find((r) => r.source === item.id || r.target === item.id)
    const pos = ordered.findIndex((e) => e.id === link?.source || e.id === link?.target)
    ordered.splice(pos < 0 ? ordered.length : pos + 1, 0, item)
  }
  const rx = Math.max(300, ordered.length * 28)
  const ry = Math.max(216, ordered.length * 25)
  const center = { x: rx + 105, y: ry + 85 }
  const xy: Record<string, Point> = { [root.id]: center }
  ordered.forEach((item, i) => {
    const angle = ((i - 0.5) * Math.PI * 2) / ordered.length - Math.PI / 2
    xy[item.id] = { x: center.x + rx * Math.cos(angle), y: center.y + ry * Math.sin(angle) }
  })
  return { xy, width: center.x * 2, height: center.y * 2 + 12, root: root.id }
}
export default function Graph({
  model,
  edit,
  latest,
}: {
  model: Model
  edit: (target: Selection) => void
  latest: string[]
}) {
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const drag = useRef<Drag | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  const [positions, position] = useState<Record<string, Point>>({})
  const [hover, setHover] = useState<string>()
  const { xy: base, width, height, root } = useMemo(() => layout(model), [model])
  const xy = { ...base, ...positions }
  const scale = (direction: number) =>
    setZoom((z) => Math.min(2.5, Math.max(0.5, Math.round((z + direction) * 10) / 10)))
  const fit = () => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  function point(event: PointerEvent) {
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(
      svg.current!.getScreenCTM()!.inverse(),
    )
  }
  function start(event: PointerEvent, target: Selection = {}) {
    if (event.button !== 0) return
    event.stopPropagation()
    svg.current!.setPointerCapture(event.pointerId)
    drag.current = {
      ...target,
      id: event.pointerId,
      from: point(event),
      start: target.entity ? xy[target.entity.id] : pan,
      moved: false,
    }
  }
  function move(event: PointerEvent) {
    const action = drag.current
    if (!action || action.id !== event.pointerId) return
    const now = point(event)
    const dx = now.x - action.from.x,
      dy = now.y - action.from.y
    if (!action.moved && Math.abs(dx) + Math.abs(dy) < 4) return
    action.moved = true
    if (action.entity) {
      const id = action.entity.id
      const next = {
        x: Math.max(60, Math.min(width - 60, action.start.x + dx / zoom)),
        y: Math.max(54, Math.min(height - 85, action.start.y + dy / zoom)),
      }
      position((prev) => ({ ...prev, [id]: next }))
    } else setPan({ x: action.start.x + dx, y: action.start.y + dy })
  }
  function end() {
    const action = drag.current
    if (action && !action.moved && (action.entity || action.relation)) edit(action)
    drag.current = null
  }
  return (
    <div className="knowledge-graph">
      <svg
        ref={svg}
        viewBox={'0 0 ' + width + ' ' + height}
        aria-label="本体关系图"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={() => {
          drag.current = null
        }}
        onWheel={(e) => scale(e.deltaY < 0 ? 0.1 : -0.1)}
      >
        <defs>
          <marker id="relation-arrow" markerWidth="7" markerHeight="7" orient="auto" refX="6" refY="3.5">
            <path fill="#94a9ca" d="M0 0 L7 3.5 L0 7Z" />
          </marker>
          <filter id="node-depth" x="-60%" y="-60%" width="220%" height="220%">
            <feDropShadow dy="4" dx="0" stdDeviation="4" floodColor="#2d4e8e" floodOpacity=".13" />
          </filter>
        </defs>
        <g
          transform={
            'translate(' +
            (pan.x + ((1 - zoom) * width) / 2) +
            ' ' +
            (pan.y + ((1 - zoom) * height) / 2) +
            ') scale(' +
            zoom +
            ')'
          }
        >
          {model.relations.map((r) => {
            const a = xy[r.source],
              b = xy[r.target]
            const dx = b.x - a.x,
              dy = b.y - a.y,
              dist = Math.hypot(dx, dy) || 1
            const x = dx / dist,
              y = dy / dist
            const padStart = r.source === root ? 53 : 36,
              padEnd = r.target === root ? 57 : 41
            const labelW = Math.max(51, 15 * r.label.length + 17)
            const selected = hover === r.source || hover === r.target || hover === r.id
            const mx = (a.x + b.x) / 2,
              my = (a.y + b.y) / 2
            return (
              <g
                key={r.id}
                className={'graph-rel ' + (selected ? 'selected' : '')}
                onPointerDown={(e) => start(e, { relation: r })}
                onPointerEnter={() => setHover(r.id)}
                onPointerLeave={() => setHover(undefined)}
                role="button"
                aria-label={'编辑关系 ' + r.label}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    edit({ relation: r })
                  }
                }}
              >
                <path
                  d={
                    'M ' +
                    (a.x + x * padStart) +
                    ' ' +
                    (a.y + y * padStart) +
                    ' L ' +
                    (b.x - x * padEnd) +
                    ' ' +
                    (b.y - y * padEnd)
                  }
                  markerEnd="url(#relation-arrow)"
                />
                <rect x={mx - labelW / 2} y={my - 13} width={labelW} height={26} rx={7} />
                <text x={mx} y={my + 5}>
                  {r.label}
                </text>
              </g>
            )
          })}
          {model.entities.map((item) => {
            const center = item.id === root
            const size = center ? 48 : 32
            const pt = xy[item.id]
            const Icon = icons[item.id] ?? byGroup[item.group]
            const color = groups[item.group].color
            const newItem = latest.includes(item.id)
            return (
              <g
                key={item.id}
                transform={'translate(' + pt.x + ' ' + pt.y + ')'}
                className="graph-entity"
                role="button"
                tabIndex={0}
                aria-label={'编辑实体 ' + item.name}
                onPointerDown={(e) => start(e, { entity: item })}
                onPointerEnter={() => setHover(item.id)}
                onPointerLeave={() => setHover(undefined)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    edit({ entity: item })
                  }
                }}
              >
                <title>{item.name + ' · ' + item.attributes.join('、')}</title>
                <circle r={size + 7} fill={color} opacity={hover === item.id ? 0.22 : 0.1} />
                <circle
                  r={size}
                  fill={color}
                  stroke="white"
                  strokeWidth="2.5"
                  filter="url(#node-depth)"
                />
                <Icon color="white" strokeWidth={1.9} x={-15} y={center ? -30 : -15} size={30} />
                <text x={0} y={center ? 21 : 60} className={center ? 'center' : ''}>
                  {item.name.length > 9 ? item.name.slice(0, 8) + '…' : item.name}
                </text>
                {newItem && (
                  <g>
                    <rect rx="7" x={16} y={-42} width={41} height={21} fill="#e3f8ef" />
                    <text className="new" x={36} y={-27}>
                      新增
                    </text>
                  </g>
                )}
              </g>
            )
          })}
        </g>
      </svg>
      <div className="graph-tools floating">
        <IconButton label="缩小图谱" onClick={() => scale(-0.2)}>
          <Minus />
        </IconButton>
        <button onClick={fit}>{Math.round(zoom * 100)}%</button>
        <IconButton label="放大图谱" onClick={() => scale(0.2)}>
          <Plus />
        </IconButton>
        <IconButton label="居中" onClick={fit}>
          <Focus />
        </IconButton>
        <IconButton
          label="重新布局"
          onClick={() => {
            fit()
            position({})
          }}
        >
          <RotateCcw />
        </IconButton>
      </div>
      <div className="graph-legend">
        {Object.values(groups).map((g) => (
          <span key={g.name}>
            <i className="dot" style={{ color: g.color }} />
            {g.name}
          </span>
        ))}
      </div>
    </div>
  )
}
