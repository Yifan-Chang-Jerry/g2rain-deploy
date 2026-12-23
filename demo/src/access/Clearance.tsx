import { useState } from 'react'
import {
  BookOpen,
  Check,
  CircleCheck,
  CircleX,
  FileText,
  FolderKey,
  Info,
  Layers,
  LockKeyhole,
  Network,
  Workflow,
  X,
} from 'lucide-react'
import { Dialog } from '../ui'
import {
  can,
  evaluateAccess,
  grades,
  levels,
  pending,
  type Level,
  type Person,
  type Resource,
} from './policy'
import { GradeDialog, LevelBadge, SearchField, Table, type WorkspaceProps } from './widgets'

const fileIcons: Record<string, typeof FileText> = {
  知识文档: FileText,
  工作流: Workflow,
  本体模型: Network,
  训练数据集: Layers,
}

function Rules({ close }: { close: () => void }) {
  return (
    <Dialog
      title="密级访问规则"
      onClose={close}
      width={610}
      footer={
        <button className="btn primary" onClick={close}>
          知道了
        </button>
      }
    >
      <div className="ac-form">
        <p>业务账号启用、业务范围匹配时，人员只能访问同级或更低密级的资料。</p>
        <div className="ac-table-scroll">
          <table className="ac-table ac-matrix">
            <thead>
              <tr>
                <th>人员 ↓ / 资料 →</th>
                {levels.map((l) => (
                  <th key={l}>{l}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grades.map((g) => (
                <tr key={g}>
                  <td>
                    <LevelBadge level={g} />
                  </td>
                  {grades.map((f) => (
                    <td key={f}>{g >= f ? <Check aria-label="允许" /> : <X aria-label="拒绝" />}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="notice">
          <Info />
          管理岗位和业务访问分开授权。此处只验证示例资料的访问条件，三员均无法通过管理岗位读取资料正文。
        </div>
      </div>
    </Dialog>
  )
}

type Modal = { kind: 'rules' } | { kind: 'classify' | 'verify' | 'request'; file: Resource }
function Result({
  person,
  file,
  request,
  close,
}: {
  person: Person
  file: Resource
  request?: () => void
  close: () => void
}) {
  const check = evaluateAccess(person, file)
  const criteria: [string, string, boolean][] = [
    ['账号状态', person.name + ' · ' + (person.enabled ? '已启用' : '已停用'), person.enabled],
    ['业务范围', person.team + ' / 资料范围为' + file.team, check.scope],
    ['密级校验', '人员为' + levels[person.level] + ' / 资料为' + levels[file.level], check.clearance],
  ]
  return (
    <Dialog
      title="访问验证结果"
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            关闭
          </button>
          {request && (
            <button className="btn primary" onClick={request}>
              申请调密
            </button>
          )}
        </>
      }
    >
      <div className="ac-form">
        <div className={'ac-decision ' + (check.allowed ? 'ac-allow' : 'ac-deny')}>
          {check.allowed ? <CircleCheck /> : <CircleX />}
          <div>
            <b>{check.allowed ? '允许访问' : '拒绝访问'}</b>
            <p>{check.explanation}</p>
          </div>
        </div>
        <div className="ac-resource">
          <FileText />
          <b>{file.name}</b>
          <LevelBadge level={file.level} />
        </div>
        <ul className="ac-checks">
          {criteria.map(([name, desc, pass]) => (
            <li key={name}>
              {pass ? <CircleCheck className="is-ok" /> : <CircleX className="is-rejected" />}
              <b>{name}</b>
              <span>{desc}</span>
            </li>
          ))}
        </ul>
        <small>本次模拟验证已记入安全审计，不会打开资料正文。</small>
      </div>
    </Dialog>
  )
}

export default function Clearance({
  state,
  send,
  subject,
  setSubject,
}: WorkspaceProps & { subject: string; setSubject: (id: string) => void }) {
  const [filter, setFilter] = useState<Level>()
  const [query, setQuery] = useState('')
  const [modal, setModal] = useState<Modal>()
  const { users, resources, actor } = state
  const user = users.find((u) => u.id === subject)!
  const matches = resources.filter(
    (f) =>
      (filter === undefined || f.level === filter) &&
      [f.name, f.team, f.kind].some((t) => t.includes(query.trim())),
  )
  const permitted = resources.filter((f) => evaluateAccess(user, f).allowed).length
  const close = () => setModal(undefined)
  const verify = (file: Resource) => {
    send({ kind: 'verify', userId: user.id, resourceId: file.id })
    setModal({ kind: 'verify', file })
  }
  return (
    <>
      <section className="card ac-clearance">
        <div className="ac-person-select">
          <label>
            <b>验证对象</b>
            <select
              aria-label="选择验证人员"
              value={user.id}
              onChange={(e) => setSubject(e.target.value)}
            >
              {users.map((u) => (
                <option value={u.id} key={u.id}>
                  {u.name} · {u.team}
                  {!u.enabled ? '（已停用）' : ''}
                </option>
              ))}
            </select>
          </label>
          <span className="ac-inline">
            人员密级 <LevelBadge level={user.level} />
          </span>
          <button className="ac-link ac-right" onClick={() => setModal({ kind: 'rules' })}>
            <BookOpen />
            密级规则
          </button>
        </div>
        <div className="ac-levels" role="group" aria-label="按资料密级筛选">
          {grades.map((g) => {
            const files = resources.filter((f) => f.level === g)
            const count = files.filter((f) => evaluateAccess(user, f).allowed).length
            return (
              <button
                key={g}
                className={'ac-grade-' + g}
                aria-pressed={filter === g}
                aria-label={'筛选' + levels[g]}
                onClick={() => setFilter(g === filter ? undefined : g)}
              >
                <span className="ac-level-icon">
                  <LockKeyhole />
                </span>
                <span>
                  <b>{levels[g]}</b>
                  <small>
                    可访问 {count} / {files.length} 项
                  </small>
                </span>
                {filter === g && <Check />}
              </button>
            )
          })}
        </div>
      </section>
      <section className="card ac-panel">
        <div className="ac-tools ac-tools-long">
          <h2>资料权限</h2>
          <span className="ac-dim">
            可访问 {permitted} / {resources.length} 项
          </span>
          {filter !== undefined && (
            <button className="ac-link" onClick={() => setFilter(undefined)}>
              清除筛选
            </button>
          )}
          <div className="ac-right">
            <SearchField value={query} change={setQuery} label="搜索资料名称、类型或业务组" />
          </div>
        </div>
        <Table
          cols={['资料名称', '资料类型', '资料密级', '授权范围', '访问判断', '操作']}
          empty={!matches.length}
        >
          {matches.map((file) => {
            const Icon = fileIcons[file.kind] ?? FolderKey
            const access = evaluateAccess(user, file)
            return (
              <tr key={file.id}>
                <td>
                  <div className="ac-resource">
                    <Icon />
                    <strong>{file.name}</strong>
                  </div>
                </td>
                <td>{file.kind}</td>
                <td>
                  <LevelBadge level={file.level} />
                </td>
                <td>{file.team}</td>
                <td>
                  <span className={'ac-status ' + (access.allowed ? 'is-ok' : 'is-rejected')}>
                    {access.allowed ? <CircleCheck /> : <CircleX />}
                    {access.allowed
                      ? '允许访问'
                      : !user.enabled
                        ? '账号停用'
                        : !access.scope
                          ? '范围不符'
                          : '密级不足'}
                  </span>
                </td>
                <td>
                  <div className="ac-row-actions">
                    <button onClick={() => verify(file)}>模拟访问</button>
                    {can(actor, 'classify') && (
                      <button onClick={() => setModal({ kind: 'classify', file })}>调整密级</button>
                    )}
                  </div>
                </td>
              </tr>
            )
          })}
        </Table>
        <div className="ac-total">
          <Info />
          验证使用业务人员的密级和授权范围，仅展示判断结果。
        </div>
      </section>
      {modal?.kind === 'rules' && <Rules close={close} />}
      {modal?.kind === 'verify' && (
        <Result
          file={modal.file}
          person={user}
          close={close}
          request={
            can(actor, 'request') &&
            user.enabled &&
            !pending(state, user.id) &&
            user.level < modal.file.level &&
            evaluateAccess(user, modal.file).scope
              ? () => setModal({ kind: 'request', file: modal.file })
              : undefined
          }
        />
      )}
      {modal?.kind === 'request' && (
        <GradeDialog person={user} target={modal.file.level} send={send} close={close} />
      )}
      {modal?.kind === 'classify' && <GradeDialog resource={modal.file} send={send} close={close} />}
    </>
  )
}
