import assert from 'node:assert/strict'
import test from 'node:test'
import {
  apply,
  can,
  duties,
  evaluateAccess,
  grades,
  initialState,
  levels,
  officers,
  pending,
  reviewed,
  roles,
  teams,
} from '../src/access/policy.ts'

const now = Date.UTC(2026, 11, 23)
const init = () => initialState(now)
const userId = 'E-1026'
const resourceId = 'R-003'
const reason = '理赔复核'
const request = { kind: 'request', userId, to: 2, reason }
const switchTo = (state, role) => apply(state, { kind: 'switch', role }).state
function step(state, command) {
  const result = apply(state, command)
  assert.ok(result.ok, result.message)
  return result.state
}

test('each management duty belongs to exactly one of the three distinct officers', () => {
  assert.deepEqual(roles, ['system', 'security', 'auditor'])
  assert.equal(new Set(roles.map((r) => officers[r].id)).size, 3)
  const scenarios = {
    create: ['system', { name: '张巍', team: teams[0] }],
    toggle: ['system', { userId, reason }],
    request: ['system', { userId, to: 2, reason }],
    approve: ['security', { requestId: 'SQ-003', pass: true, reason }],
    classify: ['security', { resourceId, to: 1, reason }],
    audit: ['auditor', {}],
    review: ['auditor', { eventId: 'SJ-0007', reason }],
    export: ['auditor', { ids: ['SJ-0007'] }],
  }
  assert.deepEqual(Object.keys(scenarios), Object.keys(duties))
  for (const [kind, [owner, payload]] of Object.entries(scenarios)) {
    assert.deepEqual(
      roles.filter((r) => can(r, kind)),
      [owner],
    )
    for (const actor of roles) {
      const before = { ...init(), actor }
      const snapshot = structuredClone(before)
      const result = apply(before, { kind, ...payload })
      assert.deepEqual(before, snapshot)
      assert.equal(result.ok, actor === owner)
      assert.equal(result.state.events[0].role, actor)
      if (actor !== owner) {
        assert.equal(result.state.events[0].result, '拒绝')
        assert.deepEqual({ ...result.state, events: result.state.events.slice(1) }, snapshot)
      }
    }
  }
  for (const role of ['admin', 'root', 'superuser', 'system,security', null, undefined]) {
    assert.equal(apply(init(), { kind: 'switch', role }).ok, false)
    assert.equal(can(role, 'approve'), false)
  }
  assert.equal(can('system', 'deleteAudit'), false)
  assert.equal(apply(init(), { kind: 'deleteAudit' }).ok, false)
})

test('all sixteen clearance combinations also require an enabled account and matching scope', () => {
  assert.deepEqual(levels, ['不涉密', '秘密', '机密', '绝密'])
  const { users, resources } = init()
  for (const u of grades)
    for (const f of grades) {
      const user = { ...users[0], level: u }
      const file = { ...resources[2], level: f }
      assert.equal(evaluateAccess(user, file).allowed, u >= f)
      assert.equal(evaluateAccess(user, { ...file, team: '全员' }).allowed, u >= f)
      assert.equal(evaluateAccess(user, { ...file, team: teams[1] }).allowed, false)
      assert.equal(evaluateAccess({ ...user, enabled: false }, file).allowed, false)
    }
  for (const level of [-1, 4, undefined]) {
    assert.equal(evaluateAccess({ ...users[0], level }, resources[0]).allowed, false)
    assert.equal(evaluateAccess(users[2], { ...resources[0], level }).allowed, false)
  }
})

test('business provisioning always starts at the lowest level and never creates or changes an officer', () => {
  const state = init()
  const create = { kind: 'create', team: teams[0], name: ' 张巍 ' }
  for (const name of ['陈 屿', '周宁', '沈岚', '超级管理员', 'root', 'Admin', '林晓雨', '··', '']) {
    assert.equal(apply(state, { ...create, name }).ok, false)
  }
  for (const { id } of Object.values(officers)) {
    assert.equal(apply(state, { kind: 'toggle', userId: id, reason }).ok, false)
    assert.equal(apply(state, { ...request, userId: id }).ok, false)
    assert.equal(apply(state, { kind: 'verify', userId: id, resourceId }).ok, false)
  }
  assert.equal(apply(state, { ...create, team: '全员' }).ok, false)
  const result = step(state, { ...create, level: 3, role: 'system' })
  assert.deepEqual(result.users[0], {
    id: 'E-1027',
    name: '张巍',
    team: teams[0],
    level: 0,
    enabled: true,
  })
  assert.equal(apply(result, create).ok, false)
})

test('a personnel request takes effect only after independent approval and never expands team scope', () => {
  const verify = { kind: 'verify', userId, resourceId }
  const denied = apply(init(), verify)
  assert.equal(denied.ok, false)
  assert.equal(denied.state.events[0].result, '拒绝')
  for (const to of [1, -1, 4]) assert.equal(apply(denied.state, { ...request, to }).ok, false)
  assert.equal(apply(denied.state, { ...request, reason: '   ' }).ok, false)
  const submitted = step(denied.state, request)
  const item = pending(submitted, userId)
  assert.equal(item.by, officers.system.id)
  assert.equal(apply(submitted, verify).ok, false)
  assert.equal(apply(submitted, request).ok, false)
  const approve = { kind: 'approve', requestId: item.id, pass: true, reason }
  assert.equal(apply(submitted, approve).ok, false)
  const next = switchTo(submitted, 'security')
  assert.equal(apply({ ...next, queue: [{ ...item, by: officers.security.id }] }, approve).ok, false)
  const approved = step(next, approve)
  assert.equal(approved.queue[0].reviewer, officers.security.id)
  assert.equal(approved.users[0].level, 2)
  assert.equal(apply(approved, approve).ok, false)
  assert.ok(apply(approved, verify).ok)
  assert.equal(apply(approved, { ...verify, resourceId: 'R-006' }).ok, false)
  const tightened = step(approved, { kind: 'classify', resourceId, to: 3, reason })
  assert.equal(apply(tightened, verify).ok, false)
  assert.equal(tightened.users[0].level, 2)
  assert.equal(apply(tightened, { kind: 'classify', resourceId, to: 4, reason }).ok, false)
})

test('rejection and suspension leave the previous level intact and invalidate pending requests', () => {
  const initial = init()
  const item = initial.queue[0]
  const decision = { kind: 'approve', requestId: item.id, pass: false, reason }
  const rejected = step(switchTo(initial, 'security'), decision)
  assert.equal(rejected.queue[0].state, '已驳回')
  assert.deepEqual(rejected.users, initial.users)
  assert.equal(rejected.events[0].result, '驳回')
  const toggle = { kind: 'toggle', userId: item.userId, reason }
  const stopped = step(initial, toggle)
  assert.equal(stopped.queue[0].state, '已撤销')
  assert.equal(apply(stopped, { ...request, userId: item.userId, to: 3 }).ok, false)
  const restored = step(stopped, toggle)
  assert.deepEqual(restored.users, initial.users)
  assert.equal(apply(switchTo(restored, 'security'), { ...decision, pass: true }).ok, false)
  assert.ok(apply(restored, { ...request, userId: item.userId, to: 3 }).ok)
})

test('review and export append new audit entries without altering the original or allowing a second review', () => {
  const start = switchTo(init(), 'auditor')
  const eventId = 'SJ-0007'
  const review = { kind: 'review', eventId, reason }
  const reviewedState = step(start, review)
  assert.deepEqual(reviewedState.events.slice(1), start.events)
  assert.equal(reviewed(reviewedState, eventId).detail, reason)
  for (const id of [eventId, 'SJ-0006', 'invalid'])
    assert.equal(apply(reviewedState, { ...review, eventId: id }).ok, false)
  for (const ids of [[], ['invalid']])
    assert.equal(apply(reviewedState, { kind: 'export', ids }).ok, false)
  const exported = step(reviewedState, { kind: 'export', ids: [eventId] })
  assert.deepEqual(exported.events.slice(1), reviewedState.events)
  assert.equal(exported.events[0].action, '导出审计记录')
  assert.equal(reviewed(init(), eventId), undefined)
})
