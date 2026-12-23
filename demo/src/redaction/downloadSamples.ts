// Include only our five reviewed, fictional examples. Never include user-provided files.
import { zipSync } from 'fflate'
import txt from '../../examples/01-客户回访记录.txt?url&inline'
import pdf from '../../examples/02-住院医疗理赔申请书.pdf?url&inline'
import docx from '../../examples/03-保险理赔委托书.docx?url&inline'
import xlsx from '../../examples/04-理赔支付明细.xlsx?url&inline'
import ofd from '../../examples/05-医疗收费电子票据.ofd?url&inline'
import { downloadBlob } from '../ui'
import { examples } from './samples'

export function downloadSamples() {
  const files: Record<string, Uint8Array> = {}
  for (const [index, url] of [pdf, txt, docx, xlsx, ofd].entries()) {
    const raw = url.slice(url.indexOf(',') + 1)
    const data = url.slice(0, url.indexOf(',')).endsWith(';base64')
      ? Uint8Array.from(atob(raw), (c) => c.charCodeAt(0))
      : new TextEncoder().encode(decodeURIComponent(raw))
    files[examples[index].name] = data
  }
  downloadBlob(
    '理赔脱敏演示样例.zip',
    new Blob([new Uint8Array(zipSync(files))], { type: 'application/zip' }),
  )
}
