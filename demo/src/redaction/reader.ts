import { LocalMaps } from './pdfMaps'
import { unzipSync } from 'fflate'
import OfficeReader from './office.worker?worker&inline'
import { maxLength } from './mask'

export const extensions = ['txt', 'pdf', 'docx', 'doc', 'xlsx', 'xls', 'ofd']
export const accept = extensions.map((ext) => '.' + ext).join(',')
const maxBytes = 10 * 1024 * 1024
const tooLarge = '文件内容过多，请分成较小的文档后再导入'
const cannotRead = '未能解析文档。请检查文件格式和密码，或直接粘贴文本'
class InputError extends Error {}

function plain(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('gb18030', { fatal: true }).decode(bytes)
  }
}

function archive(bytes: Uint8Array, want: RegExp) {
  let size = 0,
    entries = 0
  return unzipSync(bytes, {
    filter: (entry) => {
      size += entry.originalSize
      if (++entries > 4000 || size > 32 * 1024 * 1024) throw new InputError(tooLarge)
      return want.test(entry.name)
    },
  })
}

function xmlFile(doc: Uint8Array) {
  const body = plain(doc)
  if (/<!DOCTYPE|<!ENTITY/i.test(body)) throw Error()
  const root = new DOMParser().parseFromString(body, 'application/xml')
  if (root.querySelector('parsererror')) throw Error()
  return root
}

function xmlText(bytes: Uint8Array, format: string) {
  if (format === 'docx') {
    const file = archive(bytes, /^word\/document\.xml$/)['word/document.xml']
    if (!file) throw Error()
    const doc = xmlFile(file)
    const lines = Array.from(doc.getElementsByTagNameNS('*', 'p'), (p) =>
      Array.from(p.getElementsByTagNameNS('*', 't'), (t) => t.textContent).join(''),
    )
    return lines.join('\n')
  }
  const ofd = archive(bytes, /(?:^|\/)Pages?\/[^/]+\/Content\.xml$/i)
  return Object.keys(ofd)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map((name) => {
      const page = xmlFile(ofd[name])
      return Array.from(page.getElementsByTagNameNS('*', 'TextObject'), (item) =>
        Array.from(item.getElementsByTagNameNS('*', 'TextCode'), (code) => code.textContent).join(''),
      ).join('\n')
    })
    .join('\n\n')
}

async function pdfText(bytes: Uint8Array, signal: AbortSignal) {
  const [pdfjs, { default: PdfReader }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?worker&inline'),
  ])
  signal.throwIfAborted()
  const port = new PdfReader()
  const worker = pdfjs.PDFWorker.create({ port })
  const job = pdfjs.getDocument({
    data: bytes,
    worker,
    verbosity: 0,
    BinaryDataFactory: LocalMaps,
    useSystemFonts: true,
    disableFontFace: true,
    useWorkerFetch: false,
    useWasm: false,
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
    stopAtErrors: true,
  })
  const abort = () => {
    void job.destroy().catch(() => {})
    worker.destroy()
    port.terminate()
  }
  signal.addEventListener('abort', abort, { once: true })
  try {
    const pdf = await job.promise
    if (pdf.numPages > 120) throw new InputError(tooLarge)
    let text = ''
    for (let i = 1; i <= pdf.numPages; i++) {
      signal.throwIfAborted()
      const page = await pdf.getPage(i)
      const content = await page.getTextContent()
      for (const item of content.items) {
        if ('str' in item) text += item.str + (item.hasEOL ? '\n' : '')
        if (text.length > maxLength) throw new InputError(tooLarge)
      }
      text += '\n'
      page.cleanup()
    }
    return text
  } finally {
    signal.removeEventListener('abort', abort)
    abort()
  }
}

function legacyOrSheet(bytes: Uint8Array, format: string, signal: AbortSignal) {
  const ole = bytes[0] === 0xd0 && bytes[1] === 0xcf
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b
  if (format === 'xlsx' && zip)
    archive(bytes, /^$/) // bound expansion before handing the archive to SheetJS
  else if (!ole || format === 'xlsx') throw Error()
  return new Promise<string>((resolve, reject) => {
    const worker = new OfficeReader()
    const done = () => {
      worker.terminate()
      signal.removeEventListener('abort', cancel)
    }
    const cancel = () => {
      done()
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
    worker.onmessage = (event) => {
      done()
      if (event.data.error) reject(Error())
      else resolve(event.data.text)
    }
    worker.onerror = (event) => {
      event.preventDefault()
      done()
      reject(Error())
    }
    worker.postMessage({ bytes, format }, [bytes.buffer])
  })
}

export async function readLocal(file: File, signal: AbortSignal): Promise<string> {
  const format = file.name.split('.').pop()?.toLowerCase() || ''
  if (!extensions.includes(format)) throw new InputError('请选择 TXT、PDF、Word、Excel 或 OFD 文件')
  if (file.size > maxBytes) throw new InputError('文件超过 10 MB，请分段处理')
  if (file.size === 0) throw new InputError('文件为空，请选择其他文档')
  const bytes = new Uint8Array(await file.arrayBuffer())
  try {
    signal.throwIfAborted()
    const text = await (async () => {
      switch (format) {
        case 'txt':
          return plain(bytes)
        case 'docx':
        case 'ofd':
          return xmlText(bytes, format)
        case 'pdf':
          return pdfText(bytes, signal)
        default:
          return legacyOrSheet(bytes, format, signal)
      }
    })()
    signal.throwIfAborted()
    if (!text.trim()) throw new InputError('没有可读取的文字。图片和扫描件需要先进行 OCR 识别')
    if (text.length > maxLength) throw new InputError(tooLarge)
    if (text.includes('\0')) throw new InputError(cannotRead)
    return text.replace(/\r\n?/g, '\n').trim()
  } catch (error) {
    // Never forward a parser error that may contain the user's document.
    if (error instanceof InputError) throw error
    throw new InputError(cannotRead)
  } finally {
    if (bytes.byteLength) bytes.fill(0)
  }
}
