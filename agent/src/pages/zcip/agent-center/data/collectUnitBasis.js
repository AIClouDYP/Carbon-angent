// 采集层单位统一：核算场景（组织碳 / 产品碳足迹 / 北京碳市场 / PEF / 园区）共用的「采集收尾」实现。
//
// 为什么放在 agent-center/data：
// - 单位口径只允许定义一次（collectUnitTool.unifyRow），场景层只负责「把自己的数据结构摊成一行」；
// - 阶段4（数据采集收尾）不对外展示，只写入内部口径（rawValue / baseValue / convertStatus），
//   由阶段6 的校验项与阶段7 的计算结果对外呈现；
// - 阶段6（校验补充后）同一份实现再跑一次，保证「补充数据 → 口径重算」走同一条路径。

import { unifyRow } from './collectUnitTool'
import { factorDenominatorUnit } from './units'
import { resolveFormula } from './formulaService'
import { PLACEHOLDER_UNITS, isPlaceholderUnit, toNum, baseOfTenThousand, unifyToFactorBasis, convertEfDen } from './basisRules'

// 单位判定原语统一放在 basisRules（流级场景也直接用），这里只做转发，保证老调用方路径不变
export { PLACEHOLDER_UNITS, isPlaceholderUnit, toNum, baseOfTenThousand, unifyToFactorBasis, convertEfDen }

/** 从一行里剥出「活动量 + 排放因子」两个占位对象；缺省给空对象，避免调用方到处判空 */
function pick(v) {
  return v && typeof v === 'object' ? v : {}
}

/**
 * 单行单位统一（幂等）。行的形状：
 *   { item, data: { value, unit, rawValue?, rawUnit? }, factor: { value, unit, rawValue?, rawUnit? } }
 * 取值原语（按顺序命中即止）：
 *   data.adRawValue / data.adUnit  —— 活动量的「原始值 + 原始单位」（优先）
 *   data.value / data.unit         —— 活动量当前值（录入值或上一次统一后的值）
 *   factor.efRawValue / factor.efUnit —— 排放因子的原始口径（用于按分母换算）
 *   factor.value / factor.unit     —— 排放因子当前值
 * basis：factor = 按因子分母单位收敛；base = 按量纲基准单位收敛
 * @returns {{status:'unified'|'blank'|'unit-missing'|'qualitative'|'failed', error?:string, ratio?:number, scaleFactor?:boolean}}
 */
export function unifyBasisLine(line, opt) {
  const o = opt || {}
  const basis = o.basis === 'base' ? 'base' : 'factor'
  const data = pick(line.data)
  const factor = pick(line.factor)
  // 「值被重新录入」判定（写回前做，统一写回后 data.unit 会变成计算单位）：
  // baseUnit 存在但显示单位已不是计算单位 → value 是新录入的数，按新口径重新登记原始值。
  // （orgUnitBasis 在行构造前已把「单位变化」行登记成原始值，所以这里显式给值时要求 adRawValue 缺失才判重录）
  const reentered = o.reentered === true || (o.reentered !== false && data.baseUnit && data.unit && data.unit !== data.baseUnit && data.value !== undefined && data.value !== '')
  const raw = reentered ? data.value : (data.adRawValue !== undefined && data.adRawValue !== '' ? data.adRawValue : data.value)
  if (raw !== null && raw !== undefined && String(raw).trim() !== '' && (reentered || data.rawUnit === undefined || data.rawUnit === '')) {
    data.rawUnit = data.unit || ''
  }
  // 未填报：登记为空白，不参与统计也不报错（行数照记，保持「行数 = 有效 + 空白」）
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    data.rawValue = raw === undefined ? '' : raw
    data.rawUnit = data.rawUnit !== undefined ? data.rawUnit : (data.unit || '')
    data.convertStatus = 'blank'
    return { status: 'blank' }
  }
  const rawUnitText = (data.rawUnit !== undefined && data.rawUnit !== null && data.rawUnit !== '') ? data.rawUnit : data.unit
  // 单位是占位符「—」：无法判断量纲，按「不换算」处理，交给校验项去提示补充单位
  if (isPlaceholderUnit(rawUnitText)) {
    data.rawValue = raw
    data.rawUnit = rawUnitText === undefined ? '' : rawUnitText
    data.convertStatus = 'unit-missing'
    data.baseValue = null
    data.baseUnit = ''
    return { status: 'unit-missing' }
  }
  // 定性填报（符合/不符合等文本，且没有因子可乘）：不换算
  if (isNaN(toNum(raw)) && !(factor.value !== undefined && factor.value !== '' && factor.value !== null)) {
    data.rawValue = raw
    data.rawUnit = rawUnitText
    data.convertStatus = 'qualitative'
    return { status: 'qualitative' }
  }
  const row = {
    item: line.item || data.label || '',
    data: { value: raw, unit: rawUnitText, rawValue: data.rawValue, rawUnit: rawUnitText },
    factor: factor.value !== undefined && factor.value !== '' && factor.value !== null
      ? { value: factor.value, unit: factor.unit, rawValue: factor.efRawValue, rawUnit: factor.efUnit, type: 'emission' }
      : null
  }
  unifyRow(row, { basis })
  const d = row.data || {}
  if (d.rawValue !== undefined && d.rawValue !== '') {
    data.rawValue = d.rawValue
    data.rawUnit = d.rawUnit
  }
  if (d.convertError) {
    data.convertStatus = 'failed'
    data.convertError = d.convertError
    return { status: 'failed', error: d.convertError }
  }
  if (d.baseValue !== undefined && d.baseValue !== null && d.baseUnit) {
    data.baseValue = d.baseValue
    data.baseUnit = d.baseUnit
    data.value = d.baseValue
    data.unit = d.baseUnit
    data.convertRatio = d.convertRatio === undefined ? 1 : d.convertRatio
    data.convertBasis = basis === 'base' ? '量纲基准' : '因子口径'
    data.convertStatus = 'unified'
    delete data.convertError
    return { status: 'unified', ratio: data.convertRatio, scaleFactor: !!d.scaleFactor }
  }
  return { status: data.convertStatus || 'unified' }
}

/** 把 unifyBasisLine 的结果计入统计（各场景统一口径，避免各写一份计数规则） */
export function tallyBasis(stat, res, where) {
  stat.rows++
  if (!res) return
  if (res.status === 'blank') { stat.blank++; return }
  if (res.status === 'failed') {
    stat.failed++
    stat.issues.push({ stage: where.stage, process: where.process, unit: where.unit, error: res.error })
    return
  }
  if (res.status === 'unified') {
    if (res.ratio === 1 && !res.scaleFactor) stat.skipped++
    else stat.converted++
    return
  }
  stat.skipped++
}

/** 新建一份统计对象：行数 = 有效行 + 空白行 */
export function newBasisStat(phase) {
  return { phase: phase || 4, rows: 0, converted: 0, failed: 0, skipped: 0, blank: 0, issues: [] }
}

/**
 * 「活动量 × 因子」口径解析：优先用统一后的 baseValue + baseUnit；因子分母与活动量单位不同时按倍数折算。
 * @returns {{value:number, unit:string, rawValue:any, rawUnit:string, ratio:number, fromBase:boolean, error:string,
 *            efValue:number, efRaw:any, efUnit:string, efRawUnit:string}}
 */
export function basisRowParams(unit) {
  const params = (unit && unit.params) || []
  const ad = params.find(p => p.key === 'AD') || {}
  const ef = params.find(p => p.key === 'EF') || {}
  const out = {
    value: NaN, unit: '', rawValue: ad.rawValue !== undefined ? ad.rawValue : ad.value,
    rawUnit: ad.rawUnit !== undefined ? ad.rawUnit : ad.unit, ratio: 1, fromBase: false, error: ''
  }
  const hasBase = ad.baseValue !== undefined && ad.baseValue !== null && ad.baseValue !== '' && !isNaN(toNum(ad.baseValue))
  const v = hasBase ? toNum(ad.baseValue) : toNum(ad.value)
  if (isNaN(v)) { out.error = '活动数据无效'; return out }
  out.value = v
  out.fromBase = hasBase
  out.unit = hasBase ? (ad.baseUnit || ad.unit || '') : (ad.unit || '')
  out.efValue = toNum(ef.value)
  out.efRaw = ef.rawValue !== undefined ? ef.rawValue : ef.value
  out.efUnit = ef.unit || ''
  out.efRawUnit = ef.rawUnit || ef.unit || ''
  return out
}

/**
 * 排放量计算：活动量（统一后口径）× 排放因子，乘出后以 tCO₂e 计。
 * 只做「一乘一」的通用口径；需要多因子相加（如 CH₄/N₂O + CO₂）的场景自行在调用方组合。
 * @returns {{ok:boolean, value?:number, ad?:number, adUnit?:string, ef?:number, efUnit?:string, efNote?:string, scale?:number, error?:string}}
 */
export function calcBasisEmission(unit, scaleFactor) {
  const p = basisRowParams(unit)
  const adText = (p.rawValue !== undefined && p.rawValue !== '' ? p.rawValue : p.value)
  if (adText === undefined || adText === null || String(adText).trim() === '') return { ok: false, empty: true, error: '' }
  const efText = (p.efRaw !== undefined && p.efRaw !== null && p.efRaw !== '') ? p.efRaw : p.efValue
  if (efText === undefined || efText === null || String(efText).trim() === '') return { ok: false, empty: true, error: '' }
  if (p.error) return { ok: false, error: p.error }
  if (isNaN(p.efValue)) return { ok: false, error: '排放因子缺失' }
  let f = p.efValue
  let fUnit = p.efUnit
  let fNote = ''
  const den = factorDenominatorUnit(p.efUnit)
  if (den && p.unit && den !== p.unit) {
    const conv = convertEfDen(p.efValue, p.efUnit, p.unit)
    if (!conv.ok) return { ok: false, error: conv.error }
    f = conv.value; fUnit = conv.unit; fNote = conv.note
  }
  const v = p.value * f * (scaleFactor || 1)
  if (isNaN(v)) return { ok: false, error: '活动数据无效' }
  return { ok: true, value: v, ad: p.value, adUnit: p.unit, rawAd: p.rawValue, rawAdUnit: p.rawUnit, ef: f, efUnit: fUnit, efRaw: p.efValue, efRawUnit: p.efUnit, efNote: fNote }
}

/** 公式文本：优先公式库（kind='emission'），其次模型自带公式，最后给通用写法 */
export function basisFormula(procName, opt) {
  const o = opt || {}
  const hit = resolveFormula({ name: procName, scenario: o.scenario || '', standardCode: o.standardCode || '', kind: 'emission' })
  return {
    formula: (hit && hit.formula) || o.fallback || '活动数据 × 排放因子',
    source: (hit && hit.source) || 'fallback',
    clause: (hit && hit.clause) || ''
  }
}

/**
 * 把模型里的排放量结果落到「能被既有页面读走」的字段上。
 * 各场景的阶段7 树形表读法不一样：多数读 proc.emission / unit.emission（可能是对象或数字），
 * 这里统一写 number 并保留明细对象在 <field>Detail，读取时 parseFloat 两种情况都能拿到数。
 */
export function applyEmission(unit, proc, field, res, opt) {
  const o = opt || {}
  const f = field || 'emission'
  unit[f] = res.value
  unit[f + 'Detail'] = {
    value: res.value, unit: 'tCO₂e',
    ad: res.ad, adUnit: res.adUnit, rawAd: res.rawAd, rawAdUnit: res.rawAdUnit,
    ef: res.ef, efUnit: res.efUnit, efRaw: res.efRaw, efRawUnit: res.efRawUnit, efNote: res.efNote || '',
    formula: res.formula || '', formulaSource: res.formulaSource || 'fallback', clause: res.clause || ''
  }
  unit[f + 'At'] = '阶段' + (o.phase || 6)
  if (proc) {
    proc[f] = Math.round(((parseFloat(proc[f + '_sum']) || 0) + res.value) * 1e6) / 1e6
    proc[f + '_sum'] = proc[f]
  }
  return res.value
}

/** 清空某个排放量字段的累计（重算前调用，避免同一排放源反复累加） */
export function resetEmission(proc, field) {
  const f = field || 'emission'
  proc[f] = 0
  proc[f + '_sum'] = 0
}

/** 读取页面既有读法：数字 / {value} / '123 t' 都能转成数 */
export function readEmission(v) {
  if (v === undefined || v === null || v === '') return 0
  if (typeof v === 'number') return v
  if (typeof v === 'object') return readEmission(v.value)
  const n = parseFloat(String(v).replace(/[,，\s]/g, ''))
  return isNaN(n) ? 0 : n
}
