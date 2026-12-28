import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'

// The release workflow builds the three entry points before npm test.
// Offline-only development does not need to check out the upstream shells.
const build = new URL('../.build/', import.meta.url)
const skip = !existsSync(new URL('console/index.html', build))
test(
  'published shells use the supplied logo and exclude the original landing page and footer',
  { skip },
  () => {
    for (const [name, title] of [
      ['main', '控制台'],
      ['admin', '管理平台'],
      ['chat', 'AI 助手'],
    ]) {
      const dir = new URL(name === 'main' ? 'console/' : `portals/${name}/`, build)
      const html = readFileSync(new URL('index.html', dir), 'utf8')
      assert.ok(html.includes(`<title>中国电信 · ${title}</title>`))
      assert.ok(html.includes(`src="/${name}/assets/`))
      const assets = new URL('assets/', dir)
      const code = readdirSync(assets)
        .filter((file) => file.endsWith('.js'))
        .map((file) => readFileSync(new URL(file, assets), 'utf8'))
        .join('\n')
      assert.ok(code.includes('中国电信 China Telecom'))
      assert.ok(
        !/github\.com\/g2rain|www\.g2rain\.com|g2rain_developer|开源 SaaS 平台|MS_FTR_COPY/i.test(code),
        name,
      )
    }
  },
)
