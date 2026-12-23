import { useState, useEffect, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUpRight,
  BookOpen,
  Boxes,
  Check,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  CircleHelp,
  Cpu,
  Expand,
  LayoutGrid,
  Network,
  ShieldCheck,
  Workflow as WorkflowIcon,
  type LucideIcon,
} from 'lucide-react'
import '@xyflow/react/dist/style.css'
import './base.css'
import logo from './g2rain.png'
import { pages, type Page } from './pages'
import { Dialog, IconButton, NavContext, ToastProvider } from './ui'
import Workflow from './workflow/Workflow'
import Ontology from './ontology/Ontology'
import Redaction from './redaction/Redaction'
import Training from './training/Training'

const views: Record<Page, ComponentType> = {
  workflow: Workflow,
  ontology: Ontology,
  redaction: Redaction,
  training: Training,
}
const icons: Record<Page, LucideIcon> = {
  workflow: WorkflowIcon,
  ontology: Network,
  redaction: ShieldCheck,
  training: Cpu,
}
const demoSteps: Record<Page, string> = {
  workflow:
    '点击「试运行」，切换材料咨询、查询进度或转人工，观察不同问题的处理路径。也可以从节点面板拖入新节点。',
  ontology: '在右侧告诉智能体要补充的业务概念。检查推荐的实体和关系，确认后将它们加入图谱。',
  redaction: '选取样例文件或导入本地文档，切换策略，点击高亮内容校对。导出结果后清除原文。',
  training: '挑选数据集、调整 LoRA 参数并开始微调。查看模拟的训练曲线和微调前后的回答差异。',
}
const keys = Object.keys(pages) as Page[]
const embedded = window.parent !== window && new URLSearchParams(location.search).has('embedded')
function current(): Page {
  const hash = location.hash.slice(1) as Page
  return keys.includes(hash) ? hash : 'workflow'
}
function App() {
  const [page, setPage] = useState(current)
  const [visited, setVisited] = useState<Page[]>([page])
  const [help, setHelp] = useState(false)
  const [compact, setCompact] = useState(false)
  const [group, setGroup] = useState(true)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    function change() {
      const next = current()
      setPage(next)
      setVisited((prev) => (prev.includes(next) ? prev : [...prev, next]))
      setOpen(false)
      setGroup(true)
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    document.title = pages[page] + ' · G2rain AI 工作台'
  }, [page])

  return (
    <NavContext.Provider value={{ open: () => setOpen(true), embedded }}>
      <div
        className={
          'studio ' +
          (compact ? 'compact ' : '') +
          (open ? 'nav-open ' : '') +
          (embedded ? 'embedded' : '')
        }
      >
        {!embedded && (
          <>
            {open && (
              <button className="nav-scrim" aria-label="收起菜单" onClick={() => setOpen(false)} />
            )}
            <aside className="sidebar">
              <a href="#workflow" className="brand" aria-label="谷雨 G2rain 工作台">
                <img src={logo} alt="" />
                <strong>g2rain</strong>
                <span>AI</span>
              </a>
              <div className="workspace-label">
                <span>
                  <Boxes />
                </span>
                <div>
                  <b>安澜保险</b>
                  <small>理赔服务空间</small>
                </div>
              </div>
              <nav aria-label="主菜单">
                <button
                  type="button"
                  className="nav-group"
                  onClick={() => setGroup(!group)}
                  aria-expanded={group}
                >
                  <LayoutGrid />
                  <span>AI 工作台</span>
                  <ChevronDown />
                </button>
                {(group || compact) &&
                  keys.map((key) => {
                    const Icon = icons[key]
                    return (
                      <a
                        key={key}
                        href={'#' + key}
                        title={pages[key]}
                        aria-current={key === page ? 'page' : undefined}
                        onClick={() => setOpen(false)}
                      >
                        <Icon />
                        <span>{pages[key]}</span>
                      </a>
                    )
                  })}
              </nav>
              <div className="sidebar-bottom">
                <button
                  className="guide-link"
                  title="演示指南"
                  onClick={() => {
                    setOpen(false)
                    setHelp(true)
                  }}
                >
                  <CircleHelp />
                  <span>演示指南</span>
                  <ArrowUpRight />
                </button>
                <div className="profile">
                  <b>谷</b>
                  <div>
                    <span>平台管理员</span>
                    <small>演示环境</small>
                  </div>
                  <IconButton
                    className="collapse"
                    label={compact ? '展开侧栏' : '收起侧栏'}
                    onClick={() => setCompact(!compact)}
                  >
                    {compact ? <ChevronsRight /> : <ChevronsLeft />}
                  </IconButton>
                </div>
              </div>
            </aside>
          </>
        )}
        <main>
          {visited.map((key) => {
            const View = views[key]
            // Never cache an uploaded document in an inactive route.
            if (key === 'redaction' && key !== page) return null
            return (
              <section className="view" key={key} hidden={key !== page} aria-label={pages[key]}>
                <View />
              </section>
            )
          })}
        </main>
        {help && (
          <Dialog
            width={580}
            title={
              <>
                <BookOpen /> 演示指南
              </>
            }
            onClose={() => setHelp(false)}
            footer={
              <button className="btn primary" onClick={() => setHelp(false)}>
                <Check />
                知道了
              </button>
            }
          >
            <p>以安澜保险的理赔服务为例，选择下方任一环节开始体验。</p>
            <div className="guide-pages">
              {keys.map((key) => {
                const Icon = icons[key]
                return (
                  <a key={key} href={'#' + key} onClick={() => setHelp(false)}>
                    <Icon />
                    <div>
                      <b>{pages[key]}</b>
                      <p>{demoSteps[key]}</p>
                    </div>
                    <ArrowUpRight />
                  </a>
                )
              })}
            </div>
            <div className="notice">
              <Expand />
              本地演示使用虚构数据。模型、接口和发布操作均为模拟，刷新会重置工作区。导入文档仅在当前页面内处理。
            </div>
          </Dialog>
        )}
      </div>
    </NavContext.Provider>
  )
}

createRoot(document.getElementById('root')!).render(
  <ToastProvider>
    <App />
  </ToastProvider>,
)
