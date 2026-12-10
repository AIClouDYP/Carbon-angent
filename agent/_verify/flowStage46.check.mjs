// 流级「采集层单位统一」回归（产品碳足迹 / PEF / 园区 / 北京共用一套）
// 用法：node _verify/flowStage46.check.mjs
import { registerHooks } from 'node:module'
import path from 'node:path'
import fs from 'node:fs'
import { pathToFileURL, fileURLToPath } from 'node:url'

// 模块解析钩子：.js 扩展名补全 + @ 别名（与 vite 配置一致），否则 ESM 直接 import 会失败
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA_DIR = path.join(ROOT, 'src', 'pages', 'zcip', 'agent-center', 'data')
const DATA_URL = pathToFileURL(DATA_DIR).href
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.js', ctx)
    if (spec.startsWith('@/pages/zcip/agent-center/data/')) {
      return next(DATA_URL + spec.slice('@/pages/zcip/agent-center/data'.length) + '.js', ctx)
    }
    return next(spec, ctx)
  }
})
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }

const B = await import(pathToFileURL(path.join(DATA_DIR, 'collectUnitBasis.js')).href)
const R = await import(pathToFileURL(path.join(DATA_DIR, 'collectUnitRecalc.js')).href)

let pass = 0
const fail = []
const ok = (name, cond, extra) => { if (cond) pass++; else fail.push(name + (extra ? ' → ' + extra : '')) }
const near = (a, b, tol) => Math.abs(Number(a) - Number(b)) <= (tol === undefined ? 0.01 : tol)

const mkModel = () => ([
  {
    key: 's1', title: '范围1',
    processes: [
      { name: '外购电力', inputs: [
        { name: '电力', flowType: 'elementary', listType: 'energy', value: '900', unit: 'MWh', factor: '0.5366', factorUnit: 'tCO2/MWh' }
      ], outputs: [] },
      { name: '柴油燃烧', inputs: [
        { name: '柴油', flowType: 'elementary', listType: 'energy', value: '40', unit: 't', factor: '3.16', factorUnit: 'tCO2/t' }
      ], outputs: [{ name: '产品', flowType: 'product', value: '100', unit: 't', factor: '1', factorUnit: 't/t' }] }
    ]
  },
  {
    key: 's2', title: '范围3',
    processes: [
      { name: '员工通勤', inputs: [
        { name: '班车里程', flowType: 'elementary', listType: 'transport', value: '1200', unit: '万km', factor: '0.075', factorUnit: 'kgCO2/km' }
      ], outputs: [] }
    ]
  }
])

// ===== 1. 单位一致：不换算，直接按值乘因子 =====
{
  const m = mkModel()
  const stat = R.recalcFlows(m, { phase: 4 })
  if (process.env.DBG) console.log('DBG1', JSON.stringify(m[0].processes[0].inputs[0]), JSON.stringify(m[1].processes[0].inputs[0]), typeof m[0].processes[0].inputs[0].rawValue)
  ok('1.1 三行全部算出', stat.computed === 3, JSON.stringify(stat.issues))
  ok('1.2 电力 900×0.5366=482.94', near(stat.total - 126.4 - 90, 482.94, 0.01), stat.total)
  const ele = m[0].processes[0].inputs[0]
  ok('1.3 电力写回 emission', near(ele.emission, 482.94, 0.01), ele.emission)
  ok('1.4 电力保留公式留痕', !!ele.emissionDetail && ele.emissionDetail.formula.length > 0, JSON.stringify(ele.emissionDetail && ele.emissionDetail.formula))
  ok('1.5 产品流被跳过', m[0].processes[1].outputs[0].emission === undefined)
  ok('1.6 录入值不被改写', ele.value === '900' && ele.unit === 'MWh' && ele.rawValue === '900', ele.value + ' ' + ele.unit)
}

// ===== 2. 万km 里程流：按「万」口径直接乘，不把 1200 万km 当成 1200 =====
{
  const m = mkModel()
  const stat = R.recalcFlows(m, { phase: 6 })
  const t = m[1].processes[0].inputs[0]
  ok('2.1 万km 显示口径不变', t.unit === '万km' && t.value === '1200', t.unit + ' ' + t.value)
  ok('2.2 原始口径与计算口径一致登记', t.rawUnit === '万km' && near(t.baseValue, 1200, 0.001) && t.baseUnit === '万km',
    String(t.baseValue) + ' ' + String(t.baseUnit))
  ok('2.3 排放量 90 tCO2e（1200 万km × 0.075 t/km）', near(t.emission, 90, 0.001), t.emission)
  ok('2.4 原始值保留', String(t.rawValue) === '1200' && t.rawUnit === '万km', t.rawValue + ' ' + t.rawUnit)
  ok('2.5 汇总 699.34', stat.computed === 3 && near(stat.total, 482.94 + 126.4 + 90, 0.05), stat.total)
}

// ===== 3. 幂等：重复执行不放大 =====
{
  const m = mkModel()
  R.recalcFlows(m, { phase: 6 })
  const t1 = m[1].processes[0].inputs[0]
  const first = t1.emission
  const firstRaw = t1.rawValue + '|' + t1.rawUnit
  R.recalcFlows(m, { phase: 6 })
  const t2 = m[1].processes[0].inputs[0]
  ok('3.1 二次重算不重复折算', near(first, t2.emission, 1e-9), first + ' → ' + t2.emission)
  ok('3.2 二次重算不改原始口径', t2.rawValue + '|' + t2.rawUnit === firstRaw, t2.rawValue + '|' + t2.rawUnit + ' (first ' + firstRaw + ')')
}

// ===== 4. 因子分母换算：kgCO2/kWh 因子配 MWh 活动量 =====
{
  const flow = { name: '电力', flowType: 'elementary', value: '900', unit: 'MWh', factor: '0.5366', factorUnit: 'kgCO2/kWh' }
  const res = R.calcFlowEmission(flow, { scenario: 'PEF' })
  ok('4.1 活动量按因子分母折算后相乘', res.ok && near(res.value, 482940, 1), res.ok + ' ' + res.value)
  ok('4.2 因子分母口径留痕', res.efUnit === 'kgCO2/kWh' && res.adUnit === 'kWh', res.efUnit + ' / ' + res.adUnit)
}

// ===== 5. 缺数据 / 口径异常 =====
{
  const m = [{ title: 's', processes: [{ name: 'p', inputs: [
    { name: '空值', flowType: 'elementary', value: '', unit: 't', factor: '2', factorUnit: 'tCO2/t' },
    { name: '缺因子', flowType: 'elementary', value: '5', unit: 't' },
    { name: '怪单位', flowType: 'elementary', value: '5', unit: '箱子', factor: '2', factorUnit: 'tCO2/t' }
  ], outputs: [] }] }]
  const stat = R.recalcFlows(m, { phase: 6 })
  ok('5.1 空值计入未齐', stat.notAvailable === 2, stat.notAvailable)
  ok('5.2 怪单位计入异常', stat.skipped === 1 && /单位/.test((stat.issues[0] || {}).error || ''), JSON.stringify(stat.issues))
  ok('5.3 未算出不写 emission', m[0].processes[0].inputs[2].emission === undefined)
}

// ===== 6. 阶段6 补充：改了值和单位后重新登记原始值 =====
{
  const m = mkModel()
  R.forEachModelFlow(m, (flow) => R.unifyFlow(flow))
  const ele = m[0].processes[0].inputs[0]
  const before = R.calcFlowEmission(ele, { scenario: 'PCF' }).value
  // 阶段6 人工补充：结算单口径为 kWh（录入值与单位一起换，原始口径必须重新登记）
  ele.value = '950000'
  ele.unit = 'kWh'
  R.unifyFlow(ele)
  const res = R.calcFlowEmission(ele, { scenario: 'PCF' })
  ok('6.1 补充后按因子分母折算（kWh→MWh）', res.ok && res.adUnit === 'MWh' && near(res.ad, 950, 0.001) && near(res.ratio, 0.001, 1e-9), res.adUnit + ' ' + res.ad + ' (before ' + before + ')')
  ok('6.2 原始值改为补充口径', String(ele.rawValue).indexOf('950000') === 0 && ele.rawUnit === 'kWh', ele.rawValue + ' ' + ele.rawUnit)
  ok('6.3 排放量随之更新（950 MWh × 0.5366）', near(res.value, 950 * 0.5366, 0.001), res.value)
}

// ===== 7. 统计与摘要：阶段4 不产文案，阶段6 才播报 =====
{
  const m = mkModel()
  const stat = B.newBasisStat(4)
  R.forEachModelFlow(m, (flow, proc) => {
    const res = R.unifyFlow(flow)
    B.tallyBasis(stat, res, { process: proc.name, unit: flow.name })
  })
  const calc = R.recalcFlows(m, { phase: 6 })
  const lines = R.basisSummaryLines(stat, calc).split('\n')
  ok('7.1 摘要含采集口径与重算两行', lines.length >= 2 && /采集口径/.test(lines[0]) && /排放重算/.test(lines[1]), lines.join(' | '))
  ok('7.2 万km 口径一致直接相乘、无异常', (stat.failed || 0) === 0 && (stat.converted || 0) === 0, JSON.stringify(stat))
  const blank = R.basisSummaryLines(B.newBasisStat(4), null)
  ok('7.3 无数据不产文案', blank === '', JSON.stringify(blank))
}

console.log(fail.length ? '\n==== 流级单位统一：PASS ' + pass + ' / FAIL ' + fail.length + ' ====\n' + fail.map(f => '  ✗ ' + f).join('\n') : '==== 流级单位统一：PASS ' + pass + ' / FAIL 0 ====')
process.exit(fail.length ? 1 : 0)



