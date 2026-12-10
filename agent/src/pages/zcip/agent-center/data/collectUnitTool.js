/**
 * 采集项单位统一工具（全场景唯一来源）
 *
 * 定位：采集层收尾工具。用户在采集表里填的是「原始单位」（万kWh、吨、万m³…），
 * 核算公式要的是「计算单位」（MWh、t、m³…）。本工具在采集数据录入后统一触发一次，
 * 把每行统一到计算单位，并把结果写回该行：
 *
 *   row.data.rawValue / rawUnit        原始填报，保留不动（可追溯）
 *   row.data.baseValue / baseUnit      统一后的计算值（核算阶段只读这两个）
 *   row.data.unitDim / convertRatio    量纲与换算比（审计用）
 *   row.data.convertError              量纲不符时的原因，此时 baseValue 为 null
 *
 * 计算单位怎么定：不硬编码，由「该行因子单位的分母」决定（tCO₂/MWh → MWh，
 * kgce/kWh → kWh），没有因子时落到量纲基准单位（万kWh → kWh）。
 * 同一句话里的每一项都用同一套规则，所以不需要为每个指标单独配置单位。
 *
 * 用法：
 *   const r = unifyRow(row)                         // 单行
 *   const s = unifyCollectModel(collectModel)       // 整份采集模型，就地写回
 *   s.count / s.converted / s.errors                // 统计与量纲不符清单
 */
import { normalizeRow, findUnitDef, parseCompound, factorDenominatorUnit, normalizeUnitText, convertFactorToBase } from './units'

function isBlankRaw(v) {
  return v === undefined || v === null || v === ''
}

function isDash(v) {
  return v === '—' || v === '-' || v === '－' || v === '–'
}

function toNum(v) {
  if (v === undefined || v === null || v === '') return NaN
  return Number(String(v).replace(/[,，\s]/g, ''))
}

/** 该行是否已脱离原始填报值（被换成了计算单位的值）；单位统一以 rawValue 为准，value 保持原样 */
export function isReplaced(row) {
  return !!(row && row.data && row.data.replaced === true)
}

/** 该行是否已统一过（有无原始值字段） */
export function isUnified(row) {
  return !!(row && row.data && Object.prototype.hasOwnProperty.call(row.data, 'rawValue'))
}

/** 原始填报值（页面输入框绑定的就是这个） */
export function rowRawValue(row) {
  if (!row || !row.data) return ''
  const v = row.data.rawValue
  return typeof v === 'string' ? v : (v == null ? '' : String(v))
}

/** 统一后可用于计算的行 */
export function isRowComputable(row) {
  return isUnified(row) && row.data.baseValue !== null && row.data.baseValue !== undefined && !isNaN(Number(row.data.baseValue))
}

/**
 * 统一单行
 * @param {Object} row 采集行 { item, data:{value,unit,source}, factor:{value,unit}|null }
 * @param {Object} [opts] { targetUnit, blankAsZero }
 *   blankAsZero=true 时「—」占位按 0 计（演示数据用），默认跳过
 * @returns {{ok:boolean, baseValue, baseUnit, dim, ratio, error, scaleFactor?}}
 */
export function unifyRow(row, opts) {
  if (!row || !row.data) return { ok: false, baseValue: null, baseUnit: '', dim: '', ratio: 1, error: '采集行缺少 data' }
  const d = row.data
  const o = opts || {}

  // 原始值只在第一次统一时登记，之后 row.data.value 可以继续被页面/用户改写，但不影响审计口径
  if (isBlankRaw(d.rawValue) && !isBlankRaw(d.value) && !isReplaced(row)) {
    d.rawValue = d.value
    d.rawUnit = d.unit || ''
  }

  const factor = row.factor && typeof row.factor === 'object' ? row.factor : null

  // 1) 原始值缺失或占位符「—」：默认只登记原始值，不算错也不算值
  if (isDash(d.rawValue)) {
    if (!o.blankAsZero) {
      d.baseValue = null
      d.baseUnit = ''
      d.unitDim = ''
      d.convertRatio = 1
      d.convertError = ''
      d.convertSkipped = 'blank'
      return { ok: true, baseValue: null, baseUnit: '', dim: '', ratio: 1, error: '' }
    }
    d.rawValue = '0'
  }
  if (isBlankRaw(d.rawValue)) {
    d.baseValue = null
    d.baseUnit = ''
    d.unitDim = ''
    d.convertRatio = 1
    d.convertError = ''
    return { ok: true, baseValue: null, baseUnit: '', dim: '', ratio: 1, error: '' }
  }

  // 2) 定性填报（披露为「符合/不符合」等文本且无因子）：不换算，原值保留在 rawValue
  const rawNum = toNum(d.rawValue)
  if (isNaN(rawNum) && !factor) {
    d.baseValue = null
    d.baseUnit = ''
    d.unitDim = ''
    d.convertRatio = 1
    d.convertError = ''
    d.convertQualitative = true
    return { ok: true, baseValue: null, baseUnit: '', dim: '', ratio: 1, error: '' }
  }

  // 3) 换算
  let res = normalizeRow(d.rawValue, d.rawUnit, {
    targetUnit: o.targetUnit || '',
    factorUnit: factor ? factor.unit : '',
    factorValue: factor ? factor.value : undefined
  })

  d.baseValue = res.ok ? res.baseValue : null
  d.baseUnit = res.baseUnit || ''
  d.unitDim = res.dim === 'coal' ? 'energy' : (res.dim || '')
  d.convertRatio = res.ratio
  d.convertError = res.ok ? '' : res.error
  d.convertSkipped = res.ratio === 1 && res.ok && !res.scaleFactor ? 'same-unit' : ''
  // 因子值随行落库：核算阶段只读 factorValue，不再回头解析 factor 对象
  if (factor && factor.value !== undefined && factor.value !== null) d.factorValue = factor.value
  if (factor && factor.unit) d.factorUnit = factor.unit

  // 折标行（因子分子是 kgce/tce）：baseUnit 是因子分母，baseValue 保持原值；
  // 整份模型统一时由 convergeDim 按同族多数口径决定是否平移，保证一个分组里只出现一种电量单位
  if (res.scaleFactor) {
    d.scaleFactor = true
    d.scaleDen = res.scaleDen || null
    d.factorValue = (factor && factor.value) || res.factorValue || ''
    d.factorUnit = (factor && factor.unit) || res.factorUnit || ''
  } else {
    d.scaleFactor = false
    d.scaleDen = null
  }

  // 4) 整份模型统一时，行里可能已带着「本族收敛后的计算单位」（如电量统一 kWh）。
  //    此时以它为准重算，行级统一切换单位也不会破坏收敛结果（幂等）。
  const refUnit = o.unitRef ? o.unitRef[String(d.unitDim || '').replace('coal', 'energy')] : ''
  if (!o.targetUnit && refUnit && refUnit !== res.baseUnit && findUnitDef(refUnit)) {
    const again = normalizeRow(d.rawValue, d.rawUnit, {
      targetUnit: refUnit,
      factorUnit: factor ? factor.unit : '',
      factorValue: factor ? factor.value : undefined
    })
    if (again.ok && !again.scaleFactor) {
      res = again
      d.baseValue = res.baseValue
      d.baseUnit = res.baseUnit
      d.convertRatio = res.ratio
      d.unitFromFactor = basisFromFactor(factor, d.baseUnit)
    }
  }

  // 因子对象同步写回（核算/校验口径读 factor.baseValue）：
  // 万kWh × tCO₂/MWh 这类原始口径不一致的组合必须先换算，否则排放量会少算 10000 倍
  if (factor && d.factorValue !== undefined && d.factorValue !== null && d.factorValue !== '' && !d.scaleFactor) {
    if (factor.rawValue === undefined) factor.rawValue = factor.value
    if (factor.rawUnit === undefined) factor.rawUnit = factor.unit || ''
    let fv = toNum(d.factorValue)
    let fu = d.factorUnit || ''
    if (res.ok && fu && d.baseUnit) {
      const fr = convertFactorToBase({ value: fv, unit: fu }, d.baseUnit)
      if (fr !== null && fr !== undefined && !isNaN(fr)) {
        const den = factorDenominatorUnit(fu)
        const target = findUnitDef(d.baseUnit)
        // 只有换算确实改变了分母量级才改写写法，避免「tCO₂/t」被误替换成「tCO₂/kg」
        const denDef = den ? findUnitDef(den) : null
        if (den && target && denDef && denDef.symbol !== target.symbol && fr !== fv) fu = fu.replace(den, target.symbol)
        fv = fr
      }
    }
    factor.baseValue = fv
    factor.baseUnit = fu
  }

  return { ok: res.ok, baseValue: d.baseValue, baseUnit: d.baseUnit, dim: d.unitDim, ratio: res.ratio, error: res.error, scaleFactor: !!res.scaleFactor, unitFromFactor: basisFromFactor(factor, d.baseUnit) }
}

/** 该行的计算单位是否由因子分母决定（tCO₂/MWh → MWh、kgce/kWh → kWh）：这类行即使没发生换算也锁定在一个单位上 */
function basisFromFactor(factor, baseUnit) {
  if (!factor || !factor.unit || !baseUnit) return false
  const den = factorDenominatorUnit(factor.unit)
  if (!den) return false
  const a = findUnitDef(den)
  const b = findUnitDef(baseUnit)
  return !!(a && b && normDim(a) === normDim(b) && Math.abs(a.toBase - b.toBase) < 1e-12)
}

/**
 * 统一整份采集模型（就地写回 phaseDetails[i].collectModel）
 * 兼容两种形态：
 *   A. 指标分组 [{ indicator, subs:[{ symbol, unit?, rows:[…] }] }]
 *   B. 单层行 [{ item, data, factor }]
 * 统一完成后按量纲族收敛，保证同一分组里同类量只有一个计算单位。
 */
export function unifyCollectModel(collectModel, opts) {
  const stat = { count: 0, converted: 0, skipped: 0, qualitative: 0, errors: [] }
  if (!Array.isArray(collectModel)) return stat

  const handle = (row, indicator, sub, declaredUnit) => {
    if (!row || !row.data) return
    const isDashRaw = isDash(row.data.rawValue) || (!isUnified(row) && isDash(row.data.value))
    const v = isUnified(row) ? row.data.rawValue : row.data.value
    const empty = isBlankRaw(v) && !isDashRaw
    if (declaredUnit && isBlankRaw(row.data.rawUnit) && isBlankRaw(row.data.unit) && !empty && !isDashRaw) row.data.unit = declaredUnit
    const res = unifyRow(row, opts)
    markRowBasis(row)
    if (isDashRaw && !(opts && opts.blankAsZero)) { stat.skipped++; return }
    if (empty) return
    stat.count++
    if (res.ok) { stat.converted++; if (row.data.convertQualitative) stat.qualitative++ }
    else stat.errors.push({ indicator, sub, item: row.item || '', error: res.error })
  }

  collectModel.forEach(m => {
    if (Array.isArray(m.subs)) m.subs.forEach(s => ((s && s.rows) || []).forEach(r => handle(r, m.indicator, s.symbol, s.unit)))
    else if (Array.isArray(m.rows)) m.rows.forEach(r => handle(r, m.indicator, m.symbol, m.unit))
    else handle(m, m.indicator, '', '')
  })

  // 同一模型内同量纲族收敛到一种计算单位：只处理活跃行，统一用每个量纲的基准单位
  convergeAll(collectModel)
  // 收敛会改写 baseUnit：再跑一遍行级统一，让因子随新的计算单位对齐（幂等，第二次不再变化）
  const unitRef = {}
  Object.keys(collectUnitCensus(collectModel)).forEach(dim => { if (DIM_BASE_SYMBOL[dim]) unitRef[dim] = DIM_BASE_SYMBOL[dim] })
  collectModel.forEach(m => {
    if (Array.isArray(m.subs)) m.subs.forEach(s => ((s && s.rows) || []).forEach(r => { if (r && r.data) unifyRow(r, Object.assign({}, opts, { unitRef })) }))
    else if (Array.isArray(m.rows)) m.rows.forEach(r => { if (r && r.data) unifyRow(r, Object.assign({}, opts, { unitRef })) })
    else if (m && m.data) unifyRow(m, Object.assign({}, opts, { unitRef }))
  })
  return stat
}

/**
 * 整份模型的计算单位收敛（幂等，可重复调用）
 * 规则：同一量纲族里所有活跃行（由因子分母定单位、或发生过真换算的行）统一到「量纲基准单位」，
 * 例如电量一律 kWh、质量一律 kg、体积一律 m³——这样 E₁ 与 C购入电、Q 与功率分项之间可以直接加总，
 * 折标行（kgce/kWh）也随之对齐。原始填报值保留在 rawValue，不需要用户改表。
 */
export function convergeAll(collectModel) {
  const census = collectUnitCensus(collectModel)
  Object.keys(census).forEach(dim => {
    convergeDim(collectModel, dim)
  })
}

/** 量纲归并：折标量（kgce/tce）与电量同属能量口径 */
function normDim(def) {
  return def && def.dim === 'coal' ? 'energy' : (def && def.dim) || ''
}

/** 目标单位是否与来源单位同级（决定是否需要真正的换算） */
function needsConvert(rawUnit, baseUnit, ratio, scaleFactor) {
  if (scaleFactor) return false
  const a = findUnitDef(rawUnit)
  const b = findUnitDef(baseUnit)
  // 原始单位与计算单位不同（万kWh → kWh、220 kV 不参与）即算「被换算过的活跃行」；
  // 只有同写法（kWh → kWh）才不算——用比值容差会让万kWh 与 kWh 都被误判成「没换算」
  if (a && b) return !(normDim(a) === normDim(b) && a.toBase === b.toBase)
  return ratio !== 1
}

/** 行是否属于「活跃行」：由因子分母决定单位，或原始单位与计算单位写法不同 */
function isActiveRow(row) {
  if (!row || !row.data || row.data.scaleFactor) return false
  if (unitFromFactor(row)) return true
  return needsConvert(row.data.rawUnit, row.data.baseUnit, row.data.convertRatio, false)
}

/** 单行统一后记录「计算单位是否由因子分母决定」，供整份收敛使用 */
export function markRowBasis(row) {
  if (!row || !row.data) return
  row.data.unitFromFactor = basisFromFactor(row.factor && typeof row.factor === 'object' ? row.factor : null, row.data.baseUnit)
}

/** 该行的计算单位是否直接由「因子分母」决定（tCO₂/MWh → MWh、kgce/kWh → kWh） */
function unitFromFactor(row) {
  if (row && row.data && row.data.unitFromFactor !== undefined) return !!row.data.unitFromFactor
  return basisFromFactor(row && (row.factor && typeof row.factor === 'object' ? row.factor : null), row && row.data && row.data.baseUnit)
}

/** 统计非折标行的计算单位分布：{ 量纲: { 基准: { symbol, toBase, count } } } */
export function collectUnitCensus(collectModel) {
  const out = {}
  eachRow(collectModel, r => {
    if (!r || !r.data || isBlankRaw(r.data.baseValue) || r.data.scaleFactor) return
    // 由因子分母决定单位的行（tCO₂/MWh → MWh）是核算口径，必须参与收敛；其余行只有发生换算才算
    if (!unitFromFactor(r) && !needsConvert(r.data.rawUnit, r.data.baseUnit, r.data.convertRatio, false)) return
    const def = findUnitDef(r.data.baseUnit)
    if (!def) return
    const dim = normDim(def)
    if (!out[dim]) out[dim] = {}
    const k = def.base
    if (!out[dim][k]) out[dim][k] = { symbol: def.symbol, toBase: def.toBase, count: 0 }
    out[dim][k].count++
  })
  return out
}

/** 量纲基准单位（电 kWh、质量 kg、体积 m³……）：收敛目标 */
const DIM_BASE_SYMBOL = { energy: 'kWh', mass: 'kg', volume: 'm³', heat: 'GJ', area: 'm²', tkm: 't·km', pkm: 'p·km', cny: '元', time: 'h' }

/** 把指定的行集合整体换算到同一单位（含折标行，折标行按分母平移）
 * @param {Array} rows 已挑选好的活跃行（由 convergeDim 统一判定）
 */
export function convertRows(rows, toUnit) {
  const target = findUnitDef(toUnit)
  if (!target) return
  rows.forEach(r => {
    if (!r || !r.data || isBlankRaw(r.data.baseValue)) return
    // 行当前表示所用的单位：折标行看 scaleDen，其余看 baseUnit
    const currentUnit = r.data.scaleFactor
      ? ((r.data.scaleDen && r.data.scaleDen.base) || '')
      : (r.data.baseUnit || '')
    if (currentUnit === target.symbol) return
    const def = findUnitDef(currentUnit)
    if (!def) return
    if (def.symbol === target.symbol) return
    const ratio = def.toBase / target.toBase
    if (!ratio || !isFinite(ratio) || ratio === 1) return
    // 折标行：数值来自原始填报量（万kWh 就是 8000），原始口径由 scaleDen 记录
    if (r.data.scaleFactor) {
      r.data.scaleDen = { base: target.symbol, toBase: target.toBase }
      r.data.convergeRatio = ratio
      return
    }
    r.data.baseValue = Number(r.data.baseValue) * ratio
    r.data.baseUnit = target.symbol
    // 收敛倍率只记录一次（baseFactor 表示「收敛前后单位之比」），重复收敛不再累乘
    r.data.convergeRatio = ratio
    // 行的计算单位与因子分母不一致时，因子必须同步换算（tCO₂/MWh → tCO₂/kWh，×1000），否则排放量少算 1000 倍
    const fu = r.data.factorUnit
    const den = fu ? factorDenominatorUnit(fu) : null
    if (den && r.data.factorValue !== undefined && r.data.factorValue !== null && r.data.factorValue !== '') {
      const converted = convertFactorToBase({ value: r.data.factorValue, unit: fu }, target.symbol)
      if (converted !== null && converted !== undefined && !isNaN(converted)) {
        r.data.factorValue = converted
        r.data.factorUnit = fu.replace(den, target.symbol)
        r.data.factorBaseUnit = target.symbol
      }
    }
    r.data.unitFromFactor = basisFromFactor(r.factor && typeof r.factor === 'object' ? r.factor : null, r.data.baseUnit)
  })
}

/** 挑出某一量纲族里要收敛的行：折标行总是跟随，非折标行只看活跃行 */
function pickRows(collectModel, dim) {
  const rows = []
  eachRow(collectModel, r => {
    if (!r || !r.data || isBlankRaw(r.data.baseValue)) return
    if (!r.data.scaleFactor && !isActiveRow(r)) return
    const def = findUnitDef(r.data.scaleFactor ? (r.data.scaleDen && r.data.scaleDen.base) : r.data.baseUnit)
    if (!def || normDim(def) !== dim) return
    rows.push(r)
  })
  return rows
}

/** 计算单位收敛：同一量纲族的所有活跃行统一到该量纲的基准单位 */
function convergeDim(collectModel, dim) {
  const rows = pickRows(collectModel, dim)
  const symbol = DIM_BASE_SYMBOL[dim]
  if (!rows.length || !symbol) return
  convertRows(rows, symbol)
}

/** 对外：把整份模型里某一量纲族的计算单位统一到指定单位（供页面/测试显式调用） */
export function convertScaleFamily(collectModel, dim, toUnit) {
  convertRows(pickRows(collectModel, dim), toUnit)
}

function eachRow(collectModel, fn) {
  if (!Array.isArray(collectModel)) return
  collectModel.forEach(m => {
    if (!m) return
    if (Array.isArray(m.subs)) m.subs.forEach(s => ((s && s.rows) || []).forEach(fn))
    else if (Array.isArray(m.rows)) m.rows.forEach(fn)
    else if (m.data) fn(m)
  })
}

/** 取某行的计算值（优先 baseValue，未统一时回退原始值，保证老数据可读） */
export function rowBaseValue(row) {
  if (!row || !row.data) return null
  if (!isBlankRaw(row.data.baseValue)) return Number(row.data.baseValue)
  const n = toNum(row.data.rawValue != null ? row.data.rawValue : row.data.value)
  return isNaN(n) ? null : n
}

/** 取某行的计算单位 */
export function rowBaseUnit(row) {
  if (!row || !row.data) return ''
  if (row.data.baseUnit) return row.data.baseUnit
  return row.data.rawUnit || row.data.unit || ''
}

export { findUnitDef, parseCompound, factorDenominatorUnit }

export default { unifyRow, unifyCollectModel, isUnified, isRowComputable, rowBaseValue, rowBaseUnit, collectUnitCensus, convertScaleFamily }




