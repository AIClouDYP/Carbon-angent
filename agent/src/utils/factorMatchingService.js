import {
  loadUnifiedFactors,
  loadEnterpriseFactors,
  isFactorUsable,
  normalizeUnitCode
} from './factorDataContract'

/**
 * 排放因子匹配服务 (C-PSTGT-E v2.2 极简高可用公共模块)
 * 覆盖 7 大核算场景: 产品碳足迹(PCF)、产品环境足迹(PEF)、组织碳核算(Org)、北京碳市场(Beijing)、零碳园区(Park)、绿色工厂(GreenFactory)、零碳工厂(ZeroCarbon)
 *
 * v2.3：物料匹配规则配置化——场景路由 + 物料规则从「硬编码 if-else」收敛为「可维护规则表」，
 *       由 Skill 管理（因子匹配 Skill）界面增删改，运行时 loadMatchingRules() 读取，
 *       运维人员新增/调整物料匹配规则无需改代码。
 */

// ============================================================================
// 1. 全场景静态路由映射字典 (Context & Boundary 前置)
// ============================================================================
export const SCENARIO_ROUTING_MAP = {
  // 01. 产品碳足迹
  'footprint': {
    scenarioName: '产品碳足迹 (PCF)',
    standard: 'ISO 14067 / QC/T 1248-2025',
    gasType: 'CO₂e',
    systemBoundary: 'cradle-to-gate',
    electricityFactorType: 'footprint_full_lifecycle', // 含上游与线损
    preferredPools: ['国家温室气体排放因子库（公告〔2025〕47号）'],
    techPriorityHigh: true // T层工艺(电炉vs长流程、原生vs再生)具有决定权
  },
  // 02. 产品环境足迹
  'pef': {
    scenarioName: '产品环境足迹 (PEF)',
    standard: 'EU PEF Guide / EF 3.1',
    gasType: 'CO₂e / 16类环境影响指标',
    systemBoundary: 'cradle-to-gate',
    electricityFactorType: 'eu_ef_default',
    preferredPools: ['国家温室气体排放因子库（公告〔2025〕47号）'],
    techPriorityHigh: true
  },
  // 03. 组织碳核算
  'org-accounting': {
    scenarioName: '组织碳核算 (Org)',
    standard: 'ISO 14064-1 / GHG Protocol',
    gasType: 'CO₂',
    systemBoundary: 'gate-to-gate / 范围一+范围二',
    electricityFactorType: 'consumption_grid_average', // 消费侧年均CO2
    preferredPools: ['国家温室气体排放因子库（公告〔2025〕47号）'],
    techPriorityHigh: false
  },
  // 04. 北京碳市场
  'beijing-carbon': {
    scenarioName: '北京碳市场核算 (Beijing Carbon)',
    standard: '北京市地方配额核算指南',
    gasType: 'CO₂',
    systemBoundary: 'compliance_report_boundary',
    electricityFactorType: 'beijing_compliance_assigned', // 主管部门指定
    preferredPools: ['国家温室气体排放因子库', '北京市碳市场指定因子库'],
    techPriorityHigh: false
  },
  // 05. 零碳园区
  'park-accounting': {
    scenarioName: '零碳园区核算 (Park)',
    standard: '零碳园区建设与评价指南',
    gasType: 'CO₂e',
    systemBoundary: 'park_spatial_boundary',
    electricityFactorType: 'regional_grid_and_green_power', // 区域电网+绿电抵消
    preferredPools: ['国家温室气体排放因子库（公告〔2025〕47号）'],
    techPriorityHigh: true
  },
  // 06. 绿色工厂
  'green-factory': {
    scenarioName: '绿色工厂评价 (Green Factory)',
    standard: 'GB/T 36132 绿色工厂评价通则',
    gasType: 'CO₂',
    systemBoundary: 'factory_boundary',
    electricityFactorType: 'national_grid_average',
    preferredPools: ['国家温室气体排放因子库'],
    techPriorityHigh: false
  },
  // 07. 零碳工厂
  'zero-carbon-factory': {
    scenarioName: '零碳工厂核算与认证 (Zero Carbon Factory)',
    standard: '《国家级零碳工厂建设评估指标体系及指标说明（试行）》+ 建设方案大纲（工信部）',
    gasType: 'CO₂e',
    systemBoundary: 'factory_boundary_and_offsets',
    electricityFactorType: 'consumption_with_market_deduction', // 扣除市场化绿电
    preferredPools: ['国家温室气体排放因子库（公告〔2025〕47号）'],
    techPriorityHigh: true
  },
  // 08. 智慧报告（能碳报告报送）
  'report-submission': {
    scenarioName: '能碳报告报送 (Smart Report)',
    standard: '附件2 用能单位能源利用状况报告格式 / GB/T 2589 / GB/T 32150',
    gasType: 'CO₂ / 吨标准煤',
    systemBoundary: 'legal_entity_boundary', // 报送以法人单位边界为准
    electricityFactorType: 'consumption_grid_average', // 消费侧电网平均因子（按主管部门公布口径）
    preferredPools: ['国家温室气体排放因子库（公告〔2025〕47号）', '北京市碳市场指定因子库'],
    techPriorityHigh: false // 报送场景以主管部门公布口径为准，不因工艺差异调整
  }
}

// ============================================================================
// 2. 因子匹配 Skill 的关键词→因子绑定规则（运维可维护）
//    归属：「Skill 管理 → 因子匹配（factor-matching）」配置字段 factorPriority，
//          不在因子库页面维护（因子库只负责「存什么因子」）。
//    契约：规则只引用因子（factorId），不复制因子值/单位/来源库；
//          运行时按 factorId 从排放因子库现取，保证与因子库本体一致
//          （见 docs/业务设计/平台/因子数据.md 原则3）。
//    结构：每条规则 = 物料关键词（正则）+ 绑定的因子 ID + 可选场景/地域覆盖；
//          overrides 同样只存 factorId。
// ============================================================================
const RULES_STORAGE_KEY = 'carbon-factor-matching-rules'
const RULES_SCHEMA_VERSION = 2

const DEFAULT_MATCHING_RULES = [
  {
    id: 'electricity',
    name: '电力（外购电/动力）',
    pattern: '电|动力',
    priority: 1,
    factorId: 'NGEF-EN-004',
    confidence: 0.98,
    regionFactorIds: { '华北': 'NGEF-EN-004', '南方': 'NGEF-EN-004' },
    scenarioFactorIds: {
      'footprint': 'NGEF-EN-004',
      'pef': 'NGEF-EN-004',
      'beijing-carbon': 'BJ-ETS-001',
      'zero-carbon-factory': 'NGEF-EN-002'
    },
    excludedReason: '区域电力消费侧二氧化碳因子（口径为消费侧CO₂，未含发电上游与全生命周期）'
  }
]

const DEFAULT_FALLBACK_RULE = null

// ============================================================================
// 3. 规则配置读写（运维维护入口，Skill 管理界面调用）
// ============================================================================

/** 规则表里只允许这些字段，其余（factorValue/factorUnit/dbName…）一律不落盘 */
const RULE_ALLOWED_KEYS = ['id', 'name', 'pattern', 'priority', 'factorId', 'confidence', 'regionFactorIds', 'scenarioFactorIds', 'excludedReason']

function sanitizeRule(rule) {
  const out = {}
  RULE_ALLOWED_KEYS.forEach(key => {
    if (rule[key] !== undefined && rule[key] !== null) out[key] = rule[key]
  })
  out.priority = Number(out.priority) || 1
  out.confidence = out.confidence != null ? Number(out.confidence) : 0.90
  if (out.regionFactorIds && typeof out.regionFactorIds !== 'object') delete out.regionFactorIds
  if (out.scenarioFactorIds && typeof out.scenarioFactorIds !== 'object') delete out.scenarioFactorIds
  return out
}

/** 旧版（v1）规则含副本因子值/场景覆盖对象，读取时降级为纯引用，避免副本继续生效 */
function migrateLegacyRule(rule = {}) {
  const migrated = {
    id: rule.id,
    name: rule.name,
    pattern: rule.pattern,
    priority: rule.priority,
    factorId: rule.factorId,
    confidence: rule.confidence,
    excludedReason: rule.excludedReason
  }
  if (rule.regionValues && rule.factorId) {
    const regionFactorIds = {}
    Object.keys(rule.regionValues).forEach(region => { regionFactorIds[region] = rule.factorId })
    migrated.regionFactorIds = regionFactorIds
  }
  if (rule.scenarioOverrides) {
    const scenarioFactorIds = {}
    Object.keys(rule.scenarioOverrides).forEach(key => {
      const override = rule.scenarioOverrides[key] || {}
      if (override.factorId) scenarioFactorIds[key] = override.factorId
    })
    if (Object.keys(scenarioFactorIds).length) migrated.scenarioFactorIds = scenarioFactorIds
  }
  return sanitizeRule(migrated)
}

/**
 * 读取因子匹配规则（优先 localStorage 运维维护版本，兜底代码默认值）
 * @returns {Array} 规则数组（按 priority 升序，只含 factorId 引用）
 */
export function loadMatchingRules() {
  try {
    const raw = localStorage.getItem(RULES_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && Array.isArray(parsed.rules) && parsed.rules.length) {
        const isLegacy = parsed.version !== RULES_SCHEMA_VERSION
        return parsed.rules.map(rule => (isLegacy ? migrateLegacyRule(rule) : sanitizeRule(rule)))
      }
    }
  } catch (e) { /* ignore */ }
  return JSON.parse(JSON.stringify(DEFAULT_MATCHING_RULES))
}

/**
 * 保存因子匹配规则（Skill 管理 → 因子匹配 Skill 保存后调用）
 * 只落盘引用字段，避免规则表出现与因子库不一致的因子值副本。
 * @param {Array} rules 规则数组
 * @returns {boolean} 是否成功
 */
export function saveMatchingRules(rules) {
  try {
    const sanitized = (rules || []).map(sanitizeRule)
    localStorage.setItem(RULES_STORAGE_KEY, JSON.stringify({ version: RULES_SCHEMA_VERSION, rules: sanitized }))
    return true
  } catch (e) { return false }
}

/**
 * 按 factorId 从排放因子库现取因子（规则表只存引用，值以因子库为准）
 * @param {string} factorId
 * @returns {object|null} 统一契约因子
 */
export function resolveRuleFactor(factorId) {
  if (!factorId) return null
  return loadUnifiedFactors({ includeGwp: true }).find(f => f.factorId === factorId) || null
}

/**
 * 读取兜底规则（无任何物料规则命中时的兜底因子）
 */
export function loadFallbackRule() {
  try {
    const raw = localStorage.getItem(RULES_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && parsed.fallback) return parsed.fallback
    }
  } catch (e) { /* ignore */ }
  return DEFAULT_FALLBACK_RULE ? { ...DEFAULT_FALLBACK_RULE } : null
}

/**
 * 重置规则为代码默认值
 */
export function resetMatchingRules() {
  try { localStorage.removeItem(RULES_STORAGE_KEY); return true } catch (e) { return false }
}

/**
 * 获取默认规则（供界面「恢复默认」与初始渲染）
 */
export function getDefaultMatchingRules() {
  return JSON.parse(JSON.stringify(DEFAULT_MATCHING_RULES))
}

export function getDefaultFallbackRule() {
  return DEFAULT_FALLBACK_RULE ? { ...DEFAULT_FALLBACK_RULE } : null
}

// ============================================================================
// 4. 前缀量纲自动换算矩阵 (Quantity & Equivalence)
// ============================================================================
export function normalizeQuantityAndUnit(val, rawUnit, targetUnit) {
  let v = parseFloat(val) || 0
  let multiplier = 1
  const u1 = (rawUnit || '').trim().toLowerCase()
  const u2 = (targetUnit || '').trim().toLowerCase()
  if (!u1 || !u2 || u1 === u2) return { val: v, multiplier: 1, converted: false }

  // 电能量纲
  if (u1 === 'mwh' && u2 === 'kwh') { v *= 1000; multiplier = 1000 }
  else if (u1 === 'kwh' && u2 === 'mwh') { v /= 1000; multiplier = 0.001 }
  else if (u1 === '万kwh' && u2 === 'kwh') { v *= 10000; multiplier = 10000 }
  // 质量量纲
  else if (u1 === 't' && u2 === 'kg') { v *= 1000; multiplier = 1000 }
  else if (u1 === 'kg' && u2 === 't') { v /= 1000; multiplier = 0.001 }
  else if (u1 === 'g' && u2 === 'kg') { v /= 1000; multiplier = 0.001 }
  // 容积量纲
  else if (u1 === 'nm³' && u2 === 'm³') { multiplier = 1 }
  else if (u1 === 'l' && u2 === 'm³') { v /= 1000; multiplier = 0.001 }
  else if (u1 === 'm³' && u2 === 'l') { v *= 1000; multiplier = 1000 }

  return { val: v, multiplier, converted: multiplier !== 1 }
}

// ============================================================================
// 5. 企业映射记忆检索与失效校验 (Evolution & Memory, 带地域作用域与2年时效)
// ============================================================================
export function queryMappingMemory(itemName, targetRegion = '全国') {
  try {
    const raw = localStorage.getItem('cfp_factor_mapping_memory')
    if (!raw) return null
    const memoryList = JSON.parse(raw)
    if (!Array.isArray(memoryList) || memoryList.length === 0) return null

    // 优先匹配相同地域作用域，再匹配通用地域
    let match = memoryList.find(m => {
      const nameHit = m.activityKeyword && (itemName.includes(m.activityKeyword) || m.activityKeyword.includes(itemName))
      const regionHit = m.region ? (m.region === targetRegion || targetRegion.includes(m.region)) : true
      return nameHit && regionHit
    })
    if (!match) {
      match = memoryList.find(m => m.activityKeyword && (itemName.includes(m.activityKeyword) || m.activityKeyword.includes(itemName)))
    }
    if (!match) return null

    // 2年时效校验
    if (match.updatedAt) {
      const recordYear = new Date(match.updatedAt).getFullYear()
      const currentYear = new Date().getFullYear()
      if (currentYear - recordYear > 2) {
        return { ...match, isExpired: true }
      }
    }
    return match
  } catch (e) {
    return null
  }
}

// ============================================================================
// 数据源：企业因子库（localStorage: enterprise_measured_factors）。
// 空库不回退演示种子，避免把能源折标参数误当作 P-1 排放因子命中。
// ============================================================================
export function queryEnterpriseFactor(itemName, item = {}, taskContext = {}) {
  const stored = loadEnterpriseFactors().filter(f => f.status === 'active' || f.status === '有效' || !f.status)
  const list = stored
  const candidates = list.filter(f => isFactorUsable(f) && f.factorKind !== 'energy_conversion' && f.factorKind !== 'process_parameter' && f.factorKind !== 'gwp')
  const activityId = item.activityId || item.activityID || ''
  const name = itemName || item.name || ''
  if (!stored.length && !activityId && !name) return null
  const itemUnit = normalizeUnitCode(item.unit || '')
  const scene = taskContext.scenarioKey || ''
  const region = taskContext.region || ''
  const scored = candidates.map(f => {
    const factor = {
      ...f,
      factorUnit: normalizeUnitCode(f.factorUnit || f.unit || ''),
      activityUnit: normalizeUnitCode(f.activityUnit || '')
    }
    const exact = Boolean(activityId && factor.activityId && factor.activityId === activityId)
    const aliases = factor.activityAliases || []
    const aliasHit = Boolean(activityId && aliases.includes(activityId))
    const tags = factor.tags || (factor.keyword ? [factor.keyword] : [])
    const keywordHit = Boolean(name && factor.keyword && (name.includes(factor.keyword) || factor.keyword.includes(name)))
    const hasExplicitActivityId = Boolean(activityId && factor.activityId)
    if (!exact && hasExplicitActivityId) return { factor, score: 0, exact, tagHit: false, sceneHit: false, regionHit: false, unitHit: false }
    const tagHit = Boolean(name && tags.some(t => name.includes(t) || t.includes(name)))
    if (name && factor.keyword && !keywordHit && !tagHit && !exact) return { factor, score: 0, exact, tagHit: false, sceneHit: false, regionHit: false, unitHit: false }
    const sceneHit = !factor.scenarioCodes || !factor.scenarioCodes.length || !scene || factor.scenarioCodes.includes(scene)
    const regionHit = !region || !factor.region || factor.region === '全国' || region.includes(factor.region) || factor.region.includes(region)
    const unitHit = !itemUnit || !factor.activityUnit || itemUnit === factor.activityUnit
    let score = 0
    if (exact) score += 100
    else if (aliasHit) score += 80
    else if (tagHit) score += 50
    if (sceneHit) score += 10
    if (regionHit) score += 5
    if (unitHit) score += 5
    return { factor, score, exact, tagHit, sceneHit, regionHit, unitHit }
  }).filter(c => c.score > 0 && c.sceneHit && c.regionHit).sort((a, b) => b.score - a.score)
  if (!candidates.length || !scored.length) return null
  const hit = scored[0].factor
  return {
    ...hit,
    factorName: hit.name,
    factorValue: hit.factorValue,
    factorUnit: hit.factorUnit,
    keyword: (hit.tags || [])[0] || hit.keyword || '',
    expireDate: hit.validTo || hit.expireDate || '—',
    matchLevel: scored[0].exact ? 'exact' : 'fuzzy'
  }
}

// ============================================================================
// 6. C-PSTGT-E 匹配核心执行函数（规则表驱动）
// ============================================================================
export function matchFactor(item, scenarioKey = 'footprint', taskContext = {}) {
  const cfg = SCENARIO_ROUTING_MAP[scenarioKey] || SCENARIO_ROUTING_MAP['footprint']
  const itemName = item.name || ''
  const itemUnit = normalizeUnitCode(item.unit || '')
  const itemActivityId = item.activityId || item.activityID || ''
  const itemVal = parseFloat(item.value != null ? item.value : item.quantity) || 0
  const taskRegion = taskContext.region || '华东'

  // Step P-1: 企业实测因子检索（企业因子库，检测凭证有效期内最高优先级）
  const entHit = queryEnterpriseFactor(itemName, item, { ...taskContext, scenarioKey })
  if (entHit) {
    const normRes = normalizeQuantityAndUnit(itemVal, itemUnit, entHit.factorUnit.split('/')[1] || itemUnit)
    return {
      traceId: 'trace-ent-' + Date.now(),
      itemName,
      itemUnit,
      scenario: cfg.scenarioName,
      standard: cfg.standard,
      memoryHit: false,
      enterpriseMeasured: true,
      matchLevel: entHit.matchLevel || 'fuzzy',
      selected: {
        factorId: entHit.factorId,
        factorName: entHit.factorName,
        factorValue: entHit.factorValue,
        factorUnit: entHit.factorUnit,
        sourcePool: '企业实测因子库 (P-1 优先命中 · 检测凭证有效)',
        tech: '企业实测',
        geo: entHit.scope || '企业边界内',
        confidence: 1.0
      },
      unitConversion: { rawInput: `${itemVal} ${itemUnit}`, normalizedVal: normRes.val, multiplier: normRes.multiplier },
      candidates: [{ factorId: entHit.factorId, name: entHit.factorName, excluded: false, reason: '企业实测因子命中（' + entHit.lab + ' · 溯源凭证 ' + entHit.reportNo + '）', matchLevel: entHit.matchLevel || 'fuzzy' }],
      antiManipulation: { status: 'PASS', warning: null },
      decisionChain: '企业实测因子(凭证有效) → ' + (entHit.matchLevel === 'exact' ? 'activityId精确命中' : 'tags/名称命中') + ' → 直接绑定',
      timestamp: new Date().toLocaleString('zh-CN')
    }
  }

  // Step 0: 企业自学习记忆库检索 (P0 优先)
  const memHit = queryMappingMemory(itemName, taskRegion)
  const memoryFactorExists = !memHit || !itemActivityId || !memHit.factorId || loadUnifiedFactors({ includeGwp: true }).some(f => f.factorId === memHit.factorId)
  const memoryValueMatches = !memHit || !memHit.factorValue || !memHit.factorId || loadUnifiedFactors({ includeGwp: true }).some(f => f.factorId === memHit.factorId && String(f.factorValue) === String(memHit.factorValue))
  if (memHit && !memHit.isExpired && memoryFactorExists && memoryValueMatches) {
    const normRes = normalizeQuantityAndUnit(itemVal, itemUnit, memHit.factorUnit.split('/')[1] || itemUnit)
    return {
      traceId: 'trace-mem-' + Date.now(),
      itemName,
      itemUnit,
      scenario: cfg.scenarioName,
      standard: cfg.standard,
      memoryHit: true,
      matchLevel: 'memory',
      selected: {
        factorId: memHit.factorId,
        factorName: memHit.factorName,
        factorValue: memHit.factorValue,
        factorUnit: memHit.factorUnit,
        sourcePool: '企业映射自学习记忆库 (P0 优先命中)',
        confidence: 0.99
      },
      unitConversion: { rawInput: `${itemVal} ${itemUnit}`, normalizedVal: normRes.val, multiplier: normRes.multiplier },
      candidates: [{ factorId: memHit.factorId, name: memHit.factorName, excluded: false, reason: 'P0 级命中企业自学习纠偏记忆库（历史核准）' }],
      antiManipulation: { status: 'PASS', warning: null },
      decisionChain: '企业记忆(P0) → 直接绑定',
      timestamp: new Date().toLocaleString('zh-CN')
    }
  }

  // Step 1: 公域因子库优先检索（统一契约：activityId > tags > 名称）
  const libraryCandidates = loadUnifiedFactors()
  const normalizedItemUnit = normalizeUnitCode(itemUnit)
  const scenarioAllowed = libraryCandidates.filter(f => {
    if (!isFactorUsable(f)) return false
    if (f.scenarioCodes && f.scenarioCodes.length && !f.scenarioCodes.includes(scenarioKey)) return false
    if (f.region && f.region !== '全国' && f.region !== '全球' && taskRegion && !taskRegion.includes(f.region) && !f.region.includes(taskRegion)) return false
    return true
  })
  const libraryScored = scenarioAllowed.map(f => {
    const exact = Boolean(itemActivityId && f.activityId && itemActivityId === f.activityId)
    const tagHit = Boolean(itemName && (f.tags || []).some(t => itemName.includes(t) || t.includes(itemName)))
    const nameHit = Boolean(itemName && f.name && (itemName.includes(f.name) || f.name.includes(itemName)))
    const unitHit = !normalizedItemUnit || !f.activityUnit || normalizedItemUnit === f.activityUnit
    const boundaryHit = !f.systemBoundary || f.systemBoundary === 'consumption' || !taskContext.stageKey
    let score = 0
    if (exact) score += 1000
    else if (nameHit) score += 120
    else if (tagHit) score += 50
    if (unitHit) score += 10
    if (boundaryHit) score += 5
    return { f, score, exact, tagHit, nameHit, unitHit }
  }).filter(c => c.score >= 40).sort((a, b) => b.score - a.score)
  const libraryHit = libraryScored.length ? libraryScored[0].f : null

  if (libraryHit) {
    const targetUnit = (libraryHit.factorUnit || '').split('/')[1] || itemUnit
    const normRes = normalizeQuantityAndUnit(itemVal, itemUnit, targetUnit)
    return {
      traceId: 'trace-lib-' + Date.now(),
      itemName,
      itemUnit,
      scenario: cfg.scenarioName,
      standard: cfg.standard,
      memoryHit: false,
      libraryHit: true,
      matchLevel: libraryScored[0].exact ? 'exact' : 'fuzzy',
      selected: {
        factorId: libraryHit.factorId,
        factorName: libraryHit.name,
        factorValue: libraryHit.factorValue,
        factorUnit: libraryHit.factorUnit,
        dbName: libraryHit.sourceLibraryId,
        sourcePool: libraryHit.authoritative ? '国家官方/权威因子库' : '排放因子库',
        tech: libraryHit.techRoute,
        geo: libraryHit.region,
        confidence: libraryHit.authoritative ? 1.0 : 0.92
      },
      unitConversion: { rawInput: `${itemVal} ${itemUnit}`, normalizedVal: normRes.val, multiplier: normRes.multiplier, converted: normRes.converted },
      candidates: libraryScored.slice(0, 10).map(c => ({
        factorId: c.f.factorId,
        name: c.f.name,
        excluded: c.f.factorId !== libraryHit.factorId,
        reason: c.f.factorId === libraryHit.factorId ? '命中排放因子库' : '候选因子未选中'
      })),
      antiManipulation: { status: 'PASS', warning: null },
      decisionChain: '场景路由(' + cfg.scenarioName + ') → 公域因子库 → ' + (libraryScored[0].exact ? 'activityId精确命中' : 'tags/名称命中') + ' → 绑定',
      timestamp: new Date().toLocaleString('zh-CN')
    }
  }
  // Step 1: 遍历可维护规则表，按 priority 顺序匹配物料特征
  let selected = null
  const candidates = []
  let confidence = 0.90
  let antiWarning = null

  const rules = loadMatchingRules().sort((a, b) => (a.priority || 99) - (b.priority || 99))
  const rule = rules.find(r => new RegExp(r.pattern).test(itemName))

  if (rule) {
    // 引用解析：规则只存 factorId，因子值/单位/来源以因子库为准
    const scenarioFactorId = rule.scenarioFactorIds ? rule.scenarioFactorIds[scenarioKey] : null
    const regionFactorId = rule.regionFactorIds ? rule.regionFactorIds[taskRegion] : null
    const effectiveFactorId = scenarioFactorId || regionFactorId || rule.factorId
    const libFactor = resolveRuleFactor(effectiveFactorId)
    if (!libFactor) {
      // 规则指向的因子在因子库中不存在/已停用：不回退演示值，转人工确认并留痕
      return {
        traceId: 'trace-unmatched-' + Date.now(),
        itemName,
        itemUnit,
        scenario: cfg.scenarioName,
        standard: cfg.standard,
        matched: false,
        selected: null,
        candidates: [{ factorId: effectiveFactorId || '', name: '', excluded: true, reason: '规则「' + rule.name + '」引用的因子在因子库中不可用' }],
        antiManipulation: { status: 'WARNING', warning: '因子匹配规则「' + rule.name + '」引用的因子 ' + (effectiveFactorId || '(未配置)') + ' 在排放因子库中不存在或已停用，请到「Skill 管理 → 因子匹配」修正绑定' },
        decisionChain: '场景路由(' + cfg.scenarioName + ') → 命中规则「' + rule.name + '」 → 引用因子失效 → 转人工确认',
        timestamp: new Date().toLocaleString('zh-CN')
      }
    }
    selected = {
      factorId: libFactor.factorId,
      factorName: libFactor.name,
      factorValue: libFactor.factorValue,
      factorUnit: libFactor.factorUnit,
      dbName: libFactor.sourceLibraryId,
      sourcePool: libFactor.authoritative ? '国家官方/权威因子库' : '排放因子库',
      tech: libFactor.techRoute,
      geo: libFactor.region
    }
    confidence = rule.confidence || 0.90
    candidates.push({
      factorId: libFactor.factorId,
      name: libFactor.name,
      excluded: false,
      reason: '命中规则「' + rule.name + '」' + (scenarioFactorId ? '（场景覆盖：' + cfg.scenarioName + '）' : (regionFactorId ? '（地域覆盖：' + taskRegion + '）' : ''))
    })
    if (rule.excludedReason) {
      candidates.push({ factorId: '', name: rule.excludedReason, excluded: true, reason: '排除: ' + rule.excludedReason })
    }
  } else {
    // 无可核验因子时返回未命中，不填充行业参考/演示因子。
    return {
      traceId: 'trace-unmatched-' + Date.now(),
      itemName,
      itemUnit,
      scenario: cfg.scenarioName,
      standard: cfg.standard,
      matched: false,
      selected: null,
      candidates: [],
      antiManipulation: { status: 'PASS', warning: null },
      decisionChain: '场景路由(' + cfg.scenarioName + ') → 未找到可核验因子 → 转人工确认',
      timestamp: new Date().toLocaleString('zh-CN')
    }
  }

  // Step 2: 量纲自适应归一
  const targetUnit = selected.factorUnit.split('/')[1] || itemUnit
  const normRes = normalizeQuantityAndUnit(itemVal, itemUnit, targetUnit)

  // Step 3: 反操纵审计
  if (parseFloat(selected.factorValue) < 0.5 && itemName.includes('电')) {
    antiWarning = '该因子处于同类候选极低值区间，系统已自动附注技术与地理抗辩理由'
  }

  // Step 4: 组装决策留痕 Trace
  return {
    traceId: 'trace-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
    itemName,
    itemUnit,
    itemValue: itemVal,
    scenario: cfg.scenarioName,
    standard: cfg.standard,
    requiredBoundary: cfg.systemBoundary,
    requiredGas: cfg.gasType,
    unitConversion: {
      rawInput: `${itemVal} ${itemUnit}`,
      normalizedVal: normRes.val,
      converted: normRes.converted,
      multiplier: normRes.multiplier
    },
    candidates,
    selected: {
      factorId: selected.factorId,
      factorName: selected.factorName,
      factorValue: selected.factorValue,
      factorUnit: selected.factorUnit,
      dbName: selected.dbName,
      sourcePool: selected.sourcePool,
      confidence,
      isLowest: !!antiWarning
    },
    antiManipulation: {
      status: antiWarning ? 'WARNING' : 'PASS',
      warning: antiWarning
    },
    decisionChain: `场景路由(${cfg.scenarioName}) → S池(${selected.sourcePool}) → T技术(${selected.tech}) → G产地(${selected.geo})`,
    timestamp: new Date().toLocaleString('zh-CN')
  }
}

// ============================================================================
// 7. 保存用户纠偏并沉淀为企业映射记忆
// ============================================================================
export function saveUserFactorOverride(item, newFactor, region = '全国') {
  try {
    const raw = localStorage.getItem('cfp_factor_mapping_memory')
    const list = raw ? JSON.parse(raw) : []
    const existingIdx = list.findIndex(m => m.activityKeyword === item.name && (!m.region || m.region === region))
    const memoryEntry = {
      activityKeyword: item.name,
      techRoute: item.techRoute || '人工指定',
      region: region || '全国',
      factorId: newFactor.factorId || 'MANUAL-' + Date.now().toString().slice(-4),
      factorName: newFactor.name || newFactor.factorName,
      factorValue: newFactor.value || newFactor.factorValue,
      factorUnit: newFactor.factorUnit || newFactor.unit,
      dbName: newFactor.dbName || '企业核准库',
      hitCount: 1,
      updatedAt: new Date().toLocaleString('zh-CN')
    }
    if (existingIdx > -1) {
      list[existingIdx] = memoryEntry
    } else {
      list.unshift(memoryEntry)
    }
    localStorage.setItem('cfp_factor_mapping_memory', JSON.stringify(list))
    return true
  } catch (e) {
    return false
  }
}
