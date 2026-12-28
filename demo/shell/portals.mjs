// The independent management and chat shells use the same identity provider
// but have separate HTML, navigation, locale catalogs and application codes.
import { adapt } from './branding.mjs'

const admin = process.argv[3] === 'admin'
adapt('index.html', [
  [
    admin ? '谷雨G2rain-管理平台' : '谷雨G2rain-AI助手',
    admin ? '中国电信 · 管理平台' : '中国电信 · AI 助手',
  ],
  ['<link rel="icon" type="image/png" href="/favicon.png" />', '<link rel="icon" href="data:," />'],
])
adapt('shell/layout/MainLayout.vue', [
  ['    <Footer />\n', ''],
  ["import Footer from './Footer.vue'\n", ''],
])
adapt(admin ? 'shell/layout/Header.vue' : 'views/chat/ConversationList.vue', [
  [
    "import logoHeader from '@/assets/brand/logo-header.png'",
    "import logoHeader from '@/assets/brand/brand'",
  ],
  [`:alt="$t('MS_HDR_LOGO', '谷雨开源SaaS平台')"`, 'alt="中国电信 China Telecom"'],
  [
    admin ? '.logo-image {' : '.sidebar-logo {',
    (admin ? '.logo-image {' : '.sidebar-logo {') +
      '\n  background: #fff; border-radius: 3px; box-shadow: 0 0 0 3px #fff;',
  ],
])
adapt('views/auth/Logout.vue', [
  [/<h1>.*MS_HDR_LOGO.*<\/h1>/, '<h1><img :src="logo" height="44" alt="中国电信 China Telecom" /></h1>'],
  [
    '<script setup lang="ts">',
    `<script setup lang="ts">
import logo from '@/assets/brand/brand'`,
  ],
])
if (admin) {
  adapt('views/auth/Logout.vue', [
    [/\{\{ \$t\('MS_AU_LOGOUT_DESC_PREFIX'.*?\) \}\}/, '您已退出管理平台。如需退出所有应用，请访问'],
    [/\{\{ \$t\('MS_AU_IAM_LINK'.*?\) \}\}/, '中国电信统一身份认证平台'],
  ])
  // Reuse the existing account view and tab ID for the fixed management tab.
  adapt('platform/menus/shell-menus.ts', [[/  \{\n    key: 'overview',[\s\S]*?\n  \},\n/, '']])
  adapt('platform/stores/workspace.store.ts', [
    ["OVERVIEW_VIEW_ID = 'shell.overview'", "OVERVIEW_VIEW_ID = 'shell.passport'"],
    ["OVERVIEW_TAB_ID = 'tab.shell.overview'", "OVERVIEW_TAB_ID = 'tab.shell.passport'"],
    ["title: '首页',", "title: '账号管理',"],
    ["menuCode: 'main',", "menuCode: 'init-passport',"],
    ["shellPage: 'overview',", "shellPage: 'passport',"],
  ])
  adapt('runtime/api/menu.api.ts', [["return 'overview'", 'return undefined']])
  adapt('shell/index.ts', [["export { default as OverviewPage } from './pages/OverviewPage.vue'", '']])
  adapt('shell/layout/Workspace.vue', [
    ["import OverviewPage from '../pages/OverviewPage.vue'", ''],
    ['  overview: OverviewPage,', ''],
  ])
} else {
  const useLabels = [
    '<script setup lang="ts">',
    `<script setup lang="ts">
import { displayLabel } from '@/platform/labels'`,
  ]
  adapt('shell/index.ts', [["export { default as Footer } from './layout/Footer.vue'", '']])
  adapt('views/auth/Logout.vue', [
    ["import { PROJECT_NAME } from '../../shared/project'", ''],
    ['const projectName = PROJECT_NAME', ''],
  ])
  adapt('views/chat/ChatInput.vue', [
    useLabels,
    [
      "$t('CS_CHAT_DISCLAIMER', 'G2rain Chat 由 AI 生成内容，可能不准确。重要信息请核实后再使用。')",
      "displayLabel($t('CS_CHAT_DISCLAIMER', '内容由 AI 生成，重要信息请核实后再使用。'))",
    ],
  ])
  // Match the clicked suggestion to its visible text, including on old installations.
  adapt('views/chat/ChatPanel.vue', [
    useLabels,
    ["emit('send', item.promptText)", "emit('send', displayLabel(item.promptText))"],
    ['{{ item.promptText }}', '{{ displayLabel(item.promptText) }}'],
    ['props.greetingName?.trim()', "displayLabel(props.greetingName?.trim() || '')"],
  ])
  adapt('shell/layout/SidebarAccount.vue', [
    useLabels,
    [
      'return user.value.displayName || user.value.account',
      "return displayLabel(user.value.displayName || '') || user.value.account",
    ],
    ['() => organ.value?.name ||', "() => displayLabel(organ.value?.name || '') ||"],
    ['const label = item.organName ||', "const label = displayLabel(item.organName || '') ||"],
    ["sub: item.userName || ''", "sub: displayLabel(item.userName || '')"],
    ['{{ organ.name }}', '{{ displayLabel(organ.name) }}'],
  ])
}
