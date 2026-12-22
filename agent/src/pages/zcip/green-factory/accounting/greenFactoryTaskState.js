/**
 * 绿色工厂任务状态兼容与快照工具。
 *
 * 当前页面为五阶段：标准适配、模型搭建、数据收集、核算评价、材料归档。
 * 历史任务存在四阶段 phaseDetails 和六阶段算力设施案例，统一在读取时迁移。
 */
const PHASE_SCHEMA_VERSION = 4
const DECLARATION_LEVELS = { municipal: '市级', provincial: '省级', national: '国家级' }

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function sourceFromRow(row) {
  const item = row || {}
  const data = item.data || {}
  const factor = item.factor || {}
  return {
    name: item.item || item.name || '待补充参数',
    unit: data.unit || item.unit || '',
    source: data.source || item.source || '待确认',
    value: data.value === undefined ? '' : data.value,
    factor: factor.value === undefined ? '' : factor.value,
    factorUnit: factor.unit || '',
    factorSource: factor.source || ''
  }
}

function buildModelsFromCollect(collectModel) {
  const groups = Array.isArray(collectModel) ? collectModel : []
  return clone(groups).map((group, groupIndex) => ({
    key: 'MODEL-' + (group.no || groupIndex + 1),
    name: group.indicator || group.name || '评价指标',
    category: group.category || '',
    formula: group.formula || '',
    subModules: (group.subs || []).map((sub, subIndex) => {
      const rows = Array.isArray(sub.rows) ? sub.rows : []
      const sources = rows.map(sourceFromRow)
      return {
        symbol: sub.symbol || 'P' + (subIndex + 1),
        name: sub.name || '参数',
        itemLabel: sub.itemLabel || '参数',
        sources,
        sourceOptions: Array.from(new Set(sources.map(source => source.source).filter(Boolean)))
      }
    })
  }))
}


function normalizePhaseDetails(source) {
  const raw = isObject(source) ? clone(source) : {}
  const canonical = Number(raw.__phaseSchemaVersion) >= PHASE_SCHEMA_VERSION
  const standard = raw[0] || {}
  let collection
  let evaluation
  let material

  if (canonical) {
    collection = raw[1]
    evaluation = raw[2]
    material = raw[3]
  } else if (Number(raw.__phaseSchemaVersion) === 3) {
    collection = raw[2]
    evaluation = raw[3]
    material = raw[4]
  } else {
    const collectAtOne = isObject(raw[1]) && Array.isArray(raw[1].collectModel)
    const collectAtTwo = isObject(raw[2]) && Array.isArray(raw[2].collectModel)
    const evalAtTwo = isObject(raw[2]) && Array.isArray(raw[2].indicators)
    const evalAtThree = isObject(raw[3]) && Array.isArray(raw[3].indicators)
    const materialAtThree = isObject(raw[3]) && (raw[3].evidence || raw[3].evidenceChain)
    const materialAtFour = isObject(raw[4]) && (raw[4].evidence || raw[4].evidenceChain)
    const materialAtFive = isObject(raw[5]) && (raw[5].evidence || raw[5].evidenceChain)
    collection = collectAtOne ? raw[1] : collectAtTwo ? raw[2] : { collectModel: [] }
    evaluation = evalAtTwo ? raw[2] : evalAtThree ? raw[3] : { indicators: [] }
    material = materialAtThree ? raw[3] : materialAtFour ? raw[4] : materialAtFive ? raw[5] : { evidence: { total: 0, autoCollected: 0, manualProvided: 0 }, evidenceChain: [] }
  }

  const next = {
    ...raw,
    0: standard,
    1: collection || { collectModel: [] },
    2: evaluation || { indicators: [] },
    3: material || { evidence: { total: 0, autoCollected: 0, manualProvided: 0 }, evidenceChain: [] },
    __phaseSchemaVersion: PHASE_SCHEMA_VERSION
  }
  delete next[4]
  delete next.model
  return next
}
function migrateLegacyStepIndex(index) {
  const value = Number(index) || 0
  if (value <= 0) return 0
  if (value === 1) return 1
  return Math.min(3, value - 1)
}

function resolveStepIndex(task) {
  const raw = Number(task && task.currentStepIndex) || 0
  const version = Number(task && task.phaseSchemaVersion) || 0
  if (version >= 4) return Math.min(3, raw)
  if (version === 3) return raw <= 1 ? raw : Math.min(3, raw - 1)
  if (version >= 2) return Math.min(3, raw)
  return migrateLegacyStepIndex(raw)
}

function declarationLevelLabel(value) {
  return DECLARATION_LEVELS[String(value || '').toLowerCase()] || '层级未标记'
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
    declarationLevel: source.declarationLevel || '',
    eligibilityDecision: clone(source.eligibilityDecision) || null,
    materialSkillConfig: clone(source.materialSkillConfig) || null,
    dataValidation: clone(phaseDetails[1] && phaseDetails[1].dataValidation) || null,
    validatedSnapshot: clone(phaseDetails[1] && phaseDetails[1].validatedSnapshot) || null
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
    declarationLevel: task.declarationLevel || '',
    eligibilityDecision: clone(task.eligibilityDecision) || null,
    period,
    status: '已归档',
    sourceAgent: '绿色工厂自评价智能体',
    payload: {
      taskId: task.id || '',
      score: options.score == null ? '' : String(options.score),
      snapshot: clone(options.snapshot) || null,
      declarationLevel: task.declarationLevel || '',
      eligibilityDecision: clone(task.eligibilityDecision) || null
    }
  }
}

module.exports = {
  PHASE_SCHEMA_VERSION,
  DECLARATION_LEVELS,
  declarationLevelLabel,
  buildModelsFromCollect,
  normalizePhaseDetails,
  migrateLegacyStepIndex,
  resolveStepIndex,
  buildTaskSnapshot,
  archiveIdForTask,
  buildArchivePayload
}
