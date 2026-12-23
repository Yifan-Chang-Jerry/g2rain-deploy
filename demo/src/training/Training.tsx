import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Bot,
  Check,
  Code2,
  Copy,
  Download,
  Gauge,
  GitCompareArrows,
  History,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react'
import { TopBar, Dialog, Segments, Field, download, copyText, useToast, Loader } from '../ui'
import Configuration from './Configuration'
import Monitor, { Status } from './Monitor'
import {
  advance,
  answer,
  base,
  command,
  estimate,
  examples,
  history,
  models,
  running,
  selectedData,
  stages,
  type Config,
  type Job,
  type TaskStatus,
} from './engine'
import './training.css'

function CommandDialog({ config, id, close }: { config: Config; id: string; close: () => void }) {
  const [which, set] = useState<'shell' | 'yaml'>('shell')
  const [copied, mark] = useState(false)
  const [error, fail] = useState(false)
  const text = command(config, id)
  return (
    <Dialog
      title={
        <>
          <Terminal />
          预览训练命令
        </>
      }
      onClose={close}
      width={690}
      footer={
        <>
          <button
            className="btn"
            onClick={async () => {
              const ok = await copyText(text[which])
              mark(ok)
              fail(!ok)
            }}
          >
            {copied ? (
              <>
                <Check />
                已复制
              </>
            ) : (
              <>
                <Copy />
                复制内容
              </>
            )}
          </button>
          <button className="btn primary" onClick={() => download(id + '.yaml', text.yaml, 'text/yaml')}>
            <Download />
            下载 YAML
          </button>
        </>
      }
    >
      <div className="stack">
        <div>
          <Segments
            label="配置格式"
            value={which}
            onChange={(v) => {
              set(v)
              mark(false)
              fail(false)
            }}
            items={[
              ['shell', 'CLI 命令'],
              ['yaml', 'YAML 配置'],
            ]}
          />
        </div>
        <pre className="full-log">{text[which]}</pre>
        {error && <small className="danger">请手动选择内容复制。</small>}
        <div className="notice">
          <Code2 />
          根据当前参数生成的 LLaMA Factory 示例。实际运行需要另行安装训练环境、配置模型和注册同名数据集。
        </div>
      </div>
    </Dialog>
  )
}

function Comparison({ jobs, initial }: { jobs: Job[]; initial: Job }) {
  const [picked, setPicked] = useState(initial.id)
  const [question, setQuestion] = useState(examples[0].instruction)
  const [asked, setAsked] = useState(question)
  const [busy, setBusy] = useState(false)
  const job = jobs.find((j) => j.id === picked) ?? initial
  const item = answer(asked)
  const name = models[job.config.model].name
  useEffect(() => {
    if (!busy) return
    const id = setTimeout(() => setBusy(false), 760)
    return () => clearTimeout(id)
  }, [busy])
  function ask(q: string) {
    if (q.trim()) {
      setQuestion(q)
      setAsked(q.trim())
      setBusy(true)
    }
  }
  return (
    <div className="compare">
      <section className="card train-section">
        <div className="between compare-head">
          <h2 className="inline">
            <GitCompareArrows />
            微调效果对比
          </h2>
          <select
            value={job.id}
            onChange={(e) => {
              setPicked(e.target.value)
              setBusy(true)
            }}
            aria-label="选择已完成的任务"
          >
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.id} · {models[j.config.model].name}
              </option>
            ))}
          </select>
        </div>
        <div className="example-questions">
          {['申请材料', '查询进度', '补交发票', '核对免赔额', '人工复核'].map((label, i) => (
            <button
              className={'btn sm ' + (question === examples[i].instruction ? 'active' : '')}
              key={label}
              onClick={() => ask(examples[i].instruction)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="row">
          <input
            value={question}
            maxLength={300}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) ask(question)
            }}
            aria-label="评估问题"
            placeholder="输入理赔服务问题"
          />
          <button
            className="btn primary"
            onClick={() => ask(question)}
            disabled={busy || !question.trim()}
          >
            {busy ? <Loader /> : <Play />}运行对比
          </button>
        </div>
      </section>
      <div className="response-grid">
        {[false, true].map((tuned) => (
          <section className={'card train-section ' + (tuned ? 'tuned' : '')} key={String(tuned)}>
            <h2 className="inline">
              {tuned ? <Sparkles /> : <Bot />}
              {tuned ? '微调后' : '基础模型'}
            </h2>
            <div className="response-id">
              {name}
              {tuned ? ' · ' + job.config.method + ' · ' + job.id : ''}
            </div>
            {busy ? (
              <p className="inline muted">
                <Loader />
                生成回答中…
              </p>
            ) : (
              <p>{tuned ? item.output : item.before}</p>
            )}
          </section>
        ))}
      </div>
      <small className="inline">
        <Gauge />
        使用预设的理赔问答展示效果，不代表真实模型性能。
      </small>
    </div>
  )
}

type Tab = 'config' | 'jobs' | 'compare'
export default function Training() {
  const [config, set] = useState(base)
  const [jobs, setJobs] = useState(history)
  const [tab, show] = useState<Tab>('config')
  const [selected, setSelected] = useState(history[0])
  const [modal, open] = useState<'command' | 'start' | 'inspect'>()
  const toast = useToast()
  const current = jobs[0]
  const active = running(current)
  const id = 'claims-' + config.stage + '-' + String(jobs.length + 1).padStart(3, '0')
  const stats = estimate(config)
  const close = () => open(undefined)
  const completed = jobs.filter((j) => j.status === '已完成')
  useEffect(() => {
    if (current.status !== '运行中') return
    const timer = setInterval(() => setJobs(([job, ...others]) => [advance(job), ...others]), 420)
    return () => clearInterval(timer)
  }, [current.status])
  function change(status: TaskStatus) {
    setJobs(([job, ...others]) => [{ ...job, status }, ...others])
  }
  function start() {
    if (active || !stats.rows) return
    setJobs([{ id, config, status: '运行中', progress: 0 }, ...jobs])
    show('config')
    close()
    toast('已开始模拟训练')
  }
  function compare(job: Job) {
    setSelected(job)
    close()
    show('compare')
  }
  const inspect = jobs.find((j) => j.id === selected.id) ?? selected
  return (
    <>
      <TopBar title="模型微调" info={<span className="tag blue">模拟训练</span>}>
        {tab === 'config' ? (
          <>
            <button className="btn" onClick={() => open('command')} disabled={!stats.rows}>
              <Code2 />
              预览命令
            </button>
            <button
              className="btn primary"
              disabled={active || !stats.rows}
              onClick={() => open('start')}
            >
              {active ? (
                <>
                  <Loader />
                  {current.status}
                </>
              ) : (
                <>
                  <Play />
                  开始微调
                </>
              )}
            </button>
          </>
        ) : (
          <button className="btn" onClick={() => show('config')}>
            <SlidersHorizontal />
            返回配置
          </button>
        )}
      </TopBar>
      <div className="train-tabs">
        <div className="row">
          {(
            [
              ['config', '训练配置', SlidersHorizontal],
              ['jobs', '任务记录', History],
              ['compare', '效果对比', GitCompareArrows],
            ] as const
          ).map(([key, title, Icon]) => (
            <button
              key={key}
              aria-pressed={key === tab}
              onClick={() => {
                if (key === 'compare') setSelected(completed[0])
                show(key)
              }}
            >
              <Icon />
              {title}
              {key === 'jobs' && <span>{jobs.length}</span>}
            </button>
          ))}
        </div>
        {tab === 'config' && (
          <small>
            预计 {stats.steps.toLocaleString('en-US')} 步 <i /> 显存估算 {stats.vram} GB
          </small>
        )}
      </div>
      <div className="training-body" key={tab + current.id}>
        {tab === 'config' && (
          <div className="training-columns">
            <Configuration config={config} set={set} active={active} />
            <Monitor job={current} change={change} compare={() => compare(current)} />
          </div>
        )}
        {tab === 'jobs' && (
          <div className="train-section card job-table">
            <div className="between">
              <h2 className="inline">
                <History />
                微调任务记录
              </h2>
              <small>本次会话 · 含内置示例</small>
            </div>
            <table>
              <thead>
                <tr>
                  <th>任务名称</th>
                  <th>基础模型</th>
                  <th>阶段 / 方法</th>
                  <th>样本数</th>
                  <th>进度</th>
                  <th>状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr key={job.id}>
                    <td>
                      <b>{job.id}</b>
                    </td>
                    <td>{models[job.config.model].name}</td>
                    <td>
                      {job.config.stage.toUpperCase()} / {job.config.method}
                    </td>
                    <td>{estimate(job.config).rows.toLocaleString('en-US')}</td>
                    <td>{job.progress}%</td>
                    <td>
                      <Status status={job.status} />
                    </td>
                    <td>
                      <div className="row">
                        <button
                          className="link"
                          onClick={() => {
                            setSelected(job)
                            open('inspect')
                          }}
                        >
                          详情
                        </button>
                        <button
                          className="link"
                          disabled={active}
                          onClick={() => {
                            set(job.config)
                            show('config')
                            toast('已载入 ' + job.id + ' 的参数')
                          }}
                        >
                          <RotateCcw />
                          复用
                        </button>
                        {job.status === '已完成' && (
                          <button className="link" onClick={() => compare(job)}>
                            对比
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {tab === 'compare' && <Comparison jobs={completed} initial={selected} />}
      </div>
      {modal === 'command' && (
        <CommandDialog config={config} id={active ? current.id : id} close={close} />
      )}
      {modal === 'start' && (
        <Dialog
          title="开始微调"
          onClose={close}
          footer={
            <>
              <button className="btn" onClick={close}>
                取消
              </button>
              <button className="btn primary" onClick={start}>
                启动模拟训练 <ArrowRight />
              </button>
            </>
          }
        >
          <div className="stack">
            <Field label="任务名称">
              <input value={id} readOnly />
            </Field>
            <div className="between">
              <span>模型与方法</span>
              <b>
                {models[config.model].name} · {config.method}
              </b>
            </div>
            <div className="between">
              <span>训练阶段</span>
              <b>{stages[config.stage]}</b>
            </div>
            <div className="between">
              <span>样本数据</span>
              <b>
                {selectedData(config).length} 个数据集 · {stats.rows.toLocaleString('en-US')} 条
              </b>
            </div>
            <div className="between">
              <span>预计训练</span>
              <b>
                {stats.steps} 步 · {stats.vram} GB
              </b>
            </div>
            <p className="notice">
              <Gauge />
              模拟过程约 21 秒，不占用训练服务器或 GPU。训练参数和记录仅保留在当前会话中。
            </p>
          </div>
        </Dialog>
      )}
      {modal === 'inspect' && (
        <Dialog
          title={inspect.id}
          onClose={close}
          width={550}
          footer={
            <button className="btn" onClick={close}>
              <X />
              关闭
            </button>
          }
        >
          <Monitor job={inspect} change={change} compare={() => compare(inspect)} />
        </Dialog>
      )}
    </>
  )
}
