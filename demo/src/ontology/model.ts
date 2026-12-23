export const groups = {
  case: { name: '业务事件', color: '#3566ee' },
  person: { name: '参与方', color: '#8858cf' },
  document: { name: '凭证资料', color: '#158da3' },
  payment: { name: '资金信息', color: '#dc8325' },
  rule: { name: '业务规则', color: '#119a74' },
}
export type Group = keyof typeof groups
export type Entity = { id: string; name: string; group: Group; attributes: string[] }
export type Relation = { id: string; source: string; label: string; target: string }
export type Model = { entities: Entity[]; relations: Relation[] }
export type Proposal = Model & { note: string }
export const entity = (id: string, name: string, group: Group, attributes: string): Entity => ({
  id,
  name,
  group,
  attributes: parseAttributes(attributes),
})
export const relation = (source: string, label: string, target: string): Relation => ({
  id: source + '-' + label + '-' + target,
  source,
  label,
  target,
})
export function parseAttributes(text: string) {
  return [
    ...new Set(
      text
        .split(/[,，、|\n；;\s]/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ].slice(0, 20)
}
export const initial: Model = {
  entities: [
    entity('claim', '理赔案件', 'case', '案件编号 申请日期 案件状态 申请金额'),
    entity('insured', '被保险人', 'person', '客户编号 姓名 证件号码 手机号码'),
    entity('policy', '保险合同', 'rule', '保单号 生效日 到期日 保额'),
    entity('materials', '理赔材料', 'document', '材料编号 材料类型 提交日期'),
    entity('hospital', '医疗机构', 'person', '机构编码 机构名称 医院等级'),
    entity('admission', '住院记录', 'document', '住院号 入院日期 出院日期 诊断结果'),
    entity('payment', '赔付记录', 'payment', '赔付编号 核赔金额 支付时间'),
  ],
  relations: [
    relation('insured', '申请', 'claim'),
    relation('claim', '依据', 'policy'),
    relation('claim', '包含', 'materials'),
    relation('claim', '关联', 'hospital'),
    relation('claim', '核验', 'admission'),
    relation('claim', '产生', 'payment'),
    relation('insured', '持有', 'policy'),
    relation('hospital', '出具', 'admission'),
    relation('materials', '来自', 'hospital'),
  ],
}
export const prompts = [
  '补充赔付账户和开户银行',
  '增加医疗发票和费用明细',
  '补充核赔人员与复核流程',
  '补充保障责任和除外条款',
  '提取事故及报案信息',
]
const scenarios = [
  {
    pattern: /银行|收款|账户|账号|打款|转账/,
    note: '建议沿着赔付资金流向，补充收款账户及开户机构。',
    entities: [
      entity('account', '收款账户', 'payment', '账户编号 户名 银行账号 账户状态'),
      entity('bank', '开户银行', 'person', '银行编码 银行名称 支行地址'),
    ],
    relations: [relation('payment', '转入', 'account'), relation('account', '开立于', 'bank')],
  },
  {
    pattern: /发票|明细|单据|费用/,
    note: '将医疗发票与费用明细分开建模，支持逐项核对理赔凭证。',
    entities: [
      entity('invoice', '医疗发票', 'document', '发票号码 开票日期 金额'),
      entity('expense', '费用明细', 'document', '项目名称 数量 单价 医保类型'),
    ],
    relations: [relation('materials', '包含', 'invoice'), relation('invoice', '列明', 'expense')],
  },
  {
    pattern: /复核|审批|核赔|审核/,
    note: '加入复核事件及负责人，便于追踪每一次审核结果。',
    entities: [
      entity('review', '复核记录', 'case', '复核编号 复核时间 审核意见'),
      entity('auditor', '核赔人员', 'person', '工号 姓名 业务部门'),
    ],
    relations: [relation('claim', '提交', 'review'), relation('auditor', '执行', 'review')],
  },
  {
    pattern: /保障|条款|险种|责任/,
    note: '区分保障范围和除外情形，为理赔判定提供条款依据。',
    entities: [
      entity('coverage', '保障责任', 'rule', '责任类型 赔付比例 免赔额'),
      entity('exclusion', '除外条款', 'rule', '条款编号 条款原文 生效条件'),
    ],
    relations: [relation('policy', '约定', 'coverage'), relation('coverage', '排除', 'exclusion')],
  },
  {
    pattern: /事故|报案|出险/,
    note: '关联事故经过与报案记录，补齐理赔案件的来源。',
    entities: [
      entity('incident', '保险事故', 'case', '事故编号 出险时间 出险地点 事故类型'),
      entity('report', '报案记录', 'document', '报案号 报案时间 报案渠道'),
    ],
    relations: [relation('claim', '源自', 'report'), relation('report', '描述', 'incident')],
  },
]
// Small offline intent matcher for the workshop. Explicit entity/attribute syntax takes precedence.
export function suggest(model: Model, input: string): Proposal {
  const text = input.trim()
  const custom = text.match(/(?:实体|概念|对象)[「“"'：:\s]*([\u3400-\u9fffA-Za-z0-9_]{1,14})/)
  const scenario = custom ? undefined : scenarios.find((s) => s.pattern.test(text))
  let suggested: Proposal
  if (scenario) suggested = scenario
  else {
    const name =
      custom?.[1] ??
      text
        .replace(/^(?:请|帮我|新增|补充|添加|增加|构建|创建|一个|定义)+/, '')
        .split(/[，,。、；;\n\s]/)[0]
    if (!name || name.length > 14)
      return {
        entities: [],
        relations: [],
        note: '请给出具体概念，例如「新增实体 康复方案，属性：方案编号、疗程，关联理赔案件」。',
      }
    const attrs =
      text.match(/属性[为：:\s]*([^。；;\n]+)/)?.[1]?.split(/[，,]\s*关联/)[0] || '编号 名称 描述'
    const source =
      model.entities.find((e) => text.includes(e.name) && name !== e.name) ?? model.entities[0]
    const item = entity('new-' + name, name, 'case', attrs)
    suggested = {
      entities: [item],
      relations: source ? [relation(source.id, '关联', item.id)] : [],
      note: '已提取「' + name + '」。确认添加后，可点击图中的实体调整属性和分类。',
    }
  }
  const alias = new Map<string, string>()
  const entities = suggested.entities.filter((e) => {
    const old = model.entities.find((x) => x.id === e.id || x.name === e.name)
    if (old) alias.set(e.id, old.id)
    return !old
  })
  const valid = new Set([...model.entities, ...entities].map((e) => e.id))
  const relations = suggested.relations
    .map((r) => relation(alias.get(r.source) ?? r.source, r.label, alias.get(r.target) ?? r.target))
    .filter(
      (r) =>
        valid.has(r.source) &&
        valid.has(r.target) &&
        r.source !== r.target &&
        !model.relations.some(
          (o) => o.source === r.source && o.target === r.target && o.label === r.label,
        ),
    )
  return {
    entities,
    relations,
    note:
      entities.length || relations.length
        ? suggested.note
        : '相关实体和关系已存在，没有重复添加。可以试试下方的其他建模方向。',
  }
}

export function merge(model: Model, proposal: Proposal, selected: Set<string>): Model {
  const entities = [...model.entities, ...proposal.entities.filter((e) => selected.has(e.id))]
  const ids = new Set(entities.map((e) => e.id))
  return {
    entities,
    relations: [
      ...model.relations,
      ...proposal.relations.filter((r) => selected.has(r.id) && ids.has(r.source) && ids.has(r.target)),
    ],
  }
}

export function removeEntity(model: Model, id: string): Model {
  return {
    entities: model.entities.filter((e) => e.id !== id),
    relations: model.relations.filter((r) => r.source !== id && r.target !== id),
  }
}
