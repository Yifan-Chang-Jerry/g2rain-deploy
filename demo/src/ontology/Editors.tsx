import { useState } from 'react'
import { ArrowRight, Plus, Trash2 } from 'lucide-react'
import { Dialog, Field } from '../ui'
import {
  groups,
  parseAttributes,
  type Group,
  type Entity,
  type Model,
  type Relation,
  removeEntity,
} from './model'

let nextId = 0
type EditorProps = { model: Model; close: () => void; save: (model: Model) => void }
export function EntityEditor({
  model,
  entity,
  save,
  close,
  link,
}: EditorProps & { entity?: Entity; link: (id: string) => void }) {
  const [name, setName] = useState(entity?.name ?? '')
  const [attr, setAttr] = useState(entity?.attributes.join('、') ?? '')
  const [group, setGroup] = useState<Group>(entity?.group ?? 'case')
  const [deleting, remove] = useState(false)
  const invalid = model.entities.some((e) => e.id !== entity?.id && e.name === name.trim())
  const relations = model.relations.filter((r) => r.source === entity?.id || r.target === entity?.id)
  function submit() {
    const next = {
      id: entity?.id ?? 'custom-' + ++nextId,
      name: name.trim(),
      group,
      attributes: parseAttributes(attr),
    }
    save({
      ...model,
      entities: entity
        ? model.entities.map((e) => (e.id === entity.id ? next : e))
        : [...model.entities, next],
    })
  }
  if (deleting && entity)
    return (
      <Dialog
        title="确认删除实体"
        onClose={close}
        footer={
          <>
            <button className="btn" onClick={() => remove(false)}>
              取消
            </button>
            <button className="btn danger" onClick={() => save(removeEntity(model, entity.id))}>
              确认删除
            </button>
          </>
        }
      >
        删除「{entity.name}」会一并移除与它相连的 {relations.length} 条关系。
      </Dialog>
    )
  return (
    <Dialog
      title={entity ? '编辑实体' : '新增实体'}
      onClose={close}
      footer={
        <>
          {entity && entity.id !== 'claim' && (
            <button className="danger" style={{ marginRight: 'auto' }} onClick={() => remove(true)}>
              <Trash2 />
              删除实体
            </button>
          )}
          <button className="btn" onClick={close}>
            取消
          </button>
          <button className="btn primary" onClick={submit} disabled={invalid || !name.trim()}>
            保存实体
          </button>
        </>
      }
    >
      <div className="stack">
        <Field label="实体名称" hint={invalid ? '已存在同名实体' : undefined}>
          <input
            value={name}
            maxLength={18}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            placeholder="例如，理赔申请"
          />
        </Field>
        <Field label="所属分类">
          <select value={group} onChange={(e) => setGroup(e.target.value as Group)}>
            {Object.entries(groups).map(([id, g]) => (
              <option value={id} key={id}>
                {g.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="属性" hint="用顿号、空格或换行分隔，最多 20 项">
          <textarea
            value={attr}
            maxLength={350}
            onChange={(e) => setAttr(e.target.value)}
            placeholder="案件编号、申请日期、案件状态"
            rows={3}
          />
        </Field>
        {entity && (
          <div className="entity-links">
            <div className="between">
              <h3>关联关系</h3>
              <button
                className="link"
                disabled={
                  name !== entity.name ||
                  group !== entity.group ||
                  attr !== entity.attributes.join('、') ||
                  model.entities.length < 2
                }
                onClick={() => link(entity.id)}
              >
                <Plus />
                新增关系
              </button>
            </div>
            {relations.map((r) => (
              <p key={r.id}>
                {model.entities.find((e) => e.id === r.source)?.name}{' '}
                <span className="tag">
                  {r.label} <ArrowRight />
                </span>{' '}
                {model.entities.find((e) => e.id === r.target)?.name}
              </p>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  )
}

export function RelationEditor({
  model,
  relation,
  initial,
  close,
  save,
}: EditorProps & { relation?: Relation; initial?: string }) {
  const [source, setSource] = useState(relation?.source ?? initial ?? model.entities[0].id)
  const [target, setTarget] = useState(
    relation?.target ?? model.entities.find((e) => e.id !== source)?.id ?? '',
  )
  const [label, setLabel] = useState(relation?.label ?? '')
  const duplicate = model.relations.some(
    (r) =>
      r.id !== relation?.id && r.source === source && r.target === target && r.label === label.trim(),
  )
  function submit() {
    const next = { source, target, label: label.trim(), id: relation?.id ?? 'custom-' + ++nextId }
    save({
      ...model,
      relations: relation
        ? model.relations.map((r) => (r.id === relation.id ? next : r))
        : [...model.relations, next],
    })
  }
  const options = model.entities.map((e) => (
    <option key={e.id} value={e.id}>
      {e.name}
    </option>
  ))
  return (
    <Dialog
      title={relation ? '编辑关系' : '新增关系'}
      onClose={close}
      footer={
        <>
          {relation && (
            <button
              className="danger"
              style={{ marginRight: 'auto' }}
              onClick={() =>
                save({ ...model, relations: model.relations.filter((r) => r.id !== relation.id) })
              }
            >
              <Trash2 />
              删除关系
            </button>
          )}
          <button className="btn" onClick={close}>
            取消
          </button>
          <button
            className="btn primary"
            onClick={submit}
            disabled={!label.trim() || source === target || !target || duplicate}
          >
            保存关系
          </button>
        </>
      }
    >
      <div className="stack">
        <Field label="起点实体">
          <select value={source} onChange={(e) => setSource(e.target.value)}>
            {options}
          </select>
        </Field>
        <Field label="关系名称" hint={duplicate ? '该关系已经存在' : undefined}>
          <input
            value={label}
            placeholder="例如，申请"
            maxLength={10}
            onChange={(e) => setLabel(e.target.value)}
          />
        </Field>
        <Field label="终点实体" hint={source === target ? '请选择不同实体' : undefined}>
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            {options}
          </select>
        </Field>
      </div>
    </Dialog>
  )
}
