import { useState } from 'react'
import {
  ChartNoAxesCombined,
  CircleCheck,
  Clock3,
  Download,
  Logs,
  Pause,
  Play,
  Square,
  Split,
  Terminal,
} from 'lucide-react'
import { Dialog, Loader, Segments, download } from '../ui'
import { estimate, metric, models, running, type Job, type TaskStatus } from './engine'

export function Status({ status }: { status: TaskStatus }) {
  return (
    <span className={'tag ' + { 已完成: 'green', 已暂停: 'orange', 运行中: 'blue', 已停止: '' }[status]}>
      {status === '运行中' ? <Loader /> : status === '已完成' ? <CircleCheck /> : <i className="dot" />}
      {status}
    </span>
  )
}
const n = (v: number) => v.toLocaleString('en-US')
function Chart({ job }: { job: Job }) {
  const [series, set] = useState<'loss' | 'lr'>('loss')
  const [hover, hoverAt] = useState<number>()
  const { config, progress } = job
  const lr = series === 'lr'
  const evalEnabled = !!config.validation && !lr
  const max = lr ? config.lr : 3.2
  const data = Array.from({ length: Math.floor(progress / 2) + 1 }, (_, i) => metric(config, i * 2))
  const x = (i: number) => 44 + i * 6.8
  const y = (v: number) => 173 - (v / max) * 156
  const line = (key: 'loss' | 'evalLoss' | 'lr') =>
    data.map((row, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(row[key])).join(' ')
  const point = hover === undefined ? undefined : data[hover]
  const format = (v: number) => (lr ? v.toExponential(1) : v.toFixed(2))
  const total = estimate(config).steps
  return (
    <div className="loss-chart">
      <div className="between">
        <h3 className="inline">
          <ChartNoAxesCombined />
          训练曲线
        </h3>
        <Segments
          label="曲线类型"
          value={series}
          items={[
            ['loss', 'Loss'],
            ['lr', '学习率'],
          ]}
          onChange={set}
        />
      </div>
      <div className="chart-key">
        <span>
          <i />
          {lr ? 'Learning rate' : 'Train loss'}
        </span>
        {evalEnabled && (
          <span>
            <i />
            Eval loss
          </span>
        )}
      </div>
      <figure>
        <svg
          role="img"
          aria-label={lr ? '学习率曲线' : '训练与验证损失曲线'}
          viewBox="0 0 402 204"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            hoverAt(
              Math.max(
                0,
                Math.min(
                  data.length - 1,
                  Math.round((((e.clientX - rect.left) * 402) / rect.width - 44) / 6.8),
                ),
              ),
            )
          }}
          onMouseLeave={() => hoverAt(undefined)}
        >
          <defs>
            <linearGradient id="loss-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#5287ff" stopOpacity=".2" />
              <stop offset="100%" stopColor="#5287ff" stopOpacity=".015" />
            </linearGradient>
          </defs>
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i}>
              <line
                x1="44"
                x2="384"
                y1={y((max * i) / 4)}
                y2={y((max * i) / 4)}
                stroke="#dce5f1"
                strokeDasharray={i ? '4 4' : ''}
              />
              <text x="36" y={y((max * i) / 4) + 3} textAnchor="end">
                {lr && i ? format((max * i) / 4) : +((max * i) / 4).toFixed(1)}
              </text>
              <text x={x(i * 12.5)} y="193" textAnchor="middle">
                {Math.round((total * i) / 4)}
              </text>
            </g>
          ))}
          <path d={line(series) + ' L' + x(data.length - 1) + ' 173 L44 173 Z'} fill="url(#loss-fill)" />
          {evalEnabled && <path d={line('evalLoss')} className="val-line" />}
          <path d={line(series)} className="train-line" />
          {point && hover !== undefined ? (
            <g>
              <line
                x1={x(hover)}
                y1="17"
                x2={x(hover)}
                y2="173"
                stroke="#adbedb"
                strokeDasharray="4 3"
              />
              <circle cx={x(hover)} cy={y(point[series])} r="4" fill="#3569f0" />
              {evalEnabled && <circle cx={x(hover)} cy={y(point.evalLoss)} r="4" fill="#12b698" />}
            </g>
          ) : (
            <circle
              cx={x(data.length - 1)}
              cy={y(data[data.length - 1][series])}
              r="3.5"
              fill="#3569f0"
            />
          )}
        </svg>
        {point && hover !== undefined && (
          <div className="chart-tip" style={{ left: hover > 27 ? '17%' : '60%' }}>
            <strong>Step {point.step}</strong>
            <div>
              {lr ? 'LR ' : 'Train '}
              {format(point[series])}
            </div>
            {evalEnabled && <div>Eval {format(point.evalLoss)}</div>}
          </div>
        )}
      </figure>
    </div>
  )
}

function lines({ config, progress, status, id }: Job) {
  const result = [
    '[INFO] Loaded ' + models[config.model].path,
    '[INFO] Method: ' + config.method + ' / ' + config.precision.toUpperCase(),
    '[DATA] ' + n(estimate(config).rows) + ' rows · ' + config.data.join(', '),
  ]
  for (let i = 0; i <= progress; i += 10) {
    const row = metric(config, i)
    result.push(
      '[STEP ' +
        row.step +
        '] loss=' +
        row.loss.toFixed(4) +
        ' lr=' +
        row.lr.toExponential(2) +
        ' epoch=' +
        ((i / 100) * config.epochs).toFixed(2),
    )
  }
  if (status === '已完成') result.push('[OK] saves/' + id)
  if (status === '已暂停') result.push('[PAUSED] 已暂停')
  if (status === '已停止') result.push('[STOP] 已停止')
  return result.join('\n')
}

export default function Monitor({
  job,
  change,
  compare,
}: {
  job: Job
  change: (status: TaskStatus) => void
  compare: () => void
}) {
  const [logs, setLogs] = useState(false)
  const [stop, confirm] = useState(false)
  const row = metric(job.config, job.progress)
  const active = running(job)
  const config = job.config
  const total = estimate(config).steps
  const log = lines(job)
  return (
    <div className="train-monitor card">
      <div className="between">
        <h2 className="inline">
          {active ? <span className="live-dot" /> : <Clock3 />}
          {active ? '训练监控' : '最近训练'}
        </h2>
        <Status status={job.status} />
      </div>
      <div className="job-summary">
        <div className="between">
          <b>{job.id}</b>
          <span className="tag">{config.method}</span>
        </div>
        <small>
          {models[config.model].name} · {config.stage.toUpperCase()} · {config.epochs} Epochs
        </small>
        <div
          className="progress-bar"
          role="progressbar"
          aria-label="训练进度"
          aria-valuenow={job.progress}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <i style={{ width: job.progress + '%' }} />
        </div>
        <div className="between">
          <small>
            Step {n(row.step)} / {n(total)}
          </small>
          <b className="blue">{job.progress}%</b>
        </div>
      </div>
      {active && (
        <div className="row live-actions">
          <button className="btn" onClick={() => change(job.status === '已暂停' ? '运行中' : '已暂停')}>
            {job.status === '已暂停' ? (
              <>
                <Play />
                继续训练
              </>
            ) : (
              <>
                <Pause />
                暂停训练
              </>
            )}
          </button>
          <button className="btn danger" onClick={() => confirm(true)}>
            <Square />
            停止训练
          </button>
        </div>
      )}
      <Chart job={job} />
      <div className="loss-summary">
        <div>
          <small>训练损失</small>
          <b>{row.loss.toFixed(4)}</b>
        </div>
        <div>
          <small>{config.validation ? '验证损失' : '当前学习率'}</small>
          <b>{config.validation ? row.evalLoss.toFixed(4) : row.lr.toExponential(1)}</b>
        </div>
        <div>
          <small>当前轮数</small>
          <b>{((config.epochs * job.progress) / 100).toFixed(2)}</b>
        </div>
      </div>
      <div className="job-logs">
        <div className="between">
          <h3 className="inline">
            <Terminal />
            训练日志
          </h3>
          <button className="link" onClick={() => setLogs(true)}>
            查看全部
          </button>
        </div>
        <pre>{log.split('\n').slice(-3).join('\n')}</pre>
      </div>
      {active ? null : job.status === '已完成' ? (
        <button className="btn wide compare-now" onClick={compare}>
          <Split />
          对比微调效果
        </button>
      ) : (
        <small>任务已停止。可调整配置并重新开始。</small>
      )}
      {logs && (
        <Dialog
          title={
            <>
              <Logs />
              训练日志 · {job.id}
            </>
          }
          width={670}
          onClose={() => setLogs(false)}
          footer={
            <button className="btn" onClick={() => download(job.id + '.log', log)}>
              <Download />
              导出日志
            </button>
          }
        >
          <pre className="full-log">{log}</pre>
          <small>仅显示本次演示生成的训练指标。</small>
        </Dialog>
      )}
      {stop && (
        <Dialog
          title="停止当前训练"
          onClose={() => confirm(false)}
          footer={
            <>
              <button className="btn" onClick={() => confirm(false)}>
                取消
              </button>
              <button
                className="btn danger"
                onClick={() => {
                  change('已停止')
                  confirm(false)
                }}
              >
                确认停止
              </button>
            </>
          }
        >
          本次进度将保留在任务记录中，已停止的任务不能继续训练。
        </Dialog>
      )}
    </div>
  )
}
