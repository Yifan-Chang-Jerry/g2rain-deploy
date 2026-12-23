import { useState, useEffect } from 'react'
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
  Bot,
  Library,
  ListTree,
  SlidersHorizontal,
  Sparkles,
  Waypoints,
  Network,
  ShieldCheck,
  UsersRound,
  ShieldUser,
  Fingerprint,
  ClipboardCheck,
  Workflow as WorkflowIcon,
  type LucideIcon,
} from 'lucide-react'
import '@xyflow/react/dist/style.css'
import './base.css'
import logo from './brand'
import { groups, pages, titles, workspace, type Page, type Route } from './pages'
import { Dialog, IconButton, NavContext, ToastProvider } from './ui'
import Workflow from './workflow/Workflow'
import Ontology from './ontology/Ontology'
import Redaction from './redaction/Redaction'
import Training from './training/Training'
import Access from './access/Access'

function view(route: Route) {
  switch (route) {
    case 'access':
    case 'clearance':
    case 'audit':
      return <Access route={route} />
    case 'workflow':
      return <Workflow />
    case 'redaction':
      return <Redaction />
    case 'training':
      return <Training />
    default:
      return <Ontology route={route} />
  }
}

const groupIcons = {
  dept_management_menu: UsersRound,
  model_menu: SlidersHorizontal,
  ontology_menu: Waypoints,
  knowledge: Library,
  agent_menu: Bot,
}
const icons: Record<Route, LucideIcon> = {
  access: ShieldUser,
  clearance: Fingerprint,
  audit: ClipboardCheck,
  workflow: WorkflowIcon,
  ontology: Sparkles,
  'ontology-graph': Network,
  'ontology-schema': ListTree,
  redaction: ShieldCheck,
  training: Cpu,
}
const demoSteps: Record<Page, string> = {
  access:
    '用系统管理员为林晓雨申请调至机密，再切换安全保密管理员审批。在「密级权限」验证访问，最后由安全审计员查看记录。',
  workflow:
    '点击「试运行」，切换材料咨询、查询进度或转人工，观察不同问题的处理路径。也可以从节点面板拖入新节点。',
  ontology: '在右侧告诉智能体要补充的业务概念。检查推荐的实体和关系，确认后将它们加入图谱。',
  redaction: '选取样例文件或导入本地文档，切换策略，点击高亮内容校对。导出结果后清除原文。',
  training: '挑选数据集、调整 LoRA 参数并开始微调。查看模拟的训练曲线和微调前后的回答差异。',
}
const keys = Object.keys(pages) as Page[]
const embedded = window.parent !== window && new URLSearchParams(location.search).has('embedded')
function current(): Route {
  const hash = location.hash.slice(1) as Route
  return Object.hasOwn(titles, hash) ? hash : 'workflow'
}
function Navigation({ page, close }: { page: Route; close: () => void }) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  useEffect(() => {
    const group = groups.find((g) => g.routes.some((route) => route === page))
    if (group) setCollapsed((prev) => ({ ...prev, [group.code]: false }))
  }, [page])
  return (
    <nav aria-label="主菜单">
      {groups.map(({ code, title, routes }) => {
        const Icon = groupIcons[code]
        const expanded = !collapsed[code]
        const active = routes.some((route) => route === page)
        return (
          <div key={code} className="nav-section" role="group" aria-label={title}>
            <button
              type="button"
              className="nav-group"
              aria-expanded={expanded}
              aria-controls={'children-' + code}
              data-active={active}
              onClick={() => setCollapsed((prev) => ({ ...prev, [code]: expanded }))}
            >
              <Icon />
              <span>{title}</span>
              <ChevronDown />
            </button>
            <div id={'children-' + code} className="nav-items">
              {routes.map((route) => {
                const ItemIcon = icons[route]
                return (
                  <a
                    key={route}
                    href={'#' + route}
                    title={titles[route]}
                    aria-label={titles[route]}
                    aria-current={route === page ? 'page' : undefined}
                    onClick={close}
                  >
                    <ItemIcon />
                    <span>{titles[route]}</span>
                  </a>
                )
              })}
            </div>
          </div>
        )
      })}
    </nav>
  )
}

function App() {
  const [page, setPage] = useState(current)
  const [visited, setVisited] = useState<Route[]>([page])
  const [help, setHelp] = useState(false)
  const [compact, setCompact] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    function change() {
      const next = current()
      setPage(next)
      // Keep each workspace's data in memory across its different views.
      setVisited((prev) => {
        const index = prev.findIndex((route) => workspace(route) === workspace(next))
        return index < 0 ? [...prev, next] : prev.with(index, next)
      })
      setOpen(false)
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    document.title = titles[page] + ' · G2rain 控制台'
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
              <a href="#workflow" className="brand" aria-label="中国电信控制台">
                <img src={logo} width="500" height="144" alt="中国电信 China Telecom" />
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
              <Navigation page={page} close={() => setOpen(false)} />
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
                  <b>
                    <ShieldCheck />
                  </b>
                  <div>
                    <span>演示环境</span>
                    <small>仅本次会话</small>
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
            // Never cache an uploaded document in an inactive route.
            if (key === 'redaction' && key !== page) return null
            return (
              <section
                className="view"
                key={workspace(key)}
                hidden={key !== page}
                aria-label={titles[key]}
              >
                {view(key)}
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
