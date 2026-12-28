import type { MenuItem } from '@platform/types'
import { groups, titles, workspace, type Route } from '../src/pages.ts'

const routes = Object.keys(titles) as Route[]
const entry = (route: Route): MenuItem => ({
  key: 'studio-' + route,
  menuCode: 'studio-' + route,
  title: titles[route],
  type: 'main',
  routePath: '/studio/' + route,
})
export const studioEntries = routes.map(entry)

export function studioSlug(key: string) {
  return routes.find((route) => 'studio-' + route === key)
}

export function sharedWorkspace(key: string) {
  const route = studioSlug(key)
  const group = route && workspace(route)
  return group === 'ontology' || group === 'access' ? group : undefined
}

// Use an actual menu item so a native workflow entry or an unavailable demo
// never causes an extra tab or routes to a screen outside the returned menu.
export function landingMenu(menus: MenuItem[]): MenuItem {
  const pages = menus.flatMap((menu) => menu.children ?? [menu])
  const local = pages.filter((item) => item.type === 'main' && item.routePath && studioSlug(item.key))
  const target =
    local.find((item) => studioSlug(item.key) === 'workflow') ??
    local[0] ??
    pages.find((item) => item.type === 'main' && item.routePath === '/passport')
  if (!target) throw new Error('未找到可用的控制台入口')
  return target
}

export function isHomePath(path: string) {
  return ['/', '/main', '/main/', '/home', '/home/', '/main/home', '/main/home/'].includes(path)
}

function withoutHome(menus: MenuItem[]): MenuItem[] {
  return menus.flatMap((item) => {
    if (item.children?.length) {
      const children = withoutHome(item.children)
      return children.length ? [{ ...item, children }] : []
    }
    return item.type === 'main' && isHomePath(item.routePath ?? '') ? [] : [item]
  })
}

function isGroup(menu: MenuItem, code: string, title: string) {
  if (menu.type !== 'group') return false
  if (menu.menuCode === code || menu.title === title) return true
  if (code === 'ontology_menu') return menu.menuCode === 'ontology' || menu.title === '本体管理'
  return code === 'model_menu' && menu.title === '模型配置'
}

// Use the server's own group (including its key and translated title) wherever
// available. Add only the demo links, never grant or replace a business page.
export function withStudioMenus(menus: MenuItem[]): MenuItem[] {
  const result = withoutHome(menus)
  for (const group of groups) {
    let index = result.findIndex((item) => isGroup(item, group.code, group.title))
    const parent = result[index]
    const children = [...(parent?.children ?? [])]
    // The public release lacks an ontology module. Expose our graph and schema
    // editors there, but leave existing native ontology tools in charge.
    const hasNativeOntology =
      group.code === 'ontology_menu' && children.some((child) => !studioSlug(child.key))
    for (const route of group.routes) {
      if (hasNativeOntology && route !== 'ontology') continue
      const item = entry(route)
      if (children.some((child) => child.key === item.key || child.title === item.title)) continue
      const after =
        route === 'training'
          ? { code: 'model_service_profile', title: '模型配置' }
          : route === 'redaction'
            ? { code: 'knowledge_task', title: '知识处理' }
            : undefined
      const anchor = after
        ? children.findIndex((child) => child.menuCode === after.code || child.title === after.title)
        : -1
      children.splice(anchor < 0 ? children.length : anchor + 1, 0, item)
    }
    if (parent) {
      result[index] = { ...parent, children }
    } else {
      // Insert missing groups at their normal position, without reordering existing items.
      const later = groups.slice(groups.indexOf(group) + 1)
      index = result.findIndex(
        (item) =>
          later.some((next) => isGroup(item, next.code, next.title)) ||
          isGroup(item, 'conversation_menu', '会话管理'),
      )
      result.splice(index < 0 ? result.length : index, 0, {
        key: 'studio-group-' + group.code,
        menuCode: group.code,
        title: group.title,
        type: 'group',
        children,
      })
    }
  }
  return result
}
