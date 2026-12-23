import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ArrowUp, Bot, Check, Lightbulb, RotateCw, Sparkles, Square } from 'lucide-react'
import { merge, prompts, suggest, type Model } from './model'
import { Loader } from '../ui'

function Bubble({ children }: { children: React.ReactNode }) {
  return (
    <div className="message">
      <span className="bot-avatar">
        <Sparkles />
      </span>
      <div>{children}</div>
    </div>
  )
}

export default function Assistant({
  model,
  apply,
}: {
  model: Model
  apply: (model: Model, ids: string[]) => void
}) {
  const [query, setQuery] = useState(prompts[0])
  const [input, setInput] = useState('')
  const [thinking, setThinking] = useState(false)
  const [status, setStatus] = useState('')
  const [past, setPast] = useState<Array<{ q: string; a: string }>>([])
  const [deselected, exclude] = useState(new Set<string>())
  const conversation = useRef<HTMLDivElement>(null)
  const suggestion = useMemo(() => suggest(model, query), [model, query])
  const items = [...suggestion.entities, ...suggestion.relations]
  const selected = new Set(items.filter((item) => !deselected.has(item.id)).map((item) => item.id))
  const next = merge(model, suggestion, selected)
  const entities = next.entities.length - model.entities.length
  const relations = next.relations.length - model.relations.length
  const name = (id: string) => [...model.entities, ...suggestion.entities].find((e) => e.id === id)?.name
  const choices = prompts.filter((p) => p !== query && suggest(model, p).entities.length > 0)
  useEffect(() => {
    if (!thinking) return
    const timer = setTimeout(() => setThinking(false), 780)
    return () => clearTimeout(timer)
  }, [thinking])
  useEffect(() => {
    if (conversation.current && (past.length || status))
      conversation.current.scrollTop = conversation.current.scrollHeight
  }, [past, thinking, status])
  function ask(q: string) {
    if (!q.trim() || thinking) return
    setPast((history) => [...history.slice(-4), { q: query, a: status || '已生成建模建议' }])
    exclude(new Set())
    setStatus('')
    setInput('')
    setQuery(q.trim())
    setThinking(true)
  }
  function toggle(id: string) {
    const updated = new Set(deselected)
    if (updated.has(id)) updated.delete(id)
    else updated.add(id)
    exclude(updated)
  }
  function confirm() {
    const ids = next.entities.slice(model.entities.length).map((e) => e.id)
    apply(next, ids)
    setStatus(
      '已在图谱中添加 ' + entities + ' 个实体、' + relations + ' 条关系。点击图中实体可继续调整属性。',
    )
  }
  return (
    <aside className="assistant card">
      <div className="assistant-head between">
        <h2 className="inline">
          <span className="assistant-icon">
            <Bot />
          </span>
          本体构建助手
        </h2>
        <span className="tag blue">演示</span>
      </div>
      <div ref={conversation} className="conversation">
        {past.map(({ q, a }, i) => (
          <div key={i} className="past">
            <p className="human">{q}</p>
            <Bubble>{a}</Bubble>
          </div>
        ))}
        <p className="human">{query}</p>
        {thinking ? (
          <Bubble>
            <span className="inline blue">
              <Loader />
              正在分析业务概念…
            </span>
          </Bubble>
        ) : status ? (
          <Bubble>
            <p>{status}</p>
          </Bubble>
        ) : (
          <>
            <Bubble>
              <p>{suggestion.note}</p>
            </Bubble>
            {items.length > 0 && (
              <div className="proposal">
                <div className="between">
                  <b>待确认变更</b>
                  <small>
                    {entities} 个实体 · {relations} 条关系
                  </small>
                </div>
                {suggestion.entities.map((e) => (
                  <label key={e.id} className="proposal-entity">
                    <input type="checkbox" checked={selected.has(e.id)} onChange={() => toggle(e.id)} />
                    <span>
                      <b>{e.name}</b>
                      <small>{e.attributes.join('、')}</small>
                    </span>
                  </label>
                ))}
                {!!suggestion.relations.length && (
                  <div className="proposal-relations">
                    {suggestion.relations.map((r) => {
                      const disabled = deselected.has(r.source) || deselected.has(r.target)
                      return (
                        <label className={disabled ? 'disabled' : ''} key={r.id}>
                          <input
                            type="checkbox"
                            disabled={disabled}
                            checked={!disabled && selected.has(r.id)}
                            onChange={() => toggle(r.id)}
                          />
                          <span>
                            {name(r.source)} <i>{r.label}</i> <ArrowRight /> {name(r.target)}
                          </span>
                        </label>
                      )
                    })}
                  </div>
                )}
                <div className="row">
                  <button
                    className="btn primary sm"
                    disabled={!entities && !relations}
                    onClick={confirm}
                  >
                    <Check />
                    应用到图谱
                  </button>
                  <button
                    className="btn ghost sm"
                    onClick={() => setStatus('已忽略这组建议，图谱保持不变。')}
                  >
                    忽略
                  </button>
                </div>
              </div>
            )}
          </>
        )}
        {status && (
          <button
            className="link"
            onClick={() => {
              setStatus('')
              exclude(new Set())
            }}
          >
            <RotateCw />
            重新分析
          </button>
        )}
      </div>
      <div className="assistant-bottom">
        {choices.length > 0 && (
          <div className="suggested">
            <small className="inline">
              <Lightbulb />
              继续建模
            </small>
            {choices.slice(0, 2).map((q) => (
              <button key={q} disabled={thinking} onClick={() => ask(q)}>
                {q}
                <ArrowRight />
              </button>
            ))}
          </div>
        )}
        <div className="ask">
          <textarea
            rows={2}
            aria-label="建模需求"
            placeholder="描述要补充的实体、属性或关系…"
            value={input}
            maxLength={800}
            onKeyDown={(e) => {
              if (!e.shiftKey && !e.nativeEvent.isComposing && e.key === 'Enter') {
                e.preventDefault()
                ask(input)
              }
            }}
            onChange={(e) => setInput(e.target.value)}
          />
          <div className="between">
            <button
              className="link"
              onClick={() => setInput('新增实体 康复方案，属性：方案编号、疗程，关联理赔案件')}
            >
              填入示例
            </button>
            {thinking ? (
              <button
                className="ask-send"
                aria-label="停止生成"
                onClick={() => {
                  setThinking(false)
                  setStatus('已停止生成。')
                }}
              >
                <Square />
              </button>
            ) : (
              <button
                className="ask-send"
                aria-label="发送建模需求"
                disabled={!input.trim()}
                onClick={() => ask(input)}
              >
                <ArrowUp />
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  )
}
