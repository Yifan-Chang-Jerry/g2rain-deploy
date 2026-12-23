import { useState } from 'react'
import { ArrowRight, BadgeCheck, Info, Plus } from 'lucide-react'
import { Dialog, Field } from '../ui'
import {
  can,
  grades,
  levels,
  nameError,
  officers,
  pending,
  teams,
  type Application,
  type Person,
  type Team,
} from './policy'
import {
  dateLabel,
  Footer,
  GradeDialog,
  LevelBadge,
  Note,
  PersonName,
  SearchField,
  Table,
  type WorkspaceProps,
} from './widgets'

type Edit =
  | { kind: 'new' }
  | { kind: 'toggle'; user: Person }
  | { kind: 'request'; user: Person }
  | { kind: 'details'; item: Application }
type EditorProps = WorkspaceProps & { edit: Edit; close: () => void }

function Editor({ state, send, edit, close }: EditorProps) {
  const [reason, setReason] = useState('')
  const [name, setName] = useState('')
  const [team, setTeam] = useState<Team>(teams[0])
  if (edit.kind === 'request') return <GradeDialog person={edit.user} send={send} close={close} />
  if (edit.kind === 'new') {
    const error = name && nameError(state.users, name)
    const save = () => {
      if (send({ kind: 'create', name, team })) close()
    }
    return (
      <Dialog
        title="新增业务人员"
        onClose={close}
        footer={
          <Footer cancel={close} save={save} disabled={!name.trim() || !!error} title="确认新增" />
        }
      >
        <div className="ac-form">
          <Field label="人员姓名">
            <input
              value={name}
              aria-invalid={!!error}
              aria-describedby={error ? 'ac-name-error' : undefined}
              onChange={(e) => setName(e.target.value)}
              maxLength={20}
              placeholder="请输入虚构姓名"
            />
          </Field>
          {error && (
            <span className="ac-reject" id="ac-name-error" role="alert">
              {error}
            </span>
          )}
          <Field label="业务组">
            <select value={team} onChange={(e) => setTeam(e.target.value as Team)}>
              {teams.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
          <div className="notice">
            <Info />
            新业务账号默认不涉密，不能兼任三员岗位。需要更高密级时，请单独提交申请。
          </div>
        </div>
      </Dialog>
    )
  }
  if (edit.kind === 'toggle') {
    const { user } = edit
    const title = user.enabled ? '停用账号' : '启用账号'
    const save = () => {
      if (send({ kind: 'toggle', userId: user.id, reason })) close()
    }
    return (
      <Dialog
        title={title}
        onClose={close}
        footer={
          <Footer
            cancel={close}
            save={save}
            title={title}
            disabled={!reason.trim()}
            danger={user.enabled}
          />
        }
      >
        <div className="ac-form">
          <PersonName user={user} />
          <p>
            {user.enabled
              ? '停用后，该账号的所有业务访问将被拒绝。'
              : '启用后，将按现有业务组和人员密级恢复访问。'}
            {user.enabled && pending(state, user.id) ? '该人员的待审申请也将撤销。' : ''}
          </p>
          <Note label="操作原因" value={reason} change={setReason} placeholder="说明本次操作原因" />
        </div>
      </Dialog>
    )
  }
  const { item } = edit
  const person = state.users.find((u) => u.id === item.userId)!
  const reviewable =
    can(state.actor, 'approve') && item.state === '待审批' && item.by !== officers[state.actor].id
  function review(pass: boolean) {
    if (send({ kind: 'approve', requestId: item.id, pass, reason })) close()
  }
  return (
    <Dialog
      title={reviewable ? '审批人员密级' : '密级申请详情'}
      onClose={close}
      footer={
        reviewable ? (
          <>
            <button className="btn" onClick={close}>
              取消
            </button>
            <button className="btn ac-reject" disabled={!reason.trim()} onClick={() => review(false)}>
              驳回申请
            </button>
            <button className="btn primary" disabled={!reason.trim()} onClick={() => review(true)}>
              通过申请
            </button>
          </>
        ) : (
          <button className="btn" onClick={close}>
            关闭
          </button>
        )
      }
    >
      <div className="ac-form">
        <div className="ac-summary">
          <PersonName user={person} />
          <div className="ac-transition">
            <LevelBadge level={item.from} />
            <ArrowRight />
            <LevelBadge level={item.to} />
          </div>
        </div>
        <dl className="ac-dl">
          <dt>申请编号</dt>
          <dd>
            {item.id} · {item.state}
          </dd>
          <dt>业务范围</dt>
          <dd>{person.team}</dd>
          <dt>发起人</dt>
          <dd>
            {officers.system.name}（{item.by}） · {dateLabel(item.submitted)}
          </dd>
          <dt>申请理由</dt>
          <dd>{item.reason}</dd>
          {item.reviewer && (
            <>
              <dt>审批人</dt>
              <dd>
                {officers.security.name}（{item.reviewer}） · {dateLabel(item.finished!)}
              </dd>
            </>
          )}
          {item.conclusion && (
            <>
              <dt>处理意见</dt>
              <dd>{item.conclusion}</dd>
            </>
          )}
        </dl>
        {reviewable ? (
          <Note label="审批意见" value={reason} change={setReason} placeholder="说明通过或驳回的依据" />
        ) : (
          item.state === '待审批' && (
            <div className="notice">
              <Info />
              仅安全保密管理员可以审批，申请人不能自审。
            </div>
          )
        )}
      </div>
    </Dialog>
  )
}

export default function Registry({ state, send }: WorkspaceProps) {
  const { actor, users, queue } = state
  const [requests, setRequests] = useState(actor === 'security')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [edit, setEdit] = useState<Edit>()
  const waiting = queue.filter((item) => item.state === '待审批').length
  const matching = users.filter((u) =>
    [u.name, u.team, u.id].some((s) => s.toLowerCase().includes(query.trim().toLowerCase())),
  )
  const people = matching.filter((u) => !filter || levels[u.level] === filter)
  const applications = queue
    .filter((q) => matching.some((user) => user.id === q.userId))
    .filter((q) => !filter || filter === q.state)
  const show = (value: boolean) => {
    setRequests(value)
    setQuery('')
    setFilter('')
  }
  const total = requests ? applications.length : people.length
  return (
    <div className="card ac-panel">
      <div className="ac-tabs">
        <div role="group" aria-label="人员与申请">
          <button aria-pressed={!requests} onClick={() => show(false)}>
            业务人员
          </button>
          <button aria-pressed={requests} onClick={() => show(true)}>
            密级申请
            {waiting > 0 && (
              <span className="ac-count" aria-label={waiting + ' 条待审批'}>
                {waiting}
              </span>
            )}
          </button>
        </div>
        <small>
          <BadgeCheck />
          一人一岗 · 申请与审批分离
        </small>
      </div>
      <div className="ac-tools">
        <SearchField value={query} change={setQuery} label="搜索姓名、工号或业务组" />
        <select
          aria-label={requests ? '申请状态筛选' : '人员密级筛选'}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">{requests ? '全部状态' : '全部密级'}</option>
          {(requests ? ['待审批', '已通过', '已驳回', '已撤销'] : grades.map((g) => levels[g])).map(
            (t) => (
              <option key={t}>{t}</option>
            ),
          )}
        </select>
        {!requests && can(actor, 'create') ? (
          <button className="btn primary ac-right" onClick={() => setEdit({ kind: 'new' })}>
            <Plus />
            新增人员
          </button>
        ) : (
          <small className="ac-right">
            {actor === 'security' && requests
              ? '待我审批 ' + waiting + ' 条'
              : requests && actor === 'system'
                ? '由安全保密管理员审批'
                : '仅可查阅'}
          </small>
        )}
      </div>
      {!requests ? (
        <Table
          cols={['姓名 / 工号', '所属业务组', '人员密级', '账号状态', '操作']}
          empty={!people.length}
        >
          {people.map((user) => {
            const item = pending(state, user.id)
            return (
              <tr key={user.id}>
                <td>
                  <PersonName user={user} />
                </td>
                <td>{user.team}</td>
                <td>
                  <LevelBadge level={user.level} />
                </td>
                <td>
                  <span className={'ac-status ' + (user.enabled ? 'is-ok' : '')}>
                    <i />
                    {user.enabled ? '已启用' : '已停用'}
                  </span>
                </td>
                <td>
                  <div className="ac-row-actions">
                    {item ? (
                      <button onClick={() => setEdit({ kind: 'details', item })}>
                        {can(actor, 'approve') ? '前往审批' : '查看申请'}
                      </button>
                    ) : can(actor, 'request') && user.enabled ? (
                      <button onClick={() => setEdit({ kind: 'request', user })}>申请调密</button>
                    ) : (
                      !can(actor, 'toggle') && <small>只读</small>
                    )}
                    {can(actor, 'toggle') && (
                      <button
                        className={user.enabled ? 'ac-reject' : ''}
                        onClick={() => setEdit({ kind: 'toggle', user })}
                      >
                        {user.enabled ? '停用' : '启用'}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            )
          })}
        </Table>
      ) : (
        <Table
          cols={['申请人员', '密级变更', '申请理由', '提交时间', '状态', '操作']}
          empty={!applications.length}
        >
          {applications.map((item) => (
            <tr key={item.id}>
              <td>
                <PersonName user={users.find((u) => u.id === item.userId)!} />
              </td>
              <td>
                <div className="ac-transition">
                  <LevelBadge level={item.from} />
                  <ArrowRight />
                  <LevelBadge level={item.to} />
                </div>
              </td>
              <td>
                <span className="ac-snippet" title={item.reason}>
                  {item.reason}
                </span>
              </td>
              <td className="ac-time">{dateLabel(item.submitted)}</td>
              <td>
                <span
                  className={
                    'ac-status ' +
                    (item.state === '待审批'
                      ? 'is-pending'
                      : item.state === '已通过'
                        ? 'is-ok'
                        : item.state === '已驳回'
                          ? 'is-rejected'
                          : '')
                  }
                >
                  <i />
                  {item.state}
                </span>
              </td>
              <td>
                <button className="ac-link" onClick={() => setEdit({ kind: 'details', item })}>
                  {item.state === '待审批' && can(actor, 'approve') ? '审批' : '查看详情'}
                </button>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <div className="ac-total">
        共 {total} {requests ? '条申请' : '名业务人员'}
      </div>
      {edit && <Editor edit={edit} state={state} send={send} close={() => setEdit(undefined)} />}
    </div>
  )
}
