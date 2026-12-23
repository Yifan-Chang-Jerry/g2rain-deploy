// Adapt only the pinned shell's default menus, authenticated router and native tab panes.
// Fail on unexpected upstream changes instead of silently producing a partial integration.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.argv[2]
function adapt(path, changes) {
  const file = join(root, 'src', path)
  let source = readFileSync(file, 'utf8')
  for (const [anchor, replacement] of changes) {
    if (source.split(anchor).length !== 2)
      throw new Error('Unexpected main-shell source: ' + path + ' / ' + anchor)
    source = source.replace(anchor, replacement)
  }
  writeFileSync(file, source)
}
copyFileSync('src/pages.ts', join(root, 'src/platform/studio-pages.ts'))
copyFileSync('shell/studio.ts', join(root, 'src/platform/studio.ts'))
copyFileSync('shell/StudioFrame.vue', join(root, 'src/shell/pages/StudioFrame.vue'))

adapt('runtime/boot/page.boot.ts', [
  [
    "import { watch } from 'vue';",
    "import { watch } from 'vue';\nimport { studioMenu } from '@platform/studio';",
  ],
  ['return [homeMenu, initMenu];', 'return [homeMenu, studioMenu, initMenu];'],
])
adapt('shell/route-map.ts', [
  [
    'import type { IRouteMap,',
    "import { studioMenu } from '@platform/studio';\nimport type { IRouteMap,",
  ],
  [
    "  ['/home']: () => import('@/shell/pages/Workspace.vue'),",
    `  ['/home']: () => import('@/shell/pages/Workspace.vue'),
  ...Object.fromEntries((studioMenu.children ?? []).map(item => [
    item.routePath, () => import('@/shell/pages/StudioFrame.vue'),
  ])),`,
  ],
])
adapt('shell/components/Menu.vue', [
  ['<el-menu :default-active=', `<el-menu :default-openeds="['studio']" :default-active=`],
  [
    '</style>',
    `.app-menu :deep(.studio-group .el-menu-item) {
  padding-left: 26px !important;
  padding-right: 6px;
  font-size: 13px;
  height: 46px;
}
.app-menu :deep(.studio-group .el-menu-item.is-active) { background: #eef5ff; }
</style>`,
  ],
])
adapt('shell/components/MenuItem.vue', [
  ['<el-sub-menu v-if=', `<el-sub-menu :class="{ 'studio-group': menuItem.key === 'studio' }" v-if=`],
  [
    '<el-icon :size="18"><MenuIcon /></el-icon>\n    <span>',
    `<el-icon :size="18"><component :is="studioIcons[menuItem.key] || MenuIcon" /></el-icon>
    <span>`,
  ],
  [
    "import { Menu as MenuIcon } from '@element-plus/icons-vue';",
    `import { Menu as MenuIcon, Share, Connection, Lock, Cpu } from '@element-plus/icons-vue';
const studioIcons: Record<string, typeof MenuIcon> = {
  'studio-workflow': Share, 'studio-ontology': Connection, 'studio-redaction': Lock, 'studio-training': Cpu,
};`,
  ],
])
adapt('shell/layout/TabBar.vue', [
  [
    `<template v-if="tab.type === 'main'">`,
    `<StudioFrame
        v-if="tab.type === 'main' && studioSlug(tab.key)"
        :page="studioSlug(tab.key)"
        :title="tab.title"
        :active="tab.key === activeTabKeyModel"
      />
      <template v-else-if="tab.type === 'main'">`,
  ],
  [
    'import MicroAppPage from',
    `import { studioSlug } from '@platform/studio';
import StudioFrame from '@/shell/pages/StudioFrame.vue';
import MicroAppPage from`,
  ],
])
