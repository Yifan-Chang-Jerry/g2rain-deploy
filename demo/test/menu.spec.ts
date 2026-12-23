import { expect, test } from '@playwright/test'

test('use the full China Telecom logo and keep its symbol in the compact sidebar', async ({ page }) => {
  await page.goto('/#ontology')
  const brand = page.getByRole('link', { name: '中国电信控制台' })
  const logo = brand.getByRole('img', { name: '中国电信 China Telecom' })
  await expect(logo).toBeVisible()
  const ratio = () => logo.evaluate((img) => img.clientWidth / img.clientHeight)
  await expect(logo).toHaveJSProperty('naturalWidth', 500)
  expect(await ratio()).toBeCloseTo(500 / 144, 1)
  await expect(page.locator('link[rel=icon]')).toHaveAttribute('href', /^data:image\/svg\+xml,/)
  await page.getByRole('button', { name: '收起侧栏' }).click()
  expect(await ratio()).toBeCloseTo(1, 1)
  await expect(logo).toHaveCSS('object-position', '0% 50%')
  await brand.click()
  await expect(page).toHaveURL(/#workflow$/)
})

test('offline navigation uses expandable business groups, including compact and mobile navigation', async ({
  page,
}) => {
  await page.goto('/#workflow')
  const nav = page.getByRole('navigation', { name: '主菜单' })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const link = (name: string) => nav.getByRole('link', { name, exact: true })
  await expect(nav.getByRole('button')).toHaveText([
    '组织权限',
    '模型管理',
    '本体建模',
    '知识库管理',
    '智能体管理',
  ])
  for (const [name, children] of [
    ['组织权限', ['三员权限', '密级权限', '安全审计']],
    ['模型管理', ['模型微调']],
    ['本体建模', ['本体图谱', '实体与关系', '智能构建']],
    ['知识库管理', ['知识脱敏']],
    ['智能体管理', ['工作流编排']],
  ] as const) {
    const group = nav.getByRole('group', { name, exact: true })
    await expect(group.getByRole('link')).toHaveText([...children])
  }
  await button('本体建模').click()
  await expect(link('本体图谱')).toBeHidden()
  await expect(link('工作流编排')).toBeVisible()
  await button('收起侧栏').click()
  await link('本体图谱').click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('本体图谱')
  await button('展开侧栏').click()
  await expect(button('本体建模')).toHaveAttribute('aria-expanded', 'true')
  await expect(link('本体图谱')).toHaveAttribute('aria-current', 'page')
  await link('模型微调').click()
  await expect(page).toHaveURL(/#training$/)
  await page.setViewportSize({ width: 390, height: 844 })
  await button('打开菜单').click()
  await button('知识库管理').click()
  await expect(link('知识脱敏')).toBeHidden()
  await button('知识库管理').click()
  await link('知识脱敏').click()
  await expect(page).toHaveURL(/#redaction$/)
  await expect(nav).toBeHidden()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('知识脱敏')
})

test('the assistant, ontology graph and schema edit a single model and version history', async ({
  page,
}) => {
  await page.goto('/#ontology')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const navigate = async (name: string) => {
    const link = page.getByRole('link', { name, exact: true })
    await link.click()
    await expect(link).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
  }
  await button('应用到图谱').click()
  await button('保存版本').click()
  await navigate('本体图谱')
  await expect(page.locator('.assistant')).toBeHidden()
  await expect(page.locator('.graph-entity')).toHaveCount(9)
  await expect(page.locator('.graph-rel')).toHaveCount(11)
  await navigate('实体与关系')
  await expect(page.locator('.ontology-list tbody tr')).toHaveCount(9)
  await button('关系').click()
  await expect(page.locator('.ontology-list tbody tr')).toHaveCount(11)
  await button('实体').click()
  await button('编辑 开户银行').click()
  await page.getByLabel('实体名称').fill('开户行')
  await button('保存实体').click()
  await navigate('模型微调')
  await navigate('智能构建')
  await expect(button('编辑实体 开户行')).toBeVisible()
  await expect(page.locator('.assistant')).toBeVisible()
  await page.getByTitle('版本记录').click()
  await button('恢复此版本').first().click()
  await navigate('实体与关系')
  await expect(button('编辑 开户银行')).toBeVisible()
  await expect(page.getByTitle('版本记录')).toContainText('v1.1')
})

test('switching ontology tabs via the sandbox URL keeps the changes in memory', async ({ page }) => {
  await page.route('**/panes', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<iframe src="/?embedded=1#ontology" width="1200" height="800" sandbox="allow-scripts allow-downloads"></iframe>',
    }),
  )
  await page.goto('/panes')
  const frame = page.frameLocator('iframe')
  await frame.getByRole('button', { name: '应用到图谱' }).click()
  const switchTo = async (slug: string, title: string) => {
    await page
      .locator('iframe')
      .evaluate((el, hash) => el.setAttribute('src', '/?embedded=1#' + hash), slug)
    await expect(frame.getByRole('heading', { level: 1 })).toHaveText(title)
  }
  await switchTo('ontology-schema', '实体与关系')
  await expect(frame.locator('.ontology-list tbody tr')).toHaveCount(9)
  await switchTo('ontology-graph', '本体图谱')
  await expect(frame.locator('.graph-rel')).toHaveCount(11)
  await switchTo('ontology', '智能构建')
  await expect(frame.getByText('9 个实体', { exact: true })).toBeVisible()
  await expect(frame.getByRole('navigation')).toHaveCount(0)
  expect((await page.context().storageState({ indexedDB: true })).origins).toEqual([])
})
