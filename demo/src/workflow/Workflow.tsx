import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import {
  ReactFlowProvider,
  ReactFlow,
  Background,
  MiniMap,
  useReactFlow,
  useViewport,
  applyNodeChanges,
  applyEdgeChanges,
  type XYPosition,
  type NodeChange,
} from '@xyflow/react'
import {
  Check,
  ChevronDown,
  CloudCheck,
  Download,
  Ellipsis,
  Focus,
  Fullscreen,
  Lock,
  Minus,
  Pencil,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Send,
  Trash2,
  Undo2,
  Unlock,
  X,
  ZoomIn,
} from 'lucide-react'
import { TopBar, IconButton, Dialog, Field, Popover, downloadJson, useToast } from '../ui'
import {
  flowNames,
  kinds,
  sample,
  makeNode,
  wire,
  validate,
  simulate,
  canLink,
  type FlowNode,
  type Graph,
  type Kind,
  type Config,
} from './graph'
import { OperationsContext, NodeCard, Palette, dragKind } from './Cards'
import { Inspector, TestRun, type RunState } from './Panels'
import './workflow.css'

const nodeTypes = { card: NodeCard }
function padding(height: number) {
  return {
    x: 0.088,
    top: height > 550 ? '62px' : '44px',
    bottom: height > 700 ? '116px' : '60px',
  } as const
}
type Pending = { source?: string; port?: string; target?: string; point?: XYPosition }

function Tools({
  locked,
  lock,
  fit,
  disabled,
}: {
  locked: boolean
  lock: () => void
  fit: () => void
  disabled: boolean
}) {
  const { zoom } = useViewport()
  const flow = useReactFlow()
  return (
    <div className="flow-tools floating">
      <IconButton label="缩小" onClick={() => flow.zoomOut({ duration: 160 })}>
        <Minus />
      </IconButton>
      <button title="恢复 100%" onClick={() => flow.zoomTo(1, { duration: 160 })}>
        {Math.round(zoom * 100)}%
      </button>
      <IconButton label="放大" onClick={() => flow.zoomIn({ duration: 160 })}>
        <ZoomIn />
      </IconButton>
      <i />
      <IconButton label="适应画布" onClick={fit}>
        <Fullscreen />
      </IconButton>
      <IconButton
        disabled={disabled}
        className={locked ? 'active' : ''}
        label={locked ? '解锁画布' : '锁定画布'}
        onClick={lock}
      >
        {locked ? <Lock /> : <Unlock />}
      </IconButton>
    </div>
  )
}

function Studio() {
  const flow = useReactFlow<FlowNode>()
  const [graph, setGraph] = useState<Graph>(() => sample())
  const [index, setIndex] = useState(0)
  const [names, setNames] = useState(flowNames)
  const saved = useRef<Record<number, Graph>>({})
  const [version, setVersion] = useState<number[]>([0, 0, 0])
  const [dirty, setDirty] = useState(false)
  const [back, setBack] = useState<Graph[]>([])
  const [forward, setForward] = useState<Graph[]>([])
  const startDrag = useRef<Graph | null>(null)
  const [panel, setPanel] = useState<'run' | string>()
  const [pending, setPending] = useState<Pending>()
  const [modal, setModal] = useState<'publish' | 'rename' | 'reset'>()
  const [rename, setRename] = useState('')
  const [locked, setLock] = useState(false)
  const [state, setState] = useState<RunState>()
  const [selectedWire, setSelectedWire] = useState<string>()
  const canvas = useRef<HTMLDivElement>(null)
  const nextId = useRef(0)
  const toast = useToast()
  const editing = graph.nodes.find((n) => n.id === panel)
  const running = state && state.count < state.steps.length
  const readOnly = locked || panel === 'run'
  const fit = useCallback(
    (duration = 250) => {
      void flow.fitView({ maxZoom: 1.12, padding: padding(canvas.current?.clientHeight ?? 0), duration })
    },
    [flow],
  )
  const refit = useCallback(() => {
    requestAnimationFrame(() => fit())
  }, [fit])
  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      if (entries[0].contentRect.width > 0) fit(0)
    })
    if (canvas.current) observer.observe(canvas.current)
    return () => observer.disconnect()
  }, [fit])
  useEffect(() => {
    if (!state || !running) return
    const timer = setTimeout(
      () => setState({ ...state, count: state.count + 1 }),
      Math.min(state.steps[state.count].ms + 360, 1000),
    )
    return () => clearTimeout(timer)
  }, [state, running])

  function close() {
    setPending(undefined)
    setPanel(undefined)
    setState(undefined)
    setSelectedWire(undefined)
  }
  function edit(id: string) {
    if (!readOnly) {
      close()
      setPanel(id)
    }
  }
  function append(id: string, port: string) {
    if (readOnly) return
    const target = graph.edges.find((e) => e.source === id && e.sourceHandle === port)?.target
    close()
    setPending({ source: id, port, target })
  }
  function record(prev: Graph) {
    setBack((items) => [...items.slice(-39), prev])
    setForward([])
    setDirty(true)
  }
  function commit(next: Graph) {
    record(graph)
    setGraph(next)
    close()
  }
  function travel(undo: boolean) {
    const list = undo ? back : forward
    if (!list.length || readOnly) return
    ;(undo ? setForward : setBack)((items) => [...items, graph])
    ;(undo ? setBack : setForward)(list.slice(0, -1))
    setGraph(list[list.length - 1])
    setDirty(true)
    close()
  }
  function insert() {
    const edge = graph.edges.find((e) => e.id === selectedWire)
    if (edge) append(edge.source, edge.sourceHandle ?? 'out')
  }
  function remove(id: string) {
    if (id === 'start' || readOnly) return
    commit({
      nodes: graph.nodes.filter((n) => n.id !== id),
      edges: graph.edges.filter((e) => e.source !== id && e.target !== id),
    })
  }
  function unlink(id: string) {
    if (!readOnly) commit({ ...graph, edges: graph.edges.filter((e) => e.id !== id) })
  }
  function connect(source: string, target: string, port = 'out') {
    if (readOnly) return
    if (!canLink(graph, source, target, port)) {
      toast('连线不能构成循环或返回开始节点', true)
      return
    }
    const edges = graph.edges.filter((e) => !(e.source === source && e.sourceHandle === port))
    commit({ ...graph, edges: [...edges, wire(source, target, port)] })
  }
  function add(kind: Kind, point?: XYPosition, config?: Config) {
    if (readOnly || kind === 'start' || !Object.hasOwn(kinds, kind)) return
    const id = 'node-' + ++nextId.current
    const source = graph.nodes.find((n) => n.id === pending?.source)
    const target = graph.nodes.find((n) => n.id === pending?.target)
    const bounds = canvas.current!.getBoundingClientRect()
    let nodes = graph.nodes
    let edges = graph.edges
    let pos =
      point ??
      pending?.point ??
      flow.screenToFlowPosition({ x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 })
    pos = { x: Math.round(pos.x - 110), y: Math.round(pos.y - 48) }
    if (source) {
      const port = pending?.port ?? 'out'
      pos = { x: source.position.x + 294, y: target?.position.y ?? source.position.y }
      if (target) {
        const push = Math.max(0, source.position.x + 588 - target.position.x)
        nodes = nodes.map((n) =>
          n.position.x >= target.position.x && n.id !== source.id
            ? { ...n, position: { x: n.position.x + push, y: n.position.y } }
            : n,
        )
        edges = edges.filter((e) => !(e.source === source.id && e.sourceHandle === port))
        edges.push(wire(id, target.id, kind === 'classifier' || kind === 'condition' ? '0' : 'out'))
      }
      edges = [...edges, wire(source.id, id, port)]
    }
    while (
      nodes.some(
        (n) =>
          Math.abs(n.position.x - pos.x) < 229 &&
          Math.abs(n.position.y - pos.y) < (n.data.branches.length ? 225 : 130),
      )
    )
      pos.y += 156
    commit({ nodes: [...nodes, makeNode(id, kind, pos.x, pos.y, config)], edges })
    setPanel(id)
    refit()
  }
  function drop(event: DragEvent) {
    event.preventDefault()
    const kind = event.dataTransfer.getData(dragKind) as Kind
    if (kind) add(kind, flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }))
  }
  function onChanges(changes: NodeChange<FlowNode>[]) {
    const positions = changes.filter(
      (c) => c.type === 'dimensions' || (!readOnly && c.type === 'position'),
    )
    if (positions.length)
      setGraph((prev) => ({ ...prev, nodes: applyNodeChanges(positions, prev.nodes) }))
  }
  function save(data: Config) {
    if (editing)
      commit({ ...graph, nodes: graph.nodes.map((n) => (n.id === editing.id ? { ...n, data } : n)) })
  }
  function switchFlow(i: number) {
    saved.current[index] = graph
    setGraph(saved.current[i] ?? sample(i))
    setIndex(i)
    setModal(undefined)
    setBack([])
    setForward([])
    setDirty(false)
    close()
    refit()
  }
  function verify() {
    const error = validate(graph)
    if (error) {
      toast(error, true)
      return false
    }
    return true
  }
  function test() {
    if (!verify()) return
    close()
    setPanel('run')
  }
  function saveDraft() {
    saved.current[index] = graph
    setDirty(false)
    toast('已在本次会话中保存草稿')
  }
  function exportFlow() {
    downloadJson(names[index], {
      title: names[index],
      version: version[index],
      nodes: graph.nodes.map(({ id, position, data }) => ({ id, position, data })),
      edges: graph.edges,
    })
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (modal || canvas.current?.closest('[hidden]')) return
      if (e.key === 'Escape') {
        close()
        return
      }
      if ((e.target as HTMLElement).matches('textarea,input,select,[contenteditable=true]') || readOnly)
        return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (editing) remove(editing.id)
        else if (selectedWire) unlink(selectedWire)
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        travel(!e.shiftKey)
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        saveDraft()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const done = state?.steps.slice(0, state.count) ?? []
  const edges = graph.edges.map((edge) => {
    const passed = done.some((s) => s.edgeId === edge.id)
    const selected = edge.id === selectedWire
    return {
      ...edge,
      selected,
      animated: !!running && passed,
      style: {
        stroke: passed ? '#11ac7b' : selected ? '#3264e9' : '#8aaefb',
        strokeWidth: passed || selected ? 2.6 : 2,
        opacity: state && !passed ? 0.35 : 1,
      },
    }
  })
  return (
    <OperationsContext.Provider
      value={{ edit, append, done: done.map((s) => s.id), running: state?.steps[state.count]?.id }}
    >
      <TopBar
        title="工作流编排"
        info={
          <>
            <i className="bar-divider" />
            <Popover
              label="切换工作流"
              className="flow-name"
              align="left"
              trigger={
                <>
                  {names[index]}
                  <ChevronDown />
                </>
              }
            >
              {(closeMenu) => (
                <>
                  <small>当前工作空间</small>
                  {names.map((name, i) => (
                    <button
                      key={i}
                      onClick={() => {
                        closeMenu()
                        if (i !== index) switchFlow(i)
                      }}
                    >
                      {name}
                      {i === index && <Check className="blue" />}
                    </button>
                  ))}
                </>
              )}
            </Popover>
            <button className="draft-status" onClick={saveDraft} title="保存本次会话的草稿">
              <CloudCheck />
              {dirty ? '保存草稿' : version[index] ? '已发布 v' + version[index] : '草稿'}
            </button>
          </>
        }
      >
        <button className="btn" onClick={test}>
          <Play />
          试运行
        </button>
        <button
          className="btn primary"
          onClick={() => {
            if (verify()) setModal('publish')
          }}
        >
          <Send />
          发布
        </button>
        <Popover className="icon-btn" label="工作流操作" trigger={<Ellipsis />}>
          {(dismiss) => (
            <>
              <button
                onClick={() => {
                  dismiss()
                  setRename(names[index])
                  setModal('rename')
                }}
              >
                <Pencil />
                重命名
              </button>
              <button
                onClick={() => {
                  dismiss()
                  saveDraft()
                }}
              >
                <CloudCheck />
                保存草稿
              </button>
              <button
                onClick={() => {
                  dismiss()
                  exportFlow()
                }}
              >
                <Download />
                导出工作流 JSON
              </button>
              <hr />
              <button
                onClick={() => {
                  dismiss()
                  setModal('reset')
                }}
              >
                <RotateCcw />
                恢复初始示例
              </button>
            </>
          )}
        </Popover>
      </TopBar>
      <div className={'flow-workspace ' + (panel ? 'has-panel ' : '') + (readOnly ? 'view-only' : '')}>
        <div
          className="flow-canvas"
          ref={canvas}
          onDrop={drop}
          onDragOver={(e) => {
            if (!readOnly) {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'copy'
            }
          }}
        >
          <ReactFlow<FlowNode>
            nodes={graph.nodes.map((n) => ({ ...n, selected: n.id === panel }))}
            edges={edges}
            nodeTypes={nodeTypes}
            minZoom={0.18}
            maxZoom={1.65}
            fitView
            fitViewOptions={{ padding: padding(window.innerHeight - 68), maxZoom: 1.12 }}
            nodesDraggable={!readOnly}
            nodesConnectable={!readOnly}
            connectionLineStyle={{ stroke: '#3566ed', strokeWidth: 2 }}
            onConnect={({ source, target, sourceHandle }) =>
              connect(source, target, sourceHandle ?? 'out')
            }
            onNodeClick={(_, n) => edit(n.id)}
            onEdgeClick={(_, e) => {
              if (!readOnly) {
                close()
                setSelectedWire(e.id)
              }
            }}
            onNodesChange={onChanges}
            onNodeDragStart={() => {
              startDrag.current = graph
            }}
            onNodeDragStop={() => {
              if (startDrag.current) record(startDrag.current)
              startDrag.current = null
            }}
            onPaneClick={() => {
              if (panel !== 'run') close()
            }}
            onEdgesChange={(changes) => {
              const removed = changes.filter((c) => c.type === 'remove')
              if (removed.length && !readOnly)
                commit({ ...graph, edges: applyEdgeChanges(removed, graph.edges) })
            }}
            deleteKeyCode={null}
            multiSelectionKeyCode={null}
            nodesFocusable={!readOnly}
            proOptions={{ hideAttribution: true }}
            panOnDrag
            zoomOnDoubleClick={false}
          >
            <Background color="#ced6e3" gap={19} size={1.25} />
            <MiniMap
              position="bottom-right"
              pannable
              zoomable
              className="minimap"
              style={{ width: 142, height: 87 }}
              nodeBorderRadius={5}
              maskColor="#e7edfb80"
              nodeColor={(n) => kinds[(n.data as Config).kind].color}
            />
          </ReactFlow>
          <div className="canvas-actions">
            <button
              className={'btn add-node ' + (pending ? 'active' : '')}
              disabled={readOnly}
              onClick={() => {
                close()
                if (!pending) setPending({})
              }}
            >
              <Plus />
              添加节点
            </button>
            <div className="undo-tools floating">
              <IconButton label="撤销" disabled={!back.length || readOnly} onClick={() => travel(true)}>
                <Undo2 />
              </IconButton>
              <IconButton
                label="重做"
                disabled={!forward.length || readOnly}
                onClick={() => travel(false)}
              >
                <Redo2 />
              </IconButton>
            </div>
          </div>
          {pending && (
            <Palette
              mode={pending.target ? 'insert' : pending.source ? 'append' : 'add'}
              onAdd={(kind) => add(kind)}
              close={close}
            />
          )}
          {selectedWire && (
            <div className="selected-wire floating">
              <button className="btn ghost" onClick={insert}>
                <Plus />
                插入节点
              </button>
              <button className="btn ghost danger" onClick={() => unlink(selectedWire)}>
                <Trash2 />
                删除连线
              </button>
              <IconButton label="取消选择" onClick={close}>
                <X />
              </IconButton>
            </div>
          )}
          <Tools
            disabled={panel === 'run'}
            locked={locked}
            lock={() => {
              if (panel !== 'run') {
                close()
                setLock(!locked)
              }
            }}
            fit={() => fit()}
          />
          {index === 2 && graph.nodes.length === 1 && (
            <div className="blank-hint">
              <Focus />
              添加节点后，从右侧端口拖动连线
            </div>
          )}
        </div>
        {editing && (
          <Inspector
            key={editing.id}
            node={editing}
            close={close}
            save={save}
            remove={() => remove(editing.id)}
            duplicate={() =>
              add(
                editing.data.kind,
                { x: editing.position.x + 110, y: editing.position.y + 228 },
                { ...editing.data, name: editing.data.name + '副本' },
              )
            }
            append={(port) => append(editing.id, port)}
          />
        )}
        {panel === 'run' && (
          <TestRun
            graph={graph}
            state={state}
            close={close}
            stop={() => setState(undefined)}
            run={(q) => setState({ steps: simulate(graph, q), count: 0 })}
          />
        )}
      </div>
      {modal === 'publish' && (
        <Dialog
          title="发布工作流"
          onClose={() => setModal(undefined)}
          footer={
            <>
              <button className="btn" onClick={() => setModal(undefined)}>
                取消
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  setVersion((v) => v.map((n, i) => (i === index ? n + 1 : n)))
                  setDirty(false)
                  saved.current[index] = graph
                  setModal(undefined)
                  toast('已发布演示版本 v' + (version[index] + 1))
                }}
              >
                确认发布
              </button>
            </>
          }
        >
          <div className="stack">
            <h3>
              {names[index]} <span className="tag blue">v{version[index] + 1}</span>
            </h3>
            <p className="inline">
              <Check className="green" />
              校验通过，包含 {graph.nodes.length} 个节点和 {graph.edges.length} 条连线。
            </p>
            <p className="notice">发布仅在本次演示中生效，不会部署到线上或调用其他服务。</p>
          </div>
        </Dialog>
      )}
      {modal === 'rename' && (
        <Dialog
          title="重命名工作流"
          onClose={() => setModal(undefined)}
          footer={
            <button
              className="btn primary"
              disabled={!rename.trim()}
              onClick={() => {
                setNames(names.map((n, i) => (i === index ? rename.trim() : n)))
                setModal(undefined)
              }}
            >
              确定
            </button>
          }
        >
          <Field label="名称">
            <input value={rename} maxLength={20} onChange={(e) => setRename(e.target.value)} />
          </Field>
        </Dialog>
      )}
      {modal === 'reset' && (
        <Dialog
          title="恢复初始示例"
          onClose={() => setModal(undefined)}
          footer={
            <>
              <button className="btn" onClick={() => setModal(undefined)}>
                取消
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  commit(sample(index))
                  setModal(undefined)
                  refit()
                }}
              >
                恢复
              </button>
            </>
          }
        >
          恢复当前示例的节点与连线。可通过撤销找回更改。
        </Dialog>
      )}
    </OperationsContext.Provider>
  )
}

export default function Workflow() {
  return (
    <ReactFlowProvider>
      <Studio />
    </ReactFlowProvider>
  )
}
