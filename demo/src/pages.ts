// Shared by the offline demo and the optional G2rain main-shell build.
export const pages = {
  workflow: '工作流编排',
  ontology: '智能体辅助构建本体',
  redaction: '知识脱敏',
  training: '模型微调',
} as const

export const titles = {
  ...pages,
  'ontology-graph': '本体图谱',
  'ontology-schema': '实体与关系',
} as const

export type Page = keyof typeof pages
export type Route = keyof typeof titles

export function workspace(route: Route): Page {
  return route === 'ontology-graph' || route === 'ontology-schema' ? 'ontology' : route
}

// Match the release console's menu order. Keep the original four links stable.
export const groups = [
  { code: 'model_menu', title: '模型管理', routes: ['training'] },
  {
    code: 'ontology_menu',
    title: '本体建模',
    routes: ['ontology-graph', 'ontology-schema', 'ontology'],
  },
  { code: 'knowledge', title: '知识库管理', routes: ['redaction'] },
  { code: 'agent_menu', title: '智能体管理', routes: ['workflow'] },
] as const satisfies readonly { code: string; title: string; routes: readonly Route[] }[]
