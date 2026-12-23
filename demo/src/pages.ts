// Shared by the offline demo and the optional G2rain main-shell build.
export const pages = {
  workflow: '工作流编排',
  ontology: '智能体辅助构建本体',
  redaction: '知识脱敏',
  training: '模型微调',
} as const

export type Page = keyof typeof pages
