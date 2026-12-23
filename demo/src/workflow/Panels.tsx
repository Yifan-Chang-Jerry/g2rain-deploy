import { useState } from 'react'
import {
  ArrowRight,
  Check,
  Clock3,
  Copy,
  CornerDownRight,
  Play,
  Plus,
  Settings2,
  Square,
  Trash2,
} from 'lucide-react'
import {
  questions,
  kinds,
  models,
  terminal,
  type FlowNode,
  type Graph,
  type Step,
  type Config,
} from './graph'
import { SymbolIcon } from './Cards'
import { Close, Field, Loader, useToast, copyText } from '../ui'

export function Inspector({
  node,
  save,
  close,
  remove,
  duplicate,
  append,
}: {
  node: FlowNode
  save: (data: Config) => void
  close: () => void
  remove: () => void
  duplicate: () => void
  append: (port: string) => void
}) {
  const [draft, set] = useState(node.data)
  const { kind } = draft
  function update(update: Partial<Config>) {
    set({ ...draft, ...update })
  }
  const invalid =
    !draft.name.trim() ||
    !draft.value.trim() ||
    draft.branches.some((v) => !v.trim()) ||
    (['answer', 'llm', 'template'].includes(kind) && !draft.prompt.trim())
  return (
    <div className="flow-panel floating">
      <div className="panel-title">
        <h2>
          <SymbolIcon kind={kind} />
          {kinds[kind].name}
        </h2>
        <div className="row">
          {kind !== 'start' && (
            <>
              <button aria-label="复制节点" title="复制节点" className="icon-btn" onClick={duplicate}>
                <Copy />
              </button>
              <button
                aria-label="删除节点"
                title="删除节点"
                className="icon-btn danger"
                onClick={remove}
              >
                <Trash2 />
              </button>
            </>
          )}
          <Close onClick={close} />
        </div>
      </div>
      <div className="stack flow-panel-body">
        <Field label="节点名称">
          <input maxLength={24} value={draft.name} onChange={(e) => update({ name: e.target.value })} />
        </Field>
        {kind === 'start' && (
          <Field label="默认问题" hint="试运行时可在输入框中替换此问题">
            <textarea
              value={draft.prompt}
              rows={4}
              onChange={(e) => update({ prompt: e.target.value })}
            />
          </Field>
        )}
        {['llm', 'classifier'].includes(kind) && (
          <Field label="推理模型">
            <select value={draft.value} onChange={(e) => update({ value: e.target.value })}>
              {models.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Field>
        )}
        {kind === 'knowledge' && (
          <>
            <Field label="知识库">
              <select value={draft.value} onChange={(e) => update({ value: e.target.value })}>
                <option>理赔业务知识库</option>
                <option>保单条款知识库</option>
              </select>
            </Field>
            <Field label={'召回条数 Top K · ' + draft.limit}>
              <input
                type="range"
                min={1}
                max={5}
                value={draft.limit}
                onChange={(e) => update({ limit: +e.target.value })}
              />
            </Field>
          </>
        )}
        {kind === 'mask' && (
          <Field label="脱敏策略">
            <select value={draft.value} onChange={(e) => update({ value: e.target.value })}>
              <option>个人信息保护</option>
              <option>金融数据保护</option>
            </select>
          </Field>
        )}
        {kind === 'condition' && (
          <Field label="上游文本包含">
            <input value={draft.value} onChange={(e) => update({ value: e.target.value })} />
          </Field>
        )}
        {kind === 'http' && (
          <Field label="GET 请求路径" hint="使用本地样例返回值，无外部网络请求">
            <select value={draft.value} onChange={(e) => update({ value: e.target.value })}>
              <option>/claims/status</option>
              <option>/policy/info</option>
            </select>
          </Field>
        )}
        {kind === 'ticket' && (
          <Field label="转接队列">
            <input value={draft.value} onChange={(e) => update({ value: e.target.value })} />
          </Field>
        )}
        {['llm', 'classifier', 'template', 'answer'].includes(kind) && (
          <Field
            label={kind === 'answer' ? '回复内容' : kind === 'template' ? '文本模板' : '提示词'}
            hint="可引用 {{input}} 上游输出和 {{query}} 用户问题"
          >
            <textarea
              rows={5}
              value={draft.prompt}
              onChange={(e) => update({ prompt: e.target.value })}
            />
          </Field>
        )}
        {kind === 'llm' && (
          <Field label={'温度 · ' + draft.temperature}>
            <input
              type="range"
              min={0}
              max={2}
              step={0.1}
              value={draft.temperature}
              onChange={(e) => update({ temperature: +e.target.value })}
            />
          </Field>
        )}
        {!!draft.branches.length && (
          <div className="stack flow-branches">
            <h3>分支配置</h3>
            {draft.branches.map((name, i) => (
              <div key={i} className="row">
                <CornerDownRight />
                <input
                  aria-label={'分支 ' + (i + 1)}
                  value={name}
                  maxLength={12}
                  onChange={(e) =>
                    update({ branches: draft.branches.map((b, j) => (i === j ? e.target.value : b)) })
                  }
                />
                <button
                  className="icon-btn"
                  aria-label={'连接分支 ' + (i + 1)}
                  disabled={invalid}
                  onClick={() => {
                    save(draft)
                    append(String(i))
                  }}
                >
                  <Plus />
                </button>
              </div>
            ))}
          </div>
        )}
        {!terminal(kind) && !draft.branches.length && (
          <button
            className="btn"
            disabled={invalid}
            onClick={() => {
              save(draft)
              append('out')
            }}
          >
            <Plus />
            添加下游节点
          </button>
        )}
        <small className="inline">
          <Settings2 />
          节点参数在当前演示会话内生效
        </small>
      </div>
      <div className="dialog-footer">
        <button className="btn" onClick={close}>
          取消
        </button>
        <button className="btn primary" disabled={invalid} onClick={() => save(draft)}>
          <Check />
          应用配置
        </button>
      </div>
    </div>
  )
}

export type RunState = { steps: Step[]; count: number }
export function TestRun({
  graph,
  state,
  run,
  stop,
  close,
}: {
  graph: Graph
  state?: RunState
  run: (q: string) => void
  stop: () => void
  close: () => void
}) {
  const [question, set] = useState(
    graph.nodes.find((n) => n.data.kind === 'start')?.data.prompt || questions[0],
  )
  const toast = useToast()
  const running = state && state.count < state.steps.length
  const result = state?.steps.at(-1)?.text
  function change(q: string) {
    stop()
    set(q)
  }
  return (
    <div className="flow-panel floating">
      <div className="panel-title">
        <h2>
          <Play />
          试运行 <span className="tag">模拟</span>
        </h2>
        <Close onClick={close} />
      </div>
      <div className="stack flow-panel-body">
        <Field label="用户问题 · query">
          <textarea
            rows={3}
            value={question}
            onChange={(e) => change(e.target.value)}
            disabled={running}
          />
        </Field>
        <div className="test-choices">
          {['材料咨询', '进度查询', '人工服务'].map((name, i) => (
            <button
              className={'btn sm ' + (questions[i] === question ? 'active' : '')}
              key={i}
              onClick={() => change(questions[i])}
              disabled={running}
            >
              {name}
            </button>
          ))}
        </div>
        {running ? (
          <button className="btn wide" onClick={stop}>
            <Square />
            停止运行
          </button>
        ) : (
          <button className="btn primary wide" disabled={!question.trim()} onClick={() => run(question)}>
            <Play />
            {state ? '重新运行' : '开始运行'}
          </button>
        )}
        {state && (
          <>
            <div className="between">
              <h3>{running ? '运行中' : '运行成功'}</h3>
              <small className="inline">
                <Clock3 />
                {(
                  state.steps.slice(0, state.count).reduce((sum, item) => sum + item.ms, 0) / 1000
                ).toFixed(2)}{' '}
                秒
              </small>
            </div>
            {!running && result && (
              <div className="flow-result">
                <div className="between">
                  <b>输出结果</b>
                  <button
                    className="icon-btn"
                    title="复制结果"
                    aria-label="复制结果"
                    onClick={async () =>
                      toast((await copyText(result)) ? '已复制结果' : '请手动选择结果复制')
                    }
                  >
                    <Copy />
                  </button>
                </div>
                <p>{result}</p>
              </div>
            )}
            <div className="flow-steps">
              {state.steps.slice(0, state.count + 1).map((step, i) => {
                const node = graph.nodes.find((n) => n.id === step.id)!
                return (
                  <details key={step.id}>
                    <summary>
                      <SymbolIcon kind={node.data.kind} />
                      <b>{node.data.name}</b>
                      {i < state.count ? (
                        <>
                          <small>{step.ms} ms</small>
                          <Check className="green" />
                        </>
                      ) : (
                        <Loader />
                      )}
                    </summary>
                    {i < state.count && <p>{step.text}</p>}
                  </details>
                )
              })}
            </div>
          </>
        )}
        {!state && (
          <p className="notice">
            <ArrowRight />
            使用样例数据预览节点的执行顺序与输出，模型推理和接口调用均为模拟。
          </p>
        )}
      </div>
    </div>
  )
}
