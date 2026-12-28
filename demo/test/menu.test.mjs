import test from 'node:test'
import assert from 'node:assert/strict'
import {
  withStudioMenus,
  studioEntries,
  studioSlug,
  sharedWorkspace,
  landingMenu,
} from '../shell/studio.ts'
import { displayLabel } from '../shell/labels.ts'
import { groups, titles } from '../src/pages.ts'

const group = (menuCode, title, children = []) => ({
  key: 'group-' + menuCode,
  title,
  menuCode,
  type: 'group',
  children,
})
const sub = (code, title) => ({ key: code, menuCode: code, title, type: 'sub', routePath: '/' + code })
const names = (items) => items.map((item) => item.title)

test('legacy shell home routes resolve to a real studio tab without hiding sub-app routes', () => {
  const home = ['/', '/home', '/main/home'].map((routePath) => ({
    type: 'main',
    routePath,
    title: '首页',
  }))
  const native = sub('home', '业务概览')
  const menus = withStudioMenus([...home, native, group('old', '旧入口', [...home, native])])
  assert.ok(!names(menus).includes('首页'))
  assert.ok(menus.includes(native))
  assert.deepEqual(menus.find((item) => item.menuCode === 'old').children, [native])
  const target = landingMenu(menus)
  assert.equal(target.routePath, '/studio/workflow')
  assert.ok(menus.some((menu) => menu.children?.includes(target)))
  const collision = withStudioMenus([group('agent_menu', '智能体管理', [sub('native', '工作流编排')])])
  assert.notEqual(landingMenu(collision).routePath, '/studio/workflow')
  const passport = { type: 'main', key: 'init-passport', routePath: '/passport' }
  assert.equal(landingMenu([group('init', '初始化', [passport])]), passport)
})

test('display aliases cover sample names, prompts and remote translations, leaving technical codes intact', () => {
  assert.equal(displayLabel(' 谷雨开源社区 '), ' 中国电信演示租户 ')
  assert.equal(displayLabel('谷雨超管角色'), '演示管理角色')
  assert.equal(displayLabel('G2rain 适合哪些客服场景？'), '智能客服适合哪些业务场景？')
  assert.equal(displayLabel('如何在企业环境中部署 G2rain？'), '如何在企业环境中部署智能客服？')
  for (const label of [
    'G2rain Chat 由 AI 生成内容',
    'G2rain Chat uses AI',
    'G2rain Chatの回答',
    '谷雨原生',
  ]) {
    assert.doesNotMatch(displayLabel(label), /g2rain|谷雨/i)
  }
  for (const label of ['g2rain-main-shell', 'G2RAIN_MODEL', '/g2rain/', '谷雨时节', '客户自定义']) {
    assert.equal(displayLabel(label), label)
  }
})

test('place demo pages beside existing business pages without changing authoritative menus', () => {
  const config = sub('model_service_profile', '模型配置')
  const model = sub('permission_model', '权限模型')
  const menus = [
    group('dept_management_menu', '组织权限', [model]),
    group('model_menu', '模型管理', [sub('catalog', '模型广场'), config, sub('usage', '用量统计')]),
    group('tool_menu', '工具管理'),
    group('knowledge', '知识库管理', [sub('knowledge_task', '知识处理'), sub('release', '发布管理')]),
    group('agent_menu', '智能体管理', [
      sub('platform_agent', '平台智能体'),
      sub('custom_agent', '租户智能体'),
    ]),
    group('conversation_menu', '会话管理'),
  ]
  const snapshot = structuredClone(menus)
  const merged = withStudioMenus(menus)
  assert.deepEqual(menus, snapshot)
  assert.deepEqual(names(merged), [
    '组织权限',
    '模型管理',
    '工具管理',
    '本体建模',
    '知识库管理',
    '智能体管理',
    '会话管理',
  ])
  const [department, ...business] = merged
  assert.equal(department.key, menus[0].key)
  assert.equal(department.children[0], model)
  assert.deepEqual(names(department.children), ['权限模型', '三员权限', '密级权限', '安全审计'])
  assert.equal(business[0].key, menus[1].key)
  assert.equal(business[0].children[1], config)
  assert.deepEqual(names(business[0].children), ['模型广场', '模型配置', '模型微调', '用量统计'])
  assert.deepEqual(names(business[2].children), ['本体图谱', '实体与关系', '智能构建'])
  assert.deepEqual(names(business[3].children), ['知识处理', '知识脱敏', '发布管理'])
  assert.deepEqual(names(business[4].children), ['平台智能体', '租户智能体', '工作流编排'])
  assert.deepEqual(withStudioMenus(merged), merged)
})

test('reuse native ontology tools, translated groups and native equivalents', () => {
  const native = sub('domain_entities', '本体定义')
  const training = sub('native_training', '模型微调')
  const merged = withStudioMenus([
    group('model_menu', 'Models', [training]),
    group('ontology', 'Ontology', [native]),
    group('knowledge_custom', '知识库管理', [
      sub('custom_process', '知识处理'),
      sub('later', '发布管理'),
    ]),
    group('agent_menu', 'Agents'),
    group('dept_management_menu', 'Organization', [sub('audit_native', '安全审计')]),
  ])
  assert.deepEqual(names(merged), ['Models', 'Ontology', '知识库管理', 'Agents', 'Organization'])
  assert.deepEqual(names(merged[4].children), ['安全审计', '三员权限', '密级权限'])
  assert.deepEqual(merged[0].children, [training])
  assert.equal(merged[1].children[0], native)
  assert.deepEqual(names(merged[1].children), ['本体定义', '智能构建'])
  assert.deepEqual(names(merged[2].children), ['知识处理', '知识脱敏', '发布管理'])
  assert.equal(merged[3].children[0].routePath, '/studio/workflow')
  assert.deepEqual(withStudioMenus(merged), merged)
})

test('missing business groups contain only the same local pages as the offline menu', () => {
  const merged = withStudioMenus([])
  assert.deepEqual(
    names(merged),
    groups.map((group) => group.title),
  )
  const leaves = merged.flatMap((group) => group.children)
  assert.deepEqual(
    leaves.map((item) => item.title),
    groups.flatMap((group) => group.routes.map((route) => titles[route])),
  )
  assert.equal(new Set(leaves.map((item) => item.key)).size, studioEntries.length)
  for (const item of leaves) {
    const slug = studioSlug(item.key)
    assert.equal(item.type, 'main')
    assert.equal(item.title, titles[slug])
    assert.equal(item.routePath, '/studio/' + slug)
    const expected = slug.startsWith('ontology')
      ? 'ontology'
      : ['access', 'clearance', 'audit'].includes(slug)
        ? 'access'
        : undefined
    assert.equal(sharedWorkspace(item.key), expected)
  }
  assert.equal(studioSlug('studio-unrecognized'), undefined)
  assert.equal(sharedWorkspace('studio-ontology-other'), undefined)
})
