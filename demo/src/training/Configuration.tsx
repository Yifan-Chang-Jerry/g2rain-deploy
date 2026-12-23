import { useState, type ReactNode } from 'react'
import {
  Check,
  ChevronDown,
  Cpu,
  Database,
  Eye,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
} from 'lucide-react'
import { Dialog, Field, Segments } from '../ui'
import {
  base,
  datasets,
  estimate,
  examples,
  lora,
  methods,
  models,
  selectedData,
  stages,
  type Config,
  type Stage,
} from './engine'

function Choice({
  label,
  value,
  choices,
  change,
  format,
}: {
  label: string
  value: number
  choices: number[]
  change: (v: number) => void
  format?: (value: number) => string
}) {
  return (
    <Field label={label}>
      <select value={value} onChange={(e) => change(+e.target.value)}>
        {choices.map((n) => (
          <option key={n} value={n}>
            {format ? format(n) : n}
          </option>
        ))}
      </select>
    </Field>
  )
}
function FormSection({
  title,
  icon,
  action,
  children,
}: {
  title: string
  icon: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="train-section card">
      <div className="between section-heading">
        <h2 className="inline">
          {icon}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  )
}
function Preview({ id, close }: { id: string; close: () => void }) {
  const d = datasets.find((d) => d.id === id)!
  const [row, setRow] = useState(0)
  const item = examples[d.samples[row]]
  return (
    <Dialog
      title={'样本预览 · ' + d.name}
      width={630}
      onClose={close}
      footer={
        <>
          <span className="small" style={{ marginRight: 'auto' }}>
            样例 {row + 1} / {d.samples.length}
          </span>
          <button className="btn" disabled={!row} onClick={() => setRow(row - 1)}>
            上一条
          </button>
          <button
            className="btn"
            disabled={row === d.samples.length - 1}
            onClick={() => setRow(row + 1)}
          >
            下一条
          </button>
        </>
      }
    >
      <div className="stack preview-data">
        <small>仅内置代表性样例，训练集总量为模拟值</small>
        <div>
          <span className="tag blue">instruction · 用户问题</span>
          <p>{item.instruction}</p>
        </div>
        <div>
          <span className="tag green">
            {d.stage === 'dpo' ? 'chosen · 优选回答' : 'output · 参考回答'}
          </span>
          <p>{item.output}</p>
        </div>
        {d.stage === 'dpo' && (
          <div>
            <span className="tag orange">rejected · 对比回答</span>
            <p>{item.before}</p>
          </div>
        )}
      </div>
    </Dialog>
  )
}
export default function Configuration({
  config: c,
  set,
  active,
}: {
  config: Config
  set: (c: Config) => void
  active: boolean
}) {
  const [preview, setPreview] = useState('')
  const m = models[c.model]
  const stats = estimate(c)
  const selected = selectedData(c)
  const update = (patch: Partial<Config>) => set({ ...c, ...patch })
  function stage(s: Stage) {
    if (s === c.stage) return
    update({
      stage: s,
      data: [datasets.find((d) => d.stage === s)!.id],
      lr: s === 'dpo' ? 0.00001 : base.lr,
    })
  }
  return (
    <div className="train-form">
      <fieldset className="stack" disabled={active}>
        <FormSection
          title="模型配置"
          icon={<Cpu />}
          action={
            <button className="muted reset-params" onClick={() => set(base)}>
              <RotateCcw />
              重置参数
            </button>
          }
        >
          <div className="field-grid two">
            <Field label="基础模型">
              <select value={c.model} onChange={(e) => update({ model: +e.target.value })}>
                {models.map((model, i) => (
                  <option key={i} value={i}>
                    {model.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="训练阶段">
              <select value={c.stage} onChange={(e) => stage(e.target.value as Stage)}>
                <option value="sft">{stages.sft}</option>
                <option value="dpo">{stages.dpo}</option>
              </select>
            </Field>
            <div className="field">
              <span>微调方式</span>
              <Segments
                label="微调方式"
                items={methods.map((m) => [m, m] as const)}
                value={c.method}
                onChange={(method) => update({ method })}
              />
            </div>
            <div className="field">
              <span>计算精度</span>
              <Segments
                label="计算精度"
                items={[
                  ['bf16', 'BF16'],
                  ['fp16', 'FP16'],
                  ['fp32', 'FP32'],
                ]}
                value={c.precision}
                onChange={(precision) => update({ precision })}
              />
            </div>
          </div>
          <div className="model-path">
            <small>模型路径</small>
            <code>{m.path}</code>
            <span className="tag">模板 · {m.template}</span>
          </div>
        </FormSection>
        <FormSection
          title="训练数据集"
          icon={<Database />}
          action={
            <small>
              已选 <b>{selected.length}</b> 个 · <b>{stats.rows.toLocaleString('en-US')}</b> 条
            </small>
          }
        >
          <div className="dataset-table">
            {datasets
              .filter((d) => d.stage === c.stage)
              .map((d) => {
                const checked = c.data.includes(d.id)
                return (
                  <div className={'dataset-row ' + (checked ? 'chosen' : '')} key={d.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          update({
                            data: checked ? c.data.filter((id) => id !== d.id) : [...c.data, d.id],
                          })
                        }
                      />
                      <span className="truncate">{d.name}</span>
                    </label>
                    <span className="tag">{d.stage === 'dpo' ? 'Preference' : 'Alpaca'}</span>
                    <small>{d.count.toLocaleString('en-US')} 条</small>
                    <button
                      className="link"
                      aria-label={'预览' + d.name}
                      onClick={() => setPreview(d.id)}
                    >
                      <Eye />
                      预览
                    </button>
                  </div>
                )
              })}
          </div>
          {!selected.length && <small className="danger">至少选择一个训练数据集</small>}
        </FormSection>
        <FormSection
          title="训练参数"
          icon={<SlidersHorizontal />}
          action={
            <small>
              有效批量 <b>{stats.batch}</b> 条 / 步
            </small>
          }
        >
          <div className="field-grid">
            <Choice
              label="学习率"
              value={c.lr}
              choices={[0.000001, 0.000005, 0.00001, 0.00002, 0.00005, 0.0001, 0.0002, 0.0005]}
              format={(n) => n.toExponential()}
              change={(lr) => update({ lr })}
            />
            <Choice
              label="训练轮数 Epochs"
              value={c.epochs}
              choices={[1, 2, 3, 4, 5, 6, 8, 10]}
              change={(epochs) => update({ epochs })}
            />
            <Choice
              label="单卡批量 Batch size"
              value={c.batch}
              choices={[1, 2, 4, 8, 16, 32]}
              change={(batch) => update({ batch })}
            />
            <Choice
              label="梯度累积步数"
              value={c.accumulate}
              choices={[1, 2, 4, 8, 16, 32, 64]}
              change={(accumulate) => update({ accumulate })}
            />
            <Choice
              label="截断长度"
              value={c.cutoff}
              choices={[512, 1024, 2048, 4096, 8192]}
              change={(cutoff) => update({ cutoff })}
            />
            <Choice
              label="验证集比例"
              value={c.validation}
              choices={[0, 0.05, 0.1, 0.15, 0.2, 0.3]}
              format={(n) => n * 100 + '%'}
              change={(validation) => update({ validation })}
            />
          </div>
        </FormSection>
        {(lora(c) || c.method === 'Freeze' || c.stage === 'dpo') && (
          <FormSection title={lora(c) ? c.method + ' 参数' : '专项参数'} icon={<Settings2 />}>
            <div className="field-grid">
              {lora(c) && (
                <>
                  <Choice
                    label="秩 Rank"
                    value={c.rank}
                    choices={[2, 4, 8, 16, 32, 64, 128]}
                    change={(rank) => update({ rank })}
                  />
                  <Choice
                    label="缩放系数 Alpha"
                    value={c.alpha}
                    choices={[4, 8, 16, 32, 64, 128, 256]}
                    change={(alpha) => update({ alpha })}
                  />
                  <Choice
                    label="随机丢弃 Dropout"
                    value={c.dropout}
                    choices={[0, 0.05, 0.1, 0.15, 0.2]}
                    change={(dropout) => update({ dropout })}
                  />
                </>
              )}
              {c.method === 'QLoRA' && (
                <Field label="量化位数">
                  <select
                    value={c.quant}
                    onChange={(e) => update({ quant: e.target.value as Config['quant'] })}
                  >
                    <option value="4">4 bit</option>
                    <option value="8">8 bit</option>
                  </select>
                </Field>
              )}
              {c.method === 'Freeze' && (
                <Choice
                  label="可训练层数"
                  value={c.freezeLayers}
                  choices={[1, 2, 4, 6, 8]}
                  change={(freezeLayers) => update({ freezeLayers })}
                />
              )}
              {c.stage === 'dpo' && (
                <Choice
                  label="偏好损失系数 β"
                  value={c.beta}
                  choices={[0.05, 0.1, 0.2, 0.3, 0.5]}
                  change={(beta) => update({ beta })}
                />
              )}
            </div>
          </FormSection>
        )}
        <details className="train-section card extra-options">
          <summary className="between">
            <h2 className="inline">
              <Settings2 />
              高级设置
            </h2>
            <ChevronDown />
          </summary>
          <div className="field-grid">
            <Field label="学习率调度器">
              <select
                value={c.scheduler}
                onChange={(e) => update({ scheduler: e.target.value as Config['scheduler'] })}
              >
                <option value="cosine">Cosine</option>
                <option value="linear">Linear</option>
                <option value="constant">Constant</option>
              </select>
            </Field>
            <Choice
              label="预热比例"
              value={c.warmup}
              choices={[0, 0.03, 0.05, 0.1, 0.2]}
              change={(warmup) => update({ warmup })}
            />
            <Choice
              label="保存间隔（步）"
              value={c.saveSteps}
              choices={[10, 50, 100, 200, 500, 1000]}
              change={(saveSteps) => update({ saveSteps })}
            />
          </div>
        </details>
      </fieldset>
      <div className="estimate">
        <span className="inline">
          <Check />
          预计训练 {stats.steps.toLocaleString('en-US')} 步
        </span>
        <span>单卡显存估算 {stats.vram} GB</span>
      </div>
      {preview && <Preview id={preview} close={() => setPreview('')} />}
    </div>
  )
}
