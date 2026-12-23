import * as CFB from 'cfb'
import { read, utils } from '@e965/xlsx'
import { maxLength } from './mask'

function spreadsheet(data: Uint8Array) {
  const workbook = read(data, {
    type: 'array',
    cellFormula: false,
    cellHTML: false,
    cellStyles: false,
    bookVBA: false,
  })
  const result: string[] = []
  let size = 0
  function add(line: string) {
    size += line.length + 1
    if (size > maxLength) throw Error()
    result.push(line)
  }
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name]
    if (!sheet?.['!ref']) continue
    const range = utils.decode_range(sheet['!ref'])
    if ((range.e.r - range.s.r + 1) * (range.e.c - range.s.c + 1) > 250000) throw Error()
    const rows = utils.sheet_to_json<string[]>(sheet, {
      header: 1,
      raw: false,
      defval: '',
      blankrows: false,
    })
    if (!rows.length) continue
    add('工作表 · ' + name)
    const headings = rows[0]
    const table =
      rows.length > 1 &&
      headings.length > 1 &&
      headings.some((col) => /姓名|电话|身份证|手机|银行|邮箱|地址|联系/.test(col))
    for (const row of rows.slice(table ? 1 : 0)) {
      const line = row.map((v, i) => (v && table && headings[i] ? headings[i] + '：' + v : v)).join('\t')
      if (line.trim()) add(line)
    }
  }
  return result.join('\n')
}

// MS-DOC Word 97–2003. Read the main story from the piece table only.
// Do not examine embedded objects, macros or unused bytes in the container.
function word(data: Uint8Array) {
  const file = CFB.read(data, { type: 'array' })
  const stream = (name: string) => new Uint8Array(CFB.find(file, name)?.content ?? [])
  const doc = stream('WordDocument')
  const fib = new DataView(doc.buffer)
  if (fib.getUint16(0, true) !== 0xa5ec || fib.getUint16(10, true) & 0x100) throw Error()
  const table = stream(fib.getUint16(10, true) & 0x200 ? '1Table' : '0Table')
  const view = new DataView(table.buffer)
  const length = fib.getUint32(0x4c, true)
  if (length > maxLength) throw Error()
  let pos = fib.getUint32(0x1a2, true)
  while (view.getUint8(pos) === 1) pos += 3 + view.getUint16(pos + 1, true)
  if (view.getUint8(pos) !== 2) throw Error()
  const count = (view.getUint32(pos + 1, true) - 4) / 12
  if (!Number.isInteger(count) || count < 1 || count > maxLength) throw Error()
  pos += 5
  const pieces: string[] = []
  let chars = 0
  for (let i = 0; i < count; i++) {
    const start = view.getUint32(pos + 4 * i, true)
    if (start >= length) break
    const end = Math.min(view.getUint32(pos + 4 * i + 4, true), length)
    const fc = view.getUint32(pos + 4 * (count + 1) + 8 * i + 2, true)
    const compressed = !!(fc & 0x40000000)
    const offset = (fc & 0x3fffffff) / (compressed ? 2 : 1)
    const limit = offset + (end - start) * (compressed ? 1 : 2)
    if (end < start || limit > doc.length || (chars += end - start) > maxLength) throw Error()
    pieces.push(
      new TextDecoder(compressed ? 'windows-1252' : 'utf-16le').decode(doc.subarray(offset, limit)),
    )
  }
  return pieces
    .join('')
    .replace(/[\r\x07\x0b\x0c]/g, '\n')
    .replace(/[\x00-\x08\x0e-\x1f]/g, '')
}

self.onmessage = (event: MessageEvent<{ format: string; bytes: Uint8Array }>) => {
  try {
    const { format, bytes } = event.data
    self.postMessage({ text: format === 'doc' ? word(bytes) : spreadsheet(bytes) })
  } catch {
    self.postMessage({ error: true })
  }
}
