import { useState, type ReactNode } from 'react'
import { ArrowRight, CircleHelp, Search, ShieldAlert } from 'lucide-react'
import { Dialog, Field } from '../ui'
import {
  grades,
  levels,
  type Command,
  type Level,
  type Person,
  type Resource,
  type State,
} from './policy'

export type WorkspaceProps = { state: State; send: (cmd: Command) => boolean }
export const dateLabel = (at: number) =>
  new Date(at).toLocaleString('sv-SE', { hour12: false }).slice(5, 19)

export function LevelBadge({ level }: { level: Level }) {
  return (
    <span className={'ac-badge ac-grade-' + level}>
      <i />
      {levels[level]}
    </span>
  )
}

export function PersonName({ user }: { user: Person }) {
  return (
    <div className="ac-person">
      <span className={'ac-avatar color-' + (Number(user.id.slice(-1)) % 5)}>
        {user.name.slice(0, 1)}
      </span>
      <div>
        <strong>{user.name}</strong>
        <small>{user.id}</small>
      </div>
    </div>
  )
}

export function SearchField({
  value,
  change,
  label,
}: {
  value: string
  change: (v: string) => void
  label: string
}) {
  return (
    <label className="ac-search">
      <Search />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  )
}

export function Table({
  cols,
  children,
  empty,
}: {
  cols: string[]
  children: ReactNode
  empty: boolean
}) {
  return (
    <div className="ac-table-scroll">
      <table className="ac-table">
        <thead>
          <tr>
            {cols.map((c) => (
              <th scope="col" key={c}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
      {empty && (
        <div className="ac-empty">
          <CircleHelp />
          暂无符合条件的记录
        </div>
      )}
    </div>
  )
}

export function Note({
  value,
  change,
  label,
  placeholder,
}: {
  value: string
  change: (s: string) => void
  label: string
  placeholder: string
}) {
  return (
    <Field label={label}>
      <textarea
        maxLength={100}
        rows={3}
        aria-label={label}
        value={value}
        onChange={(e) => change(e.target.value)}
        placeholder={placeholder}
      />
    </Field>
  )
}

export function Footer({
  cancel,
  save,
  title,
  disabled,
  danger = false,
}: {
  cancel: () => void
  save: () => void
  title: string
  disabled?: boolean
  danger?: boolean
}) {
  return (
    <>
      <button className="btn" onClick={cancel}>
        取消
      </button>
      <button
        className={'btn primary' + (danger ? ' ac-danger' : '')}
        disabled={disabled}
        onClick={save}
      >
        {title}
      </button>
    </>
  )
}

type GradeTarget = { person: Person; resource?: never } | { resource: Resource; person?: never }
export function GradeDialog({
  person,
  resource,
  target,
  send,
  close,
}: GradeTarget & { target?: Level; send: WorkspaceProps['send']; close: () => void }) {
  const item = person ?? resource
  const [to, setTo] = useState<Level>(target ?? (item.level === 3 ? 2 : ((item.level + 1) as Level)))
  const [reason, setReason] = useState('')
  const confirm = () => {
    const ok = person
      ? send({ kind: 'request', userId: person.id, to, reason })
      : send({ kind: 'classify', resourceId: resource.id, to, reason })
    if (ok) close()
  }
  return (
    <Dialog
      title={person ? '申请调整人员密级' : '调整资料密级'}
      onClose={close}
      footer={
        <Footer
          cancel={close}
          save={confirm}
          title={person ? '提交申请' : '确认定密'}
          disabled={!reason.trim() || to === item.level}
        />
      }
    >
      <div className="ac-form">
        <div className="ac-summary">
          <b>{item.name}</b>
          <small>
            {item.id} · {item.team}
          </small>
          <div className="ac-transition">
            <LevelBadge level={item.level} />
            <ArrowRight />
            <LevelBadge level={to} />
          </div>
        </div>
        <fieldset className="ac-level-selection">
          <legend>目标密级</legend>
          <div>
            {grades.map((g) => (
              <button
                type="button"
                key={g}
                disabled={g === item.level}
                aria-pressed={g === to}
                onClick={() => setTo(g)}
              >
                {levels[g]}
              </button>
            ))}
          </div>
        </fieldset>
        <Note
          label={person ? '申请理由' : '定密依据'}
          value={reason}
          change={setReason}
          placeholder={person ? '说明调整的业务需求，审批通过后生效' : '说明调整依据，确认后立即生效'}
        />
        <div className="notice">
          <ShieldAlert />
          {person
            ? '申请交由安全保密管理员审批。审批前仍按原密级验证，业务范围保持不变。'
            : '变更会立即影响该资料的访问验证，并记录到安全审计。'}
        </div>
      </div>
    </Dialog>
  )
}
