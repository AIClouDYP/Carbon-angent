/**
 * 绿色工厂任务状态兼容与快照工具。
 *
 * 当前页面为五阶段：标准适配、模型搭建、数据收集、核算评价、材料归档。
 * 历史任务存在四阶段 phaseDetails 和六阶段算力设施案例，统一在读取时迁移。
 */
const PHASE_SCHEMA_VERSION = 3

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function normalizePhaseDetails(source) {
  const raw = isObject(source) ? clone(source) : {}
  const canonical = Number(raw.__phaseSchemaVersion) >= PHASE_SCHEMA_VERSION

  let standard
  let model
  let collection
  let evaluation
  let material

  if (canonical) {
    standard = raw[0]
    model = raw[1]
    collection = raw[2]
    evaluation = raw[3]
    material = raw[4]
  } else {
    standard = raw[0]
    const modelFromAlias = isObject(raw.model) && Array.isArray(raw.model.indicatorModels)
    const modelAtOne = isObject(raw[1]) && Array.isArray(raw[1].indicatorModels)
    const collectAtOne = isObject(raw[1]) && Array.isArray(raw[1].collectModel)
    const collectAtTwo = isObject(raw[2]) && Array.isArray(raw[2].collectModel)
    const evalAtTwo = isObject(raw[2]) && Array.isArray(raw[2].indicators)
    const evalAtThree = isObject(raw[3]) && Array.isArray(raw[3].indicators)
    const materialAtThree = isObject(raw[3]) && (raw[3].evidence || raw[3].evidenceChain)
    const materialAtFour = isObject(raw[4]) && (raw[4].evidence || raw[4].evidenceChain)
    const materialAtFive = isObject(raw[5]) && (raw[5].evidence || raw[5].evidenceChain)
    const legacyFour = modelFromAlias || modelAtOne || collectAtOne || collectAtTwo || evalAtTwo || materialAtThree

    if (!legacyFour && materialAtFive) {
      model = raw[1]
      collection = raw[2]
      evaluation = raw[3]
      material = raw[4]
    } else {
      model = modelFromAlias ? raw.model : modelAtOne ? raw[1] : { indicatorModels: [] }
      collection = collectAtOne ? raw[1] : collectAtTwo ? raw[2] : { collectModel: [] }
      evaluation = evalAtTwo ? raw[2] : evalAtThree ? raw[3] : { indicators: [] }
      material = materialAtThree ? raw[3] : materialAtFour ? raw[4] : materialAtFive ? raw[5] : { evidence: { total: 0, autoCollected: 0, manualProvided: 0 }, evidenceChain: [] }
    }
  }

  const next = {
    ...raw,
    0: standard || {},
    1: model || { indicatorModels: [] },
    2: collection || { collectModel: [] },
    3: evaluation || { indicators: [] },
    4: material || { evidence: { total: 0, autoCollected: 0, manualProvided: 0 }, evidenceChain: [] },
    __phaseSchemaVersion: PHASE_SCHEMA_VERSION
  }
  next.model = next[1]
  return next
}
function migrateLegacyStepIndex(index) {
  const value = Number(index) || 0
  return value >= 1 ? value + 1 : 0
}

function resolveStepIndex(task) {
  const raw = Number(task && task.currentStepIndex) || 0
  if (!task || Number(task.phaseSchemaVersion) >= 2) return Math.min(4, raw)
  return migrateLegacyStepIndex(raw)
}

function buildTaskSnapshot(state) {
  const source = state || {}
  const phaseDetails = normalizePhaseDetails(source.phaseDetails)
  return {
    phaseSchemaVersion: PHASE_SCHEMA_VERSION,
    phaseDetails,
    phaseOps: clone(source.phaseOps) || {},
    currentStepIndex: Number(source.currentStepIndex) || 0,
    maxStepIndex: Number(source.maxStepIndex) || 0,
    invalidatedStages: clone(source.invalidatedStages) || [],
    confirmRecords: clone(source.confirmRecords) || [],
    isReportArchived: source.isReportArchived === true,
    archiveId: source.archiveId || '',
    messages: clone(source.messages) || [],
    products: clone(source.products) || [],
    intensityBasis: source.intensityBasis || 'product',
    applicantType: source.applicantType || 'manufacturing',
    scenarioMode: source.scenarioMode || 'improve',
    baselineYear: source.baselineYear == null ? '' : String(source.baselineYear),
    currentPlanId: source.currentPlanId || '',
    currentPlanLabel: source.currentPlanLabel || '',
    materialSkillConfig: clone(source.materialSkillConfig) || null
  }
}

function archiveIdForTask(taskId) {
  return 'gf-report-' + String(taskId || '')
}

function buildArchivePayload(input) {
  const options = input || {}
  const task = options.task || {}
  const subject = task.factoryName || task.subject || ''
  const period = task.baselineYear == null ? '' : String(task.baselineYear)
  const id = archiveIdForTask(task.id)
  return {
    id,
    reportNo: 'GF-' + String(task.id || ''),
    name: subject + '-绿色工厂评价指标自评表',
    type: '绿色工厂',
    typeLabel: '绿色工厂自评价',
    subject,
    standard: task.planLabel || task.standard || '',
    period,
    status: '已归档',
    sourceAgent: '绿色工厂自评价智能体',
    payload: {
      taskId: task.id || '',
      score: options.score == null ? '' : String(options.score),
      snapshot: clone(options.snapshot) || null
    }
  }
}

module.exports = {
  PHASE_SCHEMA_VERSION,
  normalizePhaseDetails,
  migrateLegacyStepIndex,
  resolveStepIndex,
  buildTaskSnapshot,
  archiveIdForTask,
  buildArchivePayload
}
