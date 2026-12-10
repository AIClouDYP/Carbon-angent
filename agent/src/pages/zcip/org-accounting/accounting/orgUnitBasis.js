// 组织碳：阶段4（采集收尾）与阶段6（校验补充后）共用的单位统一入口。
// - 阶段4：采集完原始数据后把每一行的活动量折算到因子分母口径（采集即换算），阶段4 不对外展示，只写内部口径；
// - 阶段6：文件补充 / 校验确认会改动 AD 与 EF，导出结果前必须再跑一次（补充后重算）；
// - 阶段6→7：calcOrgEmissions 用统一后的 baseValue 调公式库求排放量，替代写死的演示值。
// 统一与重算的通用实现（参数对准备、行统一写回、一乘一计算、公式留痕）在
// agent-center/data/collectUnitRecalc，本文件只保留「组织碳模型结构」的遍历方式。

import { newBasisStat, tallyBasis, calcBasisEmission, basisFormula, isPlaceholderUnit } from '@/pages/zcip/agent-center/data/collectUnitBasis'
import { prepareAdForUnify, unifyParamPair, findAdParam } from '@/pages/zcip/agent-center/data/collectUnitRecalc'

function eachUnit(modelStages, cb) {
  ;(modelStages || []).forEach(stage => {
    ;(stage.processes || []).forEach(proc => {
      ;(proc.units || []).forEach(unit => cb(unit, proc, stage))
    })
  })
}

/**
 * 组织碳单位统一（幂等：第二次调用不会把已折算的值再折一次）
 * @param {Array} modelStages 组织碳 modelStages（分类 → 排放源 → 计量单元 → 参数）
 * @param {Object} [opt]
 * @param {string} [opt.basis='factor'] factor = 按 EF 分母单位；base = 按量纲基准单位
 * @param {number} [opt.phase=4] 调用阶段号，仅用于留痕
 * @returns {{phase:number, rows:number, converted:number, failed:number, skipped:number, blank:number, issues:Array}}
 */
export function unifyOrgModel(modelStages, opt) {
  const o = opt || {}
  const basis = o.basis === 'base' ? 'base' : 'factor'
  const stat = newBasisStat(o.phase || 4)
  eachUnit(modelStages, (unit, proc, stage) => {
    const params = unit.params || []
    const ad = findAdParam(params)
    if (!ad) return
    prepareAdForUnify(ad, isPlaceholderUnit)
    const res = unifyParamPair(params, { basis, item: ad.label || unit.name || proc.name })
    tallyBasis(stat, res.status === 'no-ad' ? null : res, { stage: stage.title, process: proc.name, unit: unit.name })
  })
  return stat
}

/**
 * 组织碳排放量重算：按公式库取公式文本留痕，按统一后的活动量 × 因子算出排放量（tCO₂e）。
 * 供阶段4 内部试算（unit.previewEmission）与阶段6→7 正式结果（unit.emission）共用。
 * @param {Array}  modelStages
 * @param {Object} [opt]
 * @param {string} [opt.scenario='ORG']
 * @param {string} [opt.standardCode] 当前标准 code（公式库 standardRefs 逐字匹配）
 * @param {string} [opt.field='previewEmission'] 写入哪个字段
 * @returns {{rows:number, computed:number, skipped:number, total:number, issues:Array}}
 */
export function calcOrgEmissions(modelStages, opt) {
  const o = opt || {}
  const field = o.field || 'previewEmission'
  const stat = { rows: 0, computed: 0, skipped: 0, notAvailable: 0, total: 0, issues: [] }
  eachUnit(modelStages, (unit, proc, stage) => {
    stat.rows++
    const res = calcBasisEmission(unit, 1)
    // 缺活动数据 / 因子：单列「未计算」，阶段4/6 都属正常情况（等阶段6 校验项补齐）
    if (res.empty) { stat.notAvailable++; return }
    if (!res.ok) {
      stat.skipped++
      stat.issues.push({ stage: stage.title, process: proc.name, unit: unit.name, error: res.error })
      return
    }
    const f = basisFormula(proc.name, { scenario: o.scenario || 'ORG', standardCode: o.standardCode || '', fallback: proc.formula })
    unit[field] = {
      value: res.value, unit: 'tCO₂e',
      ad: res.ad, adUnit: res.adUnit, rawAd: res.rawAd, rawAdUnit: res.rawAdUnit,
      ef: res.ef, efUnit: res.efUnit, efRaw: res.efRaw, efRawUnit: res.efRawUnit, efNote: res.efNote,
      formula: f.formula, formulaSource: f.source, clause: f.clause
    }
    unit[field + 'At'] = '阶段' + (o.phase || 6)
    stat.computed++
    stat.total += res.value
  })
  stat.total = Math.round(stat.total * 1e6) / 1e6
  return stat
}

/**
 * 取一行「活动量 × 因子」的计算口径。优先用统一后的 baseValue，没有就退回原始值。
 * 保留给页面/其它 mixin 使用。
 */
export { basisRowParams as orgRowParams } from '@/pages/zcip/agent-center/data/collectUnitBasis'

export default { unifyOrgModel, calcOrgEmissions }
