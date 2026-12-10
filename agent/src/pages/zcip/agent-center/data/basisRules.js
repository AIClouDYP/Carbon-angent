// 采集口径工具：判断「活动量 × 因子」能否直接相乘，并把活动量折算到因子分母口径。
//
// 规则（五个核算场景共用）：
//   1. 两边都有单位且量纲一致 → 直接相乘；
//   2. 两边量纲不同、但属于同一量纲族（如里程流转成 km 后配 tCO₂/km 因子、燃料按万m³ 直接配 tCO₂/万m³ 因子）→ 活动量按基准单位折算后相乘；
//   3. 因子分母单位与活动量单位相同 → 直接相乘（万km × tCO₂/km、t × tCO₂/t 都属此列）；
//   4. 活动量单位是「万」类计量（万Nm³、万吨、万km）且因子分母是其同名字段折算单位 → 直接相乘。
// 这一层只负责「能不能乘、乘出来是什么口径」，不负责读写页面字段。

import { convertTo, factorDenominatorUnit } from './units'

export const PLACEHOLDER_UNITS = ['', '—', '-', '——', '无', '/', 'N/A']

export function isPlaceholderUnit(u) {
  return PLACEHOLDER_UNITS.indexOf(String(u === undefined || u === null ? '' : u).trim()) > -1
}

export function toNum(v) {
  if (v === null || v === undefined || v === '') return NaN
  if (typeof v === 'number') return v
  const n = parseFloat(String(v).replace(/[,，\s]/g, ''))
  return isNaN(n) ? NaN : n
}

const TEN_K = /^万/

/** 「万」类计量单位（万km / 万Nm3 / 万吨）→ 基准单位名（km / Nm3 / t）；不是万类返回 '' */
export function baseOfTenThousand(unit) {
  const s = String(unit || '').trim()
  if (!TEN_K.test(s)) return ''
  const rest = s.slice(1).trim()
  // 只认「万 + 合法的基准单位」（万MWh 已在 units 表内登记，这里不再拆）
  const chk = convertTo(1, rest, rest)
  return rest && chk.ok ? rest : ''
}

/**
 * 活动量统一到因子分母口径。
 * @returns {{ok:true, value:number, unit:string, ratio:number, direct:boolean, note:string} |
 *           {ok:false, error:string}}
 */
export function unifyToFactorBasis(adValue, adUnit, efValue, efUnit) {
  const v = toNum(adValue)
  const ef = toNum(efValue)
  if (isNaN(v)) return { ok: false, error: '活动数据无效' }
  if (isNaN(ef)) return { ok: false, error: '排放因子缺失' }
  const a = String(adUnit || '').trim()
  const e = String(efUnit || '').trim()
  const den = factorDenominatorUnit(e)
  // 单位留空：按「不加处理直接乘」处理（采集表允许只填数不填单位）
  if (!a || !e || !den) return { ok: true, value: v, unit: a, ratio: 1, direct: true, note: '' }
  if (a === den) return { ok: true, value: v, unit: a, ratio: 1, direct: true, note: '' }
  let r = convertTo(v, a, den)
  // 活动量用「万」计量（万km、万Nm³…）而因子分母写的是基准单位（km、Nm³）：
  // 活动量按「万」计、不再拆分，原值直接与因子相乘（1200 万km × 0.075 t/km = 90 t）。
  // 必须在 convertTo 之前判，否则「万km」会被再乘一万。
  const ten = baseOfTenThousand(a)
  if (ten && ten === den) {
    return { ok: true, value: v, unit: a, ratio: 1, direct: true, note: '活动量以「万' + ten + '」计量，按万' + ten + ' 直接与因子相乘' }
  }
  if (r.ok) {
    if (r.ratio === 1) return { ok: true, value: v, unit: a === den ? a : den, ratio: 1, direct: true, note: '' }
    return { ok: true, value: parseFloat(r.value.toPrecision(12)), unit: den, ratio: r.ratio, direct: false, note: '活动量由 ' + a + ' 折算到 ' + den + '（×' + r.ratio + '）' }
  }
  // 换算不通：给一句可执行的说明，交给校验项（而不是静默算出 0 或错数）
  return { ok: false, error: '活动量单位「' + a + '」无法折算到因子分母「' + den + '」' + (r.error ? '（' + r.error + '）' : '') }
}

/**
 * 因子按分母折算到活动量口径：'0.5366 tCO₂/MWh' + 活动量 'kWh' → 0.0005366 tCO₂/kWh
 */
export function convertEfDen(value, efUnit, adUnit) {
  const s = String(efUnit || '')
  const i = s.indexOf('/')
  if (i < 0) return { ok: false, error: '因子单位缺少分母：' + efUnit }
  const head = s.slice(0, i)
  const den = s.slice(i + 1).trim()
  const r = convertTo(1, den, adUnit)
  if (!r.ok) return { ok: false, error: '因子分母无法换算：' + den + ' → ' + adUnit + '（' + r.error + '）' }
  return {
    ok: true,
    value: parseFloat((value * r.ratio).toPrecision(12)),
    unit: head + '/' + adUnit,
    note: '因子按分母由 ' + den + ' 折算到 ' + adUnit + '（×' + r.ratio + '）'
  }
}
