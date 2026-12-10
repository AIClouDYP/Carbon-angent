/**
 * 排放因子统一数据契约与本地存储服务。
 * 公域因子库、企业因子库和阶段五匹配共用同一套字段语义。
 */

export const FACTOR_STORAGE_KEY = 'cfp_factor_databases_v5'
export const ENTERPRISE_FACTOR_STORAGE_KEY = 'enterprise_measured_factors'
export const FACTOR_IMPORT_BATCH_KEY = 'cfp_factor_import_batches'

export const FACTOR_KINDS = {
  EMISSION: 'emission_factor',
  ENERGY: 'energy_conversion',
  GWP: 'gwp',
  PROCESS: 'process_parameter',
  // Ecoinvent / ecoSpold2 单位过程：Amount 归一化到参考产出，非绝对活动因子
  LCA_UNIT_PROCESS: 'lca_unit_process',
  // LCIA 特征化因子（如 EF3.1 的 CF 表）：flow × impact category → CF 值，语义同 GWP
  LCIA_CF: 'lcia_characterization_factor'
}

/**
 * GWP 版本白名单。AR5/AR6 分裂会导致 CO₂e 二次乘算，入库与匹配时必须显式标注其一。
 */
export const GWP_VERSIONS = ['AR5', 'AR6']

/**
 * Ecoinvent 系统模型白名单（ecoSpold2 同一 activity 在不同系统模型下因子值不同）。
 */
export const SYSTEM_MODELS = ['APOS', 'cut-off', 'Consequential', 'EN15804']

/**
 * 跨库 activityId 同义词表。
 * 键 = 规范化活动标识（canonical），值 = 各库对该活动的同义名称/别名。
 * 用于把「电煤」「Bituminous Coal」「Other Bituminous Coal」等不同库的物料名统一到同一活动。
 * 结构：canonicalId -> { aliases: string[], crossRef: { [libraryId]: recordId } }
 */
export const ACTIVITY_SYNONYMS = {
  // —— 电力 ——
  'electricity_grid-average': { aliases: ['电网', '电力', '外购电', '购入电力', '电网平均', 'Electricity', 'grid electricity'] },
  'electricity_grid-fossil': { aliases: ['火电', '化石能源电力', 'fossil electricity'] },
  // —— 煤炭燃烧 ——
  'fuel-combustion_coal': { aliases: ['原煤', '煤炭', '煤', 'Coal', 'Hard coal', 'Bituminous Coal', 'Other Bituminous Coal', '电煤', '无烟煤', '烟煤', 'Anthracite', 'Lignite', '褐煤'] },
  'fuel-combustion_anthracite': { aliases: ['无烟煤', 'Anthracite'] },
  'fuel-combustion_bituminous-coal': { aliases: ['烟煤', 'Bituminous Coal', 'Other Bituminous Coal', '电煤'] },
  // —— 油气 ——
  'fuel-combustion_natural-gas': { aliases: ['天然气', '燃气', 'Natural Gas', 'Liquefied Natural Gas', 'LNG'] },
  'fuel-combustion_diesel': { aliases: ['柴油', 'Diesel Oil', 'Diesel', 'Gas/Diesel Oil'] },
  'fuel-combustion_gasoline': { aliases: ['汽油', 'Motor Gasoline', 'Gasoline'] },
  'fuel-combustion_jet-kerosene': { aliases: ['航空煤油', '喷气煤油', 'Jet Kerosene', 'Kerosene'] },
  'fuel-combustion_crude-oil': { aliases: ['原油', 'Crude Oil'] },
  // —— 材料 ——
  'material_steel': { aliases: ['钢材', '粗钢', '钢铁', 'Steel', 'pig iron', '生铁'] },
  'material_aluminium': { aliases: ['铝', '原铝', '电解铝', '未锻轧铝', 'Aluminium', 'Aluminum', 'primary aluminium'] },
  'material_copper': { aliases: ['铜', 'Copper'] },
  'material_glass': { aliases: ['玻璃', '平板玻璃', 'Glass', 'flat glass'] },
  'material_cement': { aliases: ['水泥', '熟料', 'Cement', 'clinker'] },
  // —— 运输 ——
  'transport_road_freight': { aliases: ['公路运输', '货车', '卡车', 'Road freight'] },
  'transport_rail_freight': { aliases: ['铁路运输', '火车', 'Rail freight'] },
  'transport_sea_freight': { aliases: ['海运', '航运', '船运', 'Sea freight', 'Shipping'] }
}

/**
 * 在跨库同义词表中查找规范化 activityId。
 * @param {string} text 待匹配的名称/别名
 * @returns {string|null} 命中的 canonicalId，否则 null
 */
export function resolveActivitySynonym(text) {
  if (!text) return null
  const t = String(text).trim()
  for (const [canonical, entry] of Object.entries(ACTIVITY_SYNONYMS)) {
    if (canonical === t) return canonical
    if ((entry.aliases || []).some(a => a === t || a.toLowerCase() === t.toLowerCase())) return canonical
  }
  return null
}

export const FACTOR_STATUS = {
  ACTIVE: 'active',
  EXPIRED: 'expired',
  PENDING: 'pending',
  DISABLED: 'disabled'
}

export const SYSTEM_BOUNDARIES = [
  { value: 'cradle-to-gate', label: '摇篮到大门' },
  { value: 'cradle-to-grave', label: '摇篮到坟墓' },
  { value: 'gate-to-gate', label: '大门到大门' },
  { value: 'direct-combustion', label: '直接燃烧' },
  { value: 'consumption', label: '消费侧' }
]

const SCENARIO_ALIASES = {
  pcf: 'footprint', footprint: 'footprint', pef: 'pef',
  org: 'org-accounting', 'org-accounting': 'org-accounting',
  beijing: 'beijing-carbon', 'beijing-carbon': 'beijing-carbon',
  park: 'park-accounting', 'park-accounting': 'park-accounting',
  green: 'green-factory', 'green-factory': 'green-factory',
  zcf: 'zero-carbon-factory', 'zero-carbon-factory': 'zero-carbon-factory',
  report: 'report-submission', 'report-submission': 'report-submission'
}

export function normalizeScenarioCode(value) {
  if (!value) return ''
  return SCENARIO_ALIASES[String(value).trim().toLowerCase()] || String(value).trim()
}

export function parseList(value) {
  if (Array.isArray(value)) return value.map(item => String(item).trim()).filter(Boolean)
  if (value == null) return []
  return String(value).split(/[,，;；|]/).map(item => item.trim()).filter(Boolean)
}

export function normalizeUnitCode(unit) {
  const raw = String(unit || '').trim()
  if (!raw) return ''
  return raw
    .replace(/₂/g, '2')
    .replace(/\s+/g, '')
    .replace(/CO2-eq/gi, 'CO2e')
    .replace(/CO2eq/gi, 'CO2e')
    .replace(/CO2-e/gi, 'CO2e')
    .replace(/kgco2e/gi, 'kgCO2e')
    .replace(/kgco2/gi, 'kgCO2')
    .replace(/t\*km/gi, 't·km')
}

export function inferFactorKind(record = {}) {
  if (record.factorKind) return record.factorKind
  // GWP：只有「折算参数」才是 GWP（activityId 以 gwp_ 前缀 + 单位是无量纲比值 kgCO₂e/kgX），
  // 不能仅凭 gwpVersion 判断——CPCD 范围一的排放因子会带 gwpVersion:'AR5'，它们仍是 emission_factor。
  if (/^gwp_/i.test(record.activityId || '')) return FACTOR_KINDS.GWP
  if (record.lciaMethod || /特征化因子|characterization factor|LCIA/i.test(record.name || '')) return FACTOR_KINDS.LCIA_CF
  if (record.systemModel && !record.activityId) return FACTOR_KINDS.LCA_UNIT_PROCESS
  const unit = normalizeUnitCode(record.factorUnit || record.unit || '')
  if (/tce\//i.test(unit) || /tce$/i.test(unit)) return FACTOR_KINDS.ENERGY
  if (/%/.test(unit) || /回收率|效率|损耗率|浓度|掺混比/.test(record.name || '')) return FACTOR_KINDS.PROCESS
  return FACTOR_KINDS.EMISSION
}

export function inferSystemBoundary(record = {}) {
  if (record.systemBoundary) return record.systemBoundary
  const text = (record.name || '') + (record.techInfo || '')
  if (/直接燃烧|燃烧缺省|direct-combustion/i.test(text)) return 'direct-combustion'
  if (/摇篮到坟墓|cradle-to-grave/i.test(text)) return 'cradle-to-grave'
  if (/大门到大门|gate-to-gate/i.test(text)) return 'gate-to-gate'
  if (/上游|生产环节|摇篮到大门|cradle-to-gate|全生命周期/i.test(text)) return 'cradle-to-gate'
  if (/电力|外购电|电网/.test(text)) return 'consumption'
  return ''
}

export function inferScenarioCodes(record = {}) {
  const explicit = parseList(record.scenarioCodes || record.scenarios).map(normalizeScenarioCode)
  if (explicit.length) return [...new Set(explicit)]
  if (/^gwp_/i.test(record.activityId || '')) return []
  const kind = inferFactorKind(record)
  if (kind === FACTOR_KINDS.ENERGY || kind === FACTOR_KINDS.PROCESS) return []
  return ['footprint', 'pef', 'org-accounting', 'park-accounting', 'green-factory', 'zero-carbon-factory']
}
export function normalizeFactor(record = {}, context = {}) {

  return {
    ...record,
    factorId: String(record.factorId || record.code || '').trim(),
    sourceLibraryId: record.sourceLibraryId || context.libraryId || '',
    sourceVersionId: record.sourceVersionId || context.libraryVersion || '',
    sourceRecordId: record.sourceRecordId || record.code || '',
    factorKind: inferFactorKind(record),
    activityId: String(record.activityId || '').trim(),
    name: String(record.name || record.factorName || '').trim(),
    nameEn: record.nameEn || '',
    category: record.category || '能源',
    tags: parseList(record.tags || record.keyword),
    activityAliases: parseList(record.activityAliases),
    factorValue: String(record.factorValue != null ? record.factorValue : (record.value != null ? record.value : '')).trim(),
    factorUnit: normalizeUnitCode(record.factorUnit || record.unit || ''),
    activityUnit: normalizeUnitCode(record.activityUnit || context.activityUnit || ''),
    gasType: record.gasType || '',
    gasSymbol: record.gasSymbol || '',
    gasGroup: record.gasGroup || '',
    region: record.region || context.region || '',
    regionCode: record.regionCode || '',
    regionLevel: record.regionLevel || '',
    year: String(record.year || record.referenceYear || '').trim(),
    referenceYear: String(record.referenceYear || record.year || '').trim(),
    validFrom: record.validFrom || '',
    validTo: record.validTo || record.expireDate || '',
    techRoute: record.techRoute || '',
    materialOrigin: record.materialOrigin || '',
    systemBoundary: inferSystemBoundary(record),
    methodology: record.methodology || '',
    systemModel: record.systemModel || '',
    allocationMethod: record.allocationMethod || '',
    gwpVersion: record.gwpVersion || '',
    scenarioCodes: inferScenarioCodes(record),
    standardCodes: parseList(record.standardCodes || record.standards),
    dataQuality: record.dataQuality || record.dataGrade || '',
    dqr: record.dqr != null ? record.dqr : null,
    uncertainty: record.uncertainty || '',
    authoritative: Boolean(record.authoritative),
    sourcePublisher: record.sourcePublisher || context.publisher || '',
    sourceUrl: record.sourceUrl || '',
    license: record.license || '',
    revision: record.revision || '1',
    status: record.status || (record.expireDate && record.expireDate !== '—' && new Date(record.expireDate) < new Date() ? FACTOR_STATUS.EXPIRED : FACTOR_STATUS.ACTIVE),
    updatedAt: record.updatedAt || '',
    scope: record.scope || '',
    lab: record.lab || '',
    reportNo: record.reportNo || '',
    testDate: record.testDate || '',
    approvalStatus: record.approvalStatus || ''
  }
}

export function isFactorUsable(record, asOf = new Date()) {
  if (!record) return false
  const status = String(record.status || '').toLowerCase()
  if (['disabled', 'inactive', '停用', '已停用', '已过期', 'expired'].includes(status)) return false
  if (['pending', '待更新'].includes(status)) return false
  if (['active', '有效'].includes(status)) {
    if (record.validTo && record.validTo !== '—') {
      const end = new Date(record.validTo)
      if (!Number.isNaN(end.getTime()) && end < asOf) return false
    }
    return true
  }
  if (record.validTo && record.validTo !== '—') {
    const end = new Date(record.validTo)
    if (!Number.isNaN(end.getTime()) && end < asOf) return false
  }
  return true
}

export function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch (e) {
    return fallback
  }
}

export function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch (e) {
    return false
  }
}

export function loadFactorDatabases() {
  const databases = readJson(FACTOR_STORAGE_KEY, [])
  return Array.isArray(databases) ? databases : []
}

export function saveFactorDatabases(databases) {
  return writeJson(FACTOR_STORAGE_KEY, databases)
}

let hydratePromise = null

/**
 * 从后端把因子库灌进本地缓存（库为唯一数据源，本地缓存只是读加速）。
 * 应用启动/进入核算页时调用一次即可；失败不阻断，沿用上次缓存。
 */
export async function hydrateFactorDatabasesFromServer(api) {
  if (hydratePromise) return hydratePromise
  hydratePromise = (async () => {
    try {
      const res = await api.listKnowledgeItems('factors')
      const list = (res && res.data) || []
      if (!list.length) return loadFactorDatabases()
      saveFactorDatabases(list)
      return list
    } catch (e) {
      console.warn('[factorDataContract] hydrate failed', e && e.message)
      return loadFactorDatabases()
    }
  })()
  return hydratePromise
}

export function loadUnifiedFactors(options = {}) {
  const includeGwp = options.includeGwp === true
  const databases = options.databases || loadFactorDatabases()
  const result = []
  databases.forEach(db => {
    if (!db || db.status === '停用') return
    if (!includeGwp && (db.id === 'GWP' || db.type === '参数库')) return
    ;(db.factors || []).forEach(factor => {
      result.push(normalizeFactor(factor, {
        libraryId: db.id,
        libraryVersion: db.version,
        publisher: db.publisher
      }))
    })
  })
  return result
}

export function loadEnterpriseFactors() {
  const list = readJson(ENTERPRISE_FACTOR_STORAGE_KEY, [])
  if (!Array.isArray(list)) return []
  return list.map(item => normalizeFactor({
    ...item,
    factorId: item.factorId || item.code,
    sourceLibraryId: 'ENTERPRISE',
    sourceVersionId: item.sourceVersionId || 'enterprise-live'
  }, { libraryId: 'ENTERPRISE', libraryVersion: 'enterprise-live', publisher: '企业自建' }))
}

export function saveEnterpriseFactors(factors) {
  return writeJson(ENTERPRISE_FACTOR_STORAGE_KEY, (factors || []).map(item => normalizeFactor(item, {
    libraryId: 'ENTERPRISE',
    libraryVersion: 'enterprise-live',
    publisher: '企业自建'
  })))
}

export function validateFactorRecord(record) {
  const errors = []
  if (!record || !record.name) errors.push('缺少因子名称')
  if (record && (record.factorValue === '' || record.factorValue == null)) errors.push('缺少因子值')
  if (!record || !record.factorUnit) errors.push('缺少因子单位')
  if (!record || !record.activityUnit) errors.push('缺少活动数据单位')
  if (!record || !record.activityId) errors.push('缺少活动标识')
  // 强校验：GWP 参数库必须显式标注版本（防 CO₂e 二次乘算）
  if (record && record.factorKind === FACTOR_KINDS.GWP && !record.gwpVersion) {
    errors.push('GWP 因子必须标注 gwpVersion（AR5/AR6）')
  }
  // 强校验：Ecoinvent 单位过程必须显式选择系统模型
  if (record && record.factorKind === FACTOR_KINDS.LCA_UNIT_PROCESS && !record.systemModel) {
    errors.push('单位过程因子必须标注 systemModel（APOS/cut-off/Consequential/EN15804）')
  }
  return errors
}

export function recordImportBatch(batch) {
  const list = readJson(FACTOR_IMPORT_BATCH_KEY, [])
  const next = Array.isArray(list) ? list : []
  next.unshift({
    batchId: batch.batchId || 'batch-' + Date.now(),
    createdAt: new Date().toISOString(),
    ...batch
  })
  writeJson(FACTOR_IMPORT_BATCH_KEY, next.slice(0, 50))
}

/**
 * 因果：库为准后，页面读库 → 写本地缓存；
 * 这里再提供一次「页面外的入口」（非 Vue 代码/核算引擎）主动拉库刷新缓存。
 */
export async function ensureFactorCacheWarm(api) {
  return hydrateFactorDatabasesFromServer(api)
}
