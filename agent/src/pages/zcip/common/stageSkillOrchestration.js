/**
 * 标准知识 + Skill 驱动的共享阶段编排。
 * 页面负责提供业务输入与工具输出，模块负责绑定当前阶段的知识依据和 Skill。
 */
import { getSkillConfigById } from '@/pages/zcip/agent-center/data/skillPrompts'
import { getEditableModelSkillTemplate, getOrgCategoryUniverse, getOrgClassificationScheme, getOrgSourceCandidates } from '@/pages/zcip/agent-center/data/modelSkillConfig'

export const SKILL_STAGE_SPECS = {
  1: { skillId: 'boundary-config', name: '核算边界' },
  2: { skillId: 'model-material-parsing', name: '材料解析' },
  3: { skillId: 'data-collection', name: '数据采集' },
  4: { skillId: 'factor-matching', name: '因子匹配' },
  5: { skillId: 'data-validation', name: '数据校验' },
  6: { skillId: 'calculation-orchestration', name: '计算编排' },
  7: { skillId: 'analysis-orchestration', name: '分析编排' },
  8: { skillId: 'report-generation', name: '报告生成' }
}

function normalizeDimensions(dimensions) {
  return (Array.isArray(dimensions) ? dimensions : []).map(dim => ({
    key: dim.key || '',
    name: dim.name || dim.label || dim.key || '',
    desc: dim.desc || '',
    type: dim.type || 'list',
    points: (dim.points || []).map(pt => ({
      text: pt.text || '',
      clauseRefs: Array.isArray(pt.clauseRefs) ? pt.clauseRefs.slice() : []
    }))
  }))
}

/** 取当前标准中与阶段最相关的知识依据；保留分组和条款，供页面/任务追溯。 */
export function selectStageKnowledge(standard, stageIndex) {
  const dimensions = normalizeDimensions(standard && standard.dimensions)
  if (!dimensions.length) return []
  const groups = {
    1: ['boundary', 'scope', 'principle'],
    2: ['boundary', 'scope', 'factor', 'data'],
    3: ['data', 'factor', 'scope'],
    4: ['factor', 'data', 'scope'],
    5: ['data', 'quality', 'report'],
    6: ['factor', 'result', 'method'],
    7: ['result', 'report', 'quality'],
    8: ['report', 'quality']
  }
  const keys = groups[stageIndex] || []
  const selected = dimensions.filter(dim => keys.indexOf(dim.key) > -1)
  return selected.length ? selected : dimensions.slice(0, 1)
}

export function buildStageSkillRun(standard, stageIndex, input, options) {
  const spec = SKILL_STAGE_SPECS[stageIndex]
  if (!spec) return null
  const scenarioKey = (options && options.scenarioKey) || (input && input.scenarioKey) || ''
  const skill = getSkillConfigById(spec.skillId, scenarioKey)
  return {
    stageIndex,
    stageName: spec.name,
    skillId: spec.skillId,
    skillName: (skill && skill.name) || spec.name,
    skillModified: Boolean(skill && skill.modified),
    skillUpdatedAt: (skill && skill.updatedAt) || '',
    promptTemplate: (skill && skill.promptTemplate) || '',
    standardCode: (standard && standard.code) || '',
    standardName: (standard && standard.name) || '',
    knowledge: selectStageKnowledge(standard, stageIndex),
    input: input || null,
    status: 'idle',
    startedAt: '',
    finishedAt: '',
    output: null,
    error: ''
  }
}

export function stageSkillStateMap() {
  const result = {}
  Object.keys(SKILL_STAGE_SPECS).forEach(key => {
    result[key] = buildStageSkillRun(null, Number(key), null)
  })
  return result
}

/**
 * 执行一个阶段：调用页面提供的业务处理器，并把 Skill/知识/输入/输出固化。
 * handler 返回业务结果；handler 必须由当前场景实现，共享层负责执行契约和审计记录。
 */
export async function runStageSkill({ standard, stageIndex, input, handler, state, skillId, skillName }) {
  const run = buildStageSkillRun(standard, stageIndex, input, {
    outputContract: state && state.outputContract
  })
  if (run && skillId) {
    run.skillId = skillId
    if (skillName) run.skillName = skillName
  }
  if (!run) throw new Error('未知核算阶段：' + stageIndex)
  run.status = 'running'
  run.startedAt = new Date().toLocaleString('zh-CN', { hour12: false })
  if (state) Object.assign(state, run)
  try {
    if (typeof handler !== 'function') throw new Error('阶段 ' + stageIndex + ' 缺少 Skill 业务处理器')
    const output = await handler({ skill: run, knowledge: run.knowledge, input: input || null })
    run.output = output == null ? null : output
    run.status = 'completed'
    run.finishedAt = new Date().toLocaleString('zh-CN', { hour12: false })
    if (state) Object.assign(state, run)
    return { run, output }
  } catch (e) {
    run.status = 'failed'
    run.error = e && e.message ? e.message : String(e)
    run.finishedAt = new Date().toLocaleString('zh-CN', { hour12: false })
    if (state) Object.assign(state, run)
    throw e
  }
}

/**
 * 组织碳阶段3统一 Skill 运行时。
 *
 * 资源台账和上传材料都从这里进入同一候选契约。当前没有独立 Skill 服务，
 * 执行器按 Skill Prompt 约束做确定性归类；executionMode 明确标记为 rule-runtime，
 * 结果不会被误认为大模型推理。
 */
export const ORG_MODEL_SKILL_CONTRACT_VERSION = 'org-model-skill-v1'

function orgText(value) {
  return String(value === null || value === undefined ? '' : value).trim()
}

function orgClone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

function orgList(value) {
  return Array.isArray(value) ? value : []
}

function orgClassificationKey(scope, scheme) {
  const key = orgText(scope)
  if (!key || scheme.key !== 'iso-categories') return key
  if (key === 'scope1') return 'cat1'
  if (key === 'scope2') return 'cat2'
  if (key === 'scope3') return 'cat4'
  return key
}

function orgClassificationMeta(input) {
  const scheme = getOrgClassificationScheme(input.standardCode)
  const selected = orgList(input.boundaryConfig && input.boundaryConfig.selectedClassificationKeys)
  const allowed = selected.length ? selected : scheme.defaultSelected
  const options = orgList(input.boundaryConfig && input.boundaryConfig.classificationOptions)
  const labelMap = {}
  ;(options.length ? options : scheme.options || []).forEach(opt => {
    if (opt && opt.key) labelMap[opt.key] = opt.label || opt.key
  })
  return { scheme, allowed, labelMap }
}

function orgRunMeta(skillId, input, traceability, warnings) {
  const skill = getEditableModelSkillTemplate(skillId, 'ORG')
  return {
    contractVersion: ORG_MODEL_SKILL_CONTRACT_VERSION,
    skillId,
    skillName: skillId === 'model-material-parsing' ? '模型材料解析' : '模型构建',
    skillModified: Boolean(skill && skill.modified),
    skillUpdatedAt: (skill && skill.updatedAt) || '',
    scenarioKey: 'ORG',
    executionMode: 'rule-runtime',
    executedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
    inputSummary: {
      standardCode: orgText(input.standardCode),
      resourceCount: orgList(input.resources).length,
      recordCount: orgList(input.records).length,
      documentCount: orgList(input.documents).length
    },
    traceability,
    warnings
  }
}

function orgCategoryCandidates(input, meta) {
  const universe = getOrgCategoryUniverse(input.standardCode, input.standardConfig, input.platformTemplates)
  return universe.filter(cat => meta.allowed.indexOf(cat.classificationKey) > -1).map((cat, index) => {
    const classificationKey = cat.classificationKey || cat.key
    const categoryKey = orgText(cat.key || ((classificationKey || 'category') + '-' + index))
    return {
      candidateId: 'category:' + categoryKey,
      kind: 'category',
      categoryKey,
      classificationKey: orgText(classificationKey),
      classificationName: meta.labelMap[classificationKey] || classificationKey,
      title: orgText(cat.title),
      required: cat.required !== false,
      locked: Boolean(cat.locked || cat.required),
      source: cat.source || 'standard',
      clauseRefs: orgList(cat.clauseRefs).slice()
    }
  })
}

function orgInferResource(resource) {
  const hint = [resource.category, resource.sourceCategory, resource.sourceType, resource.name, resource.desc,
    resource.combustionType, resource.transportMode, resource.disposalType].filter(Boolean).join(' ')
  let scope = orgText(resource.scope)
  if (!scope) {
    if (resource.isScope3) scope = 'scope3'
    else if (resource.hasMeteringPoint && !resource.isEmissionSource) scope = 'scope2'
    else scope = 'scope1'
  }
  const categoryHint = orgText(resource.category || resource.sourceCategory || resource.suggestedCategory)
  const sourceHint = orgText(resource.sourceName || resource.name || resource.sourceType)
  if (/净购入电力|外购电力|净购入热力|外购热力|外购冷力/.test(sourceHint)) scope = 'scope2'
  const categoryIsScope3 = /运输|差旅|通勤|物流|废弃物|危废|采购|租赁|特许|投资|产品使用|商品|服务|资本/.test(categoryHint + ' ' + sourceHint)
  if (scope === 'scope3' && !resource.isScope3 && !categoryIsScope3) scope = 'scope1'
  if (scope === 'scope1' && /净购入电力|外购电力|净购入热力|外购热力|蒸汽|热水|冷力|用电|电费/.test(hint)) scope = 'scope2'
  if (scope !== 'scope3' && categoryIsScope3) scope = 'scope3'
  if (scope === 'scope3') {
    if (/废弃物|危废|垃圾|废水|填埋/.test(hint)) return { scope, hint: '废弃物处理' }
    if (/商品|服务|资本|采购/.test(hint)) return { scope, hint: '组织使用产品的间接排放' }
    if (/产品使用|末端处理|特许/.test(hint)) return { scope, hint: '组织产品相关的间接排放' }
    return { scope, hint: '运输间接排放' }
  }
  if (scope === 'scope1' && /工业过程|过程排放|工艺|冶炼|熟料|化工|化学反应/.test(hint)) return { scope, hint: '工业生产过程排放' }
  if (scope === 'scope1' && /制冷剂|灭火剂|逃逸|泄漏|SF₆|SF6|甲烷/.test(hint)) return { scope, hint: '逃逸排放' }
  if (scope === 'scope2') return { scope, hint: '输入能源间接排放' }
  return { scope, hint: '化石燃料燃烧' }
}

function orgResolveCategory(title, classificationKey, categories) {
  const scoped = categories.filter(cat => cat.classificationKey === classificationKey)
  const aliases = {
    '输入能源间接排放': ['净购入电力、热力排放', '输入能源间接排放', '外购电力', '外购热力'],
    '净购入电力、热力排放': ['净购入电力、热力排放', '输入能源间接排放', '外购电力', '外购热力'],
    '运输间接排放': ['运输与配送', '运输间接排放', '交通运输间接排放'],
    '运输与配送': ['运输与配送', '运输间接排放', '交通运输间接排放'],
    '组织使用产品的间接排放': ['组织使用产品的间接排放', '上下游产品与服务', '上下游产品与服务（范围3）'],
    '上下游产品与服务': ['上下游产品与服务', '组织使用产品的间接排放', '上下游产品与服务（范围3）'],
    '废弃物处理': ['废弃物处理', '废弃物处理与其他', '运营产生的废弃物'],
    '化石燃料燃烧': ['化石燃料燃烧', '燃料燃烧'],
    '工业生产过程排放': ['工业生产过程排放', '工业过程排放'],
    '逃逸排放': ['逃逸排放', '逸散排放']
  }
  const list = [title].concat(aliases[title] || [])
  for (let i = 0; i < list.length; i++) {
    const hit = scoped.find(cat => cat.title === list[i])
    if (hit) return hit
  }
  return null
}

function orgSourceName(resource, categoryTitle) {
  const sourceType = orgText(resource.sourceType)
  const name = orgText(resource.name)
  if (/净购入电力|外购电力|用电|电费|变压器|配电/.test(name)) return '净购入电力'
  if (/蒸汽|热力|换热/.test(name)) return '净购入热力（蒸汽）'
  if (sourceType) return sourceType
  if (/天然气/.test(name)) return '天然气'
  if (/柴油/.test(name)) return '柴油'
  if (/汽油/.test(name)) return '汽油'
  if (/燃煤|煤/.test(name)) return '燃煤'
  if (/燃料油/.test(name)) return '燃料油'
  if (/焦炭/.test(name)) return '焦炭'
  if (/净购入电力|外购电力|用电|电费|变压器|配电/.test(name)) return '净购入电力'
  if (/蒸汽|热力|换热/.test(name)) return '净购入热力（蒸汽）'
  if (/制冷|空调|冷机/.test(name)) return '制冷剂逃逸'
  if (/锅炉|窑炉|燃烧/.test(name)) return categoryTitle === '工业生产过程排放' ? '化学反应过程' : '天然气'
  return name || categoryTitle
}

function orgMaterialSourceName(record, categoryTitle) {
  const sourceText = orgText(record.sourceName || record.name)
  const raw = orgText(record.sourceName || record.name)
  const category = orgText(record.category || record.sourceCategory)
  const mapping = {
    '化石燃料燃烧': ['天然气', '柴油', '汽油', '燃煤', '燃料油', '焦炭'],
    '工业生产过程排放': ['化学反应过程', '金属冶炼', '水泥熟料生产', '化工合成'],
    '逸散排放': ['制冷剂逃逸', '灭火剂逃逸', 'SF₆ 逃逸', '甲烷逃逸'],
    '输入能源间接排放': ['净购入电力', '净购入热力（蒸汽）', '净购入热力（热水）', '外购冷力'],
    '净购入电力、热力排放': ['净购入电力', '净购入热力（蒸汽）', '净购入热力（热水）', '外购冷力'],
    '运输间接排放': ['上下游运输', '员工通勤', '商务旅行', '客户访问'],
    '运输与配送': ['上下游运输', '员工通勤', '商务旅行', '客户访问'],
    '组织使用产品的间接排放': ['外购商品与服务', '资本商品', '废弃物处理'],
    '上下游产品与服务': ['外购商品与服务', '资本商品', '废弃物处理'],
    '废弃物处理': ['运营废弃物处理', '废水处理', '固废填埋'],
    '废弃物处理与其他': ['运营废弃物处理', '废水处理', '固废填埋']
  }
  const allowed = mapping[category] || []
  const exact = allowed.find(item => item === raw || sourceText.indexOf(item) > -1)
  if (exact) return exact
  if (raw) return raw
  if (allowed.length) return allowed[0]
  return categoryTitle
}

function orgSourceCandidates(input, categories, meta, records, sourceType) {
  const candidates = []
  const unresolved = []
  const traceability = []
  records.forEach((record, index) => {
    if (!record || record.enabled === false) return
    const inferred = orgInferResource(record)
    const classificationKey = orgClassificationKey(inferred.scope, meta.scheme)
    const category = orgResolveCategory(inferred.hint, classificationKey, categories)
    const name = sourceType === 'material'
      ? orgMaterialSourceName(record, category ? category.title : inferred.hint)
      : orgSourceName(record, category ? category.title : inferred.hint)
    const unitName = orgText(record.unitName || record.unit || record.name) || name
    const candidateId = sourceType + ':' + orgText(record.recordId || record.id || index)
    const candidate = {
      candidateId,
      kind: 'source',
      resourceId: sourceType === 'resource' ? orgText(record.id) : '',
      recordId: sourceType === 'material' ? orgText(record.recordId) : '',
      classificationKey,
      categoryKey: category ? category.categoryKey : '',
      categoryTitle: category ? category.title : inferred.hint,
      name,
      unitName,
      suggestedClassification: category ? category.title : inferred.hint,
      sourceType,
      confidence: category ? Number(record.confidence || 0.88) : 0.4,
      checked: Boolean(category) && meta.allowed.indexOf(classificationKey) > -1,
      evidence: {
        fileName: orgText(record.fileName),
        sheetName: orgText(record.sheetName),
        rowNumber: record.rowNumber || null,
        sourceCategory: orgText(record.sourceCategory || record.category),
        sourceType: orgText(record.sourceType),
        building: orgText(record.building),
        scope: inferred.scope
      }
    }
    if (meta.allowed.indexOf(classificationKey) < 0 || !category) {
      candidate.checked = false
      unresolved.push({
        kind: meta.allowed.indexOf(classificationKey) < 0 ? 'classification-not-in-boundary' : 'category-unresolved',
        candidateId,
        name,
        reason: meta.allowed.indexOf(classificationKey) < 0 ? '建议归入未纳入当前边界的分类' : '未找到可安全归入的现有大类',
        suggestedClassification: candidate.suggestedClassification
      })
    }
    candidates.push(candidate)
    traceability.push({
      candidateId,
      sourceRef: sourceType === 'resource' ? 'org_resource:' + candidate.resourceId : candidate.evidence.fileName + ':' + candidate.evidence.rowNumber,
      matchedBy: sourceType === 'resource' ? 'resource+standard-mapping' : 'material-field+standard-mapping',
      standardCode: orgText(input.standardCode),
      classificationKey,
      categoryKey: candidate.categoryKey
    })
  })
  return { candidates, unresolved, traceability }
}

export function runOrgResourceModelSkill(input) {
  const context = input || {}
  const meta = orgClassificationMeta(context)
  const categories = orgCategoryCandidates(context, meta)
  const result = orgSourceCandidates(context, categories, meta, orgList(context.resources), 'resource')
  const warnings = []
  if (!orgList(context.resources).length) warnings.push('企业资源台账为空，未生成排放源候选')
  if (result.unresolved.length) warnings.push('有 ' + result.unresolved.length + ' 项资源需要人工确认归类')
  return {
    scenarioKey: 'ORG', contractVersion: ORG_MODEL_SKILL_CONTRACT_VERSION,
    model: { categories, sourceCandidates: result.candidates },
    candidates: result.candidates, unresolved: result.unresolved,
    traceability: result.traceability, warnings, errors: [],
    runMeta: orgRunMeta('model-construction', context, result.traceability, warnings)
  }
}

export function runOrgMaterialParseSkill(input) {
  const context = input || {}
  const rows = orgList(context.rows)
  const headers = rows.length ? orgList(rows[0]).map(orgText) : []
  const findHeader = names => headers.findIndex(header => names.some(name => header.indexOf(name) > -1))
  const sourceIndex = findHeader(['排放源', '能源品种', '设备名称', '设施名称', '名称'])
  const unitIndex = findHeader(['排放单元', '使用单元', '设施', '设备', '用能单元', '位置', '部门'])
  const categoryIndex = findHeader(['排放类别', '类别', '范围', '分类', '排放源类别'])
  const records = []
  const warnings = []
  const missingFields = []
  const traceability = []
  const fieldMappings = []
  if (sourceIndex < 0) missingFields.push({ field: 'sourceName', reason: '未识别到排放源或设备名称列' })
  if (unitIndex < 0) warnings.push('未识别到排放单元列，后续使用排放源名称作为单元')
  if (categoryIndex < 0) warnings.push('未识别到分类列，交由模型构建 Skill 推断')
  if (sourceIndex >= 0) fieldMappings.push({ field: 'sourceName', columnIndex: sourceIndex, header: headers[sourceIndex] })
  if (unitIndex >= 0) fieldMappings.push({ field: 'unitName', columnIndex: unitIndex, header: headers[unitIndex] })
  if (categoryIndex >= 0) fieldMappings.push({ field: 'category', columnIndex: categoryIndex, header: headers[categoryIndex] })
  rows.slice(1).forEach((row, offset) => {
    if (!Array.isArray(row)) return
    const sourceName = orgText(sourceIndex >= 0 ? row[sourceIndex] : row[0])
    if (!sourceName) return
    const recordId = 'row-' + (offset + 2)
    records.push({
      recordId, documentId: orgText(context.fileName), fileName: orgText(context.fileName),
      sheetName: orgText(context.sheetName), rowNumber: offset + 2,
      name: sourceName, sourceName,
      unitName: orgText(unitIndex >= 0 ? row[unitIndex] : sourceName) || sourceName,
      category: orgText(categoryIndex >= 0 ? row[categoryIndex] : ''),
      raw: orgClone(row)
    })
    traceability.push({ recordId, sourceRef: orgText(context.fileName) + ':' + (offset + 2), matchedBy: 'header-mapping' })
  })
  return {
    scenarioKey: 'ORG', contractVersion: ORG_MODEL_SKILL_CONTRACT_VERSION,
    documents: orgList(context.documents).map(orgClone), fieldMappings,
    entities: { products: [], systems: [], parts: [], materials: [], rawMaterials: [], facilities: [], sources: records.map(r => ({ name: r.sourceName, unitName: r.unitName, category: r.category })) },
    records, warnings, errors: [], missingFields, traceability,
    runMeta: orgRunMeta('model-material-parsing', context, traceability, warnings)
  }
}

export function runOrgMaterialModelSkills(input) {
  // 材料记录由模型构建 Skill 归入现有标准大类；不能因材料解析缺列而凭空新建标准大类。
  const context = input || {}
  const parsed = runOrgMaterialParseSkill(context)
  const classificationMeta = orgClassificationMeta(context)
  parsed.records.forEach(record => {
    const inferred = orgInferResource(record)
    const inferredKey = orgClassificationKey(inferred.scope, classificationMeta.scheme)
    record.scope = inferredKey
    record.isScope3 = inferredKey === 'scope3'
  })
  const meta = orgClassificationMeta(context)
  const categories = orgCategoryCandidates(context, meta)
  const result = orgSourceCandidates(context, categories, meta, parsed.records, 'material')
  result.unresolved = []
  result.candidates.forEach(candidate => {
    const exists = categories.some(category => category.categoryKey === candidate.categoryKey)
    if (!exists && candidate.categoryKey) {
      categories.push({
        candidateId: 'category:' + candidate.categoryKey,
        kind: 'category',
        categoryKey: candidate.categoryKey,
        classificationKey: candidate.classificationKey,
        classificationName: candidate.classificationKey,
        title: candidate.categoryTitle,
        required: false,
        locked: false,
        source: 'skill-suggested',
        clauseRefs: []
      })
    }
  })
  const warnings = parsed.warnings.concat(result.unresolved.length ? ['有 ' + result.unresolved.length + ' 项材料记录需要人工确认归类'] : [])
  return {
    scenarioKey: 'ORG', contractVersion: ORG_MODEL_SKILL_CONTRACT_VERSION,
    parse: parsed, model: { categories, sourceCandidates: result.candidates },
    candidates: result.candidates, unresolved: result.unresolved,
    traceability: parsed.traceability.concat(result.traceability), warnings, errors: [],
    runMeta: { contractVersion: ORG_MODEL_SKILL_CONTRACT_VERSION, scenarioKey: 'ORG', executionMode: 'rule-runtime',
      parse: parsed.runMeta, build: orgRunMeta('model-construction', { ...context, records: parsed.records }, result.traceability, warnings) }
  }
}

export function validateOrgModelSkillOutput(output) {
  const errors = []
  const candidates = orgList(output && output.candidates)
  const unresolved = orgList(output && output.unresolved)
  if (!output || output.scenarioKey !== 'ORG') errors.push('输出场景不是 ORG')
  if (!output || output.contractVersion !== ORG_MODEL_SKILL_CONTRACT_VERSION) errors.push('输出契约版本不匹配')
  if (!output || !output.runMeta || !output.runMeta.executionMode) errors.push('缺少 Skill 执行元数据')
  candidates.forEach(candidate => {
    if (candidate.kind !== 'source') return
    if (!candidate.candidateId) errors.push('候选缺少 candidateId')
    if (!candidate.name) errors.push('候选缺少排放源名称')
    if (!candidate.classificationKey) errors.push('候选缺少 classificationKey')
    if (!candidate.categoryKey && !unresolved.some(item => item.candidateId === candidate.candidateId)) {
      errors.push('候选缺少 categoryKey 且未进入待确认区：' + candidate.name)
    }
  })
  return { valid: errors.length === 0, errors }
}

export function skillCandidatesToSources(output) {
  const unresolved = orgList(output && output.unresolved)
  return orgList(output && output.candidates).filter(candidate => candidate.kind === 'source').map(candidate => ({
    candidateId: candidate.candidateId, name: candidate.name, category: candidate.categoryTitle,
    classificationKey: candidate.classificationKey, categoryKey: candidate.categoryKey,
    scope: candidate.classificationKey, unit: candidate.unitName, checked: candidate.checked !== false,
    confidence: candidate.confidence, sourceType: candidate.sourceType,
    evidence: orgClone(candidate.evidence || {}),
    unresolved: unresolved.some(item => item.candidateId === candidate.candidateId)
  }))
}
