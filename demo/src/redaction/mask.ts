export const methods = {
  partial: '局部遮盖',
  block: '全部遮盖',
  alias: '替换标签',
  remove: '移除内容',
} as const
export type Method = keyof typeof methods

export const categories = {
  person: { label: '姓名', color: '#3269e0', sample: '陈雨桐' },
  phone: { label: '手机号码', color: '#8752d6', sample: '13800001234' },
  identity: { label: '身份证号', color: '#d77617', sample: '310000199204185268' },
  bank: { label: '银行账号', color: '#c24e7f', sample: '6222000011112222333' },
  email: { label: '电子邮箱', color: '#009178', sample: 'chen@example.com' },
  address: { label: '详细地址', color: '#277dae', sample: '上海市浦东新区安澜路88号' },
  claim: { label: '业务编号', color: '#7b65ce', sample: 'AL20260418' },
  keyword: { label: '自定义词', color: '#cc4d50', sample: '安澜医院' },
  manual: { label: '手动标注', color: '#586883', sample: '' },
} as const
export type Category = keyof typeof categories
export type RuleKey = Exclude<Category, 'manual'>
export const keys = (Object.keys(categories) as Category[]).filter((k): k is RuleKey => k !== 'manual')
export type Policy = {
  name: string
  rules: Record<RuleKey, { enabled: boolean; method: Method }>
  words: string
}
export type Span = { start: number; end: number; kind: Category }
export type Edit = { skip?: boolean; replacement?: string }
export type Hit = Span & {
  id: string
  original: string
  replacement: string
  skip: boolean
  edited: boolean
}
export const presets = ['个人信息保护', '金融业务外发', '严格匿名化']
export function template(i = 0): Policy {
  const rules = {} as Policy['rules']
  for (const key of keys) {
    rules[key] = {
      enabled: (key !== 'claim' && key !== 'keyword') || i !== 0,
      method:
        i === 2
          ? 'alias'
          : key === 'address' || key === 'keyword'
            ? 'alias'
            : key === 'bank' && i === 1
              ? 'block'
              : 'partial',
    }
  }
  return { name: presets[i], rules, words: '安澜医院，星海科技' }
}

export function replace(value: string, kind: Category, method: Method) {
  switch (method) {
    case 'remove':
      return ''
    case 'alias':
      return '【' + categories[kind].label + '】'
    case 'block':
      return '******'
  }
  if (kind === 'bank' || kind === 'phone') value = value.replace(/[ -]/g, '')
  if (kind === 'email') return value[0] + '***' + value.slice(value.indexOf('@'))
  if (kind === 'person') return value[0] + '*'.repeat(value.length - 1)
  if (kind === 'address') return (value.length > 7 ? value.slice(0, 3) : '') + '******'
  if (value.length <= 4) return '**'
  const first = kind === 'bank' ? 4 : kind === 'keyword' ? 1 : 3
  const last = kind === 'phone' || kind === 'bank' ? 4 : kind === 'keyword' ? 1 : 2
  return (
    value.slice(0, first) +
    '*'.repeat(Math.max(3, Math.min(8, value.length - first - last))) +
    value.slice(-last)
  )
}

// Use bounded patterns and literal keywords only. User input is never compiled as a regex.
const patterns: Partial<Record<RuleKey, RegExp>> = {
  identity: /(?<![\dA-Za-z])(\d{6}(?:19|20)\d{9}[\dXx]|\d{15})(?![\dA-Za-z])/g,
  bank: /(?<!\d)(\d{4}(?:[ -]?\d{4}){3}(?:[ -]?\d{1,3})?)(?!\d)/g,
  phone: /(?<!\d)((?:(?:\+?86)[ -]?)?1[3-9]\d[ -]?\d{4}[ -]?\d{4})(?!\d)/g,
  email: /([\w.%+-]{1,64}@[\w.-]{1,100}\.[A-Za-z]{2,24})/g,
  person:
    /(?:(?:姓名|我叫)[：:为是 \t]{0,6}|(?:联系人|申请人|投保人|被保(?:险)?人|受益人|收款人|患者|客户名称|户名|经办人)(?:[：:为是 \t]{1,6}|(?!信息|姓名|类型|电话|签名|签字|资料|确认|已)))([\u3400-\u9fff·]{2,5}?)(?=(?:先生|女士|于\d)|[，。、；：:;, 　\t\r\n|（(]|$)/g,
  address: /(?:地址|住址|居住地|现居)[：:为 \t]{0,6}([^，。；;|\t\n\r]{5,90})/g,
  claim: /(?<![0-9A-Za-z])((?:AL|CL|BX|PL|POL)[-]?\d{6,20})(?![0-9A-Za-z])/gi,
}
export const maxHits = 1500
export const maxLength = 200000
export function keywords(input: string) {
  return [
    ...new Set(
      input
        .split(/[，,、;；\n]/)
        .map((w) => w.trim())
        .filter(Boolean),
    ),
  ].slice(0, 50)
}

export function detect(
  text: string,
  policy: Policy,
  manual: Span[] = [],
  edits: Record<string, Edit> = {},
): Hit[] {
  if (text.length > maxLength) throw new Error('文档超过 20 万字，请分段处理')
  const occupied = new Uint8Array(text.length)
  const hits: Hit[] = []
  function accept({ kind, start, end }: Span) {
    if (start < 0 || end > text.length || end <= start || occupied.subarray(start, end).includes(1))
      return
    if (hits.length >= maxHits) throw new Error('匹配内容超过 1,500 处，请分段处理')
    occupied.fill(1, start, end)
    const original = text.slice(start, end)
    const id = [kind, start, end].join('-')
    const edit = edits[id]
    const method = kind === 'manual' ? 'block' : policy.rules[kind].method
    hits.push({
      id,
      original,
      kind,
      start,
      end,
      replacement: edit?.replacement ?? replace(original, kind, method),
      skip: !!edit?.skip,
      edited: edit?.replacement !== undefined,
    })
  }
  for (const mark of manual) accept(mark)
  for (const [category, pattern] of Object.entries(patterns)) {
    const kind = category as RuleKey
    if (!policy.rules[kind].enabled) continue
    for (const match of text.matchAll(pattern)) {
      const end = match.index + match[0].length
      accept({ kind, start: end - match[1].length, end })
    }
  }
  if (policy.rules.keyword.enabled)
    for (const word of keywords(policy.words).sort((a, b) => b.length - a.length)) {
      let from = 0
      while ((from = text.indexOf(word, from)) !== -1) {
        accept({ kind: 'keyword', start: from, end: from + word.length })
        from += word.length
      }
    }
  return hits.sort((a, b) => a.start - b.start)
}

export function output(text: string, hits: Hit[]) {
  const result: string[] = []
  let pos = 0
  for (const hit of hits) {
    result.push(text.slice(pos, hit.start), hit.skip ? hit.original : hit.replacement)
    pos = hit.end
  }
  result.push(text.slice(pos))
  return result.join('')
}
