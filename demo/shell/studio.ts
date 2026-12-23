import type { MenuItem } from '@platform/types'
import { pages } from './studio-pages'

const entries = Object.entries(pages).map(
  ([slug, title]): MenuItem => ({
    key: 'studio-' + slug,
    menuCode: 'studio-' + slug,
    title,
    type: 'main',
    routePath: '/studio/' + slug,
  }),
)

export const studioMenu: MenuItem = {
  key: 'studio',
  menuCode: 'studio',
  title: 'AI 工作台',
  type: 'group',
  children: entries,
}

export function studioSlug(key: string) {
  return entries.some((item) => item.key === key) ? key.slice('studio-'.length) : ''
}
