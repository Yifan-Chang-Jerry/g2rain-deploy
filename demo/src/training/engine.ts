export const models = [
  { name: 'Qwen3-8B', path: 'Qwen/Qwen3-8B', template: 'qwen3', params: 8.2 },
  { name: 'Qwen2.5-7B-Instruct', path: 'Qwen/Qwen2.5-7B-Instruct', template: 'qwen', params: 7.6 },
  {
    name: 'DeepSeek-R1-Distill-Qwen-7B',
    path: 'deepseek-ai/DeepSeek-R1-Distill-Qwen-7B',
    template: 'deepseekr1',
    params: 7.6,
  },
  {
    name: 'Llama-3.1-8B-Instruct',
    path: 'meta-llama/Llama-3.1-8B-Instruct',
    template: 'llama3',
    params: 8,
  },
]
export const methods = ['LoRA', 'QLoRA', 'Freeze', 'Full'] as const
export const stages = { sft: '监督微调 SFT', dpo: '直接偏好优化 DPO' }
export type Stage = keyof typeof stages
export type Method = (typeof methods)[number]
export type Example = { instruction: string; output: string; before: string }
export const examples: Example[] = [
  {
    instruction: '申请住院医疗理赔要准备哪些材料？',
    before: '一般需要提供医疗单据、身份证以及相关申请材料。不同保险产品要求不同，请咨询保险公司。',
    output:
      '申请住院医疗理赔时，请先准备以下四类材料：\n\n1. 身份证明及理赔申请书。\n2. 住院病历、诊断证明和出院小结。\n3. 医疗发票、费用明细及医保结算单。\n4. 收款人银行账户信息。\n\n在理赔服务中心选择「医疗险理赔」后，按提示上传清晰的材料照片。具体要求以保单条款和审核通知为准。',
  },
  {
    instruction: '提交申请后怎样查看理赔进度？',
    before: '您可以通过服务网站、客服电话或者业务人员查询理赔进度。',
    output:
      '请登录安澜保险服务中心，打开「我的理赔」，选择对应案件查看时间线。\n\n如果状态是「待补充材料」，可点击「补件」查看缺失清单并重新上传。请勿在公开对话中发送身份证或银行卡号。',
  },
  {
    instruction: '发票遗失了还可以申请理赔吗？',
    before: '发票是理赔的重要凭证，建议您先咨询保险公司是否能用其他材料替代。',
    output:
      '您可以先向医院申请补打发票，或在医院的电子票据平台下载原始电子发票。\n\n如果无法补打，请通过「我的理赔 → 补件说明」提交遗失说明和医院盖章的费用证明。审核人员会结合保单条款确认可接受的凭证。',
  },
  {
    instruction: '收到部分赔付后，如何核对免赔额？',
    before: '免赔额是保险合同中的约定项目，请以合同为准。',
    output:
      '打开「我的理赔 → 已结案 → 赔付明细」，对照保单的免赔额与赔付比例，核对已扣减的医保统筹、自费项目和本年度已用免赔额。如有异议，可在明细页面申请复核。',
  },
  {
    instruction: '请帮我联系人工客服复核理赔结果。',
    before: '请您拨打保险公司客服电话。',
    output:
      '请在案件详情中点击「申请复核」，选择争议费用并附上补充凭证，再选择「联系理赔专员」。请勿在对话中发送完整身份证号或银行账号。',
  },
]
export const datasets = [
  { id: 'claims_qa', stage: 'sft', name: '理赔服务问答', count: 3240, samples: [0, 1, 2] },
  { id: 'policy_terms', stage: 'sft', name: '医疗险条款解读', count: 1860, samples: [3, 0] },
  { id: 'service_dialog', stage: 'sft', name: '客服对话（脱敏）', count: 1240, samples: [4, 1] },
  { id: 'claims_preference', stage: 'dpo', name: '理赔回答偏好对', count: 1680, samples: [1, 2, 3] },
  { id: 'support_preference', stage: 'dpo', name: '人工复核偏好对', count: 760, samples: [4, 0] },
] as const
export type Config = {
  model: number
  method: Method
  stage: Stage
  data: string[]
  precision: 'bf16' | 'fp16' | 'fp32'
  quant: '4' | '8'
  lr: number
  epochs: number
  batch: number
  accumulate: number
  cutoff: number
  rank: number
  alpha: number
  dropout: number
  warmup: number
  scheduler: 'cosine' | 'linear' | 'constant'
  validation: number
  saveSteps: number
  freezeLayers: number
  beta: number
}

export const base: Config = {
  model: 0,
  method: 'LoRA',
  stage: 'sft',
  data: ['claims_qa', 'service_dialog'],
  precision: 'bf16',
  quant: '4',
  lr: 0.00005,
  epochs: 3,
  batch: 2,
  accumulate: 8,
  cutoff: 2048,
  rank: 8,
  alpha: 16,
  dropout: 0.05,
  warmup: 0.1,
  scheduler: 'cosine',
  validation: 0.1,
  saveSteps: 100,
  freezeLayers: 2,
  beta: 0.1,
}
export const selectedData = (c: Config) =>
  datasets.filter((d) => d.stage === c.stage && c.data.includes(d.id))
export const lora = (c: Config) => c.method === 'LoRA' || c.method === 'QLoRA'
export function estimate(c: Config) {
  const rows = selectedData(c).reduce((n, d) => n + d.count, 0)
  const batch = c.batch * c.accumulate
  const steps = Math.ceil(Math.floor(rows * (1 - c.validation)) / batch) * c.epochs
  const factor =
    c.method === 'Full' ? 15 : c.method === 'QLoRA' ? +c.quant / 8 + 0.3 : c.precision === 'fp32' ? 4 : 2
  const vram =
    models[c.model].params * factor +
    2.6 +
    ((c.batch * c.cutoff) / 2048) * 0.8 +
    (lora(c) ? c.rank / 12 : 1.2)
  return { rows, batch, steps, vram: Math.round(vram * 10) / 10 }
}

export function parameters(c: Config, output: string) {
  const m = models[c.model]
  return {
    stage: c.stage,
    do_train: true,
    model_name_or_path: m.path,
    template: m.template,
    finetuning_type: lora(c) ? 'lora' : c.method.toLowerCase(),
    ...(lora(c)
      ? { lora_rank: c.rank, lora_alpha: c.alpha, lora_dropout: c.dropout, lora_target: 'all' }
      : {}),
    ...(c.method === 'QLoRA' ? { quantization_bit: +c.quant, quantization_method: 'bitsandbytes' } : {}),
    ...(c.method === 'Freeze' ? { freeze_trainable_layers: c.freezeLayers } : {}),
    ...(c.stage === 'dpo' ? { pref_beta: c.beta, pref_loss: 'sigmoid' } : {}),
    dataset: selectedData(c)
      .map((d) => d.id)
      .join(','),
    dataset_dir: 'data',
    cutoff_len: c.cutoff,
    per_device_train_batch_size: c.batch,
    gradient_accumulation_steps: c.accumulate,
    learning_rate: c.lr,
    num_train_epochs: c.epochs,
    lr_scheduler_type: c.scheduler,
    warmup_ratio: c.warmup,
    ...(c.precision !== 'fp32' ? { [c.precision]: true } : {}),
    val_size: c.validation,
    ...(c.validation ? { eval_strategy: 'steps', eval_steps: c.saveSteps } : {}),
    logging_steps: 5,
    save_steps: c.saveSteps,
    plot_loss: true,
    output_dir: 'saves/' + output,
    report_to: 'none',
  }
}

export function command(c: Config, output: string) {
  const params = Object.entries(parameters(c, output))
  return {
    shell: [
      'llamafactory-cli train',
      ...params.map(([name, value]) => '  --' + name + ' ' + value),
    ].join(' \\\n'),
    yaml: params.map(([name, value]) => name + ': ' + JSON.stringify(value)).join('\n') + '\n',
  }
}
export type TaskStatus = '运行中' | '已暂停' | '已完成' | '已停止'
export type Job = { config: Config; id: string; status: TaskStatus; progress: number }
export const history: Job[] = [
  { config: base, id: 'claims-sft-003', status: '已完成', progress: 100 },
  {
    config: { ...base, model: 1, method: 'QLoRA', data: ['policy_terms', 'claims_qa'], rank: 16 },
    id: 'claims-sft-002',
    status: '已完成',
    progress: 100,
  },
  {
    config: { ...base, model: 2, stage: 'dpo', data: ['claims_preference'], lr: 0.00001 },
    id: 'claims-dpo-001',
    status: '已完成',
    progress: 100,
  },
]
export const running = (job: Job) => job.status === '运行中' || job.status === '已暂停'
export function advance(job: Job): Job {
  if (job.status !== '运行中') return job
  const progress = Math.min(100, job.progress + 2)
  return { ...job, status: progress === 100 ? '已完成' : job.status, progress }
}

export function metric(config: Config, percent: number) {
  const p = percent / 100
  const wiggle = (Math.sin(p * 94) + Math.cos(p * 53) + Math.sin(p * 177)) * (1.1 - p) * 0.045
  const loss =
    0.254 +
    config.model * 0.05 +
    0.08 * (config.stage === 'dpo' ? 1 : 0) +
    2.38 * Math.exp(-p * config.epochs * 1.34) +
    wiggle
  const evalLoss = loss + 0.11 + 0.022 * Math.sin(p * 37) + p * 0.04
  const frac = Math.max(0, (p - config.warmup) / (1 - config.warmup))
  const decay =
    config.scheduler === 'linear'
      ? 1 - frac
      : config.scheduler === 'constant'
        ? 1
        : (1 + Math.cos(Math.PI * frac)) * 0.5
  const lr = p < config.warmup ? (p / config.warmup) * config.lr : config.lr * decay
  return { loss, evalLoss, lr, step: Math.round(estimate(config).steps * p) }
}
export function answer(question: string): Example {
  if (/复核|人工|客服/.test(question)) return examples[4]
  if (/免赔|赔付|保额/.test(question)) return examples[3]
  if (/发票|丢失|遗失/.test(question)) return examples[2]
  if (/进度|查询|提交后/.test(question)) return examples[1]
  if (/理赔|住院|医保|材料/.test(question)) return examples[0]
  return {
    instruction: question,
    before: '请您补充一些相关信息，我可以更好地协助您。',
    output:
      '我可以协助您了解安澜保险的医疗理赔流程。请说明想咨询申请材料、进度查询、票据补交还是赔付复核。请不要发送个人证件和账号信息。',
  }
}
