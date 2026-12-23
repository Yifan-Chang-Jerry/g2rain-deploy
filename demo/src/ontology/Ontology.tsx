import { useEffect, useState } from 'react'
import { titles, type Route } from '../pages'
import {
  ChevronDown,
  Download,
  History,
  List,
  Network,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Undo2,
} from 'lucide-react'
import { Dialog, IconButton, Popover, Segments, TopBar, downloadJson, useToast } from '../ui'
import { initial, groups, type Entity, type Relation, type Model } from './model'
import { EntityEditor, RelationEditor } from './Editors'
import Graph, { EntityIcon } from './Graph'
import Assistant from './Assistant'
import './ontology.css'

type Editor =
  | { type: 'entity'; entity?: Entity }
  | { type: 'relation'; relation?: Relation; initial?: string }
  | { type: 'reset' | 'versions' }

function ListView({ model, open }: { model: Model; open: (editor: Editor) => void }) {
  const [search, setSearch] = useState('')
  const [type, setType] = useState<'entities' | 'relations'>('entities')
  const name = (id: string) => model.entities.find((e) => e.id === id)?.name
  const entityRows = model.entities.filter((e) => [e.name, ...e.attributes].join(' ').includes(search))
  const relRows = model.relations.filter((r) =>
    [name(r.source), name(r.target), r.label].join(' ').includes(search),
  )
  return (
    <div className="ontology-list">
      <div className="between">
        <Segments
          label="列表类型"
          value={type}
          items={[
            ['entities', '实体'],
            ['relations', '关系'],
          ]}
          onChange={setType}
        />
        <div className="node-search">
          <Search />
          <input
            type="search"
            value={search}
            placeholder="搜索名称或属性"
            aria-label="搜索名称或属性"
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>
      <table>
        {type === 'entities' ? (
          <>
            <thead>
              <tr>
                <th>实体</th>
                <th>分类</th>
                <th>属性</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {entityRows.map((e) => (
                <tr key={e.id}>
                  <td>
                    <b className="inline" style={{ color: groups[e.group].color }}>
                      <EntityIcon entity={e} />
                      {e.name}
                    </b>
                  </td>
                  <td>{groups[e.group].name}</td>
                  <td>
                    {e.attributes.map((attr) => (
                      <span className="tag" key={attr}>
                        {attr}
                      </span>
                    ))}
                  </td>
                  <td>
                    <IconButton
                      label={'编辑 ' + e.name}
                      onClick={() => open({ type: 'entity', entity: e })}
                    >
                      <Pencil />
                    </IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </>
        ) : (
          <>
            <thead>
              <tr>
                <th>起点实体</th>
                <th>关系</th>
                <th>终点实体</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {relRows.map((r) => (
                <tr key={r.id}>
                  <td>{name(r.source)}</td>
                  <td>{r.label}</td>
                  <td>{name(r.target)}</td>
                  <td>
                    <IconButton
                      label={'编辑 ' + r.label}
                      onClick={() => open({ type: 'relation', relation: r })}
                    >
                      <Pencil />
                    </IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </>
        )}
      </table>
      {!(type === 'entities' ? entityRows : relRows).length && <p className="muted">未找到匹配内容</p>}
    </div>
  )
}

export default function Ontology({ route }: { route: Extract<Route, `ontology${string}`> }) {
  const assisted = route === 'ontology'
  const [model, setModel] = useState(initial)
  const [assistantView, setView] = useState<'graph' | 'list'>('graph')
  const view = assisted ? assistantView : route === 'ontology-schema' ? 'list' : 'graph'
  const [versions, setVersions] = useState([initial])
  const [history, setHistory] = useState<Model[]>([])
  const [editor, setEditor] = useState<Editor>()
  const [latest, setLatest] = useState<string[]>([])
  const [session, setSession] = useState(0)
  const toast = useToast()
  const close = () => setEditor(undefined)
  useEffect(() => setEditor(undefined), [route])
  function commit(next: Model, ids: string[] = []) {
    setHistory((h) => [...h.slice(-24), model])
    setLatest(ids)
    setModel(next)
    close()
  }
  function link(initial: string) {
    setEditor({ type: 'relation', initial })
  }
  function restore(version: Model) {
    commit(version)
    setSession((v) => v + 1)
    setView('graph')
  }
  const versionName = 'v1.' + (versions.length - 1)
  return (
    <>
      <TopBar title={titles[route]}>
        <button className="btn" onClick={() => downloadJson('理赔业务本体', model)}>
          <Download />
          导出 JSON
        </button>
        <button
          className="btn primary"
          onClick={() => {
            if (model === versions.at(-1)) {
              setEditor({ type: 'versions' })
              return
            }
            setVersions((v) => [...v, model])
            toast('已在当前会话保存 v1.' + versions.length)
          }}
        >
          <Save />
          保存版本
        </button>
      </TopBar>
      <div className={assisted ? 'ontology-body' : 'ontology-body manual'}>
        <div className="ontology-card card">
          <div className="ontology-head between">
            <div>
              <div className="row">
                <h2>理赔业务本体</h2>
                <button
                  className="tag blue"
                  title="版本记录"
                  onClick={() => setEditor({ type: 'versions' })}
                >
                  {model === versions.at(-1) ? versionName : '草稿'}
                  <History />
                </button>
              </div>
              <div className="ontology-stats">
                <span>{model.entities.length} 个实体</span>
                <span>{model.relations.length} 条关系</span>
                <span>{model.entities.reduce((n, e) => n + e.attributes.length, 0)} 个属性</span>
              </div>
            </div>
            <div className="row">
              <IconButton
                label="撤销上次修改"
                onClick={() => {
                  setModel(history.at(-1)!)
                  setHistory(history.slice(0, -1))
                  setLatest([])
                  setSession((n) => n + 1)
                }}
                disabled={!history.length}
              >
                <Undo2 />
              </IconButton>
              {assisted && (
                <Segments
                  label="本体视图"
                  value={view}
                  items={[
                    [
                      'graph',
                      <>
                        <Network />
                        图谱
                      </>,
                    ],
                    [
                      'list',
                      <>
                        <List />
                        列表
                      </>,
                    ],
                  ]}
                  onChange={setView}
                />
              )}
              <Popover
                label="本体操作"
                className="btn sm"
                trigger={
                  <>
                    <Plus />
                    新增
                    <ChevronDown />
                  </>
                }
              >
                {(dismiss) => (
                  <>
                    <button
                      onClick={() => {
                        dismiss()
                        setEditor({ type: 'entity' })
                      }}
                    >
                      新增实体
                    </button>
                    <button
                      disabled={model.entities.length < 2}
                      onClick={() => {
                        dismiss()
                        setEditor({ type: 'relation' })
                      }}
                    >
                      新增关系
                    </button>
                    <hr />
                    <button
                      onClick={() => {
                        dismiss()
                        setEditor({ type: 'reset' })
                      }}
                    >
                      <RotateCcw />
                      恢复示例
                    </button>
                  </>
                )}
              </Popover>
            </div>
          </div>
          {view === 'graph' ? (
            <Graph
              model={model}
              key={model.entities.length + '-' + session}
              latest={latest}
              edit={({ entity, relation }) => {
                if (entity) setEditor({ type: 'entity', entity })
                if (relation) setEditor({ type: 'relation', relation })
              }}
            />
          ) : (
            <ListView model={model} open={setEditor} />
          )}
        </div>
        <Assistant
          key={session}
          model={model}
          apply={(next, ids) => {
            commit(next, ids)
            setView('graph')
            toast('变更已应用到理赔业务本体')
          }}
        />
      </div>
      {editor?.type === 'entity' && (
        <EntityEditor model={model} entity={editor.entity} save={commit} close={close} link={link} />
      )}
      {editor?.type === 'relation' && (
        <RelationEditor
          model={model}
          relation={editor.relation}
          initial={editor.initial}
          save={commit}
          close={close}
        />
      )}
      {editor?.type === 'reset' && (
        <Dialog
          title="恢复示例本体"
          onClose={close}
          footer={
            <button className="btn primary" onClick={() => restore(initial)}>
              确认恢复
            </button>
          }
        >
          将重置图谱和助手对话，已保存的版本仍可在当前会话查看。
        </Dialog>
      )}
      {editor?.type === 'versions' && (
        <Dialog
          title="本次会话的版本记录"
          onClose={close}
          footer={
            <button className="btn" onClick={close}>
              关闭
            </button>
          }
        >
          <div className="stack">
            {versions
              .map((v, i) => (
                <div key={i} className="between">
                  <b>v1.{i}</b>
                  <span>
                    {v.entities.length} 个实体 · {v.relations.length} 条关系
                  </span>
                  <button className="btn sm" disabled={v === model} onClick={() => restore(v)}>
                    {v === model ? '当前版本' : '恢复此版本'}
                  </button>
                </div>
              ))
              .reverse()}
          </div>
        </Dialog>
      )}
    </>
  )
}
