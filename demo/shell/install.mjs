import { copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { adapt } from './branding.mjs'

const root = process.argv[2]
copyFileSync('src/pages.ts', join(root, 'src/platform/studio-pages.ts'))
copyFileSync('shell/studio.ts', join(root, 'src/platform/studio.ts'))
copyFileSync('shell/StudioFrame.vue', join(root, 'src/shell/pages/StudioFrame.vue'))

adapt('index.html', [
  ['<title>谷雨G2rain-控制台</title>', '<title>中国电信 · 控制台</title>'],
  ['<link rel="icon" type="image/png" href="/favicon.png" />', '<link rel="icon" href="data:," />'],
])
adapt('shell/layout/MainLayout.vue', [
  ['\n    <!-- 页脚 -->\n    <Footer />\n', ''],
  ["import Footer from './Footer.vue';\n", ''],
])
adapt('views/auth/Logout.vue', [
  [
    "{{ $t('MS_HDR_LOGO', '谷雨开源SaaS平台') }}",
    '<img :src="logo" height="44" alt="中国电信 China Telecom" />',
  ],
  [
    "import { ref, onMounted, onUnmounted } from 'vue';",
    "import logo from '@/assets/brand/brand';\nimport { ref, onMounted, onUnmounted } from 'vue';",
  ],
  [
    "{{ $t('MS_AU_LOGOUT_DESC_PREFIX', '感谢您使用 谷雨开源SaaS平台。您的账户已在本应用退出，如果要彻底退出请访问') }}",
    '您已退出控制台。如需退出所有应用，请访问',
  ],
  ["{{ $t('MS_AU_IAM_LINK', '谷雨开源SaaS平台 IAM系统') }}", '中国电信统一身份认证平台'],
])
adapt('shell/layout/Header.vue', [
  [
    'const router = useRouter();',
    `import { useTabStore } from '@platform/stores';
import { studioSlug } from '@platform/studio';
const tabStore = useTabStore();
const router = useRouter();`,
  ],
  [
    '<span class="username">{{ displayName }}</span>',
    '<span class="username">{{ studioSlug(tabStore.activeTabKey) ? "登录账号" : displayName }}</span>',
  ],
  [
    "import logoHeader from '@/assets/brand/logo-header.png';",
    "import logoHeader from '@/assets/brand/brand';",
  ],
  [`:alt="$t('MS_HDR_LOGO', '谷雨开源SaaS平台')"`, 'alt="中国电信 China Telecom"'],
  [
    'height: 36px;',
    `height: 40px;
  background: #fff;
  border-radius: 3px;
  box-shadow: 0 0 0 4px #fff;`,
  ],
])
adapt('platform/studio.ts', [["'../src/pages.ts'", "'./studio-pages'"]])
adapt('runtime/boot/page.boot.ts', [
  [
    "import { watch } from 'vue';",
    "import { watch } from 'vue';\nimport { landingMenu, withStudioMenus } from '@platform/studio';",
  ],
  [/    const homeMenu: MenuItem = \{[^}]+\};/, ''],
  ['return [homeMenu, initMenu];', 'return [initMenu];'],
  ['const defaultMenu = defaultMenus[0];', ''],
  ['menuStore.setDefaultMenu(defaultMenu);', 'menuStore.setDefaultMenu(landingMenu(finalMenuList));'],
  ['const menuList = await getMenuList();', 'const menuList = withStudioMenus(await getMenuList());'],
])
// Keep the old SSO landing URL until the menu and any saved deep link are
// resolved. Never insert a pinned page in front of a restored business tab.
adapt('shell/layout/Sidebar.vue', [
  [
    "import { useRoute } from 'vue-router';",
    `import { useRoute, useRouter } from 'vue-router';
import { isDeepLinkLeavingGateway } from '@runtime/navigation/sub-app-redirect';
import { isHomePath } from '@platform/studio';
const router = useRouter();`,
  ],
  [
    /watchEffect\(\(\) => \{[\s\S]*?\n\}\);/,
    `watchEffect(() => {
  if (!menuStore.initialized || !isHomePath(route.path)) return;
  if (isDeepLinkLeavingGateway() || tabStore.activeTab?.isSubTab()) return;
  const path = tabStore.activeTab?.routePath || menuStore.defaultMenu?.routePath;
  if (path) void router.replace(path);
});`,
  ],
])
// The shell registers demo routes before its async menu arrives. Restoring an
// already matched route otherwise skips tab creation on refresh. Resolve only
// actual demo menu items, after the normal login and menu checks have passed.
adapt('runtime/navigation/sub-app-redirect.ts', [
  [/function openHomeTab\(\): void \{[\s\S]*?\n\}/, ''],
  ['  openHomeTab();\n', ''],
  [
    "import type { MenuItem } from '@platform/types';",
    "import type { MenuItem } from '@platform/types';\nimport { isHomePath, studioSlug } from '@platform/studio';",
  ],
  [
    'let pending = consumeReturnUrl();',
    `let pending = consumeReturnUrl();
  if (pending || !tabStore.activeTabKey) {
    const target = pending || window.location.pathname;
    const rawPath = parseRedirectGateway(target)?.targetFullPath ?? target;
    const path = stripActiveRule(getContextPath(), splitPathAndSuffix(rawPath).pathname);
    const menu = useMenuStore();
    const legacy = isHomePath(path);
    const item = legacy ? menu.defaultMenu : findMainMenuItemByRoutePath(menu.menuItems, path);
    if (item?.routePath && (legacy || studioSlug(item.key))) {
      pending = item.routePath;
    }
  }`,
  ],
])
adapt('shell/index.ts', [["export { default as Workspace } from './pages/Workspace.vue';", '']])
adapt('shell/route-map.ts', [
  [
    'import type { IRouteMap,',
    "import { studioEntries } from '@platform/studio';\nimport type { IRouteMap,",
  ],
  [
    "  ['/']: () => import('@/shell/pages/Workspace.vue'),\n  ['/home']: () => import('@/shell/pages/Workspace.vue'),",
    `  ...Object.fromEntries(studioEntries.map(item => [
    item.routePath, () => import('@/shell/pages/StudioFrame.vue'),
  ])),`,
  ],
  ["title: path === '/' || path === '/home' ? '首页' : '',", "title: '',"],
  [
    'return routes;',
    `return [
    { path: '/home', alias: '/', component: { render: () => null }, meta: { requiresAuth: true } },
    ...routes,
  ];`,
  ],
])
adapt('shell/components/Menu.vue', [
  ['<el-menu :default-active=', '<el-menu ref="studioMenu" :default-active='],
  [
    "import { computed } from 'vue';",
    `import { computed, nextTick, ref, watch } from 'vue';
import { studioSlug } from '@platform/studio';`,
  ],
  [
    '</script>',
    `
// After a refresh or a tab switch the selected item can be below the fold.
const studioMenu = ref<{ $el: HTMLElement }>();
watch([activeKey, () => props.menuItems], async ([key]) => {
  if (!studioSlug(key)) return;
  await nextTick();
  studioMenu.value?.$el.querySelector('.studio-entry.is-active')
    ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}, { immediate: true, flush: 'post' });
</script>`,
  ],
  [
    '</style>',
    `.app-menu :deep(.el-menu-item.studio-entry) {
  padding-right: 5px;
}
.app-menu :deep(.el-menu-item.studio-entry.studio-long-title) {
  font-size: 13px;
}
.app-menu :deep(.el-menu-item.studio-entry.is-active) { background: var(--el-color-primary-light-9); }
</style>`,
  ],
])
adapt('shell/components/MenuItem.vue', [
  [
    '<el-menu-item v-else',
    `<el-menu-item :class="{ 'studio-entry': !!studioIcons[menuItem.key], 'studio-long-title': menuItem.title.length > 8 }" v-else`,
  ],
  [
    '<el-icon :size="18"><MenuIcon /></el-icon>\n    <span>',
    `<el-icon :size="18"><component :is="studioIcons[menuItem.key] || MenuIcon" /></el-icon>
    <span>`,
  ],
  [
    "import { Menu as MenuIcon } from '@element-plus/icons-vue';",
    `import { Menu as MenuIcon, Share, Connection, Lock, Cpu, Grid, MagicStick, User, Key, Tickets } from '@element-plus/icons-vue';
const studioIcons: Record<string, typeof MenuIcon> = {
  'studio-access': User, 'studio-clearance': Key, 'studio-audit': Tickets,
  'studio-workflow': Share, 'studio-ontology': MagicStick, 'studio-redaction': Lock,
  'studio-training': Cpu, 'studio-ontology-graph': Connection, 'studio-ontology-schema': Grid,
};`,
  ],
])
adapt('shell/layout/TabBar.vue', [
  ["router.push({ path: '/home' });", "router.replace({ path: '/home' });"],
  [
    `<template v-if="tab.type === 'main'">`,
    `<StudioFrame
        v-if="tab.type === 'main' && studioSlug(tab.key) && !sharedWorkspace(tab.key)"
        :page="studioSlug(tab.key)"
        :title="tab.title"
        :active="tab.key === activeTabKeyModel"
      />
      <template v-else-if="tab.type === 'main' && !sharedWorkspace(tab.key)">`,
  ],
  // A hash change switches views in the same sandbox. Keep ontology edits and
  // permission requests local to their respective workspaces, never in storage.
  [
    '</el-tabs>',
    `  <StudioFrame
      v-for="[group, current] in sharedTabs"
      :key="group"
      v-show="current.key === activeTabKeyModel"
      :active="current.key === activeTabKeyModel"
      :page="studioSlug(current.key)"
      :title="current.title"
      style="position: absolute; inset: 0"
    />
  </el-tabs>`,
  ],
  [
    'import MicroAppPage from',
    `import { studioSlug, sharedWorkspace } from '@platform/studio';
import StudioFrame from '@/shell/pages/StudioFrame.vue';
import MicroAppPage from`,
  ],
  [
    'const tabs = computed(() => tabStore.tabList);',
    `const tabs = computed(() => tabStore.tabList);
const sharedTabs = computed(() => {
  const panes = new Map<string, (typeof tabs.value)[number]>();
  for (const tab of tabs.value) {
    const group = sharedWorkspace(tab.key);
    if (group && (!panes.has(group) || tab.key === tabStore.activeTabKey)) panes.set(group, tab);
  }
  return [...panes];
});`,
  ],
])
