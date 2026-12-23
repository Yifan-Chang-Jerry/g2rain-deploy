import { Fragment, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import {
  AlertCircle,
  Check,
  Download,
  Eraser,
  FileLock2,
  FileUp,
  Highlighter,
  LockKeyhole,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  TextCursorInput,
  Upload,
} from 'lucide-react'
import { TopBar, Dialog, Segments, Field, Loader, useToast } from '../ui'
import {
  detect,
  output,
  maxLength,
  template,
  categories,
  type Hit,
  type Edit,
  type Span,
  type Policy,
} from './mask'
import { examples, type DocumentText } from './samples'
import { readLocal, accept } from './reader'
import { color, PolicyDialog, Samples, ReviewPanel, EditDialog, ExportDialog } from './Review'
import './redaction.css'

type Mode = 'marked' | 'original' | 'result'
const modes = [
  ['marked', '标注预览'],
  ['original', '查看原文'],
  ['result', '脱敏结果'],
] as const

function Paste({ submit, close }: { submit: (text: string) => void; close: () => void }) {
  const [text, set] = useState('')
  return (
    <Dialog
      title="粘贴文本"
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            取消
          </button>
          <button
            className="btn primary"
            disabled={!text.trim() || text.length > maxLength}
            onClick={() => submit(text.trim())}
          >
            自动脱敏
          </button>
        </>
      }
    >
      <Field label="待处理文本" hint={'已输入 ' + text.length + ' 字，最多 20 万字'}>
        <textarea
          value={text}
          autoComplete="off"
          autoFocus
          rows={10}
          placeholder="将文档文字粘贴到这里"
          onChange={(e) => set(e.target.value)}
          spellCheck={false}
        />
      </Field>
    </Dialog>
  )
}

function formattedSample(text: string) {
  return text
    .split(/(^[一二三]、[^\n]+|^住院医疗理赔申请书$|^安澜保险  \/  理赔服务中心$)/gm)
    .map((part, index) => {
      if (index % 2 === 0) return part
      const title = part === '住院医疗理赔申请书'
      return (
        <span
          key={index}
          className={title ? 'doc-title' : part.startsWith('安澜') ? 'doc-overline' : 'doc-section'}
        >
          {part}
        </span>
      )
    })
}

function MarkedDocument({
  text,
  hits,
  current,
  edit,
  sample,
}: {
  text: string
  hits: Hit[]
  sample?: boolean
  current?: string
  edit: (h: Hit) => void
}) {
  let offset = 0
  return (
    <>
      {hits.map((hit) => {
        const before = text.slice(offset, hit.start)
        offset = hit.end
        return (
          <Fragment key={hit.id}>
            {sample ? formattedSample(before) : before}
            <mark
              role="button"
              tabIndex={0}
              id={'mark-' + hit.id}
              title={categories[hit.kind].label + ' · 点击修改'}
              className={(current === hit.id ? 'current ' : '') + (hit.skip ? 'skipped' : '')}
              style={color(hit.kind)}
              onClick={() => edit(hit)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  edit(hit)
                }
              }}
            >
              {hit.skip ? hit.original : hit.replacement || '已移除'}
            </mark>
          </Fragment>
        )
      })}
      {text.slice(offset)}
    </>
  )
}

export default function Redaction() {
  const [doc, setDoc] = useState<DocumentText | undefined>(examples[0])
  const [policy, setPolicy] = useState(template)
  const [mode, setMode] = useState<Mode>('marked')
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const [manual, setManual] = useState<Span[]>([])
  const [active, setActive] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [drag, setDrag] = useState(false)
  const [selected, setSelected] = useState<Span>()
  const [modal, setModal] = useState<'policy' | 'paste' | 'export' | 'clear'>()
  const [editing, setEditing] = useState<Hit>()
  const [counter, setCounter] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const reading = useRef<AbortController | null>(null)
  const original = useRef<HTMLDivElement>(null)
  const toast = useToast()

  const { hits, result, error } = useMemo(() => {
    if (!doc) return { hits: [], result: '', error: '' }
    try {
      const hits = detect(doc.text, policy, manual, edits)
      return { hits, result: output(doc.text, hits), error: '' }
    } catch (error) {
      return { hits: [], result: '', error: (error as Error).message }
    }
  }, [doc, policy, manual, edits])

  function dismiss() {
    setModal(undefined)
    setEditing(undefined)
  }
  function reset(next?: DocumentText) {
    reading.current?.abort()
    reading.current = null
    if (input.current) input.current.value = ''
    window.getSelection()?.removeAllRanges()
    setCounter((v) => v + 1)
    setBusy(false)
    setProblem('')
    setDoc(next)
    setMode('marked')
    setEdits({})
    setManual([])
    setActive(undefined)
    setSelected(undefined)
    dismiss()
    setDrag(false)
  }
  useEffect(() => {
    function unload() {
      reset()
      setPolicy(template())
    }
    window.addEventListener('pagehide', unload)
    return () => {
      reading.current?.abort()
      window.removeEventListener('pagehide', unload)
    }
  }, [])

  async function importFile(file: File) {
    reset()
    const controller = new AbortController()
    reading.current = controller
    setBusy(true)
    const timer = window.setTimeout(() => {
      controller.abort()
      if (reading.current === controller) {
        setBusy(false)
        setProblem('读取超时，请尝试较小的文件，或粘贴文本')
      }
    }, 25000)
    try {
      const text = await readLocal(file, controller.signal)
      if (!controller.signal.aborted) {
        reset({ text, name: file.name })
        toast('已在本地完成自动识别')
      }
    } catch (e) {
      if (!controller.signal.aborted)
        setProblem(e instanceof DOMException ? '无法读取文件，请重新选择' : (e as Error).message)
    } finally {
      clearTimeout(timer)
      if (reading.current === controller) {
        reading.current = null
        setBusy(false)
      }
    }
  }
  function drop(e: DragEvent) {
    e.preventDefault()
    setDrag(false)
    const files = e.dataTransfer.files
    if (files.length === 1) void importFile(files[0])
    else toast('请一次选择一个文档', true)
  }
  function changeMode(next: Mode) {
    setMode(next)
    setSelected(undefined)
    window.getSelection()?.removeAllRanges()
  }
  function trackSelection() {
    const selection = window.getSelection()
    if (!original.current || !selection?.rangeCount || selection.isCollapsed)
      return setSelected(undefined)
    const range = selection.getRangeAt(0)
    if (!original.current.contains(range.commonAncestorContainer)) return setSelected(undefined)
    const preceding = range.cloneRange()
    preceding.selectNodeContents(original.current)
    preceding.setEnd(range.startContainer, range.startOffset)
    const start = preceding.toString().length
    if (!range.toString().trim()) return setSelected(undefined)
    setSelected({ start, end: start + range.toString().length, kind: 'manual' })
  }
  function mark() {
    if (mode !== 'original') {
      changeMode('original')
      toast('在原文中选中文字后点击「添加标注」')
      return
    }
    if (!selected) {
      toast('请先在原文中选中要脱敏的文字', true)
      return
    }
    if (hits.some((h) => h.start < selected.end && h.end > selected.start)) {
      toast('所选范围与已有标注重叠，请直接编辑已有标注', true)
      return
    }
    setManual([...manual, selected])
    locate('manual-' + selected.start + '-' + selected.end)
    toast('已新增手动标注')
  }
  function locate(id: string) {
    changeMode('marked')
    setActive(id)
    requestAnimationFrame(() =>
      document.getElementById('mark-' + id)?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
    )
  }
  function edit(hit: Hit) {
    locate(hit.id)
    setEditing(hit)
  }
  function update(id: string, update?: Edit, all = false) {
    const hit = hits.find((h) => h.id === id)
    const next = { ...edits }
    for (const item of hits) {
      if (item.id !== id && (!all || item.original !== hit?.original)) continue
      if (update) next[item.id] = { ...next[item.id], ...update }
      else delete next[item.id]
    }
    setEdits(next)
    dismiss()
    locate(id)
  }
  function apply(next: Policy) {
    setPolicy(next)
    changeMode('marked')
    setActive(undefined)
    dismiss()
    toast('已应用「' + next.name + '」')
  }
  const configure = () => setModal('policy')
  const pick = () => input.current?.click()
  return (
    <div
      className="redaction"
      onDragOver={(e) => {
        e.preventDefault()
        if (e.dataTransfer.types.includes('Files')) setDrag(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false)
      }}
      onDrop={drop}
    >
      <TopBar
        title="知识脱敏"
        info={
          <>
            <span className="privacy-tag">
              <LockKeyhole />
              仅本地处理
            </span>
            <small className="document-types">支持 TXT、PDF、Word、Excel、OFD</small>
          </>
        }
      >
        <button className="btn" onClick={configure}>
          <SlidersHorizontal />
          脱敏策略
        </button>
        <button className="btn" title="可导入 TXT、PDF、Word、Excel、OFD 或直接拖到页面" onClick={pick}>
          <Upload />
          导入文件
        </button>
        <button className="btn primary" disabled={!doc || !!error} onClick={() => setModal('export')}>
          <Download />
          导出结果
        </button>
      </TopBar>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        aria-label="导入本地文件"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) void importFile(file)
        }}
      />
      <div className="redaction-body">
        {doc ? (
          <div className="review-layout">
            <div className="document card">
              <div className="doc-head">
                <div className="row file-meta">
                  <Samples doc={doc} choose={reset} />
                  {doc.sample && <span className="tag blue">示例</span>}
                </div>
                <Segments items={modes} value={mode} onChange={changeMode} label="文档视图" />
              </div>
              <div className="between doc-actions">
                <div className="row">
                  {error ? (
                    <span className="inline danger">
                      <AlertCircle />
                      {error}
                    </span>
                  ) : (
                    <span className="inline green">
                      <Check />
                      识别完成
                    </span>
                  )}
                  <small>{doc.text.length} 字</small>
                </div>
                <div className="row">
                  <button className="link" onClick={() => setModal('paste')}>
                    <TextCursorInput />
                    粘贴文本
                  </button>
                  <button
                    className="link"
                    onMouseDown={(e) => e.preventDefault()}
                    disabled={!!error}
                    onClick={mark}
                  >
                    {mode === 'original' ? (
                      <>
                        <Plus />
                        添加标注
                      </>
                    ) : (
                      <>
                        <Highlighter />
                        手动标注
                      </>
                    )}
                  </button>
                </div>
              </div>
              <div className="doc-scroll" key={counter}>
                {mode === 'original' ? (
                  <>
                    <div className="notice">
                      <Highlighter />
                      选中文字后点击「添加标注」即可补充敏感项。
                    </div>
                    <div
                      className="doc-text"
                      ref={original}
                      onMouseUp={trackSelection}
                      onTouchEnd={trackSelection}
                      onKeyUp={trackSelection}
                    >
                      {doc.text}
                    </div>
                  </>
                ) : error ? (
                  <p className="notice">{error}</p>
                ) : (
                  <div className={'doc-text ' + (doc.sample ? 'sample-copy' : '')}>
                    {mode === 'marked' ? (
                      <MarkedDocument
                        text={doc.text}
                        hits={hits}
                        sample={doc.sample}
                        current={active}
                        edit={edit}
                      />
                    ) : (
                      result
                    )}
                  </div>
                )}
              </div>
              <div className="doc-footer between">
                <small className="inline">
                  <ShieldCheck />
                  原文仅在本页内存中，切换页面或清除后释放
                </small>
                <button onClick={() => setModal('clear')}>
                  <Eraser />
                  完成并清除
                </button>
              </div>
            </div>
            <ReviewPanel
              key={counter}
              hits={hits}
              policy={policy}
              configure={configure}
              select={locate}
              active={active}
              change={update}
              edit={edit}
            />
          </div>
        ) : (
          <div className="import-empty card">
            {busy ? (
              <>
                <Loader />
                <h2>正在本地读取文档…</h2>
                <button className="btn" onClick={() => reset()}>
                  取消并清除
                </button>
              </>
            ) : (
              <>
                <span className="empty-icon">
                  <FileLock2 />
                </span>
                <h2>将文档拖到这里，自动识别敏感信息</h2>
                <p className="muted">支持 TXT、PDF、Word、Excel 和 OFD 文本文件，单个文件最大 10 MB</p>
                {problem && (
                  <p role="alert" className="inline danger">
                    <AlertCircle />
                    {problem}
                  </p>
                )}
                <div className="row">
                  <button className="btn primary" onClick={pick}>
                    <FileUp />
                    选择本地文件
                  </button>
                  <button className="btn" onClick={() => setModal('paste')}>
                    粘贴文本
                  </button>
                  <Samples choose={reset} />
                </div>
                <small className="inline">
                  <ShieldCheck />
                  原文不会上传或存入浏览器，离开本页自动清除
                </small>
              </>
            )}
          </div>
        )}
      </div>
      {drag && (
        <div className="drop-preview">
          <FileUp />
          松开文件，开始本地脱敏
        </div>
      )}
      {modal === 'policy' && <PolicyDialog policy={policy} apply={apply} close={dismiss} />}
      {modal === 'paste' && (
        <Paste submit={(text) => reset({ name: '粘贴文本.txt', text })} close={dismiss} />
      )}
      {modal === 'export' && (
        <ExportDialog result={result} hits={hits} close={dismiss} clear={() => reset()} />
      )}
      {modal === 'clear' && (
        <Dialog
          title="清除本页文档"
          onClose={dismiss}
          footer={
            <>
              <button className="btn" onClick={dismiss}>
                取消
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  reset()
                  toast('本页文档和标注已清除')
                }}
              >
                确认清除
              </button>
            </>
          }
        >
          <p>
            将清除本页中的原文、脱敏结果和标注。此操作不会更改设备上的原文件，也不会删除已导出的文件。
          </p>
        </Dialog>
      )}
      {editing && (
        <EditDialog
          hit={editing}
          close={dismiss}
          confirm={(change, all) => update(editing.id, change, all)}
          remove={() => {
            setManual(manual.filter((h) => h.start !== editing.start))
            update(editing.id)
          }}
        />
      )}
    </div>
  )
}
