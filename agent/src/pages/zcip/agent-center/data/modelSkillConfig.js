import { getSkillConfigById } from './skillPrompts'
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
    hierarchy: ['组织', '排放范围', '排放源类别（大类）', '排放源', '排放单元'],
    sources: ['标准规定排放源类别', '阶段2范围', '企业设施类型', '能源台账', '燃料采购台账'],
    structure: '排放范围 → 排放源类别（大类） → 排放源 → 排放单元 → 活动数据/排放因子',
    processRules: '先读取标准约束和阶段2范围，再由组织模型构建Skill展开已选范围内的全部大类；大类初始化不依赖当前是否识别到排放源；企业模板、企业资源或上传材料只补充排放源与排放单元。设施/厂区是排放源或排放单元的资源归属属性，不单独作为清单树层级。',
    constraints: '不得建成产品生命周期拓扑；标准必选大类不得删除，标准禁止大类不得展示；阶段2只裁剪范围，不决定大类全集；无法归类内容进入待确认区；不得输出因子或排放量。'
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
    scenarioKey === 'ORG' ? '【排放源候选】' : '',
    scenarioKey === 'ORG' ? '- 排放源以 ORG_SOURCE_MASTER 为唯一主数据；标准映射只定义分类和分组，不得复制排放源。' : '',
    scenarioKey === 'ORG' ? '- 每个分类通过 standardMapping 引用 sourceMaster 中的 sourceKey，并为该分类指定展示分组 key。' : '',
    scenarioKey === 'ORG' ? '- 每个分类通过 standardMapping 引用 sourceMaster 中的 sourceKey，并为该分类指定展示分组 key。' : '',
    scenarioKey === 'ORG' ? '```json' : '',
    scenarioKey === 'ORG' ? JSON.stringify({ sourceMaster: ORG_SOURCE_MASTER, standardMapping: ORG_STANDARD_SOURCE_MAPPING }, null, 2) : '',
    scenarioKey === 'ORG' ? '```' : '',
    scenarioKey === 'ORG' ? '' : '',
    '【输出契约】',
    scenarioKey === 'ORG'
      ? '只输出JSON：{"scenarioKey":"ORG","model":{"stages":[],"categories":[],"sourceCandidates":[]},"traceability":[],"warnings":[],"errors":[],"unresolved":[]}'
      : '只输出JSON：{"scenarioKey":"' + scenarioKey + '","model":{"stages":[]},"traceability":[],"warnings":[],"errors":[],"unresolved":[]}',
    scenarioKey === 'ORG'
      ? 'categories包含classificationKey、title、required、locked、source；sourceCandidates按大类提供排放源候选name、sourceType、required、clauseRefs。'
      : '阶段对象包含key、title、processes；过程包含processCode、name、layerType、level、parentRef、inputs、outputs。'
  ].join('\n')
}

/**
 * 组织碳大类全集契约。
 *
 * 标准决定大类是否必选、允许或禁止；模型构建 Skill 将标准结构展开为页面可消费的大类全集。
 * 阶段 2 只负责裁剪排放范围，页面不得自行维护第二套大类清单。
 */
/** 组织碳标准分类体系；分类键必须保留标准原义，不跨标准强行映射。 */
export const ORG_CLASSIFICATION_SCHEMES = {
  'GHG Protocol': {
    key: 'ghg-scopes',
    name: 'GHG Protocol 范围',
    options: [
      { key: 'scope1', label: '范围1 · 直接排放' },
      { key: 'scope2', label: '范围2 · 外购能源间接排放' },
      { key: 'scope3', label: '范围3 · 价值链间接排放' }
    ],
    defaultSelected: ['scope1', 'scope2']
  },
  'ISO 14064-1': {
    key: 'iso-categories',
    name: 'ISO 14064-1 类别',
    options: [
      { key: 'cat1', label: '类别1 · 直接排放与移除' },
      { key: 'cat2', label: '类别2 · 输入能源间接排放' },
      { key: 'cat3', label: '类别3 · 运输间接排放' },
      { key: 'cat4', label: '类别4 · 组织使用产品的间接排放' },
      { key: 'cat5', label: '类别5 · 组织产品相关的间接排放' },
      { key: 'cat6', label: '类别6 · 其他间接排放' }
    ],
    defaultSelected: ['cat1', 'cat2', 'cat3', 'cat4', 'cat5', 'cat6']
  },
  'GB/T 32150': {
    key: 'gbt-scopes',
    name: 'GB/T 32150 排放范围',
    options: [
      { key: 'scope1', label: '范围一 · 直接排放' },
      { key: 'scope2', label: '范围二 · 外购能源间接排放' }
    ],
    defaultSelected: ['scope1', 'scope2']
  }
}

const ORG_STANDARD_FALLBACK_CATEGORIES = {
  'GHG Protocol': [
    { key: 'ghg-fuel', classificationKey: 'scope1', title: '化石燃料燃烧', required: true },
    { key: 'ghg-process', classificationKey: 'scope1', title: '工业生产过程排放', required: true },
    { key: 'ghg-fugitive', classificationKey: 'scope1', title: '逃逸排放', required: true },
    { key: 'ghg-energy', classificationKey: 'scope2', title: '净购入电力、热力排放', required: true },
    { key: 'ghg-transport', classificationKey: 'scope3', title: '运输与配送', required: false },
    { key: 'ghg-valuechain', classificationKey: 'scope3', title: '上下游产品与服务', required: false },
    { key: 'ghg-product-use', classificationKey: 'scope3', title: '组织产品相关的间接排放', required: false },
    { key: 'ghg-waste', classificationKey: 'scope3', title: '废弃物处理', required: false },
    { key: 'ghg-other', classificationKey: 'scope3', title: '其他间接排放', required: false }
  ],
  'ISO 14064-1': [
    { key: 'iso-cat1', classificationKey: 'cat1', title: '直接排放与移除', required: true },
    { key: 'iso-cat2', classificationKey: 'cat2', title: '输入能源间接排放', required: true },
    { key: 'iso-cat3', classificationKey: 'cat3', title: '运输间接排放', required: false },
    { key: 'iso-cat4', classificationKey: 'cat4', title: '组织使用产品的间接排放', required: false },
    { key: 'iso-cat5', classificationKey: 'cat5', title: '组织产品相关的间接排放', required: false },
    { key: 'iso-cat6', classificationKey: 'cat6', title: '其他间接排放', required: false }
  ],
  'GB/T 32150': [
    { key: 'gbt-fuel', classificationKey: 'scope1', title: '化石燃料燃烧', required: true },
    { key: 'gbt-process', classificationKey: 'scope1', title: '工业生产过程排放', required: true },
    { key: 'gbt-energy', classificationKey: 'scope2', title: '净购入电力、热力排放', required: true }
  ]
}

function normalizeStandardKey(standardCode) {
  const value = String(standardCode || '').trim()
  if (!value) return 'GHG Protocol'
  if (/14064/i.test(value)) return 'ISO 14064-1'
  if (/32150/i.test(value)) return 'GB/T 32150'
  if (/GHG/i.test(value)) return 'GHG Protocol'
  return value
}

export function getOrgClassificationScheme(standardCode) {
  const standardKey = normalizeStandardKey(standardCode)
  return ORG_CLASSIFICATION_SCHEMES[standardKey] || ORG_CLASSIFICATION_SCHEMES['GHG Protocol']
}

/** 北京碳市场分类体系：直接排放 / 间接排放（北京试点不含范围3，各分册分类键一致）。 */
export const BJ_CLASSIFICATION_SCHEME = {
  key: 'bj-direct-indirect',
  name: '北京直接/间接排放',
  options: [
    { key: 'direct', label: '直接排放' },
    { key: 'indirect', label: '间接排放' }
  ],
  defaultSelected: ['direct', 'indirect']
}

export function getBjClassificationScheme() {
  return BJ_CLASSIFICATION_SCHEME
}

/** 组织碳统一排放源主数据：排放源名称和计算口径只维护一次。 */
export const ORG_SOURCE_MASTER = {
  fuels: { name: '化石燃料燃烧', sources: ['燃煤', '天然气', '柴油', '汽油', '燃料油', '焦炭'] },
  processes: { name: '工业生产过程排放', sources: ['化学反应过程', '金属冶炼', '水泥熟料生产', '化工合成'] },
  fugitive: { name: '逸散排放', sources: ['制冷剂逃逸', '灭火剂逃逸', 'SF₆ 逃逸', '甲烷逃逸'] },
  energy: { name: '输入能源间接排放', sources: ['净购入电力', '净购入热力（蒸汽）', '净购入热力（热水）', '外购冷力'] },
  transport: { name: '运输间接排放', sources: ['上下游运输', '员工通勤', '商务旅行', '客户访问'] },
  purchased: { name: '组织使用产品的间接排放', sources: ['外购商品与服务', '资本商品', '废弃物处理'] },
  productUse: { name: '组织产品相关的间接排放', sources: ['售出产品使用', '生命周期末端处理', '特许经营'] },
  waste: { name: '废弃物处理', sources: ['运营废弃物处理', '废水处理', '固废填埋'] },
  other: { name: '其他间接排放', sources: ['其他来源'] }
}

/** 标准只定义分类到排放源主数据的映射，不复制排放源。 */
const ORG_STANDARD_SOURCE_MAPPING = {
  'GHG Protocol': {
    scope1: [
      { sourceKey: 'fuels', key: 'fuel' },
      { sourceKey: 'processes', key: 'process' },
      { sourceKey: 'fugitive', key: 'fugitive' }
    ],
    scope2: [{ sourceKey: 'energy', key: 'energy' }],
    scope3: [
      { sourceKey: 'transport', key: 'transport' },
      { sourceKey: 'purchased', key: 'valuechain' },
      { sourceKey: 'productUse', key: 'product-use' },
      { sourceKey: 'waste', key: 'waste' },
      { sourceKey: 'other', key: 'other-indirect' }
    ]
  },
  'ISO 14064-1': {
    cat1: [
      { sourceKey: 'fuels', key: 'direct-combustion' },
      { sourceKey: 'processes', key: 'direct-process' },
      { sourceKey: 'fugitive', key: 'direct-fugitive' }
    ],
    cat2: [{ sourceKey: 'energy', key: 'input-energy' }],
    cat3: [{ sourceKey: 'transport', key: 'transport' }],
    cat4: [{ sourceKey: 'purchased', key: 'purchased' }],
    cat5: [{ sourceKey: 'productUse', key: 'product-use' }],
    cat6: [{ sourceKey: 'other', key: 'other-indirect' }]
  },
  'GB/T 32150': {
    scope1: [
      { sourceKey: 'fuels', key: 'fuel' },
      { sourceKey: 'processes', key: 'process' }
    ],
    scope2: [{ sourceKey: 'energy', key: 'energy' }]
  }
}

/** 从当前 ORG 模型构建 Prompt 中解析排放源配置；解析失败时回退默认配置。 */
export function parseOrgSourceConfigFromPrompt(promptTemplate) {
  const prompt = String(promptTemplate || '')
  const start = prompt.indexOf('【排放源配置JSON】')
  if (start < 0) return null
  const fenceStart = prompt.indexOf('```json', start)
  if (fenceStart < 0) return null
  const jsonStart = fenceStart + 7
  const fenceEnd = prompt.indexOf('```', jsonStart)
  if (fenceEnd < 0) return null
  try {
    const parsed = JSON.parse(prompt.slice(jsonStart, fenceEnd).trim())
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch (e) {
    return null
  }
}

/** 返回标准分类下的排放源候选；排放源来自统一主数据。 */
export function getOrgSourceCandidates(standardCode, classificationKey, industry, promptTemplate) {
  const standardKey = normalizeStandardKey(standardCode)
  const parsed = parseOrgSourceConfigFromPrompt(promptTemplate) || {}
  const master = parsed.sourceMaster && typeof parsed.sourceMaster === 'object' ? parsed.sourceMaster : ORG_SOURCE_MASTER
  const mapping = parsed.standardMapping && typeof parsed.standardMapping === 'object' ? parsed.standardMapping : ORG_STANDARD_SOURCE_MAPPING
  const standardMap = mapping[standardKey] || mapping['GHG Protocol'] || {}
  const groups = standardMap[classificationKey] || []
  const hint = String(industry || '')
  return groups.map(group => {
    const source = master[group.sourceKey] || {}
    let sources = Array.isArray(source.sources) ? source.sources.slice() : []
    if (/汽车|新能源|电池/.test(hint)) {
      sources = sources.filter(name => !/焦炭|燃料油/.test(name))
    }
    return {
      key: group.key || group.sourceKey,
      name: source.name || group.sourceKey,
      sourceKey: group.sourceKey,
      sources,
      classificationKey,
      sourceType: 'skill-candidate'
    }
  })
}

/** 返回组织碳已选标准下的大类全集；classificationKey 保留标准原分类键。 */
export function getOrgCategoryUniverse(standardCode, standardConfig, platformTemplates) {
  const standardKey = normalizeStandardKey(standardCode)
  const cfg = standardConfig || {}
  const bt = cfg.boundaryTemplate || {}
  const categoryTemplate = cfg.categoryTemplate || bt.categoryTemplate || bt.categories
  if (Array.isArray(categoryTemplate) && categoryTemplate.length) {
    return categoryTemplate.map((cat, index) => ({
      key: cat.key || ('category-' + (index + 1)),
      classificationKey: cat.classificationKey || cat.scopeKey || cat.key || ('category-' + (index + 1)),
      title: cat.title || cat.name || cat.label || '',
      required: cat.required !== false,
      locked: Boolean(cat.locked || cat.required),
      source: 'standard',
      clauseRefs: Array.isArray(cat.clauseRefs) ? cat.clauseRefs.slice() : []
    })).filter(cat => cat.title)
  }

  const template = (platformTemplates || []).find(item => {
    if (!item || item.type !== '模型模板' || item.scope !== '组织碳核算') return false
    const code = String((item.caliber && item.caliber.standardCode) || item.standard || '')
    return normalizeStandardKey(code) === standardKey
  })
  const boundary = template && template.structure && template.structure.boundaryStructure
  if (Array.isArray(boundary) && boundary.length) {
    return boundary.flatMap(scopeItem => {
      const options = Array.isArray(scopeItem.options) ? scopeItem.options : []
      return options.map((title, index) => ({
        key: scopeItem.key + '-' + (index + 1),
        classificationKey: scopeItem.key,
        title,
        required: Boolean(scopeItem.default),
        locked: Boolean(scopeItem.type === 'switch' && scopeItem.default),
        source: 'standard',
        clauseRefs: []
      }))
    })
  }

  return (ORG_STANDARD_FALLBACK_CATEGORIES[standardKey] || ORG_STANDARD_FALLBACK_CATEGORIES['GHG Protocol'])
    .map(cat => ({ ...cat, locked: Boolean(cat.required), source: 'fallback', clauseRefs: [] }))
}
export function getDefaultModelSkillTemplate(skillId, scenarioKey) {
  if (!SCENARIO_RULES[scenarioKey]) return null
  const isParse = skillId === 'model-material-parsing'
  const isBuild = skillId === 'model-construction'
  if (!isParse && !isBuild) return null
  const generatedPrompt = isParse ? buildMaterialParsePrompt(scenarioKey) : buildModelConstructionPrompt(scenarioKey)
  const globalSkill = getSkillConfigById(isParse ? 'model-material-parsing' : 'model-construction')
  return {
    scenarioKey,
    scenarioLabel: label(scenarioKey),
    promptTemplate: globalSkill && globalSkill.modified ? globalSkill.promptTemplate : generatedPrompt,
    inputContract: isParse
      ? ['files', 'fileManifest', 'scenarioKey', 'standardCode', 'boundaryConfig', 'taskContext']
      : ['parsedMaterials', 'scenarioKey', 'standardCode', 'boundaryConfig', 'taskContext'],
    outputContract: isParse
      ? ['documents', 'fieldMappings', 'entities', 'records', 'warnings', 'errors', 'missingFields']
      : scenarioKey === 'ORG'
        ? ['model.stages', 'model.categories', 'model.sourceCandidates', 'categorySource', 'standardLockedCategories', 'traceability', 'warnings', 'errors', 'unresolved']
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
  const globalSkill = getSkillConfigById(skillId)
  if (globalSkill && globalSkill.modified) return false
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
