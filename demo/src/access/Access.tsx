import { useEffect, useState } from 'react'
import {
  ArrowRightLeft,
  BadgeCheck,
  Check,
  ChevronDown,
  ClipboardCheck,
  Grid2X2,
  Minus,
  ServerCog,
  ShieldCheck,
  UserRoundCog,
} from 'lucide-react'
import { Dialog, Popover, TopBar, useToast } from '../ui'
import { titles } from '../pages'
import {
  apply,
  can,
  duties,
  initialState,
  officers,
  roles,
  type Role,
  type Duty,
  type Command,
} from './policy'
import Registry from './Registry'
import Clearance from './Clearance'
import Audit from './Audit'
import './access.css'

const roleIcons = { system: ServerCog, security: ShieldCheck, auditor: ClipboardCheck }
type Route = 'access' | 'clearance' | 'audit'
type SelectRole = (role: Role) => void

function RoleCards({ actor, select }: { actor: Role; select: SelectRole }) {
  return (
    <div className="ac-roles" role="group" aria-label="三员演示账号">
      {roles.map((role) => {
        const user = officers[role]
        const Icon = roleIcons[role]
        const current = actor === role
        return (
          <button
            key={role}
            type="button"
            className={'card ac-role ac-' + role}
            aria-pressed={current}
            aria-label={current ? '当前账号 ' + user.title : '切换为' + user.title}
            onClick={() => select(role)}
          >
            <span className="ac-role-main">
              <span className="ac-emblem">
                <Icon />
              </span>
              <span>
                <b>{user.title}</b>
                <small>
                  {user.name} · {user.id}
                </small>
              </span>
            </span>
            <span className="ac-current">
              {current ? (
                <>
                  <Check />
                  当前账号
                </>
              ) : (
                <>
                  <ArrowRightLeft />
                  切换
                </>
              )}
            </span>
            <span className="ac-role-duty">{user.duty}</span>
          </button>
        )
      })}
    </div>
  )
}

function Matrix({ close, actor }: { close: () => void; actor: Role }) {
  return (
    <Dialog
      title="三员权责矩阵"
      width={680}
      onClose={close}
      footer={
        <button className="btn primary" onClick={close}>
          知道了
        </button>
      }
    >
      <div className="ac-form">
        <div className="notice">
          <BadgeCheck />
          一人一岗，三岗互斥。三名管理人员均不因岗位获得业务资料正文的读取权。
        </div>
        <div className="ac-table-scroll">
          <table className="ac-table ac-matrix">
            <thead>
              <tr>
                <th>管理操作</th>
                {roles.map((role) => (
                  <th key={role} className={role === actor ? 'ac-highlight' : ''}>
                    {officers[role].title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(Object.keys(duties) as Duty[]).map((duty) => (
                <tr key={duty}>
                  <td>{duties[duty][0]}</td>
                  {roles.map((role) => (
                    <td key={role} className={role === actor ? 'ac-highlight' : ''}>
                      {can(role, duty) ? <Check aria-label="允许" /> : <Minus aria-label="无权" />}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <small>切换演示账号会结束当前岗位的操作，保留已提交的申请和记录。刷新重置示例。</small>
      </div>
    </Dialog>
  )
}

export default function Access({ route }: { route: Route }) {
  const [state, setState] = useState(() => initialState())
  const [subject, setSubject] = useState(state.users[0].id)
  const [matrix, setMatrix] = useState(false)
  const toast = useToast()
  const actor = state.actor
  const account = officers[actor]
  useEffect(() => {
    setMatrix(false)
    if (route === 'audit') setState((prev) => apply(prev, { kind: 'audit' }).state)
  }, [route, actor])
  function send(cmd: Command) {
    const result = apply(state, cmd)
    setState(result.state)
    if (cmd.kind !== 'verify' && cmd.kind !== 'switch') toast(result.message, !result.ok)
    return result.ok
  }
  const select: SelectRole = (role) => {
    if (role !== actor && send({ kind: 'switch', role }))
      toast('已切换至' + officers[role].name + ' · ' + officers[role].title)
  }
  return (
    <>
      <TopBar title={titles[route]} info={<span className="ac-demo-label">演示</span>}>
        <button className="btn ac-matrix-btn" aria-label="权责矩阵" onClick={() => setMatrix(true)}>
          <Grid2X2 />
          <span>权责矩阵</span>
        </button>
        <Popover
          label="切换演示账号"
          className="btn primary ac-switcher"
          trigger={
            <>
              <UserRoundCog />
              <span className="ac-switcher-name">{account.name} · </span>
              {account.title}
              <ChevronDown />
            </>
          }
        >
          {(close) => (
            <div className="ac-officer-menu">
              <small>切换演示账号</small>
              {roles.map((role) => (
                <button
                  type="button"
                  key={role}
                  aria-pressed={role === actor}
                  onClick={() => {
                    close()
                    select(role)
                  }}
                >
                  <span className={'ac-avatar ac-' + role}>{officers[role].name[0]}</span>
                  <span>
                    <b>{officers[role].name}</b>
                    <small>{officers[role].title}</small>
                  </span>
                  {role === actor && <Check />}
                </button>
              ))}
            </div>
          )}
        </Popover>
      </TopBar>
      <div className="ac-content" key={route + actor}>
        {route === 'access' && (
          <>
            <RoleCards actor={actor} select={select} />
            <Registry state={state} send={send} />
          </>
        )}
        {route === 'clearance' && (
          <Clearance state={state} send={send} subject={subject} setSubject={setSubject} />
        )}
        {route === 'audit' && <Audit state={state} send={send} select={select} />}
      </div>
      {matrix && <Matrix actor={actor} close={() => setMatrix(false)} />}
    </>
  )
}
