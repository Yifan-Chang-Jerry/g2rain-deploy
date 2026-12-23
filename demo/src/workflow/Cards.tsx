import { createContext, useContext, useState, type ReactNode } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import {
  ArrowRightLeft,
  BookOpenText,
  Bot,
  Braces,
  Check,
  ChevronRight,
  CornerDownRight,
  Ellipsis,
  GitFork,
  Globe,
  Headset,
  MessageCircle,
  Plus,
  ScanText,
  Search,
  ShieldCheck,
  Sparkles,
  Split,
  UserRound,
  X,
  GripVertical,
  type LucideIcon,
} from 'lucide-react'
import { kinds, terminal, type Config, type Kind, type FlowNode } from './graph'
import { Close, Loader } from '../ui'

const icons: Record<Kind, LucideIcon> = {
  start: UserRound,
  classifier: Split,
  knowledge: BookOpenText,
  llm: Sparkles,
  http: Globe,
  mask: ShieldCheck,
  condition: GitFork,
  template: ArrowRightLeft,
  answer: MessageCircle,
  ticket: Headset,
}
export function SymbolIcon({ kind }: { kind: Kind }) {
  const Icon = icons[kind]
  return (
    <span className="node-symbol" style={{ background: kinds[kind].color }}>
      <Icon />
    </span>
  )
}

type Operations = {
  append: (id: string, port: string) => void
  edit: (id: string) => void
  running?: string
  done: string[]
}
export const OperationsContext = createContext<Operations>({
  append: () => {},
  edit: () => {},
  done: [],
})
function Port({ id, port = 'out', top }: { id: string; port?: string; top?: number }) {
  const { append } = useContext(OperationsContext)
  return (
    <Handle
      type="source"
      position={Position.Right}
      id={port}
      style={{ top }}
      title="拖动连接到其他节点，双击添加节点"
      onDoubleClick={(e) => {
        e.stopPropagation()
        append(id, port)
      }}
    />
  )
}

function rowFor(data: Config) {
  const { kind, value } = data
  const fields: Record<Kind, ReactNode> = {
    start: (
      <>
        <Braces />
        query<span className="var-type">String</span>
      </>
    ),
    classifier: (
      <>
        <Bot />
        {value}
      </>
    ),
    knowledge: (
      <>
        <BookOpenText />
        {value}
      </>
    ),
    llm: (
      <>
        <Bot />
        {value}
      </>
    ),
    http: (
      <>
        <b className="method">GET</b>
        <code>{value}</code>
      </>
    ),
    mask: (
      <>
        <ScanText />
        {value}
      </>
    ),
    condition: (
      <>
        <Braces />
        包含「{value}」
      </>
    ),
    template: (
      <>
        <Braces />
        {data.prompt}
      </>
    ),
    answer: (
      <>
        <Braces />
        {data.prompt === '{{input}}' ? '上游输出 · result' : data.prompt}
      </>
    ),
    ticket: (
      <>
        <Headset />
        {value}
      </>
    ),
  }
  return fields[kind]
}

export function NodeCard({ id, data, selected }: NodeProps<FlowNode>) {
  const { edit, running, done, append } = useContext(OperationsContext)
  const active = running === id
  const success = done.includes(id)
  const typeNote = {
    start: '开始',
    classifier: '分类',
    knowledge: '知识库',
    llm: 'LLM',
    http: 'HTTP',
    mask: '脱敏',
    template: '转换',
    ticket: '人工',
    answer: '回复',
    condition: '条件',
  }[data.kind]
  return (
    <div
      className={
        'node-card ' +
        (selected ? 'selected ' : '') +
        (success ? 'success ' : '') +
        (active ? 'running ' : '')
      }
    >
      {data.kind !== 'start' && <Handle type="target" position={Position.Left} title="输入端口" />}
      <div className="node-title">
        <SymbolIcon kind={data.kind} />
        <b className="truncate">{data.name}</b>
        {active ? (
          <Loader />
        ) : success ? (
          <span className="node-done">
            <Check />
          </span>
        ) : (
          <button
            className="nodrag node-more"
            aria-label={'配置' + data.name}
            onClick={(e) => {
              e.stopPropagation()
              edit(id)
            }}
          >
            <span>{typeNote}</span>
            <Ellipsis />
          </button>
        )}
      </div>
      <div className={'node-field ' + data.kind}>{rowFor(data)}</div>
      {data.kind === 'knowledge' && (
        <div className="node-meta">
          <span>混合检索</span>
          <span>Top K {data.limit}</span>
        </div>
      )}
      {data.kind === 'llm' && (
        <div className="node-meta">
          <span>温度 {data.temperature}</span>
          <span>文本生成</span>
        </div>
      )}
      {data.branches.map((label, i) => (
        <div className="branch" key={i}>
          <CornerDownRight />
          <span className="truncate">{label}</span>
          <ChevronRight />
          <Port id={id} top={109 + i * 39} port={String(i)} />
        </div>
      ))}
      {!terminal(data.kind) && !data.branches.length && (
        <>
          <Port id={id} />
          <button
            className="nodrag quick-add"
            aria-label={'在' + data.name + '后添加节点'}
            onClick={(e) => {
              e.stopPropagation()
              append(id, 'out')
            }}
          >
            <Plus />
          </button>
        </>
      )}
    </div>
  )
}

export const dragKind = 'application/x-g2rain-node'
export function Palette({
  onAdd,
  close,
  mode,
}: {
  onAdd: (kind: Kind) => void
  close: () => void
  mode: 'add' | 'insert' | 'append'
}) {
  const [search, setSearch] = useState('')
  const choices = (Object.keys(kinds) as Kind[]).filter(
    (key) =>
      key !== 'start' &&
      (mode !== 'insert' || !terminal(key)) &&
      (key + kinds[key].name + kinds[key].description)
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  )
  return (
    <div className="node-palette floating">
      <div className="between">
        <h2>{mode === 'insert' ? '插入节点' : mode === 'append' ? '添加下游节点' : '添加节点'}</h2>
        <Close onClick={close} />
      </div>
      <div className="node-search">
        <Search />
        <input
          type="search"
          placeholder="搜索节点"
          aria-label="搜索节点"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {search && (
          <button aria-label="清除搜索" onClick={() => setSearch('')}>
            <X />
          </button>
        )}
      </div>
      <small>{mode === 'add' ? '拖拽到画布，或点击添加' : '点击节点类型，自动完成连线'}</small>
      <div className="palette-list">
        {['基础', '检索与处理', '逻辑', '输出'].map((group) => {
          const list = choices.filter((kind) => kinds[kind].group === group)
          return list.length ? (
            <div key={group}>
              <h4>{group}</h4>
              {list.map((kind) => (
                <button
                  key={kind}
                  draggable={mode === 'add'}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(dragKind, kind)
                    e.dataTransfer.effectAllowed = 'copy'
                  }}
                  onClick={() => onAdd(kind)}
                >
                  <SymbolIcon kind={kind} />
                  <span>
                    <b>{kinds[kind].name}</b>
                    <small>{kinds[kind].description}</small>
                  </span>
                  <GripVertical />
                </button>
              ))}
            </div>
          ) : null
        })}
        {!choices.length && <p className="muted">未找到匹配的节点</p>}
      </div>
    </div>
  )
}
