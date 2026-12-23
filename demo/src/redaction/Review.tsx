import { useState, type CSSProperties } from 'react'
import {
  ArrowRight,
  Check,
  ChevronDown,
  CircleCheck,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  ListFilter,
  Pencil,
  Redo2,
  ShieldCheck,
  SlidersHorizontal,
  Undo2,
} from 'lucide-react'
import { Dialog, Field, IconButton, Switch, Popover, download, useToast } from '../ui'
import {
  template,
  presets,
  keys,
  categories,
  methods,
  keywords,
  replace,
  type Category,
  type Policy,
  type RuleKey,
  type Method,
  type Edit,
  type Hit,
} from './mask'
import { examples, type DocumentText } from './samples'
import { downloadSamples } from './downloadSamples'

export const color = (kind: Category) => ({ '--tint': categories[kind].color }) as CSSProperties

export function Samples({
  doc,
  choose,
}: {
  doc?: DocumentText
  choose: (document: DocumentText) => void
}) {
  return (
    <Popover
      trigger={
        <>
          <FileText />
          <span className="truncate">{doc?.name ?? '使用示例文档'}</span>
          <ChevronDown />
        </>
      }
      label="切换示例文档"
      className={doc ? 'file-choose' : 'btn'}
      align="left"
    >
      {(close) => (
        <>
          <small>内置示例 · 虚构数据</small>
          {examples.map((file) => (
            <button
              key={file.name}
              onClick={() => {
                choose(file)
                close()
              }}
            >
              <FileText />
              {file.name}
              {doc === file && <Check className="blue" />}
            </button>
          ))}
          <hr />
          <button
            onClick={() => {
              downloadSamples()
              close()
            }}
          >
            <Download />
            下载示例文件包
          </button>
        </>
      )}
    </Popover>
  )
}

export function PolicyDialog({
  policy,
  apply,
  close,
}: {
  policy: Policy
  apply: (p: Policy) => void
  close: () => void
}) {
  const [draft, set] = useState(policy)
  function patch(key: RuleKey, update: Partial<Policy['rules'][RuleKey]>) {
    set({
      ...draft,
      name: '自定义策略',
      rules: { ...draft.rules, [key]: { ...draft.rules[key], ...update } },
    })
  }
  const terms = keywords(draft.words)
  const empty =
    !Object.values(draft.rules).some((v) => v.enabled) || (draft.rules.keyword.enabled && !terms.length)
  return (
    <Dialog
      title={
        <>
          <SlidersHorizontal />
          脱敏策略
        </>
      }
      width={660}
      onClose={close}
      footer={
        <>
          <span className="small policy-hint">重新应用会按新规则识别，保留仍匹配的手动修改</span>
          <button className="btn" onClick={close}>
            取消
          </button>
          <button className="btn primary" disabled={empty} onClick={() => apply(draft)}>
            应用策略
          </button>
        </>
      }
    >
      <div className="stack">
        <Field label="策略模板">
          <select value={draft.name} onChange={(e) => set(template(presets.indexOf(e.target.value)))}>
            {presets.map((p) => (
              <option key={p}>{p}</option>
            ))}
            {!presets.includes(draft.name) && <option>自定义策略</option>}
          </select>
        </Field>
        <div className="policy-table">
          <div className="policy-row head">
            <span>敏感类型</span>
            <span>处理方式</span>
            <span>效果预览</span>
            <span>启用</span>
          </div>
          {keys.map((key) => {
            const rule = draft.rules[key],
              cat = categories[key]
            return (
              <div key={key} className="policy-row" style={color(key)}>
                <span className="inline">
                  <i className="dot" />
                  {cat.label}
                </span>
                <select
                  aria-label={cat.label + '处理方式'}
                  value={rule.method}
                  disabled={!rule.enabled}
                  onChange={(e) => patch(key, { method: e.target.value as Method })}
                >
                  {(Object.keys(methods) as Method[]).map((m) => (
                    <option value={m} key={m}>
                      {methods[m]}
                    </option>
                  ))}
                </select>
                <span className="truncate">
                  {!rule.enabled
                    ? '不处理'
                    : replace(
                        key === 'keyword' ? terms[0] || cat.sample : cat.sample,
                        key,
                        rule.method,
                      ) || '（移除）'}
                </span>
                <Switch
                  label={'启用' + cat.label}
                  checked={rule.enabled}
                  onChange={(enabled) => patch(key, { enabled })}
                />
              </div>
            )
          })}
        </div>
        {draft.rules.keyword.enabled && (
          <Field label="自定义关键词" hint="按原文精确匹配，用逗号或换行分隔，最多使用前 50 个词">
            <textarea
              aria-label="自定义关键词"
              value={draft.words}
              maxLength={1200}
              rows={2}
              placeholder="安澜医院，星海科技"
              onChange={(e) => set({ ...draft, words: e.target.value, name: '自定义策略' })}
            />
          </Field>
        )}
        <div className="notice">
          <ShieldCheck />
          规则只在当前页面内生效。自动识别可能漏报，请在导出前核对全文。
        </div>
      </div>
    </Dialog>
  )
}

export function ReviewPanel({
  hits,
  policy,
  configure,
  select,
  active,
  change,
  edit,
}: {
  hits: Hit[]
  policy: Policy
  configure: () => void
  select: (id: string) => void
  active?: string
  change: (id: string, update?: Edit) => void
  edit: (hit: Hit) => void
}) {
  const [filter, setFilter] = useState<Category>()
  const [showOriginal, setShowOriginal] = useState(false)
  const counts = new Map<Category, number>()
  for (const hit of hits) counts.set(hit.kind, (counts.get(hit.kind) ?? 0) + 1)
  const breakdown = [...counts.entries()].sort((a, b) => b[1] - a[1])
  const applied = hits.filter((h) => !h.skip)
  const visible = filter && counts.has(filter) ? hits.filter((h) => h.kind === filter) : hits
  return (
    <aside className="review card">
      <div className="review-top">
        <div className="between">
          <h2>识别分析</h2>
          <button className="choose-policy" onClick={configure}>
            <ShieldCheck />
            {policy.name}
            <ChevronDown />
          </button>
        </div>
        <div className="review-metrics">
          <div>
            <span>识别总数</span>
            <b>{hits.length}</b>
            <small>处</small>
          </div>
          <div>
            <span>已脱敏</span>
            <b>{applied.length}</b>
            <small>处</small>
          </div>
          <div>
            <span>已修改</span>
            <b>{applied.filter((h) => h.edited).length}</b>
            <small>处</small>
          </div>
        </div>
        <div className="review-bar">
          {breakdown.map(([key, num]) => (
            <button
              key={key}
              title={categories[key].label + ' · ' + num + ' 处'}
              style={{ flex: num, background: categories[key].color }}
              onClick={() => setFilter(filter === key ? undefined : key)}
            />
          ))}
        </div>
        <div className="review-legend">
          {breakdown.map(([key, num]) => (
            <button
              key={key}
              style={color(key)}
              aria-pressed={filter === key}
              onClick={() => setFilter(filter === key ? undefined : key)}
            >
              <i className="dot" />
              {categories[key].label}
              <b>{num}</b>
            </button>
          ))}
        </div>
      </div>
      <div className="between review-sub">
        <h3>
          标注列表 <small>{visible.length}</small>
        </h3>
        <div className="row">
          {filter && (
            <button className="link" onClick={() => setFilter(undefined)}>
              <ListFilter />
              全部
            </button>
          )}
          <IconButton
            label={showOriginal ? '隐藏原值' : '显示原值'}
            className={showOriginal ? 'active' : ''}
            onClick={() => setShowOriginal(!showOriginal)}
          >
            {showOriginal ? <EyeOff /> : <Eye />}
          </IconButton>
        </div>
      </div>
      <div className="hit-list">
        {visible.map((hit) => (
          <div
            key={hit.id}
            className={'hit ' + (active === hit.id ? 'active' : '')}
            style={color(hit.kind)}
          >
            <button className="hit-main" onClick={() => select(hit.id)} title="定位到文中">
              <span className="hit-kind">{categories[hit.kind].label}</span>
              <span className="hit-value truncate">
                {hit.skip ? '已忽略' : showOriginal ? hit.original : hit.replacement || '（已移除）'}
              </span>
              {hit.edited && !hit.skip && <CircleCheck className="green" />}
            </button>
            <IconButton label={'修改' + categories[hit.kind].label} onClick={() => edit(hit)}>
              <Pencil />
            </IconButton>
            <IconButton
              label={hit.skip ? '恢复脱敏' : '忽略此项'}
              onClick={() => change(hit.id, { skip: !hit.skip })}
            >
              {hit.skip ? <Redo2 /> : <Undo2 />}
            </IconButton>
          </div>
        ))}
        {!visible.length && <p className="empty-hits">当前策略未发现匹配项，请核对原文并手动补标。</p>}
      </div>
    </aside>
  )
}

export function EditDialog({
  hit,
  confirm,
  close,
  remove,
}: {
  hit: Hit
  confirm: (edit?: Edit, all?: boolean) => void
  close: () => void
  remove: () => void
}) {
  const [value, setValue] = useState(hit.replacement)
  const [all, setAll] = useState(false)
  return (
    <Dialog
      title={'修改标注 · ' + categories[hit.kind].label}
      onClose={close}
      footer={
        <>
          <button
            className="link"
            style={{ marginRight: 'auto' }}
            onClick={() => (hit.kind === 'manual' ? remove() : confirm())}
          >
            {hit.kind === 'manual' ? '删除标注' : '恢复策略默认值'}
          </button>
          <button className="btn" onClick={() => confirm({ skip: !hit.skip })}>
            {hit.skip ? '恢复脱敏' : '忽略此项'}
          </button>
          <button
            className="btn primary"
            onClick={() => confirm({ replacement: value, skip: false }, all)}
          >
            保存修改
          </button>
        </>
      }
    >
      <div className="stack">
        <Field label="识别原文">
          <div className="edit-original">{hit.original}</div>
        </Field>
        <Field label="替换为" hint="留空会删除此处内容">
          <input
            autoComplete="off"
            value={value}
            autoFocus
            maxLength={150}
            onChange={(e) => setValue(e.target.value)}
          />
        </Field>
        <label className="inline small">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
          同时修改文中相同的识别结果
        </label>
      </div>
    </Dialog>
  )
}

export function ExportDialog({
  result,
  hits,
  close,
  clear,
}: {
  result: string
  hits: Hit[]
  close: () => void
  clear: () => void
}) {
  const [done, setDone] = useState(true)
  const ignored = hits.filter((h) => h.skip || h.original === h.replacement).length
  const toast = useToast()
  const [confirmed, confirm] = useState(false)
  function save() {
    download('脱敏结果.txt', '\ufeff' + result)
    close()
    if (done) clear()
    toast(done ? '已导出文本并清除文档' : '已导出脱敏文本')
  }
  return (
    <Dialog
      title={
        <>
          <FileCheck2 />
          导出脱敏结果
        </>
      }
      onClose={close}
      width={580}
      footer={
        <>
          <button className="btn" onClick={close}>
            取消
          </button>
          <button
            className="btn primary"
            disabled={(!!ignored || !hits.length) && !confirmed}
            onClick={save}
          >
            导出 TXT <ArrowRight />
          </button>
        </>
      }
    >
      <div className="stack">
        <p>仅导出下方纯文本，不包含源文件、标注记录、附件或原始排版。</p>
        <pre className="export-preview">{result}</pre>
        {(!!ignored || !hits.length) && (
          <label className="inline danger">
            <input type="checkbox" checked={confirmed} onChange={(e) => confirm(e.target.checked)} />
            {!hits.length
              ? '我已复核全文，确认导出未匹配到敏感信息的文本'
              : '我已复核并确认保留 ' + ignored + ' 处未替换的原文'}
          </label>
        )}
        <label className="inline">
          <input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} />
          导出后自动清除本页文档和标注
        </label>
      </div>
    </Dialog>
  )
}
