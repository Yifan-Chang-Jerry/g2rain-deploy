// Existing installations supply these sample names through independent Vue
// apps and locale tables. Apply presentation aliases to read-only fields only.
const labels = new Map([
  ['谷雨开源社区', '中国电信演示租户'],
  ['谷雨管理员', '演示管理员'],
  ['谷雨超管', '演示管理员'],
  ['谷雨超管角色', '演示管理角色'],
  ['谷雨匿名访客', '匿名访客'],
  ['谷雨原生', '平台内置'],
  ['G2rain built-in', 'Built-in'],
  ['G2rain標準', '標準'],
  ['G2rain官网', '平台网站'],
  ['G2rain website', 'Platform website'],
  ['G2rain公式サイト', '公式サイト'],
  ['G2rain 适合哪些客服场景？', '智能客服适合哪些业务场景？'],
  ['如何在企业环境中部署 G2rain？', '如何在企业环境中部署智能客服？'],
])

export function displayLabel(text: string) {
  const value = text.trim()
  const exact = labels.get(value)
  if (exact) return text.replace(value, exact)
  return text
    .replace(/G2rain员工/g, '平台员工')
    .replace(/谷雨开源SaaS平台 IAM系统/g, '中国电信统一身份认证平台')
    .replace(/谷雨开源SaaS平台/g, '中国电信')
    .replace(/谷雨开源SaaS\(G2rain\)/g, '中国电信')
    .replace(/谷雨開源SaaS/g, '中国電信')
    .replace(/G2rain Open SaaS Platform/g, 'China Telecom')
    .replace(/G2rain Open SaaS/g, 'China Telecom')
    .replace(/G2rain オープン SaaS プラットフォーム/g, '中国電信')
    .replace(/G2rain Chat(?= uses )/g, 'China Telecom AI Assistant')
    .replace(/G2rain Chat(?=の)/g, '中国電信 AI アシスタント')
    .replace(/G2rain Chat/g, '中国电信 AI 助手')
    .replace(/G2rain CMS 内容管理数字员工/g, 'CMS 内容管理数字员工')
    .replace(/g2rain-cms 生产数字员工/g, 'CMS 生产数字员工')
}

const fields = [
  'header',
  '.user-menu',
  '.el-dropdown-menu',
  '.el-popper',
  '.el-message-box__message',
  '.el-table__body',
  '.el-descriptions',
  '.el-select__selected-item',
  '.el-tree-node__label',
  '.el-tag',
  '.user-menu-popper',
].join(',')
const editable =
  'input, textarea, [contenteditable], [role="textbox"], pre, code, script, style, .el-textarea'

function update(node: Node) {
  const content = node.nodeValue
  if (!content || !/谷雨|g2rain/i.test(content)) return
  const parent = node instanceof Attr ? node.ownerElement : node.parentElement
  if (!parent?.closest(fields) || parent.closest(editable)) return
  const next = displayLabel(content)
  if (next !== content) node.nodeValue = next
}

function scan(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return update(root)
  if (!(root instanceof Element) || root.matches(editable)) return
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) update(walker.currentNode)
  for (const el of [root, ...root.querySelectorAll('[title], [aria-label]')]) {
    for (const key of ['title', 'aria-label']) {
      const attr = el.getAttributeNode(key)
      if (attr) update(attr)
    }
  }
}

export function observeLabels() {
  // Include menus and tooltips teleported outside the application root.
  new MutationObserver((changes) => {
    for (const change of changes) {
      if (change.type === 'childList') change.addedNodes.forEach(scan)
      else if (change.type === 'characterData') update(change.target)
      else if (change.target instanceof Element && change.attributeName) {
        const attr = change.target.getAttributeNode(change.attributeName)
        if (attr) update(attr)
      }
    }
  }).observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributeFilter: ['title', 'aria-label'],
  })
}
