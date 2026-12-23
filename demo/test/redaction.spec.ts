import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { strToU8, zipSync } from 'fflate'
import * as xlsx from '@e965/xlsx'
import * as cfb from 'cfb'

// All files are synthetic. Tests never open an operator's documents.
const mobile = '13800002345'
const source = '患者姓名：测试员，联系电话：' + mobile + '，邮箱：demo@example.com'
const select = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true })
const fixture = (name: string, buffer: Buffer) => ({
  name,
  mimeType: 'application/octet-stream',
  buffer,
})
function spreadsheet(format: 'xls' | 'xlsx') {
  const workbook = xlsx.utils.book_new()
  xlsx.utils.book_append_sheet(
    workbook,
    xlsx.utils.aoa_to_sheet([
      ['姓名', '手机号码'],
      ['测试员', mobile],
    ]),
    '理赔支付',
  )
  return xlsx.write(workbook, { type: 'buffer', bookType: format })
}
function legacyDoc() {
  const file = cfb.utils.cfb_new()
  const doc = Buffer.alloc(4096)
  const table = Buffer.alloc(4096)
  doc.writeUInt16LE(0xa5ec)
  doc.writeUInt32LE(source.length, 0x4c)
  doc.writeUInt32LE(32, 0x1a2)
  doc.write(source, 512, 'utf16le')
  table[32] = 2
  table.writeUInt32LE(16, 33)
  table.writeUInt32LE(source.length, 41)
  table.writeUInt32LE(512, 47)
  cfb.utils.cfb_add(file, 'WordDocument', doc)
  cfb.utils.cfb_add(file, '0Table', table)
  return cfb.write(file, { type: 'buffer' })
}
function xmlZip(path: string, body: string) {
  return Buffer.from(zipSync({ [path]: strToU8(body) }))
}
async function pdf(page: Page) {
  await page.setContent('<p>Contact ' + mobile + ' at demo@example.com</p>')
  return page.pdf()
}

test('read text documents locally inside a sandbox and leave no request or browser storage', async ({
  page: p,
}) => {
  const pdfBuffer = await pdf(p)
  await p.route('**/harness', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<iframe sandbox="allow-scripts allow-downloads" width="1250" height="760" src="/?embedded=1#redaction"></iframe>',
    }),
  )
  await p.goto('/harness')
  const app = p.frameLocator('iframe')
  await expect(app.getByRole('heading', { name: '知识脱敏' })).toBeVisible()
  const requests: string[] = []
  p.on('request', (r) => {
    if (!r.url().startsWith('blob:')) requests.push(r.url())
  })
  const files = [
    fixture('回访.txt', Buffer.from(source)),
    fixture(
      '收费.ofd',
      xmlZip(
        'Doc_0/Pages/Page_0/Content.xml',
        '<ofd:Page xmlns:ofd="http://www.ofdspec.org/2016"><ofd:TextObject><ofd:TextCode>' +
          source +
          '</ofd:TextCode></ofd:TextObject></ofd:Page>',
      ),
    ),
    fixture(
      '委托书.docx',
      xmlZip(
        'word/document.xml',
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>' +
          source.slice(0, 17) +
          '</w:t></w:r><w:r><w:t>' +
          source.slice(17) +
          '</w:t></w:r></w:p></w:body></w:document>',
      ),
    ),
    fixture('委托书.doc', legacyDoc()),
    fixture('支付.xlsx', spreadsheet('xlsx')),
    fixture('赔付.xls', spreadsheet('xls')),
    fixture('申请.pdf', pdfBuffer),
  ]
  for (const file of files) {
    const input = app.locator('input[type=file]')
    await input.setInputFiles(file)
    await expect(app.locator('.file-choose')).toHaveText(file.name)
    await expect(input).toHaveValue('')
    const body = app.locator('.doc-text')
    await expect(body).toContainText('138****2345')
    await expect(body).not.toContainText(mobile)
    if (!file.name.endsWith('.pdf')) await expect(body).toContainText('测**')
  }
  await app.getByRole('button', { name: '完成并清除' }).click()
  await app.getByRole('button', { name: '确认清除' }).click()
  await expect(app.locator('.doc-text')).toHaveCount(0)
  expect(requests).toEqual([])
  expect((await p.context().storageState({ indexedDB: true })).origins).toEqual([])
})
test('review annotations, apply custom rules and export only the reviewed text', async ({ page: p }) => {
  await p.goto('/#redaction')
  await p
    .locator('input[type=file]')
    .setInputFiles(fixture('含隐私信息.txt', Buffer.from(source + '。来自安澜医院。再次致电 ' + mobile)))
  await expect(p.locator('.doc-text mark')).toHaveCount(4)
  await select(p, '脱敏策略').click()
  await p.getByRole('switch', { name: '启用自定义词' }).click()
  await p.getByLabel('自定义关键词').fill('安澜医院')
  await p.getByLabel('电子邮箱处理方式').selectOption('remove')
  await select(p, '应用策略').click()
  await expect(p.locator('.doc-text')).toContainText('【自定义词】')
  await expect(p.locator('.doc-text')).not.toContainText('安澜医院')
  await p.locator('.review-legend button').filter({ hasText: '手机号码' }).click()
  await expect(p.locator('.hit-list .hit')).toHaveCount(2)
  await p.locator('.hit-main').first().click()
  await expect(p.locator('mark.current')).toContainText('138****2345')
  await p.locator('mark.current').click()
  await p.getByLabel('替换为').fill('[已隐藏电话]')
  await p.getByLabel('同时修改文中相同的识别结果').check()
  await select(p, '保存修改').click()
  await expect(p.locator('.doc-text mark').filter({ hasText: '已隐藏电话' })).toHaveCount(2)
  await select(p, '忽略此项').first().click()
  await expect(p.locator('.doc-text mark.skipped')).toHaveText(mobile)
  await select(p, '恢复脱敏').click()
  await select(p, '脱敏结果').click()
  const output = await p.locator('.doc-text').innerText()
  expect(output).not.toMatch(/13800002345|demo@|测试员|安澜医院/)
  await select(p, '导出结果').click()
  const download = p.waitForEvent('download')
  await select(p, '导出 TXT').click()
  const file = await download
  expect(file.suggestedFilename()).toBe('脱敏结果.txt')
  expect(readFileSync(await file.path(), 'utf8')).toBe('\ufeff' + output)
  await expect(p.locator('.doc-text')).toHaveCount(0)
  await expect(p.locator('body')).not.toContainText(mobile)
})
test('manual marking, switch-away cleanup, corrupt input and empty state', async ({ page: p }) => {
  await p.goto('/#redaction')
  await select(p, '粘贴文本').click()
  await p.locator('dialog textarea').fill('内部代号 明月计划，限内部传阅')
  await select(p, '自动脱敏').click()
  await select(p, '手动标注').click()
  await p.locator('.doc-text').evaluate((el) => {
    const node = el.firstChild!
    const range = document.createRange()
    range.setStart(node, 5)
    range.setEnd(node, 9)
    getSelection()!.removeAllRanges()
    getSelection()!.addRange(range)
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  })
  await select(p, '添加标注').click()
  await expect(p.locator('.doc-text')).toContainText('内部代号 ******')
  await p.getByRole('link', { name: '工作流编排' }).click()
  await p.getByRole('link', { name: '知识脱敏' }).click()
  await expect(p.locator('.doc-text')).not.toContainText('明月计划')
  await expect(p.locator('.doc-text')).toContainText('住院医疗理赔申请书')
  await p.locator('input[type=file]').setInputFiles(fixture('损坏的文件.pdf', Buffer.from('Not a PDF')))
  await expect(p.getByRole('alert')).toContainText('未能解析文档')
  await expect(select(p, '导出结果')).toBeDisabled()
  await expect(p.locator('.doc-text')).toHaveCount(0)
  await select(p, '切换示例文档').click()
  await select(p, '理赔支付明细.xlsx').click()
  await expect(p.locator('.doc-text')).toContainText('住院医疗赔付清单')
  await expect(p.locator('.doc-text')).not.toContainText('6222000011112222333')
})

test('standalone HTML works offline and its downloadable files can be re-imported', async ({
  page: p,
}) => {
  const { unzipSync } = await import('fflate')
  await p.context().setOffline(true)
  const network: string[] = []
  p.on('request', (r) => {
    if (!r.url().startsWith('blob:')) network.push(r.url())
  })
  await p.setContent(readFileSync('dist/index.html', 'utf8'), { waitUntil: 'load' })
  await expect(p.locator('.node-card')).toHaveCount(8)
  await p.getByRole('link', { name: '知识脱敏' }).click()
  await select(p, '切换示例文档').click()
  const download = p.waitForEvent('download')
  await select(p, '下载示例文件包').click()
  const files = unzipSync(readFileSync(await (await download).path()))
  expect(Object.keys(files)).toHaveLength(5)
  let count = 0
  for (const [name, raw] of Object.entries(files)) {
    await p.locator('input[type=file]').setInputFiles(fixture(name, Buffer.from(raw)))
    await expect(p.locator('.file-choose')).toHaveText(name)
    await expect(p.locator('.doc-head .tag')).toHaveCount(0)
    await expect(p.locator('.doc-text')).toContainText('138****1234')
    await expect(p.locator('.doc-text')).not.toContainText(
      /\d{11}|陈雨桐|周远航|沈文静|林晓溪|徐安|夏宇|赵明|6222 0000|上海市浦东新区|江苏省苏州/,
    )
    count += await p.locator('.doc-text mark').count()
  }
  expect(count).toBe(53)
  expect(network).toEqual([])
})
