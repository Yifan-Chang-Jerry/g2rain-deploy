import { detect, output, template } from '../redaction/mask.ts'
import type { Node, Edge } from '@xyflow/react'

export const kinds = {
  start: {
    name: '用户输入',
    color: '#3775f5',
    group: '基础',
    description: '接收问题与材料',
    value: '用户问题',
  },
  classifier: {
    name: '问题分类器',
    color: '#8762ee',
    group: '逻辑',
    description: '根据意图选择处理分支',
    value: 'Qwen3-8B',
  },
  knowledge: {
    name: '知识检索',
    color: '#13a691',
    group: '检索与处理',
    description: '检索关联知识库',
    value: '理赔业务知识库',
  },
  llm: {
    name: '大语言模型',
    color: '#6564e8',
    group: '基础',
    description: '调用模型生成回答',
    value: 'Qwen3-8B',
  },
  http: {
    name: 'HTTP 请求',
    color: '#3186dd',
    group: '检索与处理',
    description: '读取模拟业务数据',
    value: '/claims/status',
  },
  mask: {
    name: '知识脱敏',
    color: '#f39932',
    group: '检索与处理',
    description: '隐藏文本中的敏感信息',
    value: '个人信息保护',
  },
  condition: {
    name: '条件分支',
    color: '#19a5c6',
    group: '逻辑',
    description: '按关键词判断并选择路径',
    value: '加急',
  },
  template: {
    name: '模板转换',
    color: '#cc6791',
    group: '检索与处理',
    description: '将变量填入文本模板',
    value: '理赔服务',
  },
  answer: {
    name: '直接回复',
    color: '#1bab74',
    group: '输出',
    description: '向用户返回处理结果',
    value: '回复内容',
  },
  ticket: {
    name: '转交人工',
    color: '#e98933',
    group: '输出',
    description: '创建服务工单并转接',
    value: '理赔服务组',
  },
} as const

export type Kind = keyof typeof kinds
export type Config = {
  kind: Kind
  name: string
  value: string
  prompt: string
  temperature: number
  limit: number
  branches: string[]
}
export type FlowNode = Node<Config, 'card'>
export type Graph = { nodes: FlowNode[]; edges: Edge[] }
export type Step = { id: string; text: string; edgeId?: string; ms: number }
export const models = ['Qwen3-8B', 'DeepSeek-V3', 'GLM-4-Plus', 'Qwen3-8B · 理赔专版']
export const questions = [
  '住院医疗险申请理赔，需要准备哪些材料？',
  '帮我查一下案件 AL20260418 的理赔进度。',
  '我叫陈雨桐，电话 13800001234，我想转人工咨询。',
]
export const branches = ['材料咨询', '进度查询', '人工服务']

export function makeNode(
  id: string,
  kind: Kind,
  x: number,
  y: number,
  settings: Partial<Config> = {},
): FlowNode {
  const prompt =
    {
      start: questions[0],
      llm: '你是安澜保险理赔助手。根据知识库内容回答用户的问题，按条列出需要提交的材料。',
      answer: '{{input}}',
      template: '案件进展通知：{{input}}',
      classifier: '判断客户想了解理赔材料、查询进度，还是联系人工服务。',
    }[kind as string] ?? ''
  return {
    id,
    position: { x, y },
    type: 'card',
    deletable: kind !== 'start',
    data: {
      kind,
      name: kinds[kind].name,
      value: kinds[kind].value,
      prompt,
      limit: 3,
      temperature: 0.3,
      branches:
        kind === 'classifier' ? [...branches] : kind === 'condition' ? ['满足条件', '其他情况'] : [],
      ...settings,
    },
  }
}
export function wire(source: string, target: string, handle = 'out'): Edge {
  return {
    id: source + '-' + handle + '-' + target,
    source,
    target,
    sourceHandle: handle,
    type: 'default',
  }
}
export const flowNames = ['智能理赔助手', '医疗票据预审', '空白工作流']
export function sample(index = 0): Graph {
  const start = makeNode('start', 'start', 0, 199)
  if (index === 2) return { nodes: [start], edges: [] }
  if (index === 1)
    return {
      nodes: [
        start,
        makeNode('clean', 'mask', 294, 199),
        makeNode('check', 'condition', 588, 154, { name: '是否包含发票', value: '发票' }),
        makeNode('done', 'answer', 882, 70, {
          name: '确认收件',
          prompt: '已收到医疗发票，预计 1 个工作日内完成预审。',
        }),
        makeNode('missing', 'answer', 882, 290, {
          name: '提示补件',
          prompt: '请补充带有医院盖章的医疗发票，以便核对费用。',
        }),
      ],
      edges: [
        wire('start', 'clean'),
        wire('clean', 'check'),
        wire('check', 'done', '0'),
        wire('check', 'missing', '1'),
      ],
    }
  return {
    nodes: [
      start,
      makeNode('intent', 'classifier', 294, 140),
      makeNode('kb', 'knowledge', 588, 0, { name: '理赔知识检索' }),
      makeNode('api', 'http', 588, 199, { name: '查询理赔进度' }),
      makeNode('clean', 'mask', 588, 398, { name: '隐私信息脱敏' }),
      makeNode('reply', 'llm', 882, 0, { name: '生成理赔指引' }),
      makeNode('status', 'answer', 882, 199, { name: '回复案件进度' }),
      makeNode('agent', 'ticket', 882, 398, { name: '转交人工客服' }),
    ],
    edges: [
      wire('start', 'intent'),
      wire('intent', 'kb', '0'),
      wire('intent', 'api', '1'),
      wire('intent', 'clean', '2'),
      wire('kb', 'reply'),
      wire('api', 'status'),
      wire('clean', 'agent'),
    ],
  }
}
export function terminal(kind: Kind) {
  return kind === 'answer' || kind === 'ticket'
}
export function outlets(data: Config): string[] {
  if (terminal(data.kind)) return []
  return data.branches.length ? data.branches.map((_, i) => String(i)) : ['out']
}

export function canLink(graph: Graph, source: string, target: string, port = 'out') {
  const from = graph.nodes.find((n) => n.id === source)
  const to = graph.nodes.find((n) => n.id === target)
  if (!to || !from || to.data.kind === 'start' || !outlets(from.data).includes(port)) return false
  const seen = new Set<string>()
  function loops(id: string): boolean {
    if (id === source) return true
    if (seen.has(id)) return false
    seen.add(id)
    return graph.edges.some((edge) => edge.source === id && loops(edge.target))
  }
  return !loops(target)
}

export function validate(graph: Graph): string | undefined {
  const start = graph.nodes.find((n) => n.data.kind === 'start')
  if (!start) return '需要添加一个用户输入节点'
  const visited = new Set<string>()
  const queue = [start]
  for (const node of queue) {
    if (visited.has(node.id)) continue
    visited.add(node.id)
    for (const port of outlets(node.data)) {
      const links = graph.edges.filter((e) => e.source === node.id && e.sourceHandle === port)
      if (links.length === 0 && node.data.kind === 'llm') continue
      const label = node.data.branches[+port]
      if (!links.length)
        return '请连接「' + node.data.name + '」' + (label ? '的「' + label + '」分支' : '的输出')
      const edge = links[0]
      const next = graph.nodes.find((n) => n.id === edge.target)
      if (links.length !== 1 || !next || !canLink(graph, node.id, next.id, port))
        return '请检查「' + node.data.name + '」的连线'
      queue.push(next)
    }
  }
  const orphan = graph.nodes.find((n) => !visited.has(n.id))
  if (orphan) return '「' + orphan.data.name + '」未接入工作流，请连接或删除'
}

function classify(question: string, choices: string[]) {
  const matched = choices.findIndex((c) => question.includes(c))
  if (matched >= 0) return matched
  if (/人工|投诉|客服|转接|电话/.test(question)) return 2
  if (/进度|到哪|查|状态|多久|结果|AL\d+/i.test(question)) return 1
  return 0
}

// Deterministic demo executor. Nodes never fetch a URL or evaluate entered prompts.
export function simulate(graph: Graph, question: string): Step[] {
  const error = validate(graph)
  if (error) throw new Error(error)
  let value = question
  let node = graph.nodes.find((n) => n.data.kind === 'start')
  const result: Step[] = []
  while (node && result.length < graph.nodes.length) {
    const { id, data } = node
    const { kind, branches: choices } = data
    let port = 'out'
    let text = ''
    const render = () =>
      data.prompt.replace(/\{\{(input|query)\}\}/g, (_, field) => (field === 'query' ? question : value))
    switch (kind) {
      case 'classifier':
        port = String(classify(value, choices))
        text = '分类结果 · ' + choices[+port]
        break
      case 'condition':
        port = value.includes(data.value) ? '0' : '1'
        text = choices[+port]
        break
      case 'knowledge': {
        const sources = data.value.includes('保单')
          ? ['保单查询指引', '保障责任说明', '保单生效时间']
          : [
              '住院医疗理赔材料清单',
              '医疗费用审核标准',
              '理赔申请服务指南',
              '住院费用明细示例',
              '理赔申请表填写规范',
            ]
        value = sources
          .slice(0, data.limit)
          .map((s) => '《' + s + '》')
          .join('、')
        text = data.value + ' · 命中 ' + Math.min(data.limit, sources.length) + ' 条\n' + value
        break
      }
      case 'http':
        value = data.value.includes('policy')
          ? '保单 AL-2026-0318 有效，保障期至 2027 年 3 月 17 日。'
          : '案件 ' +
            (question.match(/AL\d+/i)?.[0] || 'AL20260418') +
            ' 已完成资料核验，目前正在审核医疗费用，预计 2 个工作日内完成。'
        break
      case 'llm': {
        const short = /简短|简洁|一句/.test(data.prompt)
        value = value.includes('保单查询')
          ? '请在「我的保单」中选择对应保单，核对保障期限和责任范围。'
          : short
            ? '请准备身份证明、住院病历、费用清单及发票、收款账户信息。'
            : '申请住院医疗险理赔，请准备以下材料：\n1. 被保险人身份证明及理赔申请书\n2. 出院小结、住院病历及诊断证明\n3. 医疗费用发票、费用明细和医保结算单\n4. 收款人的银行账户信息\n\n具体材料请以保单条款及审核通知为准。'
        if (data.prompt.includes('{{input}}') || data.prompt.includes('{{query}}')) value = render()
        break
      }
      case 'mask':
        value = output(value, detect(value, template(data.value === '金融数据保护' ? 1 : 0)))
        break
      case 'template':
      case 'answer':
        value = render()
        break
      case 'ticket':
        value = '已为您创建工单 AL-1028，转交「' + data.value + '」跟进。可在服务中心查看处理进度。'
        break
    }
    const edge = graph.edges.find((e) => e.source === id && e.sourceHandle === port)
    result.push({
      id,
      text: text || value,
      edgeId: edge?.id,
      ms: kind === 'llm' ? 1150 : kind === 'classifier' ? 420 : kind === 'start' ? 12 : 180,
    })
    node = graph.nodes.find((n) => n.id === edge?.target)
  }
  return result
}
