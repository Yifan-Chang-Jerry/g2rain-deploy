import test from 'node:test'
import assert from 'node:assert/strict'
import { withStudioMenus, studioEntries, studioSlug, isOntologyTab } from '../shell/studio.ts'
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

test('place demo pages beside existing business pages without changing authoritative menus', () => {
  const config = sub('model_service_profile', '模型配置')
  const menus = [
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
    '模型管理',
    '工具管理',
    '本体建模',
    '知识库管理',
    '智能体管理',
    '会话管理',
  ])
  assert.equal(merged[0].key, menus[0].key)
  assert.equal(merged[0].children[1], config)
  assert.deepEqual(names(merged[0].children), ['模型广场', '模型配置', '模型微调', '用量统计'])
  assert.deepEqual(names(merged[2].children), ['本体图谱', '实体与关系', '智能体辅助构建本体'])
  assert.deepEqual(names(merged[3].children), ['知识处理', '知识脱敏', '发布管理'])
  assert.deepEqual(names(merged[4].children), ['平台智能体', '租户智能体', '工作流编排'])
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
  ])
  assert.deepEqual(names(merged), ['Models', 'Ontology', '知识库管理', 'Agents'])
  assert.deepEqual(merged[0].children, [training])
  assert.equal(merged[1].children[0], native)
  assert.deepEqual(names(merged[1].children), ['本体定义', '智能体辅助构建本体'])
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
    assert.equal(isOntologyTab(item.key), slug.startsWith('ontology'))
  }
  assert.equal(studioSlug('studio-unrecognized'), undefined)
  assert.equal(isOntologyTab('studio-ontology-other'), false)
})
