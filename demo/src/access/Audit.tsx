import { useState } from 'react'
import {
  ArrowRightLeft,
  BookOpenCheck,
  CheckCheck,
  ClipboardList,
  Download,
  FileLock2,
  ShieldAlert,
} from 'lucide-react'
import { Dialog, downloadJson } from '../ui'
import { can, officers, reviewed, type Event, type Role } from './policy'
import { dateLabel, Note, SearchField, Table, type WorkspaceProps } from './widgets'

function Outcome({ event }: { event: Event }) {
  return (
    <span
      className={
        'ac-status ' +
        (event.result === '成功' ? 'is-ok' : event.result === '拒绝' ? 'is-rejected' : 'is-pending')
      }
    >
      <i />
      {event.result}
    </span>
  )
}

function Details({ state, send, event, close }: WorkspaceProps & { event: Event; close: () => void }) {
  const [reason, setReason] = useState('')
  const actor = officers[event.role]
  const record = reviewed(state, event.id)
  const allow = can(state.actor, 'review') && event.result === '拒绝' && !record
  const review = () => {
    if (send({ kind: 'review', eventId: event.id, reason })) close()
  }
  return (
    <Dialog
      title="审计详情"
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            关闭
          </button>
          {allow && (
            <button className="btn primary" disabled={!reason.trim()} onClick={review}>
              提交复核
            </button>
          )}
        </>
      }
    >
      <div className="ac-form">
        <div className="ac-summary">
          <div className="between">
            <h2>{event.action}</h2>
            <Outcome event={event} />
          </div>
          <small>
            {event.id} · {new Date(event.at).toLocaleString('zh-CN', { hour12: false })}
          </small>
        </div>
        <dl className="ac-dl">
          <dt>操作人</dt>
          <dd>
            {actor.name} · {actor.id}
          </dd>
          <dt>操作岗位</dt>
          <dd>{actor.title}</dd>
          <dt>操作对象</dt>
          <dd>{event.target}</dd>
          <dt>事件说明</dt>
          <dd>{event.detail}</dd>
          {event.related && (
            <>
              <dt>关联记录</dt>
              <dd>{event.related}</dd>
            </>
          )}
          {record && (
            <>
              <dt>复核记录</dt>
              <dd>
                {record.id} · {officers[record.role].name} · {dateLabel(record.at)}
              </dd>
              <dt>复核意见</dt>
              <dd>{record.detail}</dd>
            </>
          )}
        </dl>
        {allow && (
          <Note
            label="复核意见"
            value={reason}
            change={setReason}
            placeholder="说明拒绝原因是否合理及后续处理建议"
          />
        )}
        <div className="notice">
          <BookOpenCheck />
          复核会单独追加一条记录，原始记录保留。
        </div>
      </div>
    </Dialog>
  )
}

const filters = [
  { id: 'all', label: '全部记录', icon: ClipboardList },
  { id: 'denied', label: '访问拒绝', icon: ShieldAlert },
  { id: 'pending', label: '待复核', icon: BookOpenCheck },
  { id: 'reviewed', label: '已复核', icon: CheckCheck },
] as const

function Records({ state, send }: WorkspaceProps) {
  const [query, set] = useState('')
  const [action, setAction] = useState('')
  const [selected, select] = useState<Event>()
  const [filter, filterBy] = useState<(typeof filters)[number]['id']>('all')
  const { events } = state
  const denied = events.filter((e) => e.result === '拒绝')
  const groups = {
    all: events,
    denied,
    pending: denied.filter((e) => !reviewed(state, e.id)),
    reviewed: denied.filter((e) => reviewed(state, e.id)),
  }
  const rows = groups[filter].filter(
    (e) =>
      (!action || e.action === action) &&
      [e.id, e.target, e.action, officers[e.role].title, officers[e.role].name, e.detail].some((t) =>
        t.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  )
  const exportRows = () => {
    if (!send({ kind: 'export', ids: rows.map((e) => e.id) })) return
    downloadJson(
      '安全审计记录',
      rows.map((e) => ({
        记录编号: e.id,
        时间: new Date(e.at).toISOString(),
        操作账号: officers[e.role].id,
        姓名: officers[e.role].name,
        岗位: officers[e.role].title,
        操作: e.action,
        对象: e.target,
        结果: e.result,
        说明: e.detail,
        关联记录: e.related ?? reviewed(state, e.id)?.id ?? '',
      })),
    )
  }
  return (
    <>
      <div className="ac-stats" role="group" aria-label="审计记录筛选">
        {filters.map(({ id, label, icon: Icon }) => (
          <button
            className={'card ac-stat ac-' + id}
            key={id}
            onClick={() => {
              filterBy(id)
              setAction('')
              set('')
            }}
            aria-pressed={id === filter}
          >
            <span className="ac-emblem">
              <Icon />
            </span>
            <span>
              {label}
              <b>{groups[id].length}</b>
            </span>
          </button>
        ))}
      </div>
      <section className="card ac-panel">
        <div className="ac-tools">
          <SearchField label="搜索操作人、对象或编号" value={query} change={set} />
          <select value={action} onChange={(e) => setAction(e.target.value)} aria-label="操作类型">
            <option value="">全部操作</option>
            {[...new Set(groups[filter].map((e) => e.action))].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <button className="btn ac-right" disabled={!rows.length} onClick={exportRows}>
            <Download />
            导出记录
          </button>
        </div>
        <Table
          cols={['时间 / 编号', '操作人', '操作类型', '操作对象', '结果', '操作']}
          empty={!rows.length}
        >
          {rows.map((e) => (
            <tr key={e.id}>
              <td className="ac-time">
                {dateLabel(e.at)}
                <small>{e.id}</small>
              </td>
              <td>
                {officers[e.role].name}
                <small>{officers[e.role].title}</small>
              </td>
              <td>{e.action}</td>
              <td>
                <span className="ac-snippet" title={e.target}>
                  {e.target}
                </span>
              </td>
              <td>
                <Outcome event={e} />
                {e.result === '拒绝' && <small>{reviewed(state, e.id) ? '已复核' : '待复核'}</small>}
              </td>
              <td>
                <button className="ac-link" onClick={() => select(e)}>
                  {e.result === '拒绝' && !reviewed(state, e.id) ? '复核' : '详情'}
                </button>
              </td>
            </tr>
          ))}
        </Table>
        <div className="ac-total">共 {rows.length} 条记录 · 仅保留本次演示会话</div>
      </section>
      {selected && (
        <Details state={state} send={send} event={selected} close={() => select(undefined)} />
      )}
    </>
  )
}

export default function Audit({
  state,
  send,
  select,
}: WorkspaceProps & { select: (role: Role) => void }) {
  if (can(state.actor, 'audit')) return <Records state={state} send={send} />
  return (
    <div className="card ac-locked">
      <span className="ac-emblem">
        <FileLock2 />
      </span>
      <h2>仅安全审计员可查阅</h2>
      <p>
        当前账号为{officers[state.actor].name}（{officers[state.actor].title}）。
        <br />
        本次访问已记录，切换审计员演示账号后可查看和复核。
      </p>
      <button className="btn primary" onClick={() => select('auditor')}>
        <ArrowRightLeft />
        切换至沈岚 · 安全审计员
      </button>
    </div>
  )
}
