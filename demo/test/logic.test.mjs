import test from 'node:test'
import assert from 'node:assert/strict'
import { sample, questions, simulate, validate, wire, canLink } from '../src/workflow/graph.ts'
import { template, detect, output, keys, maxHits, maxLength } from '../src/redaction/mask.ts'
import { examples } from '../src/redaction/samples.ts'
import { initial, merge, prompts, suggest, removeEntity } from '../src/ontology/model.ts'
import {
  advance,
  base,
  estimate,
  metric,
  parameters,
  command,
  selectedData,
} from '../src/training/engine.ts'

test('questions route to independent, connected branches', () => {
  const graph = sample()
  assert.equal(validate(graph), undefined)
  assert.deepEqual(
    questions.map((q) => simulate(graph, q).map((step) => step.id)),
    [
      ['start', 'intent', 'kb', 'reply'],
      ['start', 'intent', 'api', 'status'],
      ['start', 'intent', 'clean', 'agent'],
    ],
  )
  assert.doesNotMatch(simulate(graph, questions[2])[2].text, /陈雨桐|13800001234/)
  assert.match(simulate(sample(1), '住院发票')[3].text, /已收到/)
  assert.match(simulate(sample(1), '病历')[3].text, /请补充/)
})
test('flow validation rejects orphaned nodes, cycles and missing output', () => {
  const graph = sample()
  assert.equal(canLink(graph, 'api', 'intent'), false)
  assert.equal(canLink(graph, 'start', 'start'), false)
  assert.equal(canLink(graph, 'agent', 'kb'), false)
  assert.equal(canLink(graph, 'start', 'kb'), true)
  assert.match(validate(sample(2)), /请连接/)
  assert.match(
    validate({ ...graph, edges: [...graph.edges.slice(0, -1), wire('clean', 'intent')] }),
    /检查/,
  )
  assert.match(
    validate({ ...graph, edges: [...graph.edges.slice(0, 1), ...graph.edges.slice(2)] }),
    /材料咨询/,
  )
  assert.match(
    validate({ ...graph, nodes: [...graph.nodes, { ...graph.nodes.at(-1), id: 'orphan' }] }),
    /未接入/,
  )
})
test('all five sample texts remove identifying values, including Chinese name labels', () => {
  assert.equal(examples.length, 5)
  for (const { text } of examples) {
    const hits = detect(text, template())
    const result = output(text, hits)
    assert.doesNotMatch(result, /陈雨桐|周远航|沈文静|赵明|\d{11}/)
    assert.ok(
      hits.every(
        (h, i) => h.original === text.slice(h.start, h.end) && (!i || h.start >= hits[i - 1].end),
      ),
    )
    assert.equal(
      output(
        text,
        hits.map((h) => ({ ...h, skip: true })),
      ),
      text,
    )
  }
  assert.match(
    output(examples[0].text, detect(examples[0].text, template())),
    /一、申请人信息\n申请人姓名：陈\*\*/,
  )
})
test('custom policies are literal; edits, skips and manual spans are tied to source offsets', () => {
  const p = template()
  const text = '编号 AL20260418，138 0000 1234，138-0000-4567，A.*企业，手动'
  p.words = 'A.*企业，A.*'
  p.rules.keyword = { enabled: true, method: 'alias' }
  const manual = [{ kind: 'manual', start: text.length - 2, end: text.length }]
  const hits = detect(text, p, manual)
  assert.deepEqual(
    hits.map((h) => h.kind),
    ['phone', 'phone', 'keyword', 'manual'],
  )
  const edited = detect(text, p, manual, {
    [hits[0].id]: { replacement: '已隐藏' },
    [hits[1].id]: { skip: true },
  })
  assert.equal(output(text, edited), '编号 AL20260418，已隐藏，138-0000-4567，【自定义词】，******')
  p.rules.phone.enabled = false
  p.rules.keyword.method = 'remove'
  assert.equal(output(text, detect(text, p)), '编号 AL20260418，138 0000 1234，138-0000-4567，，手动')
  const strict = template(2)
  assert.ok(keys.every((k) => strict.rules[k].enabled))
  assert.doesNotMatch(output(text, detect(text, strict)), /AL20260418/)
})
test('overlap and size guards fail closed', () => {
  const p = template(1)
  const hits = detect('证件号 310000199204185268', p)
  assert.equal(hits.length, 1)
  assert.equal(hits[0].kind, 'identity')
  assert.throws(() => detect('13800001234 '.repeat(maxHits + 1), p), /1,500/)
  assert.throws(() => detect('a'.repeat(maxLength + 1), p), /20 万/)
})
test('ontology never creates dangling references from a partial selection', () => {
  const suggestion = suggest(initial, prompts[0])
  const proposalIds = [...suggestion.entities, ...suggestion.relations].map((e) => e.id)
  const partial = merge(initial, suggestion, new Set(proposalIds.filter((id) => id !== 'account')))
  assert.equal(partial.entities.length, 8)
  assert.deepEqual(partial.relations, initial.relations)
  const full = merge(initial, suggestion, new Set(proposalIds))
  assert.equal(full.entities.length, 9)
  assert.equal(full.relations.length, 11)
  assert.equal(suggest(full, prompts[0]).entities.length, 0)
  assert.equal(suggest(full, prompts[0]).relations.length, 0)
  assert.deepEqual(removeEntity(full, 'account').relations, initial.relations)
  assert.equal(initial.entities.length, 7)
})
test('custom concepts respect names, attributes and explicit associations', () => {
  const proposal = suggest(initial, '新增实体 康复方案，属性：方案编号、疗程，关联被保险人')
  assert.equal(proposal.entities[0].name, '康复方案')
  assert.deepEqual(proposal.entities[0].attributes, ['方案编号', '疗程'])
  assert.equal(proposal.relations[0].source, 'insured')
})
test('fine-tuning command and estimates follow methods and dataset selection', () => {
  assert.deepEqual(
    selectedData(base).map((d) => d.id),
    base.data,
  )
  const stats = estimate(base)
  assert.equal(stats.rows, 4480)
  assert.equal(stats.batch, 16)
  assert.equal(stats.steps, 756)
  assert.ok(estimate({ ...base, method: 'QLoRA' }).vram < stats.vram)
  assert.ok(estimate({ ...base, method: 'Full' }).vram > stats.vram)
  const q = { ...base, method: 'QLoRA', stage: 'dpo', data: ['claims_qa', 'claims_preference'] }
  const params = parameters(q, 'job')
  assert.equal(params.dataset, 'claims_preference')
  assert.equal(params.quantization_bit, 4)
  assert.equal(params.finetuning_type, 'lora')
  assert.equal(params.pref_beta, q.beta)
  assert.equal(parameters({ ...base, method: 'Full' }, 'job').lora_rank, undefined)
  assert.equal(parameters({ ...base, method: 'Freeze' }, 'job').freeze_trainable_layers, 2)
  assert.match(command(q, 'job').shell, /^llamafactory-cli train \\\n  --stage dpo/)
  assert.match(command(q, 'job').yaml, /output_dir: "saves\/job"/)
})
test('simulated training pauses and completes consistently with the plotted data', () => {
  let task = { status: '运行中', progress: 0, config: base, id: 'demo' }
  for (let i = 0; i < 10; i++) task = advance(task)
  assert.equal(task.progress, 20)
  for (const status of ['已暂停', '已停止']) assert.equal(advance({ ...task, status }).progress, 20)
  for (let i = 0; i < 55; i++) task = advance(task)
  assert.equal(task.progress, 100)
  assert.equal(task.status, '已完成')
  assert.ok(metric(base, 100).loss < metric(base, 0).loss)
  assert.equal(metric(base, 100).step, estimate(base).steps)
  assert.equal(metric(base, 100).lr, 0)
})
