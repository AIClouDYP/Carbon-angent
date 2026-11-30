/**
 * 阶段3：模型材料解析 / 模型构建 Skill 的场景规则。
 * Skill 是通用能力，场景只提供材料、层级、过程与输出约束。
 * SOP 复用不调用这两个 Skill，直接覆盖已存库的模型快照。
 */

export const MODEL_SKILL_SCENARIOS = [
  { key: 'PCF', label: '产品碳足迹' },
  { key: 'PEF', label: '产品环境足迹' },
  { key: 'ORG', label: '组织碳核算' },
  { key: 'BJ', label: '北京碳市场' },
  { key: 'PARK', label: '园区碳核算' }
]

export const MODEL_SKILL_SCENARIO_KEYS = MODEL_SKILL_SCENARIOS.map(item => item.key)
export const MODEL_SKILL_STORAGE_KEY = 'carbon-model-skill-scenario-templates'

const SCENARIO_RULES = {
  PCF: {
    materials: ['BOM清单', '能源消耗台账', '产品与车辆参数', '包装与物流台账', '废弃物处置记录'],
    hierarchy: ['产品', '系统', '零部件', '材料', '原材料'],
    sources: ['BOM材料与零部件层级', '能源台账工序', '标准规定过程', '使用阶段子项'],
    structure: '生命周期阶段 → 单元过程 → 输入流/输出流',
    processRules: '原材料阶段按BOM层级组织；生产阶段按工序展开；使用阶段按标准子项展开；材料运输仅在提供运输距离时生成；只有材料层参与数据乘因子，上层只累加。',
    constraints: '阶段名称与顺序服从标准及已确认边界；不得输出因子或排放量；必须区分原始投入流与上游产品流。'
  },
  PEF: {
    materials: ['BOM清单', '能源消耗台账', '产品参数', '运输与包装台账', '废弃物处置记录'],
    hierarchy: ['产品', '生命周期阶段', '单元过程', '输入流/输出流'],
    sources: ['BOM材料与零部件层级', '能源台账工序', 'PEF生命周期阶段', '标准规定过程'],
    structure: '生命周期阶段 → 单元过程 → 输入流/输出流',
    processRules: '按PEF生命周期阶段组织过程；保留多环境议题所需的完整输入输出清单；多产出过程沿用阶段2确认的分配规则。',
    constraints: '不得压缩为单指标碳足迹模型；不得输出特征化因子、加权因子或影响结果；阶段与功能单位须与阶段2一致。'
  },
  ORG: {
    materials: ['组织与设施清单', '能源消耗台账', '燃料采购台账', '工业过程物料台账', '运输与废弃物记录'],
    hierarchy: ['组织', '设施/厂区', '排放范围与排放源类别', '排放源'],
    sources: ['组织边界与设施清单', '排放源类别', '能源台账', '燃料采购台账', '标准规定排放源'],
    structure: '排放范围/排放源类别 → 排放单元 → 活动数据/排放因子',
    processRules: '按组织边界和设施归集；按范围一、范围二、范围三组织排放单元；每个排放单元保留活动数据和排放因子参数位。',
    constraints: '不得建成产品生命周期拓扑；排放源类别与范围须服从标准和阶段2组织边界；不得输出因子或排放量。'
  },
  BJ: {
    materials: ['核算主体与设施清单', '能源消耗台账', '燃料采购台账', '工业过程物料台账', '监测与计量记录'],
    hierarchy: ['核算主体', '设施', '排放范围与排放源类别', '排放源'],
    sources: ['核算主体与设施边界', '排放源分类', '能源台账', '监测记录', '地方标准排放源'],
    structure: '排放范围/排放源类别 → 排放单元 → 活动数据/排放因子',
    processRules: '按北京市地方标准和已确认边界建立排放源清单；范围一、二、三分别成组；保留排放源与监测记录对应关系。',
    constraints: '不得套用其他地区或核算体系分类；报告期、设施边界和范围须与阶段2一致；不得输出因子或排放量。'
  },
  PARK: {
    materials: ['园区企业与设施清单', '能源消耗台账', '企业能源购销记录', '工业过程物料台账', '公共配套排放记录'],
    hierarchy: ['园区', '企业/公共设施', '排放源类别', '排放源'],
    sources: ['园区边界与企业清单', '公共配套设施清单', '能源台账', '企业能源购销记录', '标准规定排放源'],
    structure: '园区层级 → 企业/公共设施层级 → 排放源 → 活动数据/排放因子',
    processRules: '按园区、企业/公共设施、排放源三级组织；公共配套排放单列；企业间能源购销保留抵扣关系，避免重复计算。',
    constraints: '不得简化为单一企业模型；园区、企业及公共配套边界须与阶段2一致；不得输出因子或排放量。'
  }
}

function list(items) {
  return (items || []).map(item => '- ' + item).join('\n')
}

function label(key) {
  const item = MODEL_SKILL_SCENARIOS.find(scene => scene.key === key)
  return item ? item.label : key
}

export function buildMaterialParsePrompt(scenarioKey) {
  const rules = SCENARIO_RULES[scenarioKey]
  if (!rules) return ''
  return [
    '你是碳核算模型材料解析专家。当前处于【阶段3·核算模型】的材料解析步骤。',
    '当前场景：' + label(scenarioKey) + '（' + scenarioKey + '）',
    '已选标准：{{standardCode}}',
    '核算边界：{{boundaryConfig}}',
    '任务上下文：{{taskContext}}',
    '文件清单：{{fileManifest}}',
    '',
    '【职责边界】',
    '- 只识别、抽取、归一化和校验材料，不生成最终模型。',
    '- 不匹配排放因子，不计算排放量。',
    '- 保留原始值与归一化值，字段映射须记录文件、sheet、行号和原始字段名。',
    '- 无法识别的字段、单位或层级不得臆造，进入warnings。',
    '',
    '【可识别材料】',
    list(rules.materials),
    '',
    '【层级识别】',
    list(rules.hierarchy),
    '',
    '【过程来源】',
    list(rules.sources),
    '',
    '【场景规则】',
    rules.processRules,
    '',
    '【输出契约】',
    '只输出JSON：{"scenarioKey":"' + scenarioKey + '","documents":[],"fieldMappings":[],"entities":{"products":[],"systems":[],"parts":[],"materials":[],"rawMaterials":[]},"records":[],"warnings":[],"errors":[],"missingFields":[]}',
    '字段映射和实体识别必须服从本场景规则；无法判断的内容不得猜测。'
  ].join('\n')
}

export function buildModelConstructionPrompt(scenarioKey) {
  const rules = SCENARIO_RULES[scenarioKey]
  if (!rules) return ''
  return [
    '你是碳核算模型构建专家。当前处于【阶段3·核算模型】的模型构建步骤。',
    '当前场景：' + label(scenarioKey) + '（' + scenarioKey + '）',
    '已选标准：{{standardCode}}',
    '核算边界：{{boundaryConfig}}',
    '任务上下文：{{taskContext}}',
    '材料解析结果：{{parsedMaterials}}',
    '',
    '【职责边界】',
    '- 只构建模型结构，不生成排放因子，不执行排放计算。',
    '- 每个阶段、单元过程、输入输出流和层级关系须可追溯。',
    '- 不得臆造材料、过程、单位或数值；缺失内容标记待补录。',
    '- 同一父节点下同名实体合并，不同阶段或父节点下的同名实体保留区分。',
    '',
    '【模型结构】',
    rules.structure,
    '',
    '【层级】',
    list(rules.hierarchy),
    '',
    '【建模规则】',
    rules.processRules,
    '',
    '【场景约束】',
    rules.constraints,
    '',
    '【输出契约】',
    '只输出JSON：{"scenarioKey":"' + scenarioKey + '","model":{"stages":[]},"traceability":[],"warnings":[],"errors":[],"unresolved":[]}',
    '阶段对象包含key、title、processes；过程包含processCode、name、layerType、level、parentRef、inputs、outputs。'
  ].join('\n')
}

export function getDefaultModelSkillTemplate(skillId, scenarioKey) {
  if (!SCENARIO_RULES[scenarioKey]) return null
  const isParse = skillId === 'model-material-parsing'
  const isBuild = skillId === 'model-construction'
  if (!isParse && !isBuild) return null
  return {
    scenarioKey,
    scenarioLabel: label(scenarioKey),
    promptTemplate: isParse ? buildMaterialParsePrompt(scenarioKey) : buildModelConstructionPrompt(scenarioKey),
    inputContract: isParse
      ? ['files', 'fileManifest', 'scenarioKey', 'standardCode', 'boundaryConfig', 'taskContext']
      : ['parsedMaterials', 'scenarioKey', 'standardCode', 'boundaryConfig', 'taskContext'],
    outputContract: isParse
      ? ['documents', 'fieldMappings', 'entities', 'records', 'warnings', 'errors', 'missingFields']
      : ['model.stages', 'traceability', 'warnings', 'errors', 'unresolved']
  }
}

export function loadModelSkillOverrides() {
  try {
    const raw = localStorage.getItem(MODEL_SKILL_STORAGE_KEY)
    const stored = raw ? JSON.parse(raw) : {}
    const result = {}
    Object.keys(stored || {}).forEach(skillId => {
      if (skillId !== 'model-material-parsing' && skillId !== 'model-construction') return
      const scenarios = stored[skillId] || {}
      const valid = {}
      MODEL_SKILL_SCENARIO_KEYS.forEach(key => {
        if (scenarios[key] && scenarios[key].promptTemplate) valid[key] = scenarios[key]
      })
      if (Object.keys(valid).length) result[skillId] = valid
    })
    return result
  } catch (e) {
    return {}
  }
}

export function getEditableModelSkillTemplate(skillId, scenarioKey) {
  const base = getDefaultModelSkillTemplate(skillId, scenarioKey)
  if (!base) return null
  const saved = (loadModelSkillOverrides()[skillId] || {})[scenarioKey]
  if (!saved) return { ...base, modified: false }
  return {
    ...base,
    promptTemplate: saved.promptTemplate,
    updatedAt: saved.updatedAt || '',
    modified: true
  }
}

export function saveModelSkillOverride(skillId, scenarioKey, template) {
  if (!getDefaultModelSkillTemplate(skillId, scenarioKey) || !template || !template.promptTemplate) return false
  try {
    const overrides = loadModelSkillOverrides()
    if (!overrides[skillId]) overrides[skillId] = {}
    overrides[skillId][scenarioKey] = {
      promptTemplate: template.promptTemplate,
      updatedAt: new Date().toLocaleString('zh-CN', { hour12: false })
    }
    localStorage.setItem(MODEL_SKILL_STORAGE_KEY, JSON.stringify(overrides))
    return true
  } catch (e) {
    return false
  }
}

export function resetModelSkillOverride(skillId, scenarioKey) {
  try {
    const overrides = loadModelSkillOverrides()
    if (!overrides[skillId]) return true
    delete overrides[skillId][scenarioKey]
    if (!Object.keys(overrides[skillId]).length) delete overrides[skillId]
    localStorage.setItem(MODEL_SKILL_STORAGE_KEY, JSON.stringify(overrides))
    return true
  } catch (e) {
    return false
  }
}

export function resetAllModelSkillOverrides(skillId) {
  try {
    const overrides = loadModelSkillOverrides()
    delete overrides[skillId]
    localStorage.setItem(MODEL_SKILL_STORAGE_KEY, JSON.stringify(overrides))
    return true
  } catch (e) {
    return false
  }
}

export function getModelSkillOverrideKeys(skillId) {
  return Object.keys(loadModelSkillOverrides()[skillId] || {})
}
