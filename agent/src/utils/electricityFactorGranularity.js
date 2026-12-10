/**
 * 任务级电力因子精度契约。
 *
 * regular  = 常规电网平均，不使用时间粒度
 * timespace = 分时分区，阶段 2 必须冻结 month / day / hour 之一
 *
 * 该模块不负责生成因子值，只负责约束“模式、粒度、区域、来源库”在任务内保持一致。
 */
export const ELECTRICITY_FACTOR_MODES = ['regular', 'timespace']
export const ELECTRICITY_GRANULARITIES = ['month', 'day', 'hour']
export const ELECTRICITY_GRANULARITY_LABELS = {
  month: '月度',
  day: '日度',
  hour: '小时'
}
export const ELECTRICITY_DETAIL_COLUMNS = {
  month: ['月份', '用电量', '电碳因子', '排放量'],
  day: ['日期', '用电量', '电碳因子', '排放量'],
  hour: ['日期', '小时', '用电量', '电碳因子', '排放量']
}

export function normalizeElectricityFactorMode(value) {
  return value === 'timespace' ? 'timespace' : 'regular'
}

export function normalizeGranularity(value) {
  return ELECTRICITY_GRANULARITIES.includes(value) ? value : null
}

export function resolveTaskElectricityFactor(input = {}) {
  const mode = normalizeElectricityFactorMode(input.mode || input.elecFactorMode)
  if (mode === 'regular') return { mode, granularity: null }
  const granularity = normalizeGranularity(input.granularity || input.elecFactorGranularity)
  if (!granularity) throw new Error('分时分区模式必须选择月度、日度或小时粒度')
  return { mode, granularity }
}

export function freezeElectricityFactorSelection(input = {}) {
  const resolved = resolveTaskElectricityFactor(input)
  if (resolved.mode === 'regular') {
    return { mode: 'regular', granularity: null, region: String(input.region || ''), sourceLibraryId: null, frozen: true }
  }
  const available = Array.isArray(input.availableGranularities) ? input.availableGranularities : []
  if (available.length && !available.includes(resolved.granularity)) {
    const label = ELECTRICITY_GRANULARITY_LABELS[resolved.granularity] || resolved.granularity
    throw new Error(`当前区域暂无${label}电碳因子数据，请重新选择粒度`)
  }
  return {
    mode: 'timespace',
    granularity: resolved.granularity,
    region: String(input.region || ''),
    sourceLibraryId: String(input.sourceLibraryId || 'ELEC-TS'),
    frozen: true
  }
}

export function ensureSameFrozenSelection(frozen = {}, requested = {}) {
  if (!frozen || frozen.frozen !== true) return true
  const mode = normalizeElectricityFactorMode(requested.mode || frozen.mode)
  if (mode !== frozen.mode) throw new Error('电力因子精度已在阶段 2 确定，请返回阶段 2 修改')
  if (frozen.mode === 'regular') return true
  const granularity = normalizeGranularity(requested.granularity || frozen.granularity)
  if (granularity !== frozen.granularity) throw new Error('电力因子粒度已在阶段 2 确定，请返回阶段 2 修改')
  return true
}

/** 识别是否为外购市电相关参数行（不使用绿电/光伏等非电网电力）。 */
export function isGridElectricityName(name) {
  const text = String(name || '')
  if (!/电/.test(text)) return false
  if (/绿电|光伏|风电|水电|核电|生物质电|余电|自发电|直购电|清洁能源/.test(text)) return false
  return true
}

/**
 * 根据冻结粒度和核算期生成详情行。
 * 本函数只生成结构，数值可由页面已有的因子服务填充。
 */
export function buildGranularityRows(granularity, startDate, endDate, totalKwh) {
  const level = normalizeGranularity(granularity)
  if (!level) return []
  const total = Number(totalKwh) || 0
  const rows = []
  if (level === 'hour') {
    const days = Math.max(1, Math.ceil((Date.parse(endDate + 'T00:00:00') - Date.parse(startDate + 'T00:00:00')) / 86400000) + 1)
    const firstDay = String(startDate || '').slice(0, 10)
    for (let h = 0; h < 24; h++) rows.push({ period: firstDay, hour: h, kwh: Math.round((total / days / 24) * 100) / 100 })
    return rows
  }
  if (level === 'day') {
    const start = new Date(startDate + 'T00:00:00')
    const end = new Date(endDate + 'T00:00:00')
    const count = Math.max(1, Math.round((end - start) / 86400000) + 1)
    for (let i = 0; i < count; i++) {
      const d = new Date(start)
      d.setDate(d.getDate() + i)
      const period = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      rows.push({ period, hour: null, kwh: Math.round((total / count) * 100) / 100 })
    }
    return rows
  }
  const start = new Date(startDate + 'T00:00:00')
  const end = new Date(endDate + 'T00:00:00')
  const months = []
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1)
  while (cursor <= end) {
    months.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`)
    cursor.setMonth(cursor.getMonth() + 1)
  }
  months.forEach(period => rows.push({ period, hour: null, kwh: Math.round((total / Math.max(1, months.length)) * 100) / 100 }))
  return rows
}
export function detailColumnsFor(granularity) {
  const level = normalizeGranularity(granularity)
  return (ELECTRICITY_DETAIL_COLUMNS[level] || ELECTRICITY_DETAIL_COLUMNS.hour).slice()
}

export function periodForRecord(granularity, period, hour) {
  const level = normalizeGranularity(granularity)
  if (level === 'hour') {
    const h = Number(hour)
    if (!Number.isInteger(h) || h < 0 || h > 23) return String(period || '')
    const start = String(h).padStart(2, '0')
    const end = h === 23 ? '24' : String(h + 1).padStart(2, '0')
    return `${period} ${start}:00-${end}:00`
  }
  return String(period || '')
}