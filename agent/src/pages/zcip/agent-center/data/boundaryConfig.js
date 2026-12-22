/**
 * Boundary configuration templates for accounting scenarios only.
 * Scope: PCF / PEF / ORG / BJ / PARK.
 * User edits are business labels; runtime conversion happens on read.
 */

export const BOUNDARY_SCENARIO_KEYS = ['PCF', 'PEF', 'ORG', 'BJ', 'PARK']

export const BOUNDARY_SCENARIOS = [
  { key: 'PCF', label: '产品碳足迹' },
  { key: 'PEF', label: '产品环境足迹' },
  { key: 'ORG', label: '组织碳核算' },
  { key: 'BJ', label: '北京碳市场' },
  { key: 'PARK', label: '园区碳核算' }
]

export const BOUNDARY_FIELD_DEFS = {
  region: { key: 'region', label: '生产地/区域', type: 'text', group: 'scenario' },
  year: { key: 'year', label: '核算年度', type: 'year', group: 'common' },
  lifecycleScope: { key: 'lifecycleScope', label: '边界范围', type: 'text', group: 'scenario' },
  includedLifecycleStages: { key: 'includedLifecycleStages', label: '纳入生命周期阶段', type: 'list', group: 'scenario' },
  unitType: { key: 'unitType', label: '量化口径', type: 'text', group: 'scenario' },
  unitDetail: { key: 'unitDetail', label: '口径说明', type: 'textarea', group: 'scenario' },
  allocationRule: { key: 'allocationRule', label: '分配规则', type: 'text', group: 'scenario' },
  aggregationRule: { key: 'aggregationRule', label: '数据归集方式', type: 'text', group: 'scenario' },
  baseYear: { key: 'baseYear', label: '基准年', type: 'year', group: 'scenario' },
  cutoffItemThreshold: { key: 'cutoffItemThreshold', label: '单项取舍阈值', type: 'text', group: 'scenario' },
  cutoffTotalThreshold: { key: 'cutoffTotalThreshold', label: '累计取舍阈值', type: 'text', group: 'scenario' },
  cutoffThreshold: { key: 'cutoffThreshold', label: '取舍阈值汇总', type: 'text', group: 'scenario' },
  impactCategories: { key: 'impactCategories', label: '影响类别', type: 'list', group: 'scenario' },
  timeBoundary: { key: 'timeBoundary', label: '报告期/时间边界', type: 'textarea', group: 'common' },
  allowedScopes: { key: 'allowedScopes', label: '可选边界', type: 'list', group: 'constraint' },
  allowedUnitTypes: { key: 'allowedUnitTypes', label: '可选量化口径', type: 'list', group: 'constraint' },
  includedEmissionCategories: { key: 'includedEmissionCategories', label: '纳入排放类别', type: 'list', group: 'scenario' },
  materialityRule: { key: 'materialityRule', label: '重要性/实质性标准', type: 'textarea', group: 'scenario' },
  availableFactorLibraries: { key: 'availableFactorLibraries', label: '可用排放因子库范围', type: 'list', group: 'common' }
}

const PCF_FIELDS = ['lifecycleScope', 'includedLifecycleStages', 'unitType', 'unitDetail', 'allocationRule', 'cutoffItemThreshold', 'cutoffTotalThreshold', 'timeBoundary', 'availableFactorLibraries', 'allowedScopes', 'allowedUnitTypes', 'region', 'year']
const PEF_FIELDS = ['lifecycleScope', 'includedLifecycleStages', 'unitType', 'unitDetail', 'allocationRule', 'cutoffItemThreshold', 'cutoffTotalThreshold', 'impactCategories', 'timeBoundary', 'availableFactorLibraries']
const ORG_FIELDS = ['lifecycleScope', 'baseYear', 'timeBoundary', 'availableFactorLibraries']
const BJ_FIELDS = ['lifecycleScope', 'aggregationRule', 'materialityRule', 'timeBoundary', 'availableFactorLibraries']
const PARK_FIELDS = ['lifecycleScope', 'unitType', 'unitDetail', 'aggregationRule', 'includedEmissionCategories', 'timeBoundary', 'availableFactorLibraries']

export const BOUNDARY_DEFAULTS = {
  PCF: {
    scenarioKey: 'PCF', scenarioLabel: '产品碳足迹',
    purpose: '定义产品生命周期核算的系统边界、纳入生命周期阶段、声明/功能单位、多产出分配与取舍规则；时间边界和可用因子库范围属于公共配置。',
    fields: PCF_FIELDS,
    labels: { lifecycleScope: '生命周期范围', includedLifecycleStages: '纳入生命周期阶段', unitType: '量化单位', unitDetail: '单位定义', allocationRule: '分配规则', cutoffItemThreshold: '单项取舍阈值', cutoffTotalThreshold: '累计取舍阈值', timeBoundary: '核算时间边界', availableFactorLibraries: '可用排放因子库范围', allowedScopes: '可选生命周期范围', allowedUnitTypes: '可选量化单位', region: '生产地/区域', year: '核算年度' },
    defaults: {
      lifecycleScope: null,
      includedLifecycleStages: ['原材料获取阶段', '生产制造阶段', '运输分销阶段', '产品使用阶段', '报废回收阶段'],
      unitType: null,
      unitDetail: null,
      allocationRule: null,
      cutoffItemThreshold: '1%',
      cutoffTotalThreshold: '5%',
      timeBoundary: null,
      availableFactorLibraries: [],
      allowedScopes: ['cradle-to-grave', 'cradle-to-gate', 'gate-to-gate'],
      allowedUnitTypes: ['declaration', 'functional'],
      region: '',
      year: ''
    }
  },
  PEF: {
    scenarioKey: 'PEF', scenarioLabel: '产品环境足迹',
    purpose: '定义产品全生命周期环境影响评价的边界、纳入阶段、量化单位、多产出分配、取舍规则与影响类别；时间边界和可用因子库范围属于公共配置。',
    fields: PEF_FIELDS,
    labels: { lifecycleScope: '生命周期范围', includedLifecycleStages: '纳入生命周期阶段', unitType: '量化单位', unitDetail: '单位定义', allocationRule: '分配规则', cutoffItemThreshold: '单项取舍阈值', cutoffTotalThreshold: '累计取舍阈值', impactCategories: '核心影响类别', timeBoundary: '数据时间代表性要求', availableFactorLibraries: '可用排放因子库范围' },
    defaults: {
      lifecycleScope: '摇篮到坟墓', unitType: '声明单位',
      includedLifecycleStages: ['原材料获取阶段', '生产制造阶段', '运输分销阶段', '产品使用阶段', '报废回收阶段'],
      unitDetail: '由企业按具体产品确定（声明单位 / 功能单位）',
      allocationRule: '按质量分配', cutoffItemThreshold: '1%', cutoffTotalThreshold: '5%',
      impactCategories: ['climate', 'water', 'acid', 'eutroph_f', 'resource_fossil'],
      timeBoundary: '覆盖产品实际生产周期（通常为最近一个完整年度），并满足数据时间代表性要求',
      availableFactorLibraries: []
    }
  },
  ORG: {
    scenarioKey: 'ORG', scenarioLabel: '组织碳核算',
    purpose: '定义组织核算的合并方法、排放范围与基准年；时间边界和可用因子库范围属于公共配置。设施级记录、组织级汇总和避免重复计算属于标准约束。',
    fields: ORG_FIELDS,
    labels: { lifecycleScope: '组织边界方法', baseYear: '基准年', timeBoundary: '核算期', availableFactorLibraries: '可用排放因子库范围' },
    defaults: {
      lifecycleScope: '运营控制权法',
      baseYear: '2024',
      timeBoundary: '2025-01-01 - 2025-12-31',
      availableFactorLibraries: []
    }
  },
  BJ: {
    scenarioKey: 'BJ', scenarioLabel: '北京碳市场',
    purpose: '定义北京重点排放单位核算的法人/设施边界、直接与间接排放范围、数据归集方式和重要性阈值；报告期和可用因子库范围属于公共配置。',
    fields: BJ_FIELDS,
    labels: { lifecycleScope: '核算主体边界', aggregationRule: '数据归集方式', materialityRule: '重要性/实质性标准', timeBoundary: '年度报告期', availableFactorLibraries: '可用排放因子库范围' },
    defaults: {
      lifecycleScope: '运营控制权法',
      aggregationRule: '按设施归集',
      materialityRule: '年度二氧化碳排放量大于5000吨（含），或占报告主体年度排放量大于20%（含）的排放设施为重点排放设施。',
      timeBoundary: '2025-01-01 - 2025-12-31',
      availableFactorLibraries: []
    }
  },
  PARK: {
    scenarioKey: 'PARK', scenarioLabel: '园区碳核算',
    purpose: '定义园区法定地理边界、纳入排放类别、核算总量口径与数据归集方式；核算年度和可用因子库范围属于公共配置。',
    fields: PARK_FIELDS,
    labels: { lifecycleScope: '园区边界', unitType: '核算总量口径', unitDetail: '边界说明', aggregationRule: '数据归集方式', includedEmissionCategories: '纳入排放类别', timeBoundary: '核算年度', availableFactorLibraries: '可用排放因子库范围' },
    defaults: {
      lifecycleScope: '园区法定地理边界', unitType: '园区年度排放总量',
      unitDetail: '园区法定地理边界内年度碳排放总量',
      aggregationRule: '按企业、公共设施归集',
      includedEmissionCategories: ['化石燃料燃烧', '能源加工转换', '净购入电力热力', '工业过程'],
      timeBoundary: '2024-01-01 - 2024-12-31',
      availableFactorLibraries: []
    }
  }
}

export const BOUNDARY_VALUE_MAP = {
  '摇篮到坟墓': 'cradle-to-grave',
  '摇篮到大门': 'cradle-to-gate',
  '大门到大门': 'gate-to-gate',
  '声明单位': 'declaration',
  '功能单位': 'functional',
  '参考单位': 'reference',
  '按质量分配': 'mass',
  '按经济价值分配': 'economic',
  '按能量分配': 'energy',
  '按物理量分配': 'physical',
  '按设施归集': 'facility',
  '运营控制权法': 'operational',
  '控制权法': 'operational',
  '按股权比例合并': 'equity',
  '财务控制权法': 'financial',
  '股权比例法': 'equity',
  '范围1': 'scope1',
  '范围2': 'scope2',
  '范围1+范围2': 'scope12',
  '范围1+范围2+范围3': 'scope123',
  '园区法定地理边界': 'park-geographic',
  '园区年度排放总量': 'park-total'
}
export const BOUNDARY_STORAGE_KEY = 'carbon-boundary-scenario-templates'

export function clone(value) { return JSON.parse(JSON.stringify(value)) }

export function normalizeBoundaryValue(field, value) {
  if (value === null || value === undefined || value === '') return null
  const text = String(value).trim()
  if (field === 'lifecycleScope') {
    if (Object.prototype.hasOwnProperty.call(BOUNDARY_VALUE_MAP, text)) return BOUNDARY_VALUE_MAP[text]
    if (['cradle-to-grave', 'cradle-to-gate', 'cradle-to-use', 'gate-to-gate', 'partial-cfp'].indexOf(text) > -1) return text
    return null
  }
  if (field === 'unitType') {
    if (['declaration', 'functional', 'reference'].indexOf(text) > -1) return text
    if (Object.prototype.hasOwnProperty.call(BOUNDARY_VALUE_MAP, text)) return BOUNDARY_VALUE_MAP[text]
    if (/声明单元|声明单位/.test(text) && /功能单元|功能单位/.test(text)) return null
    if (/声明单元|声明单位/.test(text)) return 'declaration'
    if (/功能单元|功能单位/.test(text)) return 'functional'
    return null
  }
  if (field === 'allocationRule') {
    if (['mass', 'economic', 'energy', 'physical'].indexOf(text) > -1) return text
    if (Object.prototype.hasOwnProperty.call(BOUNDARY_VALUE_MAP, text)) return BOUNDARY_VALUE_MAP[text]
    if (/优先避免分配|优先按物理关系|按物理关系/.test(text)) return null
    if (/质量/.test(text)) return 'mass'
    if (/能量|能源|热值/.test(text)) return 'energy'
    if (/经济价值|经济关系|产值/.test(text)) return 'economic'
    return null
  }
  if (field === 'unitDetail') return /(应|须|使用|采用|定义|量化)/.test(text) && !/功能单位为|声明单位为/.test(text) ? null : text
  if (field === 'cutoffItemThreshold' || field === 'cutoffTotalThreshold') return /^\d+(?:\.\d+)?%$/.test(text) ? text : null
  if (field === 'timeBoundary') return /^\d{4}-\d{2}-\d{2}\s+-\s+\d{4}-\d{2}-\d{2}$/.test(text) ? text : null
  return value
}

export function isBoundaryRequirementText(field, value) {
  return value !== null && value !== undefined && value !== '' && normalizeBoundaryValue(field, value) === null
}

function buildScenarioPrompt(tpl, defaults, purpose) {
  const fieldLines = (tpl.fields || []).map(field => {
    const label = (tpl.labels && tpl.labels[field]) || (BOUNDARY_FIELD_DEFS[field] && BOUNDARY_FIELD_DEFS[field].label) || field
    const value = defaults[field]
    const text = Array.isArray(value) ? value.join('、') : (value == null || value === '' ? '待按已选标准与当前任务确定' : String(value))
    if (tpl.scenarioKey === 'PCF' && (field === 'allowedScopes' || field === 'allowedUnitTypes')) {
      return '- ' + label + '：由运行时变量提供，不在 Prompt 正文展开'
    }
    return '- ' + label + '：' + text
  }).join('\n')
  const genericPrompt = [
    '你是核算边界配置专家。当前处于【阶段二 · 核算边界】。',
    '',
    '当前业务场景：' + tpl.scenarioLabel + '（' + tpl.scenarioKey + '）',
    '已选标准：{{standardCode}}',
    '',
    '【场景说明】',
    purpose,
    '',
    '【当前场景边界要求】',
    fieldLines,
    '',

    '【优先级】',
    '1. 已选标准的明确边界条款优先，并对默认边界进行细化或固化',
    '2. 当前场景默认边界作为第二优先级',
    '3. 工作台兜底配置仅用于标准与场景默认值缺失时',
    '',
    '【固化规则】',
    '- 只有标准明确给出唯一、可直接执行的机器值时才固化并锁定只读；例如明确的枚举值、明确百分比阈值、明确日期范围',
    '- 标准只给出原则、优先级、计算说明、适用条件或要求性文本时，不算明确固化，字段保持可编辑',
    '- 标准存在某个字段或条款，不等于标准明确固定了该项；不得仅因 boundaryTemplate 有值就锁定',
    '- 要求性文本不得写入下拉框、日期控件或计算字段，也不得在字段控件中重复展示',
    '- 标准未规定的项可沿用当前场景默认值',
    '- 不得套用其他业务场景的边界字段或示例',
    '',
    '请只输出当前场景的结构化边界 JSON，不要输出无关说明。'
  ].join("\n")
  if (tpl.scenarioKey !== 'PCF') return genericPrompt
  return [
    '你是产品碳足迹（PCF）核算边界配置专家。',
    '',
    '当前业务场景：产品碳足迹（PCF）',
    '已选标准：{{standardCode}}',
    '',
    '【任务目标】',
    purpose,
    '',
    '【必须遵守】',
    '1. 以已选标准中的明确条款为最高优先级；不得自行编造标准未规定的数值、日期或限定条件。',
    '1.1 只有标准明确给出唯一、可直接执行的机器值时才固化并锁定只读；原则、优先级、计算说明、适用条件或要求性文本不算明确固化，字段保持可编辑。',
    '1.2 标准存在某个字段或条款，不等于标准明确固定了该项；不得仅因 boundaryTemplate 有值就锁定。',
    '1.3 要求性文本不得写入下拉框、日期控件或计算字段，也不得在字段控件中重复展示。',
    '2. 产品、核算年度和功能/声明单位由当前任务决定，禁止套用其他产品或示例产品。',
    '3. 生命周期范围必须由用户确认；标准只固定纳入阶段，不得因阶段固定而锁定生命周期范围。',
    '4. 生命周期范围只能从运行时变量 {{allowedScopes}} 中选择，不得在 Prompt 正文中展开机器枚举值。',
    '5. 量化单位类型只能从运行时变量 {{allowedUnitTypes}} 中选择；单位定义必须由当前产品与标准确定。',
    '6. 生命周期范围决定核算到哪里，生命周期阶段决定模型按哪些过程组织，两者必须分别展示和确认。',
    '7. 生命周期阶段由标准明确规定时固定为纳入阶段；标准未规定时由当前场景阶段清单提供。',
    '8. 分配规则遵循：优先避免分配；无法避免时按物理关系（质量/数量/体积/热值）分配；最后才按经济价值分配。',
    '9. 取舍阈值优先采用已选标准的规定值；单项阈值与累计阈值必须分别判定、分别确认，标准未规定时默认单项 1%、累计 5%。',
    '10. 时间边界必须由用户选择；标准中的时间要求只作为推荐值，不得锁定日期或直接替代用户确认。',
    '11. 本阶段只划定可用排放因子库范围，不排定因子优先级；因子优先级由阶段五因子匹配按标准要求确定。',
    '12. 企业实测因子、标准附录因子（标准提供时）和分时分区电碳因子库属于默认可用项，不进入本阶段选择集合；本阶段只选择经企业权限开放的其他因子库。',
    '13. 其他因子库是否可用由企业权限决定；本阶段只保留权限校验入口，不在此处判定禁用。',
    '14. 分时分区电碳因子库的使用精度由单独的电力因子精度设置控制，不重复出现在因子库选择集合中。',
    '15. 不得在 Prompt 正文中展开机器枚举值，可选值统一由运行时变量传入。',
    '',
    '【当前场景约束】',
    fieldLines,
    '',
    '【输出要求】',
    '只输出当前产品的结构化边界 JSON。标准已明确的字段给出值并保留条款依据；标准未明确或需任务输入的字段留空或标注待确认，不得用示例值填充。',
    '',
    '请输出 JSON，不要输出无关说明。'
  ].join("\n")
}

export function getDefaultBoundaryTemplate(scenarioKey) {
  const tpl = BOUNDARY_DEFAULTS[scenarioKey]
  if (!tpl) return null
  const copy = clone(tpl)
  copy.promptTemplate = buildScenarioPrompt(copy, copy.defaults, copy.purpose)
  return copy
}

export function loadBoundaryOverrides() {
  try {
    const raw = localStorage.getItem(BOUNDARY_STORAGE_KEY)
    const stored = raw ? JSON.parse(raw) : {}
    const valid = Object.keys(stored).reduce((result, key) => {
      if (BOUNDARY_SCENARIO_KEYS.indexOf(key) > -1) result[key] = stored[key]
      return result
    }, {})
    if (JSON.stringify(valid) !== JSON.stringify(stored)) {
      localStorage.setItem(BOUNDARY_STORAGE_KEY, JSON.stringify(valid))
    }
    return valid
  } catch (e) { return {} }
}

export function getEditableBoundaryTemplate(scenarioKey) {
  const base = getDefaultBoundaryTemplate(scenarioKey)
  if (!base) return null
  const saved = loadBoundaryOverrides()[scenarioKey]
  if (!saved) return base
  const defaults = { ...base.defaults, ...(saved.defaults || {}) }
  const purpose = saved.purpose !== undefined ? saved.purpose : base.purpose
  return {
    ...base,
    purpose,
    defaults,
    schema: Array.isArray(saved.schema) ? clone(saved.schema) : clone(base.schema || []),
    labels: { ...(base.labels || {}), ...(saved.labels || {}) },
    promptTemplate: saved.promptTemplate || buildScenarioPrompt(base, defaults, purpose),
    modified: true
  }
}

export function saveBoundaryOverride(scenarioKey, template) {
  if (!scenarioKey || !template || !BOUNDARY_DEFAULTS[scenarioKey]) return false
  try {
    const overrides = loadBoundaryOverrides()
    overrides[scenarioKey] = {
      purpose: template.purpose,
      promptTemplate: template.promptTemplate,
      defaults: clone(template.defaults || {}),
      schema: clone(template.schema || []),
      labels: clone(template.labels || {})
    }
    localStorage.setItem(BOUNDARY_STORAGE_KEY, JSON.stringify(overrides))
    return true
  } catch (e) { return false }
}

export function resetBoundaryOverride(scenarioKey) {
  try {
    const overrides = loadBoundaryOverrides()
    delete overrides[scenarioKey]
    localStorage.setItem(BOUNDARY_STORAGE_KEY, JSON.stringify(overrides))
    return true
  } catch (e) { return false }
}

export function toRuntimeBoundaryValue(value) {
  if (Array.isArray(value)) return value.map(toRuntimeBoundaryValue)
  const text = String(value == null ? '' : value).trim()
  return BOUNDARY_VALUE_MAP[text] || text
}

export function toRuntimeBoundaryTemplate(scenarioKey) {
  const tpl = getEditableBoundaryTemplate(scenarioKey)
  if (!tpl) return null
  const merged = { ...tpl.defaults }
  const result = {}
  Object.keys(merged).forEach(key => {
    if (merged[key] === null || merged[key] === undefined) return
    result[key] = toRuntimeBoundaryValue(merged[key])
  })
  result.cutoffThreshold = [result.cutoffItemThreshold, result.cutoffTotalThreshold].filter(Boolean).join('/')
  return result
}
