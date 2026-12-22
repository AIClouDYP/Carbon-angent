/**
 * 标准配置 + Skill 配置的统一运行契约。
 * 纯函数模块，供九阶段工作台消费。
 */
const DEFAULT_SCENARIO = 'PCF'
function clone(value) { return value === undefined ? undefined : JSON.parse(JSON.stringify(value)) }
function asObject(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {} }
function asArray(value) { return Array.isArray(value) ? value.filter(item => item !== undefined && item !== null) : [] }
function cleanText(value) { return String(value == null ? '' : value).trim() }
function stableStringify(value) {
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']'
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stableStringify(value[key])).join(',') + '}'
  return JSON.stringify(value === undefined ? null : value)
}
function shortHash(value) {
  const text = stableStringify(value)
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 16777619) }
  return ('00000000' + (hash >>> 0).toString(16)).slice(-8)
}
function profileKeyFrom(standardConfig, explicit) {
  if (explicit && explicit.profileKey) return cleanText(explicit.profileKey)
  const code = cleanText(standardConfig && standardConfig.code) || 'generic-pcf'
  const version = cleanText(standardConfig && standardConfig.version)
  const normalizedCode = code.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  const normalizedVersion = version.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return [normalizedCode || 'generic-pcf', normalizedVersion].filter(Boolean).join('-')
}
function inferFieldType(field, def) {
  if (def && def.type) return def.type
  if (field && field.type) return field.type
  const key = typeof field === 'string' ? field : (field && field.key) || ''
  if (/timeBoundary|period|date/i.test(key)) return 'text'
  if (/includedLifecycleStages|impactCategories|availableFactorLibraries|allowedScopes|allowedUnitTypes/i.test(key)) return 'multiselect'
  if (/cutoff|energy|mass|quantity|capacity|rated|cycle|year|life/i.test(key)) return 'text'
  if (/lifecycleScope|unitType|allocationRule|aggregationRule/i.test(key)) return 'select'
  return 'text'
}
export function normalizeBoundarySchema(template, fieldDefs) {
  const tpl = asObject(template)
  const defs = asObject(fieldDefs)
  const labels = asObject(tpl.labels)
  const defaults = asObject(tpl.defaults)
  const source = Array.isArray(tpl.schema) && tpl.schema.length ? tpl.schema : asArray(tpl.fields).map(key => ({ key }))
  const result = []
  const seen = {}
  source.forEach((rawField, index) => {
    const field = typeof rawField === 'string' ? { key: rawField } : asObject(rawField)
    const key = cleanText(field.key)
    if (!key || seen[key]) return
    seen[key] = true
    const def = asObject(defs[key])
    const label = cleanText(field.label || labels[key] || def.label || key)
    const type = inferFieldType(field, def)
    const options = asArray(field.options).length ? asArray(field.options) : asArray(def.options).map(option => typeof option === 'string' ? { label: option, value: option } : option)
    const defaultValue = field.defaultValue !== undefined ? field.defaultValue : (defaults[key] !== undefined ? defaults[key] : def.defaultValue)
    result.push({
      key, label, type,
      options: options.map(option => typeof option === 'string' ? { label: option, value: option } : { label: cleanText(option.label || option.value), value: option.value === undefined ? option.label : option.value }).filter(option => option.label || option.value !== undefined),
      required: field.required === true || def.required === true,
      locked: field.locked === true || def.locked === true,
      group: cleanText(field.group || def.group || (index < 3 ? 'scenario' : 'common')),
      help: cleanText(field.help || def.help || ''),
      unit: cleanText(field.unit || def.unit || ''),
      defaultValue: clone(defaultValue)
    })
  })
  return result
}
function normalizeLockedFields(value) {
  if (!value) return {}
  if (Array.isArray(value)) return value.reduce((result, key) => { if (key) result[key] = '标准配置锁定'; return result }, {})
  return Object.keys(asObject(value)).reduce((result, key) => {
    const item = value[key]
    if (item) result[key] = typeof item === 'string' ? item : (item.reason || item.clause || '标准配置锁定')
    return result
  }, {})
}
function isRuntimeEnumValue(field, value) {
  const key = cleanText(field && field.key)
  const text = cleanText(value)
  if (!key || !text) return true
  if (key === 'lifecycleScope') return ['cradle-to-grave', 'cradle-to-gate', 'cradle-to-use', 'gate-to-gate', 'partial-cfp'].indexOf(text) > -1
  if (key === 'unitType') return ['declaration', 'functional', 'reference'].indexOf(text) > -1
  if (key === 'allocationRule') return ['mass', 'economic', 'energy', 'physical'].indexOf(text) > -1
  if (key === 'timeBoundary') return /^\d{4}-\d{2}-\d{2}\s+-\s+\d{4}-\d{2}-\d{2}$/.test(text)
  if (key === 'cutoffItemThreshold' || key === 'cutoffTotalThreshold') return /^\d+(?:\.\d+)?%$/.test(text)
  if (key === 'unitDetail') return !(/(应|须|使用|采用|定义|量化)/.test(text) && !/功能单位为|声明单位为/.test(text))
  return true
}
function buildBoundaryDefaults(schema, boundaryTemplate, standardBoundary) {
  const defaults = {}
  schema.forEach(field => { if (field.defaultValue !== undefined) defaults[field.key] = clone(field.defaultValue) })
  const templateDefaults = asObject(boundaryTemplate && boundaryTemplate.defaults)
  Object.keys(templateDefaults).forEach(key => { if (templateDefaults[key] !== undefined) defaults[key] = clone(templateDefaults[key]) })
  const standardValues = asObject(standardBoundary)
  Object.keys(standardValues).forEach(key => {
    if (standardValues[key] !== undefined && standardValues[key] !== null && standardValues[key] !== '') defaults[key] = clone(standardValues[key])
  })
  return defaults
}
function normalizeModelBlueprint(runtimeProfile, modelSkill, standardConfig) {
  const profile = asObject(runtimeProfile)
  const skill = asObject(modelSkill)
  const explicit = asObject(profile.modelBlueprint).hierarchy ? profile.modelBlueprint : (asObject(skill.modelBlueprint).hierarchy ? skill.modelBlueprint : null)
  if (explicit) return {
    version: cleanText(explicit.version) || '1.0.0',
    hierarchy: asArray(explicit.hierarchy).map(cleanText).filter(Boolean),
    structure: cleanText(explicit.structure),
    stageBlueprint: clone(asArray(explicit.stageBlueprint)),
    processBlueprint: clone(asArray(explicit.processBlueprint)),
    requiredProcessTypes: clone(asArray(explicit.requiredProcessTypes)),
    optionalProcessTypes: clone(asArray(explicit.optionalProcessTypes)),
    requiredFlowTypes: clone(asArray(explicit.requiredFlowTypes)),
    aggregationRules: clone(asArray(explicit.aggregationRules)),
    validationRules: clone(asArray(explicit.validationRules))
  }
  const modelConfig = asObject(standardConfig && standardConfig.modelConfig)
  return {
    version: '1.0.0', hierarchy: clone(asArray(modelConfig.hierarchy)), structure: cleanText(modelConfig.structure),
    stageBlueprint: clone(asArray(modelConfig.stages).map(stage => typeof stage === 'string' ? { title: stage } : stage)),
    processBlueprint: [], requiredProcessTypes: clone(asArray(modelConfig.requiredProcesses)),
    optionalProcessTypes: clone(asArray(modelConfig.optionalProcesses)),
    requiredFlowTypes: clone(asArray(modelConfig.requiredInputs).concat(asArray(modelConfig.requiredOutputs))),
    aggregationRules: clone(asArray(modelConfig.aggregationRules)), validationRules: clone(asArray(modelConfig.validationRules))
  }
}
function normalizeMetric(metric, index) {
  const item = asObject(metric)
  const key = cleanText(item.key || item.code) || ('metric-' + (index + 1))
  const denominator = item.denominator === undefined ? { type: 'literal', value: 1 } : (typeof item.denominator === 'object' ? item.denominator : { type: 'literal', value: item.denominator })
  return {
    key, name: cleanText(item.name || item.label || key), numerator: cleanText(item.numerator || 'totalEmission'),
    denominator: { type: cleanText(denominator.type || 'literal'), key: cleanText(denominator.key || denominator.field || ''), value: denominator.value === undefined ? 1 : denominator.value, unit: cleanText(denominator.unit || '') },
    unit: cleanText(item.unit || 'kgCO2e'), primary: item.primary === true || index === 0, required: item.required !== false,
    legalLimit: item.legalLimit === undefined ? null : clone(item.legalLimit), clauseRefs: clone(asArray(item.clauseRefs))
  }
}
function normalizeCalculationContract(runtimeProfile, calculationSkill) {
  const profileContract = asObject(runtimeProfile.calculationContract)
  const skillContract = asObject(calculationSkill && calculationSkill.calculationContract)
  const source = Object.keys(profileContract).length ? profileContract : skillContract
  const metrics = asArray(source.metrics)
  return {
    version: cleanText(source.version) || '1.0.0', profileKey: cleanText(source.profileKey || runtimeProfile.profileKey),
    metrics: metrics.length ? metrics.map(normalizeMetric) : [normalizeMetric({ key: 'carbon-footprint', name: '产品碳足迹', numerator: 'totalEmission', denominator: { type: 'literal', value: 1 }, unit: 'kgCO2e', primary: true }, 0)],
    breakdowns: clone(asArray(source.breakdowns)), adjustments: clone(asArray(source.adjustments)), rounding: clone(asObject(source.rounding)), clauseRefs: clone(asArray(source.clauseRefs))
  }
}
function normalizeReportSection(section, index) {
  if (typeof section === 'string') return { id: section, title: section, type: 'text', fields: [] }
  const item = asObject(section)
  return { id: cleanText(item.id || item.key) || ('section-' + (index + 1)), title: cleanText(item.title || item.name) || ('章节 ' + (index + 1)), type: cleanText(item.type) || 'form', fields: clone(asArray(item.fields)) }
}
function normalizeReportContract(runtimeProfile, reportSkill, standardConfig) {
  const profileContract = asObject(runtimeProfile.reportContract)
  const skillContract = asObject(reportSkill && reportSkill.reportContract)
  const standardTemplate = asObject(standardConfig && standardConfig.reportTemplateDetail)
  const source = Object.keys(profileContract).length ? profileContract : (Object.keys(skillContract).length ? skillContract : standardTemplate)
  const rawSections = asArray(source.sections)
  const sections = rawSections.length ? rawSections.map(normalizeReportSection) : ['cover', 'executive-summary', 'methodology', 'calculation-results', 'data-quality', 'uncertainty', 'recommendations', 'appendix'].map(normalizeReportSection)
  return { version: cleanText(source.version) || '1.0.0', templateId: cleanText(source.templateId || source.id) || 'standard-carbon-report-v1', title: cleanText(source.title || source.name) || '', sections, requiredFields: clone(asArray(source.requiredFields)), disclaimer: cleanText(source.disclaimer), clauseRefs: clone(asArray(source.clauseRefs)) }
}
function normalizeSkillBindings(runtimeProfile, skillConfigs) {
  const explicit = asObject(runtimeProfile.skillBindings)
  const configs = asObject(skillConfigs)
  const ids = Object.keys(explicit).length ? Object.keys(explicit) : Object.keys(configs)
  return ids.reduce((result, skillId) => {
    const configured = asObject(explicit[skillId])
    const skill = asObject(configs[skillId])
    result[skillId] = { skillId, version: cleanText(configured.version || skill.version) || '1.0.0', enabled: configured.enabled !== false, toolBindings: clone(asArray(configured.toolBindings || skill.toolBindings)), inputContract: clone(asArray(configured.inputContract || skill.inputContract)), outputContract: clone(asArray(configured.outputContract || skill.outputContract)), preconditions: clone(asArray(configured.preconditions || skill.preconditions)), postconditions: clone(asArray(configured.postconditions || skill.postconditions)) }
    return result
  }, {})
}
function normalizeLegalStatus(runtimeProfile, standardConfig) {
  const source = asObject(runtimeProfile.legalStatus)
  return { state: cleanText(source.state) || cleanText(standardConfig && standardConfig.status) || 'active', effectiveFrom: cleanText(source.effectiveFrom), effectiveTo: cleanText(source.effectiveTo), empoweringAct: cleanText(source.empoweringAct), empoweringActStatus: cleanText(source.empoweringActStatus), note: cleanText(source.note) }
}
export function buildStandardRuntimeProfile(options) {
  const opts = asObject(options)
  const standardConfig = asObject(opts.standardConfig)
  const boundaryTemplate = asObject(opts.boundaryTemplate)
  const standardRuntime = asObject(standardConfig.runtimeProfile)
  const profileKey = profileKeyFrom(standardConfig, standardRuntime)
  const schema = normalizeBoundarySchema({ ...boundaryTemplate, schema: standardRuntime.boundarySchema || boundaryTemplate.schema }, opts.fieldDefs)
  const standardLocked = normalizeLockedFields(standardConfig.lockedFields || standardRuntime.lockedFields)
  const schemaLocked = schema.reduce((result, field) => { if (field.locked) result[field.key] = field.help || 'Skill 边界字段锁定'; return result }, {})
  const lockedFields = { ...schemaLocked, ...standardLocked }
  const standardBoundary = { ...asObject(standardConfig.boundaryTemplate), ...asObject(standardRuntime.boundaryDefaults) }
  schema.forEach(field => {
    const value = standardBoundary[field.key]
    if (value === undefined || value === null || value === '') return
    if (!isRuntimeEnumValue(field, value)) delete standardBoundary[field.key]
  })
  const boundaryDefaults = buildBoundaryDefaults(schema, boundaryTemplate, standardBoundary)
  const skillConfigs = asObject(opts.skillConfigs)
  const baseProfile = {
    scenarioKey: cleanText(opts.scenarioKey) || DEFAULT_SCENARIO, profileKey,
    profileVersion: cleanText(standardRuntime.version) || cleanText(standardConfig.version) || '1.0.0',
    standardCode: cleanText(standardConfig.code), standardName: cleanText(standardConfig.name), standardVersion: cleanText(standardConfig.version),
    applicability: clone(asObject(standardRuntime.applicability)), contextSchema: clone(asArray(standardRuntime.contextSchema)), boundarySchema: schema,
    boundaryDefaults, lockedFields, dataPolicy: clone(asObject(standardRuntime.dataPolicy)), factorPolicy: clone(asObject(standardRuntime.factorPolicy)),
    validationRules: clone({ ...asObject(standardConfig.validationRules), ...asObject(standardRuntime.validationRules) }),
    legalStatus: normalizeLegalStatus(standardRuntime, standardConfig), skillBindings: {}
  }
  baseProfile.modelBlueprint = normalizeModelBlueprint(standardRuntime, opts.modelSkill, standardConfig)
  baseProfile.calculationContract = normalizeCalculationContract(standardRuntime, opts.calculationSkill)
  baseProfile.reportContract = normalizeReportContract(standardRuntime, opts.reportSkill, standardConfig)
  baseProfile.skillBindings = normalizeSkillBindings(standardRuntime, skillConfigs)
  baseProfile.schemaVersion = shortHash({ boundarySchema: baseProfile.boundarySchema, modelBlueprint: baseProfile.modelBlueprint, calculationContract: baseProfile.calculationContract, reportContract: baseProfile.reportContract })
  baseProfile.runtimeVersion = shortHash({ profileKey, profileVersion: baseProfile.profileVersion, schemaVersion: baseProfile.schemaVersion, standardVersion: baseProfile.standardVersion })
  return baseProfile
}
export function createSkillRuntimeContract(skillId, skillConfig, runtimeProfile) {
  const skill = asObject(skillConfig)
  const profile = asObject(runtimeProfile)
  const binding = asObject(asObject(profile.skillBindings)[skillId])
  return { skillId, version: cleanText(binding.version || skill.version) || '1.0.0', promptTemplate: cleanText(skill.promptTemplate), toolBindings: clone(asArray(binding.toolBindings || skill.toolBindings)), inputContract: clone(asArray(binding.inputContract || skill.inputContract)), outputContract: clone(asArray(binding.outputContract || skill.outputContract)), preconditions: clone(asArray(binding.preconditions || skill.preconditions)), postconditions: clone(asArray(binding.postconditions || skill.postconditions)), profileKey: cleanText(profile.profileKey), runtimeVersion: cleanText(profile.runtimeVersion) }
}
export function validateRuntimeProfile(profile) {
  const value = asObject(profile)
  const errors = []
  if (!value.profileKey) errors.push('缺少 profileKey')
  if (!Array.isArray(value.boundarySchema) || !value.boundarySchema.length) errors.push('边界 schema 为空')
  if (!value.modelBlueprint || !Array.isArray(value.modelBlueprint.hierarchy)) errors.push('模型蓝图缺少 hierarchy')
  if (!value.calculationContract || !Array.isArray(value.calculationContract.metrics) || !value.calculationContract.metrics.length) errors.push('计算契约缺少 metrics')
  if (!value.reportContract || !Array.isArray(value.reportContract.sections) || !value.reportContract.sections.length) errors.push('报告契约缺少 sections')
  return { ok: errors.length === 0, errors }
}
function denominatorValue(denominator, context) {
  const d = asObject(denominator)
  const ctx = asObject(context)
  if (d.type === 'literal' || !d.type) { const value = Number(d.value); return { value: Number.isFinite(value) ? value : 1, unit: d.unit || '', source: 'literal' } }
  const key = d.key || d.field
  const raw = key ? (ctx[key] !== undefined ? ctx[key] : ctx.boundaryConfig && ctx.boundaryConfig[key]) : undefined
  const value = Number(raw)
  return { value: Number.isFinite(value) && value > 0 ? value : null, unit: d.unit || '', source: key || 'missing', raw }
}
export function evaluateCalculationContract(contract, totalEmission, context) {
  const value = asObject(contract)
  const total = Number(totalEmission) || 0
  const ctx = asObject(context)
  const metrics = asArray(value.metrics).map((metric, index) => {
    const normalized = normalizeMetric(metric, index)
    const denominator = denominatorValue(normalized.denominator, ctx)
    const numerator = normalized.numerator === 'totalEmission' ? total : Number(ctx[normalized.numerator])
    const numeratorValid = Number.isFinite(numerator)
    const valid = numeratorValid && denominator.value !== null
    return { ...normalized, numeratorValue: numeratorValid ? Number(numerator.toFixed(6)) : null, denominatorValue: denominator.value, denominatorSource: denominator.source, value: valid ? Number((numerator / denominator.value).toFixed(6)) : null, status: valid ? 'completed' : 'blocked', warnings: valid ? [] : ['缺少有效分母 ' + (normalized.denominator.key || normalized.denominator.type)] }
  })
  const primary = metrics.find(metric => metric.primary) || metrics[0] || null
  return { metrics, primaryMetric: primary, status: metrics.every(metric => metric.status === 'completed') ? 'completed' : 'blocked' }
}
export function applyModelBlueprintToStages(modelStages, modelBlueprint) {
  const stages = clone(asArray(modelStages))
  const blueprint = asObject(modelBlueprint)
  const required = asArray(blueprint.requiredProcessTypes)
  if (!stages.length || !required.length) return stages
  const targetStage = stages[0]
  if (!Array.isArray(targetStage.processes)) targetStage.processes = []
  required.forEach((item, index) => {
    const process = typeof item === 'string' ? { name: item } : asObject(item)
    const name = cleanText(process.name || process.title || process.code)
    if (!name) return
    const exists = targetStage.processes.some(proc => cleanText(proc.name) === name || cleanText(proc.processCode) === name)
    if (exists) return
    const inputs = asArray(process.inputs)
    const outputs = asArray(process.outputs)
    targetStage.processes.push({ name, processCode: cleanText(process.code || process.processCode) || ('BP-' + String(index + 1).padStart(3, '0')), layerType: cleanText(process.layerType) || 'process', level: Number(process.level) || 3, parentRef: cleanText(process.parentRef), allocation: cleanText(process.allocation) || 'mass', inputs: inputs.length ? clone(inputs) : [{ name: '待补充输入', value: '', unit: '', flowType: cleanText(process.defaultInputType) || 'raw_material', listType: 'raw_material' }], outputs: outputs.length ? clone(outputs) : [{ name: '待补充输出', value: '', unit: '', flowType: 'product', productSubType: 'main', listType: 'main_product' }], blueprintSource: true })
  })
  return stages
}
export function buildReportSectionsFromContract(reportContract, fallbackTemplate) {
  const contract = asObject(reportContract)
  const sections = asArray(contract.sections).map(normalizeReportSection)
  if (sections.length) return sections
  return asArray(asObject(fallbackTemplate).sections).map(normalizeReportSection)
}
export function runtimeConfigVersions(profile) {
  const value = asObject(profile)
  return { profileKey: cleanText(value.profileKey), profileVersion: cleanText(value.profileVersion), runtimeVersion: cleanText(value.runtimeVersion), schemaVersion: cleanText(value.schemaVersion), standardVersion: cleanText(value.standardVersion), modelBlueprintVersion: cleanText(asObject(value.modelBlueprint).version), calculationContractVersion: cleanText(asObject(value.calculationContract).version), reportContractVersion: cleanText(asObject(value.reportContract).version) }
}
export default { normalizeBoundarySchema, buildStandardRuntimeProfile, createSkillRuntimeContract, validateRuntimeProfile, evaluateCalculationContract, applyModelBlueprintToStages, buildReportSectionsFromContract, runtimeConfigVersions }
