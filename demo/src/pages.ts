// Shared by the offline demo and the optional G2rain main-shell build.
export const pages = {
  access: '三员权限',
  workflow: '工作流编排',
  ontology: '智能构建',
  redaction: '知识脱敏',
  training: '模型微调',
} as const

export const titles = {
  ...pages,
  clearance: '密级权限',
  audit: '安全审计',
  'ontology-graph': '本体图谱',
  'ontology-schema': '实体与关系',
} as const

export type Page = keyof typeof pages
export type Route = keyof typeof titles

export function workspace(route: Route): Page {
  if (route === 'clearance' || route === 'audit') return 'access'
  return route === 'ontology-graph' || route === 'ontology-schema' ? 'ontology' : route
}

// Match the release console's menu order. Keep the original four links stable.
export const groups = [
  { code: 'dept_management_menu', title: '组织权限', routes: ['access', 'clearance', 'audit'] },
  { code: 'model_menu', title: '模型管理', routes: ['training'] },
  {
    code: 'ontology_menu',
    title: '本体建模',
    routes: ['ontology-graph', 'ontology-schema', 'ontology'],
  },
  { code: 'knowledge', title: '知识库管理', routes: ['redaction'] },
  { code: 'agent_menu', title: '智能体管理', routes: ['workflow'] },
] as const satisfies readonly { code: string; title: string; routes: readonly Route[] }[]
