// Adapt the pinned shell's branding, loaded menus, authenticated router and native tab panes.
// Fail on unexpected upstream changes instead of silently producing a partial integration.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.argv[2]
export function adapt(path, changes) {
  const file = path === 'index.html' ? join(root, path) : join(root, 'src', path)
  let source = readFileSync(file, 'utf8')
  for (const [anchor, replacement] of changes) {
    if (source.split(anchor).length !== 2)
      throw new Error('Unexpected shell source: ' + path + ' / ' + anchor)
    source = source.replace(anchor, replacement)
  }
  writeFileSync(file, source)
}
for (const asset of ['brand.ts', 'china-telecom.png']) {
  copyFileSync(join('src', asset), join(root, 'src/assets/brand', asset))
}

copyFileSync('shell/labels.ts', join(root, 'src/platform/labels.ts'))
if (process.argv[3] !== 'chat') {
  adapt('main.ts', [
    [
      "import 'element-plus/dist/index.css'",
      "import 'element-plus/dist/index.css'\nimport { observeLabels } from './platform/labels'\nobserveLabels()",
    ],
  ])
}
