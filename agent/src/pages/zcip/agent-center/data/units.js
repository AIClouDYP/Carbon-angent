/**
 * 共享单位换算工具（全场景唯一来源）
 *
 * 定位：采集层工具。原始数据录入后立即调用，把「原始单位」统一到「计算单位」，
 * 结果随行落库（baseValue / baseUnit），后续核算阶段只读计算值，不再各自换算。
 *
 * 原则：
 *   1. 目标单位由「公式变量表 + 因子单位」反推，不由页面硬编码；
 *   2. 量纲不符一律报错（返回 null / 抛错），绝不静默给出错值；
 *   3. 原始值原样保留，换算只产生派生字段，保证来源可追溯。
 *
 * 用法：
 *   import { toBase, convertTo, unitDim, baseUnitOf, normalizeUnitText, parseCompound } from './units'
 *   toBase('8000', '万kWh')               → { ok: true, value: 80000000, unit: 'kWh', dim: 'energy' }
 *   convertTo('8000', '万kWh', 'MWh')     → { ok: true, value: 80000, unit: 'MWh' }
 *   baseUnitOf('tCO₂/MWh')                → 'MWh'（取分母，作为活动量的目标单位）
 */

// ===== 单位登记表 =====
// [标准写法, 量纲, 折算到该量纲基准单位的系数, 基准单位]
// 异体写法（m3、Nm3、万nm3、万kwh 等）由 normalizeUnitText / findUnitDef 归一，不在此重复登记。
const UNIT_LIST = [
  // 质量（基准 kg）
  ['kg', 'mass', 1, 'kg'],
  ['g', 'mass', 0.001, 'kg'],
  ['mg', 'mass', 1e-6, 'kg'],
  ['t', 'mass', 1000, 'kg'],
  ['吨', 'mass', 1000, 'kg'],
  ['万t', 'mass', 1e7, 'kg'],
  ['万吨', 'mass', 1e7, 'kg'],
  ['kt', 'mass', 1e6, 'kg'],
  // 温室气体排放量/清除量（基准 tCO₂e）——与该指标自身单位同名，视作已换算
  ['tCO₂', 'co2', 1, 'tCO₂'],
  ['tCO₂e', 'co2', 1, 'tCO₂e'],
  ['tCO2', 'co2', 1, 'tCO₂'],
  ['tCO2e', 'co2', 1, 'tCO₂e'],
  ['kgCO₂', 'co2', 0.001, 'tCO₂'],
  ['kgCO₂e', 'co2', 0.001, 'tCO₂e'],
  ['万tCO₂', 'co2', 1e4, 'tCO₂'],
  ['万tCO₂e', 'co2', 1e4, 'tCO₂e'],
  // 体积（基准 m³）
  ['L', 'volume', 0.001, 'm³'],
  ['l', 'volume', 0.001, 'm³'],
  ['万L', 'volume', 10, 'm³'],
  ['万l', 'volume', 10, 'm³'],
  ['m³', 'volume', 1, 'm³'],
  ['Nm³', 'volume', 1, 'm³'],
  ['标m³', 'volume', 1, 'm³'],
  ['万m³', 'volume', 1e4, 'm³'],
  ['万Nm³', 'volume', 1e4, 'm³'],
  ['mL', 'volume', 0.000001, 'm³'],
  // 面积（基准 m²）
  ['mm²', 'area', 0.000001, 'm²'],
  ['cm²', 'area', 0.0001, 'm²'],
  ['m²', 'area', 1, 'm²'],
  ['万m²', 'area', 1e4, 'm²'],
  // 电量（基准 kWh）
  ['kWh', 'energy', 1, 'kWh'],
  ['Wh', 'energy', 0.001, 'kWh'],
  ['MWh', 'energy', 1000, 'kWh'],
  ['万kWh', 'energy', 1e4, 'kWh'],
  ['GWh', 'energy', 1e6, 'kWh'],
  ['亿kWh', 'energy', 1e8, 'kWh'],
  // 热值（基准 GJ）
  ['MJ', 'heat', 0.001, 'GJ'],
  ['GJ', 'heat', 1, 'GJ'],
  ['TJ', 'heat', 1000, 'GJ'],
  ['万GJ', 'heat', 1e4, 'GJ'],
  ['kcal', 'heat', 4.1868e-6, 'GJ'],
  ['万kcal', 'heat', 0.041868, 'GJ'],
  // 运输周转量
  ['t·km', 'tkm', 1, 't·km'],
  ['t*km', 'tkm', 1, 't·km'],
  ['tkm', 'tkm', 1, 't·km'],
  ['吨公里', 'tkm', 1, 't·km'],
  // 人公里
  ['人·km', 'pkm', 1, '人·km'],
  ['人km', 'pkm', 1, '人·km'],
  ['人公里', 'pkm', 1, '人·km'],
  // 计数
  ['辆', 'count', 1, '辆'],
  ['台', 'count', 1, '台'],
  ['个', 'count', 1, '个'],
  ['项', 'count', 1, '项'],
  ['人', 'count', 1, '人'],
  ['件', 'count', 1, '件'],
  ['套', 'count', 1, '套'],
  ['类', 'count', 1, '类'],
  ['种', 'count', 1, '种'],
  ['次', 'count', 1, '次'],
  ['家', 'count', 1, '家'],
  // 里程（基准 km）：组织碳 范围3 员工通勤 / 差旅常用
  ['km', 'length', 1, 'km'],
  ['千米', 'length', 1, 'km'],
  ['公里', 'length', 1, 'km'],
  ['万km', 'length', 1e4, 'km'],
  ['万公里', 'length', 1e4, 'km'],
  // 金额
  ['元', 'cny', 1, '元'],
  ['万元', 'cny', 1e4, '元'],
  ['亿元', 'cny', 1e8, '元'],
  // 标煤当量
  ['kgce', 'coal', 0.001, 'tce'],
  ['tce', 'coal', 1, 'tce'],
  ['万tce', 'coal', 1e4, 'tce'],
  // 时间
  ['h', 'time', 1, 'h'],
  ['天', 'time', 24, 'h'],
  ['年', 'time', 8760, 'h']
]

// 用 defineProperty 建索引，避免单位名 't'、'kg' 等与 Object 原型属性冲突
const UNIT_INDEX = {}
UNIT_LIST.forEach(function (row) {
  Object.defineProperty(UNIT_INDEX, row[0], {
    value: { symbol: row[0], dim: row[1], toBase: row[2], base: row[3] },
    writable: true,
    enumerable: true,
    configurable: true
  })
})

// 「CO₂」里的 ₂ 在下标区（U+2082），而平方、立方在上标区（U+00B2 / U+00B3），
// 规范化只折叠上标 ²³，下标 ₂ 原样保留，保证与 UNIT_LIST 里的 'tCO₂' 能对上。
/** 单位文本标准化：平方/立方上标统一、乘号统一、去空格 */
export function normalizeUnitText(unit) {
  return String(unit == null ? '' : unit)
    .replace(/[\u00B2\u2072]/g, '²')
    .replace(/[\u00B3\u2073]/g, '³')
    .replace(/[＊×]/g, '·')
    .replace(/\s+/g, '')
    // 纯 ASCII 写法（m3、Nm3、km3、万m3）：只对紧跟在 m/nm/km 后、且不再跟字母数字的 3 视为立方
    .replace(/(^|[^A-Za-z0-9])([mk]?m)3(?![A-Za-z0-9])/gi, (m, p, u) => p + (/^nm$/i.test(u) ? 'Nm' : u) + '³')
    .trim()
}

/** ASCII 片段大小写归一：MWH→MWh、KWH→kWh、nm→Nm 等（不折叠中文） */
function lowerAscii(text) {
  return String(text)
    .replace(/[Mm][Ww][Hh]/g, 'MWh')
    .replace(/[Kk][Ww][Hh]/g, 'kWh')
    .replace(/[Gg][Ww][Hh]/g, 'GWh')
    .replace(/^[Nn][Mm]/, 'Nm')
    .replace(/^(万)?[Mm]3$/, '$1m³')
    .replace(/^(万)?[Nn][Mm]3$/, '$1Nm³')
    .replace(/^[Ll]$/, 'L')
    .replace(/^[Mm][Ll]$/, 'mL')
    .replace(/^[Ww][Hh]$/, 'Wh')
    .replace(/^[Mm][Jj]$/, 'MJ')
    .replace(/^[Gg][Jj]$/, 'GJ')
    .replace(/^[Tt][Jj]$/, 'TJ')
    .replace(/^[Kk][Cc][Aa][Ll]$/, 'kcal')
}

/**
 * 查单位定义
 * @returns {{symbol:string, dim:string, toBase:number, base:string}|null}
 */
export function findUnitDef(unit) {
  const text = normalizeUnitText(unit)
  if (!text) return null
  const candidates = [text, lowerAscii(text), text.toLowerCase()]
  for (let i = 0; i < candidates.length; i++) {
    if (UNIT_INDEX[candidates[i]]) return UNIT_INDEX[candidates[i]]
  }
  // 「万/千/亿」中文前缀 + 已登记单位：系数 = 前缀倍数 × 该单位自身基准倍数
  // 只认中文前缀：kW / kWh / kg 这类以拉丁字母 k 开头的单位是独立单位，不能被当成「千」
  const head = text.charAt(0)
  if (head === '万' || head === '千' || head === '亿') {
    const scale = head === '万' ? 1e4 : (head === '千' ? 1e3 : 1e8)
    const rest = text.slice(1)
    const restDef = UNIT_INDEX[rest] || UNIT_INDEX[lowerAscii(rest)] || UNIT_INDEX[rest.toLowerCase()]
    if (restDef) return { symbol: text, dim: restDef.dim, toBase: restDef.toBase * scale, base: restDef.base }
  }
  // 温室气体带下标写法：tCO₂ / tCO2 / tCO2e 统一到同一登记项（含万/千前缀写法）
  // 注意：只认 co2/co2e 结尾，避免把 kW / kWh / kg 这类以 k 开头的单位误当成「千」前缀
  if (/^[万千]?(t|kg|g)co2e?$/i.test(text)) {
    const prefix = /^[万千]/.test(text) ? text.charAt(0) : ''
    const lower = text.toLowerCase().replace('co2', 'CO₂')
    const hit = UNIT_INDEX[prefix + lower.replace(/^[万千]/, '')] || UNIT_INDEX[lower.replace(/^[万千]/, '')]
    if (hit) {
      const scale = prefix === '万' ? 1e4 : (prefix === '千' ? 1e3 : 1)
      return { symbol: text, dim: hit.dim, toBase: hit.toBase * scale, base: hit.base }
    }
  }
  // 复合单位（如 tCO₂/万m³）取分母部分再查
  if (text.indexOf('/') > -1) {
    const parts = text.split('/')
    const den = findUnitDef(parts[1])
    if (den) return den
  }
  return null
}

/** 单位的量纲（无法识别返回空串） */
export function unitDim(unit) {
  const d = findUnitDef(unit)
  return d ? d.dim : ''
}

/** 单位的基准单位（无法识别返回空串） */
export function baseUnitOf(unit) {
  const d = findUnitDef(unit)
  return d ? d.base : ''
}

/**
 * 解析复合单位，如 'kgCO₂e/万m³'、'tCO₂/MWh'、'tce/万kWh'
 * @returns {{numUnit:string, denUnit:string, dim:string, toBase:number, label:string}}
 */
export function parseCompound(unit) {
  const text = normalizeUnitText(unit)
  if (!text) return { numUnit: '', denUnit: '', dim: '', toBase: 1, label: '' }
  const parts = text.split('/')
  const numUnit = parts[0].replace(/co2e?/gi, '')
  let denUnit = parts.length > 1 ? parts[1] : ''
  // 分母写法不标准（万MWh、万tCO₂/kWh 之类）：丢掉「万」前缀再认一次，
  // 认不出就退回原样，让上层按「无法识别的目标单位」报错，而不是静默换算错量纲。
  if (denUnit && !findUnitDef(denUnit) && /^[万亿千]/.test(denUnit) && findUnitDef(denUnit.slice(1))) denUnit = denUnit.slice(1)
  const denDef = findUnitDef(denUnit)
  const def = denDef || findUnitDef(numUnit)
  return {
    numUnit: numUnit,
    denUnit: denUnit,
    dim: def ? def.dim : '',
    toBase: def ? def.toBase : 1,
    label: denDef ? denUnit : numUnit
  }
}

/**
 * 因子单位的分母（活动量应换算到的计算单位）
 * 'tCO₂/MWh' → 'MWh'；'tce/万kWh' → '万kWh'；无分母时返回 ''
 */
export function factorDenominatorUnit(factorUnit) {
  const c = parseCompound(factorUnit)
  return c.denUnit
}

function toNum(v) {
  if (v === null || v === undefined) return NaN
  if (typeof v === 'number') return v
  const s = String(v).replace(/[,，\s]/g, '')
  if (!s) return NaN
  const n = parseFloat(s)
  return isNaN(n) ? NaN : n
}

/**
 * 原始值 → 该单位所在量纲的基准单位
 * 无量纲（空串、%、定性文本）视为「不换算」，原值返回，unit 为空串。
 * @returns {{ok:boolean, value:number|null, unit:string, dim:string, error:string, dimensionless:boolean}}
 */
export function toBase(value, unit) {
  const n = toNum(value)
  const text = normalizeUnitText(unit)
  if (text === '' || text === '%') {    return { ok: !isNaN(n), value: isNaN(n) ? null : n, unit: '', dim: '', error: isNaN(n) ? '数值无效：' + value : '', dimensionless: true }
  }
  const def = findUnitDef(text)
  if (isNaN(n)) return { ok: false, value: null, unit: '', dim: '', error: '数值无效：' + value, dimensionless: false }
  if (!def) return { ok: false, value: null, unit: '', dim: '', error: '无法识别的单位：' + unit, dimensionless: false }
  return { ok: true, value: n * def.toBase, unit: def.base, dim: def.dim, error: '', dimensionless: false }
}

/**
 * 单位换算：from 单位 → to 单位
 * 量纲不一致或单位无法识别时报错（不静默返回原值）。
 * @returns {{ok:boolean, value:number|null, unit:string, dim:string, ratio:number, error:string}}
 */
export function convertTo(value, fromUnit, toUnit) {
  const n = toNum(value)
  if (isNaN(n)) return { ok: false, value: null, unit: '', dim: '', ratio: 1, error: '数值无效：' + value }
  const from = findUnitDef(fromUnit)
  const to = findUnitDef(toUnit)
  if (!from) return { ok: false, value: null, unit: '', dim: '', ratio: 1, error: '无法识别的单位：' + fromUnit }
  if (!to) return { ok: false, value: null, unit: '', dim: '', ratio: 1, error: '无法识别的单位：' + toUnit }
  if (from.dim !== to.dim) {
    return { ok: false, value: null, unit: '', dim: from.dim, ratio: 1, error: '量纲不一致：' + fromUnit + '(' + from.dim + ') 与 ' + toUnit + '(' + to.dim + ')' }
  }
  const ratio = from.toBase / to.toBase
  return { ok: true, value: n * ratio, unit: normalizeUnitText(toUnit), dim: from.dim, ratio, error: '' }
}

/**
 * 采集行换算：把一行原始数据统一到「计算单位」，返回可直接落库的派生字段。
 *
 * 目标单位来源（按优先级）：
 *   1. 显式传入的 targetUnit（来自公式变量表 / 指标配置）
 *   2. 因子单位的分母（如 'tCO₂/MWh' → 'MWh'）
 *   3. 都没有时，取原始单位所在量纲的基准单位
 *
 * @param {string|number} rawValue 原始填报值
 * @param {string} rawUnit 原始单位
 * @param {Object} [opts]
 * @param {string} [opts.targetUnit] 计算单位
 * @param {string} [opts.factorUnit] 因子单位（用于反推计算单位）
 * @param {number} [opts.factorValue] 因子值（需要时一并折算）
 * @returns {{ok:boolean, baseValue:number|null, baseUnit:string, rawValue:string|number, rawUnit:string,
 *            dim:string, ratio:number, factorValue:number|null, factorUnit:string, error:string}}
 */
export function normalizeRow(rawValue, rawUnit, opts) {
  const o = opts || {}
  const raw = rawValue
  const res = {
    ok: false, baseValue: null, baseUnit: '', rawValue: raw, rawUnit: rawUnit || '',
    dim: '', ratio: 1, factorValue: null, factorUnit: o.factorUnit || '', error: ''
  }
  // 无量纲（空单位 / %）不换算，原值即计算值
  const rawText = normalizeUnitText(rawUnit)
  if (rawText === '' || rawText === '%') {
    const n = toNum(raw)
    res.dim = ''
    if (isNaN(n)) { res.error = '数值无效：' + raw; return res }
    res.ok = true
    res.baseValue = n
    res.baseUnit = rawText
    return res
  }
  const from = findUnitDef(rawUnit)
  if (!from) { res.error = '无法识别的单位：' + rawUnit; return res }

  // 折标系数：如 kgce/kWh → 活动量的计算单位取分母（kWh），数值按原值直接相乘。
  // 用「原始单位 + 分母」派生的复合单位折算（万kWh → 10⁴ kWh），不另找中转单位。
  const fuText = normalizeUnitText(o.factorUnit)
  const fuDen = fuText ? factorDenominatorUnit(fuText) : null
  if (fuText && fuDen) {
    const lower = fuText.replace(/[²³]/g, m => (m === '²' ? '2' : '3')).toLowerCase()
    const head = lower.split('/')[0]
    const isScale = /^([万千]?(kgce|tce))$/.test(head)
    const denDef = findUnitDef(fuDen)
    // 折标系数只对能耗量有意义：活动量必须是能源或热量量纲（燃煤 吨、天然气 万m³ 的原始单位
    // 与分母 kg/kWh 不是同一量纲，要正常走下面「原始单位 → 分母」的换算，不能按 1:1 当折标处理）
    const isEnergyAct = from.dim === 'energy' || from.dim === 'heat'
    if (isScale && denDef && isEnergyAct) {
      const n = toNum(raw)
      if (isNaN(n)) { res.error = '数值无效：' + raw; return res }
      res.ok = true
      res.dim = from.dim
      res.ratio = 1
      res.baseValue = n
      res.baseUnit = denDef.symbol
      res.scaleFactor = true
      res.scaleDen = { toBase: denDef.toBase, base: denDef.base }
      res.factorValue = toNum(o.factorValue)
      res.factorUnit = o.factorUnit
      return res
    }
  }

  // 决定计算单位
  let target = o.targetUnit || ''
  if (!target && o.factorUnit) target = factorDenominatorUnit(o.factorUnit)
  // 换算到因子分母本身（万kWh → MWh、吨 → kg、万Nm³ → 万Nm³），保留「万」这类计数前缀，
  // 既与因子口径一致，又让「原始单位 → 目标单位」的比值可复核。只在分母无法识别时落到基准单位。
  let converted
  if (target) {
    const tDef = findUnitDef(target)
    // 显式指定了目标单位却认不出来 → 报错，不能静默退到基准单位（否则 tce/kWh 这类跨量纲会被吞掉）
    if (!tDef) { res.dim = from.dim; res.error = '无法识别的目标单位：' + target; return res }
    converted = convertTo(raw, rawUnit, target)
    if (!converted.ok) {
      // 因子分母写法不标准（如 万MWh）时退到量纲基准，但必须同量纲
      converted = toBase(raw, rawUnit)
      if (!converted.ok) { res.dim = from.dim; res.error = converted.error; return res }
      if (converted.dim !== tDef.dim) {
        res.dim = from.dim
        res.error = '量纲不一致：' + normalizeUnitText(rawUnit) + '(' + from.dim + ') 与 ' + target + '(' + tDef.dim + ')'
        return res
      }
    }
  } else {
    // 没有目标单位：落到基准单位
    converted = toBase(raw, rawUnit)
    if (!converted.ok) {
      res.dim = from.dim; res.error = converted.error; return res
    }
  }
  // 原始单位与目标单位量纲不同（如「吨」配 kgce/kg 因子）：不硬换，报量纲不一致交给页面处理
  if (converted.dim && from.dim && converted.dim !== from.dim) {
    res.dim = from.dim
    res.error = '量纲不一致：' + normalizeUnitText(rawUnit) + '(' + from.dim + ') 与 ' + converted.unit + '(' + converted.dim + ')'
    return res
  }

  res.ok = true
  res.baseValue = converted.value
  res.baseUnit = converted.unit
  res.dim = converted.dim === 'coal' ? 'energy' : converted.dim
  res.ratio = converted.ratio

  // 因子值：若同时给了因子单位和目标单位，把因子也折算到「baseUnit 对应」的口径
  if (o.factorValue !== undefined && o.factorValue !== null && o.factorUnit) {
    const f = toNum(o.factorValue)
    const fc = parseCompound(o.factorUnit)
    if (!isNaN(f)) {
      const fDen = findUnitDef(fc.denUnit)
      if (fDen && fDen.dim === from.dim && findUnitDef(converted.unit)) {
        // 目标单位与因子分母不同时，因子要按比例改写，使 factor × baseValue 仍等于真实排放/能耗
        const fRatio = fDen.toBase / findUnitDef(converted.unit).toBase
        res.factorValue = f / fRatio
      } else {
        res.factorValue = f
      }
    }
  }
  return res
}

/**
 * 把因子/系数换算到活动量计算单位的同一基准
 * 分母与计算单位同量纲时按倍数换，不同量纲（如 kgce/kWh 这类强度系数）只按 1:1 交给调用方
 * 例：('21.622', 'tCO₂/万m³', 'm³')  → 21.622 / 1e4
 *     ('0.5366', 'tCO₂/MWh', 'MWh')  → 0.5366
 *     ('0.2856', 'kgce/kWh', 'MWh')  → 0.2856
 * @returns {number|null} 无法解析因子时返回 null（调用方沿用原系数）
 */
export function convertFactorToBase(factor, targetUnit) {  if (!factor) return null
  const isObj = typeof factor === 'object'
  const fv = isObj ? factor.value : factor
  const fu = isObj ? factor.unit : ''
  const n = toNum(fv)
  if (isNaN(n)) return null
  const den = factorDenominatorUnit(fu)
  if (!den || !targetUnit) return n
  const a = findUnitDef(den)
  const b = findUnitDef(targetUnit)
  if (!a || !b) return n
  if (a.dim !== b.dim) return n
  if (!b.toBase) return n
  return n * (a.toBase / b.toBase)
}

/**
 * 活动量按因子分母单位折算（因子匹配场景专用，签名与各场景历史的 normalizeUnitAndQuantity 兼容）
 * 例：('8000','万kWh','MWh') → { val: 80000, multiplier: 10, converted: true }
 *     ('1200','万kWh','tce')   → { val: 0, multiplier: 1, converted: false, error: '量纲不一致：…' }
 *     ('符合','—','t')         → { val: 0, multiplier: 1, converted: false, error: '数值无效：符合' }
 * @returns {{val:number, multiplier:number, converted:boolean, dim?:string, error?:string}}
 */
export function convertQuantity(val, rawUnit, targetUnit) {
  const v = toNum(val)
  if (isNaN(v)) return { val: 0, multiplier: 1, converted: false, error: '数值无效：' + val }
  const from = normalizeUnitText(rawUnit)
  const to = normalizeUnitText(targetUnit)
  if (!to || from === to) return { val: v, multiplier: 1, converted: false }
  const res = convertTo(v, from, to)
  if (!res.ok) return { val: v, multiplier: 1, converted: false, error: res.error }
  return { val: res.value, multiplier: res.ratio, converted: res.ratio !== 1, dim: res.dim }
}

export default {
  UNIT_LIST,
  normalizeUnitText,
  findUnitDef,
  unitDim,
  baseUnitOf,
  parseCompound,
  factorDenominatorUnit,
  toBase,
  convertTo,
  normalizeRow,
  convertFactorToBase,
  convertQuantity
}


