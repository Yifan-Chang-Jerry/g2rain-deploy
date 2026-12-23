// Synthetic demo data only. Management duties and business access are deliberately disjoint.
export const levels = ['不涉密', '秘密', '机密', '绝密'] as const
export type Level = 0 | 1 | 2 | 3
export const grades: Level[] = [0, 1, 2, 3]
export const teams = ['理赔运营组', '医学审核组', '风险分析组'] as const
export type Team = (typeof teams)[number]

export const officers = {
  system: {
    id: 'SYS-001',
    name: '陈屿',
    title: '系统管理员',
    duty: '开通、停用业务账号，提交人员密级申请',
  },
  security: {
    id: 'SEC-001',
    name: '周宁',
    title: '安全保密管理员',
    duty: '审批人员密级，核定资料密级',
  },
  auditor: {
    id: 'AUD-001',
    name: '沈岚',
    title: '安全审计员',
    duty: '独立查阅操作记录，复核异常访问',
  },
} as const
export type Role = keyof typeof officers
export const roles = Object.keys(officers) as Role[]

// The same rules drive the UI, the duty matrix and the action boundary.
export const duties = {
  create: ['开通业务账号', 'system'],
  toggle: ['启用、停用业务账号', 'system'],
  request: ['发起人员密级申请', 'system'],
  approve: ['审批人员密级', 'security'],
  classify: ['调整资料密级', 'security'],
  audit: ['查阅审计记录', 'auditor'],
  review: ['复核拒绝记录', 'auditor'],
  export: ['导出审计记录', 'auditor'],
} as const
export type Duty = keyof typeof duties
export const can = (role: Role, duty: Duty) =>
  roles.includes(role) && Object.hasOwn(duties, duty) && duties[duty][1] === role

export type Person = { id: string; name: string; team: Team; level: Level; enabled: boolean }
export type Resource = { id: string; name: string; team: Team | '全员'; level: Level; kind: string }
export type Application = {
  id: string
  userId: string
  from: Level
  to: Level
  reason: string
  by: string
  submitted: number
  state: '待审批' | '已通过' | '已驳回' | '已撤销'
  conclusion?: string
  reviewer?: string
  finished?: number
}
export type Event = {
  id: string
  at: number
  role: Role
  action: string
  target: string
  result: '成功' | '拒绝' | '驳回'
  detail: string
  related?: string
}
export type State = {
  actor: Role
  users: Person[]
  resources: Resource[]
  queue: Application[]
  events: Event[]
}
export type Command =
  | { kind: 'switch'; role: Role }
  | { kind: 'create'; name: string; team: Team }
  | { kind: 'toggle'; userId: string; reason: string }
  | { kind: 'request'; userId: string; to: Level; reason: string }
  | { kind: 'approve'; requestId: string; pass: boolean; reason: string }
  | { kind: 'classify'; resourceId: string; to: Level; reason: string }
  | { kind: 'verify'; userId: string; resourceId: string }
  | { kind: 'audit' }
  | { kind: 'review'; eventId: string; reason: string }
  | { kind: 'export'; ids: string[] }

export function initialState(now = Date.now()): State {
  const ago = (minutes: number) => now - minutes * 60_000
  const users: Person[] = [
    { id: 'E-1026', name: '林晓雨', team: '理赔运营组', level: 1, enabled: true },
    { id: 'E-1025', name: '何远', team: '医学审核组', level: 2, enabled: true },
    { id: 'E-1024', name: '许知行', team: '风险分析组', level: 3, enabled: true },
    { id: 'E-1023', name: '蒋悦', team: '理赔运营组', level: 0, enabled: true },
    { id: 'E-1022', name: '周明轩', team: '理赔运营组', level: 2, enabled: true },
    { id: 'E-1021', name: '吴静', team: '医学审核组', level: 1, enabled: false },
  ]
  const resources: Resource[] = [
    { id: 'R-001', name: '理赔服务指南', kind: '知识文档', team: '全员', level: 0 },
    { id: 'R-002', name: '客户回访记录', kind: '知识文档', team: '理赔运营组', level: 1 },
    { id: 'R-003', name: '高额理赔复核单', kind: '知识文档', team: '理赔运营组', level: 2 },
    { id: 'R-004', name: '重大赔案专项调查报告', kind: '知识文档', team: '理赔运营组', level: 3 },
    { id: 'R-005', name: '住院医疗审核样本', kind: '训练数据集', team: '医学审核组', level: 1 },
    { id: 'R-006', name: '医疗费用核验规则', kind: '本体模型', team: '医学审核组', level: 2 },
    { id: 'R-007', name: '异常赔付识别策略', kind: '工作流', team: '风险分析组', level: 3 },
  ]
  return {
    actor: 'system',
    users,
    resources,
    queue: [
      {
        id: 'SQ-003',
        userId: 'E-1025',
        from: 2,
        to: 3,
        by: officers.system.id,
        submitted: ago(9),
        state: '待审批',
        reason: '参与重大医疗赔案联合审核，申请调整人员密级。',
      },
      {
        id: 'SQ-002',
        userId: 'E-1023',
        from: 0,
        to: 1,
        by: officers.system.id,
        submitted: ago(23),
        state: '待审批',
        reason: '承担理赔回访工作，需要核对客户回访记录。',
      },
      {
        id: 'SQ-001',
        userId: 'E-1022',
        from: 1,
        to: 2,
        by: officers.system.id,
        submitted: ago(1440),
        state: '已通过',
        reason: '参与高额理赔复核。',
        conclusion: '已核实复核岗位与工作范围。',
        reviewer: officers.security.id,
        finished: ago(180),
      },
    ],
    events: [
      {
        id: 'SJ-0007',
        at: ago(5),
        role: 'system',
        action: '访问验证',
        target: '林晓雨 · 高额理赔复核单',
        result: '拒绝',
        detail: '人员密级为秘密，低于资料密级机密。',
      },
      {
        id: 'SJ-0006',
        at: ago(9),
        role: 'system',
        action: '密级申请',
        target: '何远 · SQ-003',
        result: '成功',
        detail: '机密 → 绝密。参与重大医疗赔案联合审核。',
      },
      {
        id: 'SJ-0005',
        at: ago(23),
        role: 'system',
        action: '密级申请',
        target: '蒋悦 · SQ-002',
        result: '成功',
        detail: '不涉密 → 秘密。承担理赔回访工作。',
      },
      {
        id: 'SJ-0004',
        at: ago(45),
        role: 'system',
        action: '停用账号',
        target: '吴静 · E-1021',
        result: '成功',
        detail: '人员转岗，暂停原业务访问。',
      },
      {
        id: 'SJ-0003',
        at: ago(115),
        role: 'security',
        action: '访问验证',
        target: '许知行 · 住院医疗审核样本',
        result: '拒绝',
        detail: '风险分析组不在资料授权范围内。',
      },
      {
        id: 'SJ-0002',
        at: ago(180),
        role: 'security',
        action: '密级审批',
        target: '周明轩 · SQ-001',
        result: '成功',
        detail: '秘密 → 机密。已核实复核岗位与工作范围。',
      },
      {
        id: 'SJ-0001',
        at: ago(1440),
        role: 'system',
        action: '密级申请',
        target: '周明轩 · SQ-001',
        result: '成功',
        detail: '秘密 → 机密。参与高额理赔复核。',
      },
    ],
  }
}

export function evaluateAccess(user: Person, file: Resource) {
  const scope = file.team === '全员' || file.team === user.team
  const clearance =
    grades.includes(user.level) && grades.includes(file.level) && user.level >= file.level
  const allowed = user.enabled && scope && clearance
  const explanation = !user.enabled
    ? '业务账号已停用。'
    : !scope
      ? user.team + '不在该资料的授权范围内。'
      : !clearance
        ? '人员密级为' + levels[user.level] + '，低于资料密级' + levels[file.level] + '。'
        : '账号已启用，业务范围匹配，人员密级满足要求。'
  return { scope, clearance, allowed, explanation }
}

export function pending(state: State, id: string) {
  return state.queue.find((item) => item.userId === id && item.state === '待审批')
}
export function reviewed(state: State, id: string) {
  return state.events.find((event) => event.related === id)
}

export function nameError(users: Person[], name: string) {
  const value = name.trim()
  if (!/^[\p{L}][\p{L}· ]{0,18}[\p{L}]$/u.test(value)) return '请输入 2 至 20 字的姓名'
  const normalized = (s: string) => s.replace(/ /g, '').toLowerCase()
  const key = normalized(value)
  if (users.some((u) => normalized(u.name) === key)) return '该人员已存在，请更换姓名'
  if (roles.some((r) => officers[r].name === key) || /管理员|审计员|admin|root/i.test(key))
    return '该姓名与管理身份冲突，请使用业务人员姓名'
  return ''
}

type Outcome = { state: State; ok: boolean; message: string }
export function apply(state: State, cmd: Command, now = Date.now()): Outcome {
  const { actor, users, resources, queue, events } = state
  const officer = officers[actor]
  const invalid = (message: string) => ({ state, ok: false, message })
  function log(
    action: string,
    target: string,
    detail: string,
    changes: Partial<State> = {},
    result: Event['result'] = '成功',
    related?: string,
  ): Outcome {
    const event: Event = {
      id: 'SJ-' + String(events.length + 1).padStart(4, '0'),
      at: now,
      role: actor,
      action,
      target,
      result,
      detail,
      related,
    }
    return {
      state: { ...state, ...changes, events: [event, ...events] },
      ok: result !== '拒绝',
      message: result === '拒绝' ? detail : action + (result === '驳回' ? '已驳回' : '成功'),
    }
  }
  if (cmd.kind === 'switch') {
    if (!roles.includes(cmd.role) || actor === cmd.role) return invalid('请选择其他演示账号')
    return log(
      '切换演示账号',
      officers[cmd.role].name,
      officer.title + ' → ' + officers[cmd.role].title,
      { actor: cmd.role },
    )
  }
  if (cmd.kind !== 'verify' && !can(actor, cmd.kind)) {
    return log('权限校验', duties[cmd.kind]?.[0] ?? '未知操作', '当前岗位无此权限。', {}, '拒绝')
  }
  const reason = 'reason' in cmd ? cmd.reason.trim() : ''
  if ('reason' in cmd && (!reason || reason.length > 100)) return invalid('请填写 1 至 100 字的说明')
  const user = 'userId' in cmd ? users.find((person) => person.id === cmd.userId) : undefined
  const resource = 'resourceId' in cmd ? resources.find((item) => item.id === cmd.resourceId) : undefined
  const change = (before: Level, after: Level) => levels[before] + ' → ' + levels[after] + '。' + reason
  const number = (value: number) => String(value).padStart(3, '0')
  switch (cmd.kind) {
    case 'create': {
      const name = cmd.name.trim()
      const error = nameError(users, name)
      if (error) return invalid(error)
      if (!teams.includes(cmd.team)) return invalid('请选择业务组')
      const added: Person = {
        id: 'E-' + (1021 + users.length),
        name,
        team: cmd.team,
        level: 0,
        enabled: true,
      }
      return log('新增人员', name + ' · ' + added.id, cmd.team + '，初始密级为不涉密。', {
        users: [added, ...users],
      })
    }
    case 'toggle': {
      if (!user) return invalid('仅可操作业务账号')
      const cancel = user.enabled && pending(state, user.id)
      return log(
        user.enabled ? '停用账号' : '启用账号',
        user.name + ' · ' + user.id,
        reason + (cancel ? '。同步撤销 ' + cancel.id : ''),
        {
          users: users.map((u) => (u === user ? { ...u, enabled: !u.enabled } : u)),
          queue: queue.map((item) =>
            item === cancel
              ? { ...item, state: '已撤销', finished: now, conclusion: '账号停用，申请自动撤销。' }
              : item,
          ),
        },
      )
    }
    case 'request': {
      if (!user?.enabled || pending(state, user.id))
        return invalid('请选择已启用且没有待审申请的业务账号')
      if (!grades.includes(cmd.to) || cmd.to === user.level) return invalid('请选择不同的人员密级')
      const next: Application = {
        id: 'SQ-' + number(queue.length + 1),
        userId: user.id,
        by: officer.id,
        from: user.level,
        to: cmd.to,
        reason,
        submitted: now,
        state: '待审批',
      }
      return log('密级申请', user.name + ' · ' + next.id, change(next.from, next.to), {
        queue: [next, ...queue],
      })
    }
    case 'approve': {
      const item = queue.find((req) => req.id === cmd.requestId)
      if (!item || item.state !== '待审批' || item.by === officer.id)
        return invalid('申请不可审批，禁止自审或重复审批')
      const person = users.find((u) => u.id === item.userId)
      if (!person?.enabled || person.level !== item.from || !grades.includes(item.to))
        return invalid('人员状态已变更，请重新申请')
      return log(
        '密级审批',
        person.name + ' · ' + item.id,
        change(item.from, item.to),
        {
          users: users.map((u) => (u === person && cmd.pass ? { ...u, level: item.to } : u)),
          queue: queue.map((q) =>
            q === item
              ? {
                  ...item,
                  state: cmd.pass ? '已通过' : '已驳回',
                  reviewer: officer.id,
                  finished: now,
                  conclusion: reason,
                }
              : q,
          ),
        },
        cmd.pass ? '成功' : '驳回',
      )
    }
    case 'classify': {
      if (!resource || !grades.includes(cmd.to) || cmd.to === resource.level)
        return invalid('请选择不同的资料密级')
      return log('资料定密', resource.name, change(resource.level, cmd.to), {
        resources: resources.map((r) => (r === resource ? { ...r, level: cmd.to } : r)),
      })
    }
    case 'verify': {
      if (!user || !resource) return invalid('请选择业务人员和资料')
      const check = evaluateAccess(user, resource)
      return log(
        '访问验证',
        user.name + ' · ' + resource.name,
        check.explanation +
          ' ' +
          user.team +
          ' / ' +
          levels[user.level] +
          '，资料范围为' +
          resource.team +
          ' / ' +
          levels[resource.level] +
          '。',
        {},
        check.allowed ? '成功' : '拒绝',
      )
    }
    case 'audit':
      return log('查阅审计记录', '安全审计', '仅查阅记录，不修改原始事件。')
    case 'review': {
      const event = events.find((e) => e.id === cmd.eventId)
      if (!event || event.result !== '拒绝' || reviewed(state, event.id))
        return invalid('仅可复核尚未处理的拒绝记录')
      return log('审计复核', event.target, reason, {}, '成功', event.id)
    }
    case 'export':
      if (!cmd.ids.length || cmd.ids.some((id) => !events.some((e) => e.id === id)))
        return invalid('没有可导出的记录')
      return log('导出审计记录', '安全审计', '导出当前筛选的 ' + cmd.ids.length + ' 条记录。')
  }
}
