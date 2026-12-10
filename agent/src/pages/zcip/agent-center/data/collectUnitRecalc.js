// 核算场景「采集层单位统一」编排入口（组织碳 / 产品碳足迹 / 北京碳市场 / PEF / 园区共用）。
//
// 接入约定（五个 accounting/agentCoreMixin.js 同一套方法名）：
//   collectUnitBasis()                    —— 阶段4：采集收尾时把模型流 / 计量单元折算到因子分母口径（不对外展示）
//   collectUnitRecalcPhase()              —— 阶段6：补充数据 / 校验确认后必须再跑一次（补充后重算）
//   normalizeCollectUnits(opt)            —— 统一 + 重算的活动量口径结果（modelStages 写回 baseValue/baseUnit）
//   recalcEmissionsAfterSupplement(opt)   —— 阶段6 重算并留痕，返回 {stat, calc, summary}
//   collectUnitSummary(opt)               —— 给阶段6 播报用的两行摘要
//
// 差异只保留在「模型结构」和「结果写入」两处：
//   collectUnitBasis  : 把各场景自己的模型结构摊成「行」，交给 unifyBasisLine；
//   collectUnitRecalc : 把算出的排放量写回各场景既有字段（unit.emission 数字 / proc.emission 汇总）。
// 计算口径本身（活动量 × 因子、因子分母换算、公式库留痕）只在这里定义一次。

import { unifyBasisLine, tallyBasis, newBasisStat, basisFormula } from './collectUnitBasis'
import { isPlaceholderUnit, toNum, unifyToFactorBasis, convertEfDen } from './basisRules'
import { factorDenominatorUnit } from './units'

/** 活动数据（AD）参数 */
export function findAdParam(params) {
  const list = params || []
  return list.find(p => p && p.key === 'AD') || list.find(p => p && p.key === 'ad')
}

/** 排放因子（EF）参数 */
export function findEfParam(params) {
  const list = params || []
  return list.find(p => p && p.key === 'EF') || list.find(p => p && p.key === 'ef')
}

/** 把「参数对」里的 AD 单位变化登记为原始单位（阶段6 补充只改值/单位时，避免沿用旧口径） */
export function prepareAdForUnify(ad, isPlaceholderUnit) {
  if (!ad) return
  // 显示单位与统一后单位不一致 → value 被重新录入，旧 rawValue 已失效
  if (ad.baseUnit && ad.rawUnit !== undefined && ad.rawUnit !== '' && ad.unit && ad.unit !== ad.baseUnit) {
    ad.rawValue = ad.value
    delete ad.baseValue
    delete ad.baseUnit
  }
  if ((ad.rawValue === undefined || ad.rawValue === '') &&
    ad.baseValue !== undefined && ad.baseValue !== null && ad.value !== undefined && ad.value !== '') {
    ad.rawValue = ad.value
    delete ad.baseValue
    delete ad.baseUnit
  }
  // 上一次因缺单位没落口径：补上单位后按当前录入重新登记
  if (ad.convertStatus === 'unit-missing' && !isPlaceholderUnit(ad.unit)) {
    ad.rawValue = ad.value
    ad.rawUnit = ad.unit
    delete ad.baseValue
    delete ad.baseUnit
    delete ad.convertStatus
  }
}

/**
 * 把参数对（AD/EF）统一一次并回写口径字段。
 * @returns {{status:string, error?:string, ratio?:number, scaleFactor?:boolean}}
 */
export function unifyParamPair(params, opt) {
  const o = opt || {}
  const ad = findAdParam(params)
  if (!ad) return { status: 'no-ad' }
  const ef = findEfParam(params)
  const line = {
    item: ad.label || o.item || '',
    data: {
      value: ad.value, unit: ad.unit,
      rawValue: ad.rawValue, rawUnit: ad.rawUnit,
      adRawValue: ad.rawValue !== undefined && ad.rawValue !== '' ? ad.rawValue : undefined
    },
    factor: ef ? { value: ef.value, unit: ef.unit, efRawValue: ef.rawValue, efUnit: ef.rawUnit } : null
  }
  const res = unifyBasisLine(line, { basis: o.basis })
  if (line.data.rawValue !== undefined && line.data.rawValue !== '') {
    ad.rawValue = line.data.rawValue
    ad.rawUnit = line.data.rawUnit
  }
  if (res.status === 'unified') {
    ad.baseValue = line.data.baseValue
    ad.baseUnit = line.data.baseUnit
    ad.unit = line.data.unit
    ad.value = line.data.value
    ad.convertRatio = line.data.convertRatio
    ad.convertBasis = line.data.convertBasis
    ad.convertStatus = 'unified'
    delete ad.convertError
  } else if (res.status === 'failed') {
    ad.convertStatus = 'failed'
    ad.convertError = res.error
  } else {
    ad.convertStatus = res.status
    if (res.status === 'unit-missing') { ad.baseValue = null; ad.baseUnit = '' }
  }
  return res
}

/** 遍历模型流（process.inputs / process.outputs），跳过产品流 */
export function forEachFlow(proc, cb) {
  if (!proc) return
  ;(proc.inputs || []).forEach((flow, index) => { if (flow && flow.flowType !== 'product') cb(flow, 'input', index) })
  ;(proc.outputs || []).forEach((flow, index) => { if (flow && flow.flowType !== 'product') cb(flow, 'output', index) })
}

/** 跨全部阶段的模型流遍历；cb(flow, proc, stage, 'input'|'output', index) */
export function forEachModelFlow(modelStages, cb) {
  ;(modelStages || []).forEach(stage => {
    ;(stage.processes || []).forEach(proc => forEachFlow(proc, (flow, io, index) => cb(flow, proc, stage, io, index)))
  })
}

/** 模型流统一：流上直接带 value/unit/factor 的场景（产品碳足迹 / PEF / 园区） */
export function unifyFlow(flow) {
  if (!flow) return { status: 'blank' }
  const efUnit = flow.factorUnit || ''
  const den = factorDenominatorUnit(efUnit)
  const isEmptyVal = (v) => v === undefined || v === null || String(v).trim() === ''
  const norm = (s) => String(s === undefined || s === null ? '' : s).replace(/\s/g, '')
  const entryOf = (f) => String(toNum(f.value)) + '|' + norm(f.unit)
  // 显示值口径被改过（值或单位变了）→ 不管字段多乱，一律按当前显示值重新登记原始口径
  const entryDirty = flow.entryStamp !== undefined && flow.entryStamp !== '' && flow.entryStamp !== entryOf(flow)
  const stampedEntry = flow.entryStamp === undefined ? '' : flow.entryStamp
  // 已登记过原始口径、但显示口径没被改过（例如首次统一后才启动的定时自动保存把 rawValue 冲掉）
  // → 按登记时的口径补回，绝不能再拿统一后的值当原始值（万km 会被再放大一万倍）
  const settled = !entryDirty && !isEmptyVal(flow.baseValue) && stampedEntry !== '' && stampedEntry === entryOf(flow)
  const hasRaw = !isEmptyVal(flow.rawValue)
  // 首见：库里还没有任何原始口径登记 → 先用当前值与单位登记（下面统一时再写 baseValue）
  const firstSeen = entryDirty || (!settled && (!hasRaw || stampedEntry === ''))
  if (firstSeen && !isEmptyVal(flow.value)) {
    flow.rawValue = flow.value
    flow.rawUnit = flow.unit || ''
  }
  if (!hasRaw && settled) {
    flow.rawValue = flow.baseValue
    flow.rawUnit = flow.baseUnit || flow.unit || ''
  }
  // 阶段6 人工补充：录入值 / 单位被改过 → 旧口径作废，按新录入重新登记
  const entryChanged = entryDirty || (hasRaw && !settled && (
    String(toNum(flow.value)) !== String(toNum(flow.rawValue)) || norm(flow.unit) !== norm(flow.rawUnit)))
  if (entryChanged) {
    flow.rawValue = flow.value
    flow.rawUnit = flow.unit || ''
    flow.convertStatus = ''
  }
  if (!isEmptyVal(flow.value)) flow.entryStamp = entryOf(flow)
  if (isEmptyVal(flow.value) && isEmptyVal(flow.rawValue)) {
    flow.convertStatus = 'blank'
    return { status: 'blank' }
  }
  const rawUnitText = String(flow.rawUnit || '').trim() || flow.unit || ''
  const adUnit = String(flow.unit || '').trim() || rawUnitText
  // 已按同一因子口径统一过：只按登记过的原始口径重算判定值，不再二次折算
  const sameBasis = flow.convertStatus === 'unified' && flow.baseUnit === adUnit && flow.convertEfUnit === efUnit
  if (isPlaceholderUnit(adUnit) && isPlaceholderUnit(rawUnitText)) {
    flow.convertStatus = 'unit-missing'
    flow.baseValue = null
    flow.baseUnit = ''
    return { status: 'unit-missing' }
  }
  const chk = unifyToFactorBasis(flow.rawValue, rawUnitText, flow.factor, efUnit)
  if (!chk.ok) {
    flow.convertStatus = 'failed'
    flow.convertError = chk.error
    flow.baseValue = null
    flow.baseUnit = ''
    return { status: 'failed', error: chk.error }
  }
  // 未重新登记原始值时，显示值保持原样（baseValue 只做计算口径，不回写 value/unit）
  if (sameBasis && !entryChanged && chk.ratio === (flow.convertRatio === undefined ? 1 : flow.convertRatio)) {
    return { status: 'unified', ratio: chk.ratio, scaleFactor: false }
  }
  // 只改「能不能乘」的判定字段；value / unit 保持用户录入的口径（页面不改显示）
  flow.baseValue = chk.value
  flow.baseUnit = chk.unit || den || adUnit
  flow.convertRatio = chk.ratio
  flow.convertBasis = chk.direct ? '' : '因子口径'
  flow.convertNote = chk.note
  flow.convertEfUnit = efUnit
  flow.convertStatus = 'unified'
  delete flow.convertError
  // 兜底：万一上面有任何分支把原始口径冲掉，按最后判定补回，绝不让「1200 万km」丢掉万口径
  if (isEmptyVal(flow.rawValue)) {
    flow.rawValue = flow.value
    flow.rawUnit = flow.unit || ''
  } else if (isEmptyVal(flow.rawUnit)) {
    flow.rawUnit = flow.unit || ''
  }
  return { status: 'unified', ratio: chk.ratio, scaleFactor: !chk.direct }
}

/** 模型流统一后的排放量（tCO₂e）；缺数据返回 { empty: true } */
export function calcFlowEmission(flow, opt) {
  const o = opt || {}
  const isEmpty = (v) => v === undefined || v === null || v === ''
  if (!flow || isEmpty(flow.rawValue !== undefined && flow.rawValue !== '' ? flow.rawValue : flow.value) ||
      isEmpty(flow.factor) || isEmpty(flow.value)) {
    return { ok: false, empty: true, value: 0, ad: 0, adUnit: '', ef: 0, efUnit: '' }
  }
  const rawAd = flow.rawValue !== undefined && flow.rawValue !== '' ? flow.rawValue : flow.value
  const adUnit = String(flow.rawUnit || '').trim() || flow.unit || ''
  const efUnit = flow.factorUnit || ''
  const efRaw = toNum(flow.factor)
  const base = {}
  const res = unifyToFactorBasis(rawAd, adUnit, flow.factor, efUnit)
  const f = basisFormula(flow.name, { scenario: o.scenario || '', standardCode: o.standardCode || '', fallback: '活动量 × 排放因子' })
  if (!res.ok) {
    return { ok: false, empty: false, value: 0, error: res.error, ad: toNum(rawAd), adUnit, ef: efRaw, efUnit }
  }
  const value = res.value * efRaw * (o.scaleFactor || 1)
  if (isNaN(value)) return { ok: false, empty: false, value: 0, error: '活动数据无效', ad: res.value, adUnit: res.unit, ef: efRaw, efUnit }
  // 因子按分母折算到活动量口径，仅用于留痕（数值上等价于活动量折算）
  const fConv = convertEfDen(efRaw, efUnit, res.unit)
  const efUsed = fConv.ok ? fConv.value : efRaw
  base.ad = res.value
  base.adUnit = res.unit
  return {
    ok: true, empty: false, value,
    ad: base.ad, adUnit: base.adUnit, rawAd: toNum(rawAd), rawAdUnit: adUnit,
    ef: efUsed, efUnit: fConv.ok ? fConv.unit : efUnit, efRaw, efRawUnit: efUnit,
    efNote: fConv.ok ? fConv.note : '',
    ratio: res.ratio, note: res.note, formula: f.formula, formulaSource: f.source, clause: f.clause
  }
}

/**
 * 模型流重算：把结果写回 flow.emission（数字，供既有 getEmissionValue / 树表直接读）。
 * @returns {{rows:number, computed:number, skipped:number, notAvailable:number, total:number, issues:Array}}
 */
export function recalcFlows(modelStages, opt) {
  const o = opt || {}
  const stat = { rows: 0, computed: 0, skipped: 0, notAvailable: 0, total: 0, issues: [] }
  ;(modelStages || []).forEach(stage => {
    ;(stage.processes || []).forEach(proc => {
      // 先统一口径（写 rawValue/rawUnit/baseValue），再算排放：顺序写死，避免调用方只算了排放却忘了登记原始口径
      ;(proc.inputs || []).forEach(flow => {
        if (flow && flow.flowType !== 'product') unifyFlow(flow)
      })
      ;(proc.outputs || []).forEach(flow => {
        if (flow && flow.flowType !== 'product') unifyFlow(flow)
      })
      forEachFlow(proc, flow => {
        stat.rows++
        const res = calcFlowEmission(flow, o)
        delete flow.emission
        if (res.empty) { stat.notAvailable++; return }
        if (!res.ok) {
          stat.skipped++
          stat.issues.push({ stage: stage.title, process: proc.name, unit: flow.name, error: res.error })
          return
        }
        const rv = Number(res.value)
        flow.emission = Math.round(rv * 1e6) / 1e6
        flow.emissionDetail = {
          value: Math.round(rv * 1e6) / 1e6, unit: 'tCO₂e',
          ad: res.ad, adUnit: res.adUnit, rawAd: res.rawAd, rawAdUnit: res.rawAdUnit,
          ef: res.ef, efUnit: res.efUnit, efRaw: res.efRaw, efRawUnit: res.efRawUnit, efNote: res.efNote || '',
          formula: res.formula, formulaSource: res.formulaSource, clause: res.clause
        }
        flow.emissionAt = '阶段' + (o.phase || 6)
        stat.computed++
        stat.total += rv
      })
    })
  })
  stat.total = Math.round(stat.total * 1e6) / 1e6
  return stat
}

/** 统计结果 → 阶段6 播报摘要（阶段4 不对外展示，不生成文案） */
export function basisSummaryLines(unitStat, calcStat) {
  const u = unitStat || {}
  const c = calcStat || {}
  const lines = []
  if (u.rows) {
    lines.push('* **采集口径**：' + u.rows + ' 行中 ' + (u.converted || 0) + ' 行已折算到因子分母口径，' +
      (u.skipped || 0) + ' 行单位一致无需换算' + (u.blank ? '，' + u.blank + ' 行空白' : '') +
      (u.failed ? '，**' + u.failed + ' 行无法换算**' : '') + '。')
  }
  if (c.rows) {
    lines.push('* **排放重算**：' + (c.computed || 0) + ' 项已按「活动数据 × 排放因子」重算，合计 **' + fmtNum(c.total) + ' tCO₂e**' +
      (c.notAvailable ? '，' + c.notAvailable + ' 项数据未齐暂未计算' : '') +
      (c.skipped ? '，**' + c.skipped + ' 项口径异常**' : '') + '。')
  }
  const issues = [...(u.issues || []), ...(c.issues || [])].slice(0, 5)
  issues.forEach(it => lines.push('  - ⚠️ ' + (it.stage ? '【' + it.stage + '·' + (it.process || '') + '】' : '') + (it.unit || '') + '：' + it.error))
  return lines.join('\n')
}

export function fmtNum(v) {
  const n = Number(v) || 0
  if (Math.abs(n) >= 10000) return n.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
  return String(Math.round(n * 100) / 100)
}

/**
 * 统一编排：先统一活动量口径，再重算排放量。
 * @param {Array} modelStages
 * @param {Object} opt { basis, phase, scenario, standardCode, unify(模型→行统计), recalc(模型→排放统计) }
 */
export function runCollectUnitBasis(modelStages, opt) {
  const o = opt || {}
  const unitStat = o.unify ? o.unify(modelStages, o) : newBasisStat(o.phase || 4)
  let calcStat = null
  if (o.recalc) calcStat = o.recalc(modelStages, o)
  return { phase: o.phase || 4, unitStat, calcStat, summary: basisSummaryLines(unitStat, calcStat) }
}

export default { unifyParamPair, unifyFlow, prepareAdForUnify, findAdParam, findEfParam, forEachFlow, forEachModelFlow, calcFlowEmission, recalcFlows, runCollectUnitBasis, basisSummaryLines }
